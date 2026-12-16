import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {ledgerApprovalSource} from '../frontend/src/utils/approvalFinancialSource.mjs';
import {ledgerExpenseRows} from '../frontend/src/utils/ledgerExpenseRows.mjs';
const require=createRequire(import.meta.url);
const {ledgerExpenseCodeSnapshot}=require('../backend/dist/services/ledgerExpenseCodeSnapshot');
const sequence=['DOFV','DOCV','CFSV','CICV','THCV','DOFV','DOCV','CFSV','CICV','THCV','LSSV'];
function fixture(){
 const costs=sequence.map((code,index)=>({id:'cost-'+index,expenseRequestId:1,expenseRequest:{version:2},description:code+' saved detail',transactionCode:{id:index+1,code,base:{nameEn:code+' saved detail'}}}));
 const rows=[{clientKey:'bank',entryKind:'BANK',evidenceType:'EXPENSE',accountingCodeId:1,expenseRequestId:1,expenseVersion:2,amount:'110',expenseItems:costs.map((cost,index)=>({itemId:cost.id,amount:'10',subtotal:'9',vatRate:'8',vatAmount:'1'}))}];
 const db={partnerTransactionCost:{findMany:async({where})=>{assert.equal(where.orgId,7);assert.deepEqual(where.id.in,costs.map(cost=>cost.id));return costs;}}};
 return {costs,rows,db};
}
test('approval resolves eleven expense row codes by item FK and keeps submitted amounts, order and stored JSON',async()=>{
 const {costs,rows,db}=fixture(),original=structuredClone(rows);
 const enriched=await ledgerExpenseCodeSnapshot(db,7,rows);
 const form=ledgerApprovalSource({rows:enriched},{rows});
 assert.deepEqual(ledgerExpenseRows(form.rows).map(view=>view.item.accountingCode.code),sequence);
 assert.deepEqual(form.rows[0].expenseItems.map(item=>item.amount),original[0].expenseItems.map(item=>item.amount));
 assert.deepEqual(form.rows[0].expenseItems.map(item=>item.vatAmount),original[0].expenseItems.map(item=>item.vatAmount));
 assert.deepEqual(rows,original);
 const saved=structuredClone(enriched);costs.forEach(cost=>{cost.transactionCode={id:99,code:'CHANGED'};});
 assert.deepEqual(await ledgerExpenseCodeSnapshot(db,7,saved),saved,'later master edits do not override saved codes');
});
test('legacy display does not substitute costs from a changed document version or another request',async()=>{
 const {rows,costs,db}=fixture();costs[0].expenseRequest.version=3;costs[1].expenseRequestId=9;
 const result=await ledgerExpenseCodeSnapshot(db,7,rows);
 assert.equal(result[0].expenseItems[0].accountingCode,undefined);assert.equal(result[0].expenseItems[1].accountingCode,undefined);
 assert.equal(result[0].expenseItems[2].accountingCode.code,'CFSV');
 const missingVersion=await ledgerExpenseCodeSnapshot(db,7,[{...rows[0],expenseVersion:undefined}]);assert.equal(missingVersion[0].expenseItems[2].accountingCode,undefined);
 const captured=await ledgerExpenseCodeSnapshot(db,7,[{...rows[0],expenseVersion:undefined}],true);assert.equal(captured[0].expenseItems[2].requestVersion,2);
 const original=structuredClone(rows);await ledgerExpenseCodeSnapshot(db,7,rows);assert.deepEqual(rows,original);
});
test('saved ledger allocations retain their item IDs and per-item code metadata',async()=>{
 const {rows,db}=fixture(),row=rows[0];
 const result=await ledgerExpenseCodeSnapshot(db,7,[{...row,expenseItems:undefined,allocations:row.expenseItems.map(item=>({...item,expenseItemId:item.itemId,requestVersion:2}))}]);
 assert.deepEqual(ledgerExpenseRows(ledgerApprovalSource({entry:result[0]}).rows).map(view=>view.item.accountingCode.code),sequence);
});

