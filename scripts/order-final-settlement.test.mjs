import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {combineInvoiceSources,calculateInvoiceDraft,applyOrderBillingPercentages} from '../frontend/src/utils/invoiceDraft.mjs';
import {buildIssuedInvoicePrintHtml} from '../frontend/src/utils/issuedInvoicePrint.mjs';
const require=createRequire(import.meta.url);
const {createOrderShipment,updateOrderShipment,cancelOrderShipment,shippingDetail,setOrderShipmentFinal}=require('../backend/dist/services/orderShipments');
const {orderShipmentBasis,invoiceSourceWithShipments}=require('../backend/dist/services/orderShipmentSettlement');
const {saveInvoiceDraft}=require('../backend/dist/services/invoiceDraftStore');
const {issueInvoiceDraft}=require('../backend/dist/services/invoiceIssueStore');
const {invoiceSettlement,invoiceFamilyBalance}=require('../backend/dist/services/invoiceSettlement');
const {invoiceFinalReview}=require('../backend/dist/services/invoiceFinalReview');
const {saveApprovalActionBatch}=require('../backend/dist/services/approvalActions');
const {requestChangeApproval,decideChangeApproval}=require('../backend/dist/services/changeApprovals');

test('50 + 50 installments settle excess and shortage once through common approval and real shipment FKs',async()=>{
 const f=await changeApprovalFixture({registration:true}),db=f.db;
 try{
  const s=await seedChangeApproval(db,{companyType:'MANUFACTURER'}),org=s.company.id,actor=s.people.junior.id;
  await saveApprovalActionBatch(db,org,s.people.admin.id,[{menu:'INVOICE',operation:'CREATE',settings:{revision:0,kind:'EXPENSE',limits:s.config.limits,drafterScope:{role:'ACCOUNTANT',gradeId:null},rules:[{id:'invoice',name:'Invoice',drafterRole:'ALL',currency:'USD',min:'0',max:null,stages:[{role:'ACCOUNTANT',gradeId:s.people.senior.gradeId,gradeMatch:'EXACT'}]}]}}]);
  const buyer=await db.organization.create({data:{name:'Buyer',type:'BRAND',ownerOrgId:org}});
  await db.orgRelationship.create({data:{manufacturerOrgId:org,brandOrgId:buyer.id}});
  const style=await db.style.create({data:{orgId:org,customerOrgId:buyer.id,code:'FINAL',name:'Final Shirt'}});
  const color=await db.attrColor.create({data:{code:randomUUID(),name:'White'}});
  for(const quantity of [1020,980,400,1000,777]){
   const order=await db.workOrder.create({data:{orgId:org,sellerOrgId:org,buyerOrgId:buyer.id,customerId:buyer.id,orderId:randomUUID(),orderNumber:'L19-'+quantity,totalQuantity:1000,workOrderItems:{create:[{itemId:randomUUID(),styleId:style.id,colorId:color.id,gender:'M',sizeQuantities:{M:1000,L:0},totalQuantity:1000}]}},include:{workOrderItems:{include:{style:true,color:true}}}});
   const item=order.workOrderItems[0];
   const source=async()=>invoiceSourceWithShipments(order,[],[],null,await orderShipmentBasis(db,org,order));
   const body=async(mode='INSTALLMENT')=>{
    const src=await source();
    return {clientKey:randomUUID(),buyerOrgId:buyer.id,basis:'FINISHED_GOODS_PRICE',currency:'USD',fields:{billingMode:mode,date:'2026-12-15',expectedCollectionDate:'2026-12-20',seller:{name:'Factory'},buyer:{name:'Buyer'},notes:'Final shipment agreement'},orders:[{orderId:order.orderId,sourceUpdatedAt:order.updatedAt.toISOString(),...(mode==='FINAL_SHIPMENT'?{shippingRevision:src.shipping.revision,billingComplete:true}:{})}],lines:src.lines.map(line=>({key:JSON.stringify([order.orderId,line.key]),quantity:String(mode==='FINAL_SHIPMENT'?line.shippedQuantity:line.orderedQuantity),unitPriceOverride:'10',adjustmentReason:'Final shipment agreement'})),percentages:{[order.orderId]:mode==='INSTALLMENT'?'50':'100'},settlements:{}};
   };
   const issue=async input=>{
    const draft=await saveInvoiceDraft(db,org,String(actor),input);
    const request=await requestChangeApproval(db,org,actor,{clientKey:randomUUID(),menu:'INVOICE',operation:'CREATE',reason:'Issue settlement invoice',sourceKind:'invoiceDraft',sourceId:draft.id,payload:{draftRevision:draft.revision}});
    assert.equal(request.status,'PENDING');
    assert.equal(await db.invoice.count({where:{clientKey:draft.id+':'+draft.revision}}),0);
    const approved=await decideChangeApproval(db,org,s.people.senior.id,request.id,{decision:'APPROVED',reason:'Checked shipment'});
    const invoice=await db.invoice.findFirst({where:{id:approved.result.id},include:{orders:true,lines:true}});
    assert.equal((await issueInvoiceDraft(db,org,String(actor),draft.id,draft.revision)).id,invoice.id);
    return invoice;
   };
   const first=await issue(await body()),second=await issue(await body());
   assert.equal(String(first.receivableAdded),'5000');assert.equal(String(second.receivableAdded),'5000');
   assert.equal(String(second.total),'5000');
   await assert.rejects(issue(await body()),/INVOICE_INSTALLMENT_EXCEEDS_TOTAL/);
   const beforeReview=await invoiceFinalReview(db,org,second.id);
   assert.equal(beforeReview.orders[0].lines[0].invoicedQuantity,1000,'installments must not duplicate garment quantities');
   let shipment=await createOrderShipment(db,org,actor,order.id,{clientKey:randomUUID(),shipmentDate:'2026-12-15',isFinal:true,lines:[{itemId:item.id,gender:'M',size:'M',quantity}]});
   assert.equal((await shippingDetail(db,org,actor,order.id)).finalShipment.id,shipment.id);
   await assert.rejects(createOrderShipment(db,org,actor,order.id,{clientKey:randomUUID(),shipmentDate:'2026-12-15',lines:[{itemId:item.id,gender:'M',size:'M',quantity:1}]}),/SHIPPING_ALREADY_FINAL/);
   if(quantity===777){
    const stale=await saveInvoiceDraft(db,org,String(actor),await body('FINAL_SHIPMENT'));
    const pending=await requestChangeApproval(db,org,actor,{clientKey:randomUUID(),menu:'INVOICE',operation:'CREATE',reason:'Issue settlement invoice',sourceKind:'invoiceDraft',sourceId:stale.id,payload:{draftRevision:stale.revision}});
    await cancelOrderShipment(db,org,actor,order.id,shipment.id,{version:shipment.version,reason:'Recount'});
    shipment=await createOrderShipment(db,org,actor,order.id,{clientKey:randomUUID(),shipmentDate:'2026-12-15',isFinal:true,lines:[{itemId:item.id,gender:'M',size:'M',quantity}]});
    await assert.rejects(decideChangeApproval(db,org,s.people.senior.id,pending.id,{decision:'APPROVED'}),/INVOICE_SHIPPING_CHANGED/);
    assert.equal(await db.invoice.count({where:{clientKey:stale.id+':'+stale.revision}}),0);
   }
   const finalBody=await body('FINAL_SHIPMENT');
   const combined=combineInvoiceSources([await source()]);
   const previous=await db.invoiceOrder.findMany({where:{workOrderId:order.id},include:{invoice:{include:{credits:true,payments:{include:{allocations:true}},orders:true}}}});
   combined.orders[0].settlementsByCurrency={USD:invoiceSettlement(previous)};
   const lines=combined.lines.map(line=>({...line,...finalBody.lines.find(input=>input.key===line.key)}));
   const preview=applyOrderBillingPercentages(combined,calculateInvoiceDraft(combined,lines,finalBody.basis,'USD'),finalBody.percentages,{},'USD',finalBody.fields);
   assert.deepEqual(preview.issues,[]);assert.equal(Number(preview.total),(quantity-1000)*10);
   const final=await issue(finalBody);
   assert.equal(Number(final.total),(quantity-1000)*10);
   assert.equal(Number(final.receivableAdded),Math.max(0,(quantity-1000)*10));
   assert.equal(final.snapshot.shippingFinal.revision,finalBody.orders[0].shippingRevision);
   const print=buildIssuedInvoicePrintHtml(final);
   assert.match(print,quantity<1000?/FINAL SETTLEMENT \/ CREDIT NOTE/:/FINAL SETTLEMENT INVOICE/);
   assert.match(print,/Previously billed:/);assert.match(print,/Final amount:/);
   const credits=await db.invoiceCredit.findMany({where:{invoiceOrder:{workOrderId:order.id}}});
   assert.equal(credits.reduce((n,row)=>n+Number(row.amount),0),Math.max(0,(1000-quantity)*10));
   if(quantity===400)assert.equal(credits.length,2,'a large reduction must reach both original installments');
   if(credits.length){
    const {voidInvoiceCredit}=require('../backend/dist/services/invoiceCredit');
    await assert.rejects(voidInvoiceCredit(db,org,String(actor),credits[0].id,'Wrong'),/INVOICE_FINAL_SETTLEMENT_IMMUTABLE/);
    await assert.rejects(db.invoiceCredit.update({where:{id:credits[0].id},data:{voidedAt:new Date()}}),/INVOICE_FINAL_SETTLEMENT_IMMUTABLE/);
   }
   const released=await setOrderShipmentFinal(db,org,actor,order.id,shipment.id,{clientKey:randomUUID(),version:shipment.version,isFinal:false});
   assert.equal((await shippingDetail(db,org,actor,order.id)).finalShipment,null);
   assert.deepEqual((await db.invoice.findUnique({where:{id:final.id}})).snapshot,final.snapshot,'reopening shipment status must not rewrite financial documents');
   await setOrderShipmentFinal(db,org,actor,order.id,shipment.id,{clientKey:randomUUID(),version:released.version,isFinal:true});
   const invoices=await db.invoice.findMany({where:{id:{in:[first.id,second.id]}},include:{credits:true,payments:true}});
   assert.equal(invoices.reduce((n,row)=>n+Number(invoiceFamilyBalance(invoices,row.id).debtAmount),0),Math.min(quantity*10,10000));
   await assert.rejects(cancelOrderShipment(db,org,actor,order.id,shipment.id,{version:shipment.version,reason:'Wrong'}),/SHIPPING_FINAL_INVOICE_LINKED/);
   await assert.rejects(updateOrderShipment(db,org,actor,order.id,shipment.id,{clientKey:randomUUID(),version:released.version+1,reason:'Correction',shipmentDate:shipment.shipmentDate,lines:shipment.lines,isFinal:shipment.isFinal,remark:shipment.remark,transportReference:shipment.transportReference}),/SHIPPING_FINAL_INVOICE_LINKED/);
   await assert.rejects(db.$executeRawUnsafe('UPDATE "OrderShipment" SET "cancelledAt"=now(),"cancelledByEmployeeId"=$1,"cancellationReason"=$2,version=version+1 WHERE id=$3',actor,'Wrong',shipment.id),/SHIPPING_FINAL_INVOICE_LINKED/);
   await assert.rejects(issue(await body()),/INVOICE_ORDER_BILLING_COMPLETE/);
   const frozen=await db.invoice.findUnique({where:{id:first.id}});assert.equal(Number(frozen.total),5000);
  }
  const migration=readFileSync('backend/prisma/migrations/20261215010000_order_final_shipment_settlement/migration.sql','utf8');
  const before=await db.invoice.count();await f.pg.exec(migration);assert.equal(await db.invoice.count(),before,'migration retry preserves issued documents');
 }finally{await f.close();}
});

