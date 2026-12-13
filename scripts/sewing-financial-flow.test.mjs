import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {changeApprovalFixture,seedStagedLedgerApproval} from './helpers/change-approval-fixture.mjs';
import {currentExpenseInput,postDocumentLedgerEntry} from './helpers/ready-evidence.mjs';
import {combineInvoiceSources} from '../frontend/src/utils/invoiceDraft.mjs';
import {buildCashPlan} from '../frontend/src/utils/cashPlan.mjs';
const require=createRequire(import.meta.url);
const {buildInvoiceSource}=require('../backend/dist/services/invoiceSource');
const {saveInvoiceDraft}=require('../backend/dist/services/invoiceDraftStore');
const {issueInvoiceDraft}=require('../backend/dist/services/invoiceIssueStore');
const {registerExpenseRequest}=require('../backend/dist/services/expenseRequest');
const {loadAccountOverview,accountReportToday,shiftReportDate}=require('../backend/dist/services/accountOverview');
const {loadOrderWorkflowStatuses}=require('../backend/dist/services/orderWorkflow');
const {previewChangeApproval,requestChangeApproval,decideChangeApproval}=require('../backend/dist/services/changeApprovals');

test('sewing order invoices, approved costs and actual receipts/payments reconcile to cash and forecast; voids reopen the same order',async()=>{
 const fixture=await changeApprovalFixture({registration:true});
 try{
  const db=fixture.db,s=await seedStagedLedgerApproval(db),org=s.company.id,today=accountReportToday();
  const collectionDate=shiftReportDate(today,10),paymentDate=shiftReportDate(today,2);
  await db.organization.update({where:{id:org},data:{type:'MANUFACTURER'}});
  await db.transactionCodeBase.update({where:{id:s.code.baseId},data:{code:'CMT'}});
  const order=await db.workOrder.create({data:{orgId:org,sellerOrgId:org,buyerOrgId:s.vendor.id,orderId:randomUUID(),orderNumber:'SEWING-CASH-FLOW',workOrderItems:{create:{totalQuantity:10}}},include:{workOrderItems:true,buyerOrg:true,sellerOrg:true}});
  const source=combineInvoiceSources([JSON.parse(JSON.stringify(buildInvoiceSource(order,[],[],null)))]);
  const draft=await saveInvoiceDraft(db,org,'actor',{clientKey:randomUUID(),buyerOrgId:s.vendor.id,orders:source.orders.map(row=>({...row,billingComplete:true})),lines:source.lines.map(row=>({...row,quantity:'10',unitPriceOverride:'10'})),basis:'MANUFACTURING_SERVICE_PRICE',currency:'USD',percentages:{},settlements:{},fields:{date:today,expectedCollectionDate:collectionDate,seller:{name:'Sewing factory'},buyer:{name:'Customer'}}});
  let report=await loadAccountOverview(db,org);
  assert.equal(report.receivables.length,0,'a draft is not a receivable');
  const invoice=await issueInvoiceDraft(db,org,'actor',draft.id,draft.revision);
  assert.equal((await issueInvoiceDraft(db,org,'actor',draft.id,draft.revision)).id,invoice.id,'issue retry keeps the actual invoice');
  const expense=await db.$transaction(tx=>registerExpenseRequest(tx,org,s.people.admin.id,currentExpenseInput(s,{clientKey:randomUUID(),partnerOrgId:s.vendor.id,requestDate:today,scheduledPaymentDate:paymentDate,remark:'Sewing operating cost',items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'40',vatRate:'0',details:{reference:'SEW-COST'}}]})));
  const state=async()=>{
   const report=await loadAccountOverview(db,org),total=report.outstandingTotals.find(row=>row.currencyCode==='USD');
   return {report,cash:report.accounts.find(row=>row.id===s.account.id).currentBalance,receivable:total?.receivable||'0.00',payable:total?.payable||'0.00'};
  };
  let current=await state();
  assert.deepEqual([current.cash,current.receivable,current.payable],['0.00','100.00','40.00']);
  let plan=buildCashPlan(current.report,'USD');
  assert.equal(plan.firstShortfall.date,paymentDate);assert.equal(plan.funding,'40.00');assert.equal(plan.closing,'60.00');
  const approve=async request=>{
   for(const stage of request.policy.resolvedStages||[])request=await decideChangeApproval(db,org,stage.employeeId,request.id,{decision:'APPROVED'});
   assert.equal(request.status,'APPROVED');return request;
  };
  const receipt=async amount=>{
   const key=randomUUID(),row={entryKind:'BANK',clientKey:randomUUID(),accountId:s.account.id,transactionDate:today,direction:'IN',amount,evidenceType:'INVOICE',evidenceNumber:invoice.invoiceNumber,accountingCodeId:s.code.id,remark:'Sewing order receipt'};
   const input={menu:'BANK_LEDGER',operation:'CREATE',sourceKind:'batch',sourceId:key,clientKey:randomUUID(),selection:{step1EmployeeId:s.people.junior.id,step2EmployeeId:s.people.lead.id},payload:{schemaVersion:2,accountingCodeVersion:1,clientKey:key,rows:[row]}};
   const request=await requestChangeApproval(db,org,s.people.drafter.id,input);
   assert.equal(request.status,'PENDING');return {request,input,row};
  };
  const partial=await receipt('60');
  assert.equal((await state()).cash,'0.00','pending receipt does not create cash');
  await approve(partial.request);
  assert.equal((await requestChangeApproval(db,org,s.people.drafter.id,partial.input)).id,partial.request.id,'posting retry keeps one approval and cash entry');
  current=await state();assert.deepEqual([current.cash,current.receivable,current.payable],['60.00','40.00','40.00']);
  const paymentInput={clientKey:randomUUID(),transactionDate:today,direction:'OUT',amount:'40',accountingCodeId:s.code.id,evidenceType:'EXPENSE',evidenceNumber:'',remark:'Pay sewing cost',expenseItems:[{itemId:expense.items[0].id,amount:'40'}]};
  const payment=await postDocumentLedgerEntry(db,s,org,s.people.admin.email,s.account.id,paymentInput);
  assert.equal((await postDocumentLedgerEntry(db,s,org,s.people.admin.email,s.account.id,paymentInput)).id,payment.id,'payment retry keeps one cash withdrawal');
  current=await state();assert.deepEqual([current.cash,current.receivable,current.payable],['20.00','40.00','0.00']);
  plan=buildCashPlan(current.report,'USD');assert.equal(plan.firstShortfall,null);assert.equal(plan.closing,'60.00');
  assert.equal((await loadOrderWorkflowStatuses(db,[order],async()=>[],org)).get(order.id),'COLLECTION');
  await approve((await receipt('40')).request);
  current=await state();assert.deepEqual([current.cash,current.receivable,current.payable],['60.00','0.00','0.00']);
  assert.equal((await loadOrderWorkflowStatuses(db,[order],async()=>[],org)).get(order.id),'COMPLETED');
  const entry=await db.bankLedgerEntry.findFirstOrThrow({where:{orgId:org,clientKey:partial.row.clientKey}});
  const deletion={menu:'BANK_LEDGER',operation:'DELETE',sourceKind:'ledger',sourceId:entry.id,clientKey:randomUUID(),reason:'Reverse duplicate receipt'};
  const preview=await previewChangeApproval(db,org,s.people.junior.id,deletion);
  const selection=Object.fromEntries(preview.preview.stages.map(stage=>[stage.key+'EmployeeId',stage.candidates[0]?.id]));
  await approve(await requestChangeApproval(db,org,s.people.junior.id,{...deletion,selection}));
  current=await state();assert.deepEqual([current.cash,current.receivable,current.payable],['0.00','60.00','0.00']);
  assert.equal((await loadOrderWorkflowStatuses(db,[order],async()=>[],org)).get(order.id),'COLLECTION');
  assert.deepEqual((await db.invoice.findUnique({where:{id:invoice.id}})).snapshot,invoice.snapshot);
  const before=await db.bankLedgerEntry.findMany({where:{orgId:org},orderBy:{id:'asc'}});
  await loadAccountOverview(db,org);await loadAccountOverview(db,org);
  assert.deepEqual(await db.bankLedgerEntry.findMany({where:{orgId:org},orderBy:{id:'asc'}}),before,'report reads preserve ledger originals');
  report=await loadAccountOverview(db,s.other.id);
  assert.equal(report.accounts.length,0);assert.equal(report.cashPlan.length,0);assert.equal(report.receivables.length,0);assert.equal(report.payables.length,0);
 }finally{await fixture.close();}
});
