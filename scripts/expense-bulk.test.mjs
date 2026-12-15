import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {currentExpenseInput} from './helpers/ready-evidence.mjs';
import {bulkPayeeLines,bulkExpenseEntries,changeExpenseLines} from '../frontend/src/utils/expenseBulk.mjs';
const require=createRequire(import.meta.url),{registerBulkExpenseRequests}=require('../backend/dist/services/expenseBulk');

test('batch unit defaults preserve each payee’s own details and explicit units',()=>{
 const rows=[{key:'a',unitId:'',details:{reference:'First'}},{key:'b',unitId:'',details:{reference:'Second'}},{key:'c',unitId:9,details:{reference:'Third',quantityUnit:'MONTH'}}];
 const changed=changeExpenseLines(rows,'a',{unitId:1,details:{reference:'First',quantityUnit:'PCS'}},true);
 assert.deepEqual(changed[1],{key:'b',unitId:1,details:{reference:'Second',quantityUnit:'PCS'}});
 assert.deepEqual(changed[2],rows[2]);
 const individual=changeExpenseLines(changed,'b',{unitId:2,details:{reference:'Second',quantityUnit:'DAY'}},true);
 assert.equal(individual[0].unitId,1);assert.equal(individual[2].unitId,9);
 assert.ok(changeExpenseLines(rows,'a',{transactionCodeId:7},true).every(line=>line.transactionCodeId===7));
 assert.deepEqual(changeExpenseLines(rows,'a',{unitId:1},false)[1],rows[1]);
});

test('changing the selected payees preserves their own amounts and creates blank amount rows for new payees',()=>{
 const form={items:[{key:'one',payeeKey:'EMP:1',transactionCodeId:7,currency:'VND',unitId:1,quantity:'1',unitPrice:'123',vatRate:'0'}]};
 const payees=[{id:'EMP:1',employeeId:1},{id:'EMP:2',employeeId:2}];
 const rows=bulkPayeeLines(form,payees);
 assert.equal(rows[0].unitPrice,'123');assert.equal(rows[1].unitPrice,'');assert.equal(rows[1].quantity,'1');assert.equal(rows[1].transactionCodeId,7);
 const entries=bulkExpenseEntries(rows,payees,{});assert.equal(entries[0].payeeEmployeeId,1);assert.equal(entries[1].payeeEmployeeId,2);
});

test('bulk expense creation uses actual payee FKs, stays atomic and retries without duplicate documents',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id;
  await db.employeeExpenseBankAccount.create({data:{orgId:org,employeeId:s.people.senior.id,createdByEmployeeId:s.people.admin.id,currencyCode:'USD',bankName:'Payroll bank',accountNumber:'EMP001',accountHolder:s.people.senior.name}});
  const common=currentExpenseInput(s,{items:[],clientKey:randomUUID()});
  const item=amount=>({transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:amount,vatRate:'0',details:{}});
  const body={...common,entries:[{partnerOrgId:s.vendor.id,item:item('10.25')},{payeeEmployeeId:s.people.senior.id,item:item('20.75')}]};
  const run=input=>db.$transaction(tx=>registerBulkExpenseRequests(tx,org,s.people.admin.id,input),{isolationLevel:'Serializable',timeout:60000});
  const first=await run(body);assert.equal(first.documents.length,2);
  assert.equal(first.documents[0].partnerOrgId,s.vendor.id);assert.equal(first.documents[1].payeeEmployeeId,s.people.senior.id);
  assert.equal(String(first.documents[0].amount),'10.25');assert.equal(String(first.documents[1].amount),'20.75');
  assert.notEqual(first.documents[0].managementNumber,first.documents[1].managementNumber);
  const repeat=await run(body);assert.deepEqual(repeat.documents.map(row=>row.id),first.documents.map(row=>row.id));
  await assert.rejects(run({...body,entries:[body.entries[0]]}),/RETRY_MISMATCH/);
  await assert.rejects(run({...body,entries:[body.entries[0],{...body.entries[1],item:item('99')}] }),/RETRY_MISMATCH/);
  const count=await db.expenseRequest.count();
  await assert.rejects(run({...body,clientKey:randomUUID(),entries:[body.entries[0],{payeeEmployeeId:999999,item:item('1')}]}));
  assert.equal(await db.expenseRequest.count(),count,'an invalid later payee rolls back earlier documents and numbering');
  await assert.rejects(run({...body,clientKey:randomUUID(),entries:[body.entries[0],body.entries[0]]}),/DUPLICATE_PAYEE/);
  await assert.rejects(run({...body,clientKey:randomUUID(),entries:[body.entries[0],{...body.entries[1],item:{...item('1'),transactionCodeId:s.code.id+1}}]}),/SINGLE_CODE_REQUIRED/);
  await assert.rejects(db.$transaction(tx=>registerBulkExpenseRequests(tx,s.other.id,s.people.admin.id,{...body,clientKey:randomUUID()})));
  assert.equal(await db.expenseRequest.count(),count);
  assert.equal(await db.bankLedgerEvidenceAllocation.count(),0,'batch entry does not post payments');
 }finally{await f.close();}
});
