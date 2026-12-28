import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedStagedLedgerApproval} from './helpers/change-approval-fixture.mjs';
import {currentExpenseInput,postDocumentLedgerEntry} from './helpers/ready-evidence.mjs';
const require=createRequire(import.meta.url);
const {registerExpenseRequest}=require('../backend/dist/services/expenseRequest');
const {requestChangeApproval,decideChangeApproval}=require('../backend/dist/services/changeApprovals');
const {assertLedgerExpenseAvailable}=require('../backend/dist/services/ledgerExpenseAvailability');
test('submission rejects spent item IDs and repeated batch allocations, while equal-price distinct costs remain payable',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const db=f.db,s=await seedStagedLedgerApproval(db),org=s.company.id;
  const expense=await db.$transaction(tx=>registerExpenseRequest(tx,org,s.people.admin.id,currentExpenseInput(s,{clientKey:randomUUID(),partnerOrgId:s.vendor.id,requestDate:'2026-11-16',items:[1,2].map(()=>({transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'100',vatRate:'0',details:{}}))})));
  const row=(items,key=randomUUID())=>({clientKey:key,entryKind:'BANK',accountId:s.account.id,transactionDate:'2026-11-16',direction:'OUT',amount:String(items.reduce((sum,item)=>sum+Number(item.amount),0)),remark:'Pay selected actual expense IDs',accountingCodeId:s.code.id,evidenceType:'EXPENSE',expenseRequestId:expense.id,expenseVersion:expense.version,expenseItems:items,counterparty:{kind:'PARTNER',id:s.vendor.id}});
  const input=rows=>{const key=randomUUID();return {menu:'BANK_LEDGER',operation:'CREATE',reason:'Record bank transfer',sourceKind:'batch',sourceId:key,clientKey:randomUUID(),selection:{step1EmployeeId:s.people.junior.id,step2EmployeeId:s.people.lead.id},payload:{documentVersion:1,evidenceFiles:[],schemaVersion:2,accountingCodeVersion:1,clientKey:key,rows}};};
  const first=expense.items[0].id,second=expense.items[1].id;
  const duplicate=input([row([{itemId:first,amount:'60'}]),row([{itemId:first,amount:'60'}])]);
  await assert.rejects(requestChangeApproval(db,org,s.people.drafter.id,duplicate),error=>{
   assert.equal(error.message,'LEDGER_EXCEEDS_DOCUMENT');assert.equal(error.ledgerEvidenceIssue.itemId,first);assert.equal(error.ledgerEvidenceIssue.requestedAmount,'120.00');return true;
  });
  assert.equal(await db.changeApprovalRequest.count({where:{orgId:org}}),0,'failed input never creates a pending approval');
  const pending=await requestChangeApproval(db,org,s.people.drafter.id,input([row([{itemId:first,amount:'100'},{itemId:second,amount:'100'}])]));
  assert.equal(pending.status,'PENDING');assert.equal(await db.bankLedgerEntry.count({where:{orgId:org}}),0);
  const posted=await postDocumentLedgerEntry(db,s,org,s.people.admin.email,s.account.id,row([{itemId:first,amount:'100'}]));
  const spent=input([row([{itemId:first,amount:'100'}])]);
  const count=await db.changeApprovalRequest.count({where:{orgId:org}});
  await assert.rejects(requestChangeApproval(db,org,s.people.drafter.id,spent),error=>{
   assert.equal(error.message,'LEDGER_EXCEEDS_DOCUMENT');assert.equal(error.ledgerEvidenceIssue.itemId,first);assert.equal(error.ledgerEvidenceIssue.remainingAmount,'0.00');return true;
  });
  assert.equal(await db.changeApprovalRequest.count({where:{orgId:org}}),count);
  const other=await requestChangeApproval(db,org,s.people.drafter.id,input([row([{itemId:second,amount:'100'}])]));assert.equal(other.status,'PENDING','a different cost with the same amount is still valid');
  await assert.rejects(decideChangeApproval(db,org,s.people.junior.id,pending.id,{decision:'APPROVED'}),/LEDGER_EXCEEDS_DOCUMENT/,'a payment that arrives after submission is still blocked by approval revalidation');
  assert.equal((await db.changeApprovalRequest.findUnique({where:{id:pending.id}})).status,'PENDING');assert.equal(await db.changeApprovalDecision.count({where:{requestId:pending.id}}),0);
  await db.$transaction(tx=>assertLedgerExpenseAvailable(tx,org,row([{itemId:first,amount:'100'}]),'USD',new Map(),[posted.id]));
  await assert.rejects(db.$transaction(tx=>assertLedgerExpenseAvailable(tx,s.other.id,row([{itemId:second,amount:'100'}]),'USD',new Map())),/LEDGER_INVALID_EVIDENCE/);
  const scheduleId=randomUUID(),scheduled=await db.$transaction(tx=>registerExpenseRequest(tx,org,s.people.admin.id,currentExpenseInput(s,{clientKey:randomUUID(),partnerOrgId:s.vendor.id,requestDate:'2026-11-16',items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'100',vatRate:'0',details:{},paymentSchedule:[{id:scheduleId,label:'First',scheduledDate:'2026-11-16',currency:'USD',amount:'40'},{id:randomUUID(),label:'Balance',scheduledDate:'2026-11-20',currency:'USD',amount:'60'}]}]})));
  const installment={...row([{itemId:scheduled.items[0].id,amount:'50'}]),expenseRequestId:scheduled.id,expenseVersion:scheduled.version,paymentScheduleId:scheduleId};
  await assert.rejects(db.$transaction(tx=>assertLedgerExpenseAvailable(tx,org,installment,'USD',new Map())),error=>{assert.equal(error.ledgerEvidenceIssue.paymentScheduleId,scheduleId);assert.equal(error.ledgerEvidenceIssue.remainingAmount,'40.00');return true;});
  await db.$transaction(tx=>assertLedgerExpenseAvailable(tx,org,{...installment,expenseItems:[{itemId:scheduled.items[0].id,amount:'40'}]},'USD',new Map()));
  assert.equal(await db.bankLedgerEntry.count({where:{orgId:org}}),1);
 }finally{await f.close();}
});