import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedStagedLedgerApproval} from './helpers/change-approval-fixture.mjs';
import {currentExpenseInput} from './helpers/ready-evidence.mjs';
test('real approval retains per-cost codes and enriches old pending snapshots without writing them',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const db=f.db,s=await seedStagedLedgerApproval(db),org=s.company.id;
  const {registerExpenseRequest}=require('../backend/dist/services/expenseRequest');
  const {requestChangeApproval}=require('../backend/dist/services/changeApprovals');
  const {approvalReviewDetail}=require('../backend/dist/services/approvalReview');
  const originalBase=await db.transactionCodeBase.findUnique({where:{id:s.code.baseId}});
  const names={nameEn:'Documents',nameKo:'Documents',nameVi:'Documents'};
  const base=await db.transactionCodeBase.create({data:{code:'DOC',...names,entryMode:'GENERAL',serviceTypeId:originalBase.serviceTypeId,expenseTypeId:originalBase.expenseTypeId}});
  const variant=await db.settingTransactionCodeDefault.create({data:{code:'DOCE',...names,serviceTypeId:base.serviceTypeId,baseId:base.id,taxTreatmentId:s.code.taxTreatmentId}});
  const code=await db.transactionCode.create({data:{code:'DOCE',...names,ownerOrgId:org,serviceTypeId:s.code.serviceTypeId,baseId:base.id,taxTreatmentId:s.code.taxTreatmentId,systemDefaultId:variant.id}});
  const expense=await db.$transaction(tx=>registerExpenseRequest(tx,org,s.people.admin.id,currentExpenseInput(s,{clientKey:randomUUID(),partnerOrgId:s.vendor.id,requestDate:'2026-11-16',items:[s.code,code].map(code=>({transactionCodeId:code.id,currency:'USD',quantity:'1',unitPrice:'100',vatRate:'0',details:{}}))})));
  for(const legacy of [false,true]){
   // Emulate the previous writer before code metadata was captured, while
   // retaining the actual immutable create/decision/database guard paths.
   const writer=legacy?new Proxy(db,{get(target,key){if(key!=='$transaction')return target[key];return (run,options)=>target.$transaction(tx=>run(new Proxy(tx,{get(target,key){if(key!=='changeApprovalRequest')return target[key];return new Proxy(target.changeApprovalRequest,{get(model,method){if(method!=='create')return model[method];return args=>model.create({...args,data:{...args.data,beforeSnapshot:{...args.data.beforeSnapshot,rows:args.data.beforeSnapshot.rows.map(row=>({...row,expenseItems:row.expenseItems.map(({accountingCode,...item})=>item)}))}}});}});}})),options);}}):db;
   const key=randomUUID(),payload={clientKey:key,schemaVersion:2,accountingCodeVersion:1,documentVersion:1,evidenceFiles:[],rows:[{clientKey:randomUUID(),entryKind:'BANK',accountId:s.account.id,transactionDate:'2026-11-16',direction:'OUT',amount:'200',remark:'Two expense codes',accountingCodeId:s.code.id,evidenceType:'EXPENSE',expenseRequestId:expense.id,expenseVersion:expense.version,expenseItems:expense.items.map(item=>({itemId:item.id,amount:'100'})),counterparty:{kind:'PARTNER',id:s.vendor.id}}]};
   const request=await requestChangeApproval(writer,org,s.people.drafter.id,{menu:'BANK_LEDGER',operation:'CREATE',sourceKind:'batch',sourceId:key,reason:'Pay two expense codes',clientKey:randomUUID(),payload,selection:{step1EmployeeId:s.people.junior.id,step2EmployeeId:s.people.lead.id}});
   const saved=await db.changeApprovalRequest.findUnique({where:{id:request.id}});
   assert.equal(Boolean(saved.beforeSnapshot.rows[0].expenseItems[0].accountingCode),!legacy);
   const detail=await approvalReviewDetail(db,org,s.people.junior.id,'CHANGE_APPROVAL',request.id);
   const form=ledgerApprovalSource(detail.before,detail.payload);
   assert.deepEqual(ledgerExpenseRows(form.rows).map(view=>view.item.accountingCode.code),[s.code.code,'DOCE']);
   assert.deepEqual((await db.changeApprovalRequest.findUnique({where:{id:request.id}})).beforeSnapshot,saved.beforeSnapshot);
   assert.equal(await db.bankLedgerEntry.count({where:{orgId:org}}),0);
  }
 }finally{await f.close();}
});