test('final shipment revision rejects cancellation/replacement and includes zero-order dimensions',async()=>{
 const order={orderId:'o',workOrderItems:[{id:1,styleId:1,gender:'M',sizeQuantities:{M:10,L:0},totalQuantity:10,style:{code:'S'},color:{name:'White'}}]};
 const shipping={final:true,revision:'a'.repeat(64),quantities:{'[1,"M","M"]':8,'[1,"M","L"]':2},shipmentIds:['s']};
 const source=invoiceSourceWithShipments(order,[],[],null,shipping);
 assert.equal(source.lines.find(line=>line.size==='L').shippedQuantity,2);
 assert.equal(source.lines.find(line=>line.size==='L').orderedQuantity,0);
 const {assertFinalShipmentContent}=require('../backend/dist/services/orderShipmentSettlement');
 const content={fields:{billingMode:'FINAL_SHIPMENT',notes:'Agreed'},orders:[{orderId:'o',shippingRevision:'b'.repeat(64),billingComplete:true}],percentages:{o:'100'},lines:[]};
 assert.throws(()=>assertFinalShipmentContent(content,[source]),/INVOICE_SHIPPING_CHANGED/);
 content.orders[0].shippingRevision=shipping.revision;
 content.lines=source.lines.map(line=>({key:JSON.stringify(['o',line.key]),quantity:String(line.shippedQuantity)}));
 assert.doesNotThrow(()=>assertFinalShipmentContent(content,[source]));
 content.lines[0].quantity='9';assert.throws(()=>assertFinalShipmentContent(content,[source]),/INVOICE_SHIPPING_CHANGED/);
 const migration=readFileSync('backend/prisma/migrations/20261215010000_order_final_shipment_settlement/migration.sql','utf8');
 assert.match(migration,/OrderShipment_one_active_final/);
});
