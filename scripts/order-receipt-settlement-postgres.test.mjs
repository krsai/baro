import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {changeApprovalFixture,seedStagedLedgerApproval} from './helpers/change-approval-fixture.mjs';
import {combineInvoiceSources} from '../frontend/src/utils/invoiceDraft.mjs';
const require=createRequire(import.meta.url);
const {loadOrderWorkflowStatuses}=require('../backend/dist/services/orderWorkflow');
const {loadInvoiceBillingCoverage}=require('../backend/dist/services/invoiceWorkflow');
const {loadOrderReceiptSettlement}=require('../backend/dist/services/orderReceiptSettlement');
const {saveInvoiceDraft}=require('../backend/dist/services/invoiceDraftStore');
const {issueInvoiceDraft}=require('../backend/dist/services/invoiceIssueStore');
const {buildInvoiceSource}=require('../backend/dist/services/invoiceSource');
const {previewChangeApproval,requestChangeApproval,decideChangeApproval}=require('../backend/dist/services/changeApprovals');
const {saveManagementTargets}=require('../backend/dist/services/managementTargets');
test('posted invoice evidence closes the actual fully billed order; pending/partial payments do not, reversal reopens and unstarted exclusions stay open without writes',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const db=f.db,s=await seedStagedLedgerApproval(db),org=s.company.id;
  await db.organization.update({where:{id:org},data:{type:'MANUFACTURER'}});
  await db.transactionCodeBase.update({where:{id:s.code.baseId},data:{code:'CMT'}});
  const work=await db.workOrder.create({data:{orgId:org,sellerOrgId:org,buyerOrgId:s.vendor.id,orderId:randomUUID(),orderNumber:'RECEIPT-ORDER',workOrderItems:{create:{totalQuantity:10}}},include:{workOrderItems:true,buyerOrg:true,sellerOrg:true}});
  const combined=combineInvoiceSources([JSON.parse(JSON.stringify(buildInvoiceSource(work,[],[],null)))]);
  const input={clientKey:randomUUID(),buyerOrgId:s.vendor.id,orders:combined.orders,lines:combined.lines.map(row=>({...row,quantity:'10',unitPriceOverride:'10'})),basis:'MANUFACTURING_SERVICE_PRICE',currency:'USD',percentages:{},settlements:{},fields:{date:'2026-11-27',expectedCollectionDate:'2026-12-27',seller:{name:'Seller'},buyer:{name:'Buyer'}}};
  const advanceDraft=await saveInvoiceDraft(db,org,'actor',{...input,percentages:{[work.orderId]:'30'}});
  const advance=await issueInvoiceDraft(db,org,'actor',advanceDraft.id,advanceDraft.revision);
  assert.equal((await loadInvoiceBillingCoverage(db,[work])).get(work.id).complete,false);
  const draft=await saveInvoiceDraft(db,org,'actor',{...input,clientKey:randomUUID(),orders:combined.orders.map(order=>({...order,billingComplete:true}))});
  const invoice=await issueInvoiceDraft(db,org,'actor',draft.id,draft.revision),coverage=await loadInvoiceBillingCoverage(db,[work]);assert.equal(coverage.get(work.id).complete,true);
  const isSettled=async()=>Boolean((await loadOrderReceiptSettlement(db,[work],coverage,org)).get(work.id));
  const status=async()=> (await loadOrderWorkflowStatuses({
    invoiceOrder:db.invoiceOrder,bankLedgerEvidenceAllocation:db.bankLedgerEvidenceAllocation,invoice:db.invoice,
    assignmentPlan:{findMany:async()=>[{orgId:org,workOrderId:work.id,styleId:null,assignmentQuantity:10,isCompleted:true}]},
  },[work],undefined,org)).get(work.id);
  assert.equal(await isSettled(),false);assert.equal(await status(),'PRODUCTION');
  assert.equal(invoice.snapshot.orders[0].billingComplete,true);
  assert.equal(invoice.receivableAdded.toString(),'70');
  assert.equal((await issueInvoiceDraft(db,org,'actor',draft.id,draft.revision)).id,invoice.id);
  const blocked=await saveInvoiceDraft(db,org,'actor',{...input,clientKey:randomUUID()});
  await assert.rejects(issueInvoiceDraft(db,org,'actor',blocked.id,blocked.revision),/INVOICE_ORDER_BILLING_COMPLETE/);
  const approve=async request=>{if(request.status==='PENDING')for(const stage of request.policy.resolvedStages)await decideChangeApproval(db,org,stage.employeeId,request.id,{decision:'APPROVED'});};
  const pending=async(amount,target=invoice)=>{
   const batch=randomUUID(),row={clientKey:randomUUID(),entryKind:'BANK',accountId:s.account.id,transactionDate:'2026-11-27',direction:'IN',amount,evidenceType:'INVOICE',evidenceNumber:target.invoiceNumber,accountingCodeId:s.code.id,remark:'Order settlement'};
   const request=await requestChangeApproval(db,org,s.people.drafter.id,{menu:'BANK_LEDGER',operation:'CREATE',reason:'Record invoice receipt',sourceKind:'batch',sourceId:batch,clientKey:randomUUID(),selection:{step1EmployeeId:s.people.junior.id,step2EmployeeId:s.people.lead.id},payload:{schemaVersion:2,accountingCodeVersion:1,clientKey:batch,rows:[row]}});
   assert.equal(request.status,'PENDING');return {request,row};
  };
  const partial=await pending('30',advance);assert.equal(await isSettled(),false);await approve(partial.request);assert.equal(await isSettled(),false);
  const remaining=await pending('70');assert.equal(await isSettled(),false);await approve(remaining.request);assert.equal(await isSettled(),true);assert.equal(await status(),'COMPLETED');
  const entry=await db.bankLedgerEntry.findFirstOrThrow({where:{clientKey:partial.row.clientKey}});
  const deleteInput={menu:'BANK_LEDGER',operation:'DELETE',sourceKind:'ledger',sourceId:entry.id,clientKey:randomUUID(),reason:'Wrong receipt'};
  const preview=await previewChangeApproval(db,org,s.people.junior.id,deleteInput);
  const selection=Object.fromEntries(preview.preview.stages.map(stage=>[stage.key+'EmployeeId',stage.candidates[0]?.id]));
  const deletion=await requestChangeApproval(db,org,s.people.junior.id,{...deleteInput,selection});await approve(deletion);
  assert.equal(await isSettled(),false);assert.equal(await status(),'PRODUCTION');
  assert.deepEqual((await db.invoice.findUnique({where:{id:invoice.id}})).snapshot,invoice.snapshot);
  assert.equal((await db.workOrder.findUnique({where:{id:work.id}})).status,work.status);
  const excluded=await db.workOrder.create({data:{orgId:org,sellerOrgId:org,buyerOrgId:s.vendor.id,orderId:randomUUID(),orderNumber:'EXCLUDED-ORDER'}});
  await saveManagementTargets(db,org,s.people.admin.id,'INVOICE',{rows:[{id:excluded.id,excluded:true,revision:0,clientKey:randomUUID()}]});
  const withPolicy=await db.workOrder.findUnique({where:{id:excluded.id},include:{invoiceTargetPolicy:true,workOrderItems:true}});
  assert.equal((await loadOrderWorkflowStatuses(db,[withPolicy],async()=>[],org)).get(excluded.id),'RECEIVED');
  assert.equal((await loadOrderWorkflowStatuses(db,[withPolicy],async()=>[],s.vendor.id)).get(excluded.id),'RECEIVED');
  assert.equal(await db.orderInvoicePolicyEvent.count(),1);assert.equal(await db.invoice.count(),2);
 }finally{await f.close();}
});
