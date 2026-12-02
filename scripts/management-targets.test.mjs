import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {AsyncLocalStorage} from 'node:async_hooks';
import {loadSourceBindings} from './helpers/source-bindings.mjs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {listManagementTargets,saveManagementTargets}=require('../backend/dist/services/managementTargets');
const {searchPayrollEvidence,validatePayrollEvidence}=require('../backend/dist/services/payrollPayables');
const {loadAccountOverview}=require('../backend/dist/services/accountOverview');
const {issueInvoiceDraft}=require('../backend/dist/services/invoiceIssueStore');
const {createOrderShipment,shippingDetail}=require('../backend/dist/services/orderShipments');
const {loadOrderWorkflowStatuses}=require('../backend/dist/services/orderWorkflow');
const {annotateAssignmentInvoiceWorkflow}=require('../backend/dist/services/invoiceWorkflow');

test('saved invoice exclusions drive assignment management closure and restore on inclusion within seller scope',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),orgId=s.company.id,actorId=s.people.admin.id;
  await db.organization.update({where:{id:orgId},data:{type:'MANUFACTURER'}});
  const order=await db.workOrder.create({data:{orgId,sellerOrgId:orgId,buyerOrgId:s.vendor.id,customerId:s.vendor.id,orderId:randomUUID(),orderNumber:'EXCLUDED-ASSIGNMENT',totalQuantity:10}});
  const rows=[{id:'historical',workOrderId:order.id,isCompleted:false,isProgressUnknown:true}];
  const annotate=scope=>annotateAssignmentInvoiceWorkflow(db,scope,rows,()=>{throw Error('Exclusion must not invent production completion');});
  await saveManagementTargets(db,orgId,actorId,'INVOICE',{rows:[{id:order.id,excluded:true,revision:0,clientKey:randomUUID()}]});
  assert.equal((await annotate(orgId))[0].isManagementClosed,true);assert.equal((await annotate(orgId))[0].isCompleted,false);
  assert.equal((await annotate(s.other.id))[0].isManagementClosed,false);
  await saveManagementTargets(db,orgId,actorId,'INVOICE',{rows:[{id:order.id,excluded:false,revision:1,clientKey:randomUUID()}]});
  assert.equal((await annotate(orgId))[0].isManagementClosed,false);
  assert.equal((await db.workOrder.findUnique({where:{id:order.id}})).updatedAt.toISOString(),order.updatedAt.toISOString());
  assert.equal(await db.invoice.count(),0);assert.equal(await db.orderInvoicePolicyEvent.count(),2);
 }finally{await f.close();}
});

test('legacy differing payroll flags stay intact and exclude both uses until an explicit unified change',async()=>{
 let seed,snapshot,before;
 const f=await changeApprovalFixture({beforeMigration:async(f,m)=>{
  if(m.version!=='20261117090000_unified_payroll_payment_targets')return;
  seed=await seedChangeApproval(f.db);
  const factory=await f.db.factory.create({data:{orgId:seed.company.id,name:'Legacy targets'}});
  snapshot=await f.db.payrollSnapshot.create({data:{orgId:seed.company.id,factoryId:factory.id,month:'2026-10',data:[],isProvisional:true,lockedAt:new Date(),lockedBy:seed.people.admin.email}});
  await f.db.$transaction(async tx=>{
   await tx.$queryRawUnsafe("SELECT set_config('baro.payroll_management_actor',$1,true)",String(seed.people.admin.id));
   await tx.payrollSnapshot.update({where:{id:snapshot.id},data:{evidenceManagementExcluded:true,managementRevision:1}});
   await tx.payrollManagementEvent.create({data:{orgId:seed.company.id,snapshotId:snapshot.id,revision:1,snapshotRevision:0,excluded:false,evidenceExcluded:true,actorId:seed.people.admin.id,clientKey:randomUUID()}});
  });
  before=await f.db.payrollSnapshot.findUnique({where:{id:snapshot.id}});
 }});
 try{
  for(const kind of ['PAYABLE','EVIDENCE']){
   assert.equal((await listManagementTargets(f.db,seed.company.id,seed.people.admin.id,kind,{excluded:'true'})).rows[0].id,snapshot.id);
   assert.equal((await listManagementTargets(f.db,seed.company.id,seed.people.admin.id,kind,{excluded:'false'})).rows.length,0);
  }
  assert.deepEqual(await f.db.payrollSnapshot.findUnique({where:{id:snapshot.id}}),before);
  assert.equal(await f.db.payrollManagementEvent.count(),1);
  const sql=require('../backend/scripts/migrate-entity-profiles').migrations().find(m=>m.version==='20261117090000_unified_payroll_payment_targets').sql;
  await f.pg.exec(sql);await f.pg.exec(sql);
  assert.deepEqual(await f.db.payrollSnapshot.findUnique({where:{id:snapshot.id}}),before);
  await saveManagementTargets(f.db,seed.company.id,seed.people.admin.id,'EVIDENCE',{rows:[{id:snapshot.id,excluded:false,revision:1,snapshotRevision:0,clientKey:randomUUID()}]});
  const after=await f.db.payrollSnapshot.findUnique({where:{id:snapshot.id}});
  assert.equal(after.payableManagementExcluded,false);assert.equal(after.evidenceManagementExcluded,false);
  assert.deepEqual({...after,payableManagementExcluded:before.payableManagementExcluded,evidenceManagementExcluded:before.evidenceManagementExcluded,managementRevision:before.managementRevision},before);
  assert.equal(await f.db.payrollManagementEvent.count(),2);
 }finally{await f.close();}
});
test('invoice and shipment target settings remain independent, atomic and audited',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,a=s.people.admin;
  await db.organization.update({where:{id:org},data:{type:'MANUFACTURER'}});
  const orders=[];for(let i=0;i<2;i++)orders.push(await db.workOrder.create({data:{orgId:org,sellerOrgId:org,buyerOrgId:s.vendor.id,customerId:s.vendor.id,orderId:randomUUID(),orderNumber:'TARGET-'+i,totalQuantity:10}}));
  const list=(kind,excluded)=>listManagementTargets(db,org,a.id,kind,{excluded:String(excluded)});
  const save=(kind,rows)=>saveManagementTargets(db,org,a.id,kind,{rows});
  const change=(order,revision=0,excluded=true)=>({id:order.id,revision,excluded,clientKey:randomUUID()});
  const workflow=async viewerOrgId=>{
   const order=await db.workOrder.findUnique({where:{id:orders[0].id},include:{invoiceTargetPolicy:true}});
   return (await loadOrderWorkflowStatuses(db,[order],async()=>[],viewerOrgId)).get(order.id);
  };
  assert.equal(await workflow(org),'RECEIVED');
  assert.equal((await list('INVOICE',false)).rows.length,2);
  await assert.rejects(save('INVOICE',[change(orders[0]),change(orders[1],9)]),/TARGET_CHANGED/);
  assert.equal(await db.orderInvoicePolicy.count(),0,'failure rolls back all rows');
  const input=[change(orders[0])];await save('INVOICE',input);await save('INVOICE',input);
  assert.equal(await db.orderInvoicePolicyEvent.count(),1);
  assert.equal(await workflow(org),'COMPLETED');
  assert.equal(await workflow(s.vendor.id),'RECEIVED');
  assert.equal((await list('INVOICE',true)).rows[0].id,orders[0].id);
  assert.equal((await list('SHIPPING',true)).rows.length,0);
  assert.equal((await shippingDetail(db,org,a.id,orders[0].id)).order.id,orders[0].id);
  const draft=await db.invoiceDraft.create({data:{sellerOrgId:org,buyerOrgId:s.vendor.id,clientKey:randomUUID(),createdBy:a.email,updatedBy:a.email,content:{fields:{date:'2026-11-13'},orders:[{orderId:orders[0].orderId}]}}});
  await assert.rejects(issueInvoiceDraft(db,org,a.email,draft.id,1),/INVOICE_ORDER_MANAGEMENT_EXCLUDED/);
  await assert.rejects(db.$transaction(async tx=>{
   const invoice=await tx.invoice.create({data:{sellerOrgId:org,buyerOrgId:s.vendor.id,invoiceNumber:'TARGET-BYPASS',clientKey:randomUUID(),sequenceNumber:1,pricingBasis:'MANUFACTURING_SERVICE_PRICE',currencyCode:'USD',subtotal:'10',total:'10',snapshot:{},issuedBy:a.email}});
   await tx.invoiceOrder.create({data:{invoiceId:invoice.id,workOrderId:orders[0].id,sourceOrderId:orders[0].orderId,sourceOrderNumber:orders[0].orderNumber,sourceUpdatedAt:orders[0].updatedAt,billingPercentage:'50',basisAmount:'20',billedAmount:'10',installmentNumber:1}});
  }),/INVOICE_ORDER_MANAGEMENT_EXCLUDED/,'database rejects bypassed new invoice orders');
  assert.equal(await db.invoice.count(),0);assert.equal(await db.invoiceDraft.count(),1,'pending draft is preserved');
  await save('SHIPPING',[change(orders[0])]);
  assert.equal((await list('SHIPPING',true)).rows[0].id,orders[0].id);
  await save('SHIPPING',[change(orders[0],1,false)]);
  await assert.rejects(createOrderShipment(db,org,a.id,orders[0].id,{clientKey:randomUUID(),shipmentDate:'2026-11-13',lines:[{itemId:123,size:'S',quantity:1}]}),/SHIPPING_INVALID_LINES/);
  await save('INVOICE',[change(orders[0],1,false)]);
  assert.equal((await list('INVOICE',true)).rows.length,0);assert.equal((await list('SHIPPING',true)).rows.length,0);
  assert.equal(await workflow(org),'RECEIVED');
  assert.equal(await db.invoicePayment.count(),0);
  assert.equal(await db.bankLedgerEntry.count(),0);
  assert.deepEqual({...await db.workOrder.findUnique({where:{id:orders[0].id}}),invoiceTargetRevision:0},orders[0],'order fields and updatedAt remain unchanged');
  await assert.rejects(db.orderInvoicePolicyEvent.deleteMany({where:{orgId:org}}),/TARGET_HISTORY_IMMUTABLE/);
  await assert.rejects(db.orderInvoicePolicy.update({where:{workOrderId:orders[0].id},data:{excluded:true,revision:3}}),/TARGET_AUDIT_REQUIRED/);
  await assert.rejects(saveManagementTargets(db,s.other.id,a.id,'INVOICE',{rows:input,reason:'Other company'}),/SHIPPING_ACCESS_DENIED/);
  await db.systemSetting.create({data:{key:'ROLE_ACCESS_POLICY',value:{MANUFACTURER:{ADMIN:['INVOICE']}}}});
  await assert.rejects(list('INVOICE',false),/TARGET_ACCESS_DENIED/);
  const migration=require('../backend/scripts/migrate-entity-profiles').migrations().find(m=>m.version==='20261117080000_order_target_admin');await f.pg.exec(migration.sql);await f.pg.exec(migration.sql);
  assert.equal(await db.orderInvoicePolicyEvent.count(),2);
  assert.equal((await db.orderInvoicePolicyEvent.findFirst({where:{orgId:org}})).reason,'');
  for(const role of ['OPERATOR','ACCOUNTANT']){
   const blocked=await db.employee.create({data:{orgId:org,name:role,orgRole:role,status:'ACTIVE',gradeId:a.gradeId}});
   for(const kind of ['INVOICE','SHIPPING']){
    await assert.rejects(listManagementTargets(db,org,blocked.id,kind,{excluded:'false'}),/TARGET_ACCESS_DENIED/);
    await assert.rejects(saveManagementTargets(db,org,blocked.id,kind,{rows:[change(orders[1])]}),/TARGET_ACCESS_DENIED/);
   }
   await assert.rejects(db.orderInvoicePolicy.create({data:{workOrderId:orders[1].id,orgId:org,excluded:true,updatedByEmployeeId:blocked.id}}),/TARGET_ACCESS_DENIED/);
   await assert.rejects(db.$executeRawUnsafe('INSERT INTO "OrderShippingPolicy"("workOrderId","orgId",excluded,reason,version,"updatedByEmployeeId") VALUES($1,$2,true,$3,1,$4)',orders[1].id,org,'',blocked.id),/SHIPPING_ACCESS_DENIED/);
  }
  const buyerOwned=await db.workOrder.create({data:{orgId:s.other.id,sellerOrgId:org,buyerOrgId:s.vendor.id,orderId:randomUUID(),orderNumber:'SELLER-SCOPE',totalQuantity:10}});
  await db.systemSetting.delete({where:{key:'ROLE_ACCESS_POLICY'}});
  assert.ok((await list('INVOICE',false)).rows.some(row=>row.id===buyerOwned.id),'actual seller can manage its order without changing the source owner');
  await save('INVOICE',[change(buyerOwned)]);
  assert.equal((await db.workOrder.findUnique({where:{id:buyerOwned.id}})).orgId,s.other.id);
  const lowAdmin=await db.employee.create({data:{orgId:org,name:'Lower grade admin',orgRole:'ADMIN',status:'ACTIVE',gradeId:s.people.junior.gradeId}});
  for(const kind of ['INVOICE'])assert.ok(await listManagementTargets(db,org,lowAdmin.id,kind,{excluded:'false'}));
  await saveManagementTargets(db,org,lowAdmin.id,'INVOICE',{rows:[change(orders[1])]});
  await saveManagementTargets(db,org,lowAdmin.id,'SHIPPING',{rows:[change(orders[1])]});
  const foreign=await db.workOrder.create({data:{orgId:s.other.id,sellerOrgId:s.other.id,orderId:randomUUID(),orderNumber:'FOREIGN',totalQuantity:10}});
  await assert.rejects(save('INVOICE',[change(foreign)]),/TARGET_NOT_FOUND/);
 }finally{await f.close();}
});
test('partial issued invoices are separate read-only targets and block atomic exclusion in API and SQL',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,a=s.people.admin;
  await db.organization.update({where:{id:org},data:{type:'MANUFACTURER'}});
  const order=async name=>db.workOrder.create({data:{orgId:org,sellerOrgId:org,buyerOrgId:s.vendor.id,customerId:s.vendor.id,orderId:randomUUID(),orderNumber:name,totalQuantity:10}});
  const partial=await order('PARTIAL-30'),free=await order('UNBILLED'),cancelled=await order('CANCELLED-BILL');
  for(const [index,w,status] of [[1,partial,'ISSUED'],[2,cancelled,'CANCELLED']]){
   const i=await db.invoice.create({data:{sellerOrgId:org,buyerOrgId:s.vendor.id,invoiceNumber:'TARGET-PARTIAL-'+index,clientKey:randomUUID(),sequenceNumber:index,pricingBasis:'MANUFACTURING_SERVICE_PRICE',currencyCode:'USD',subtotal:'30',total:'30',snapshot:{},issuedBy:a.email,status}});
   await db.invoiceOrder.create({data:{invoiceId:i.id,workOrderId:w.id,sourceOrderId:w.orderId,sourceOrderNumber:w.orderNumber,sourceUpdatedAt:w.updatedAt,billingPercentage:'30',basisAmount:'100',billedAmount:'30',installmentNumber:1}});
  }
  const list=query=>listManagementTargets(db,org,a.id,'INVOICE',{excluded:'false',...query});
  assert.deepEqual((await list({blocked:'true'})).rows.map(r=>r.id),[partial.id]);
  assert.equal((await list({blocked:'true',q:'PARTIAL'})).rows[0].blocked,true);
  assert.equal((await list({blocked:'true',q:'UNBILLED'})).rows.length,0);
  assert.equal((await list({blocked:'true',page:'1'})).rows.length,0);
  assert.ok((await list({})).rows.some(r=>r.id===cancelled.id));assert.ok(!(await list({})).rows.some(r=>r.id===partial.id));
  const row=w=>({id:w.id,excluded:true,revision:0,clientKey:randomUUID()});
  await assert.rejects(saveManagementTargets(db,org,a.id,'INVOICE',{rows:[row(free),row(partial)]}),/INVOICE_TARGET_ALREADY_ISSUED/);
  assert.equal(await db.orderInvoicePolicy.count(),0);assert.equal(await db.orderInvoicePolicyEvent.count(),0);
  await assert.rejects(db.orderInvoicePolicy.create({data:{workOrderId:partial.id,orgId:org,excluded:true,updatedByEmployeeId:a.id}}),/INVOICE_TARGET_ALREADY_ISSUED/);
  await saveManagementTargets(db,org,a.id,'INVOICE',{rows:[row(cancelled)]});
  assert.equal((await list({excluded:'true'})).rows[0].id,cancelled.id);
  const migration=require('../backend/scripts/migrate-entity-profiles').migrations().find(m=>m.version==='20261119220000_invoice_target_issued_guard');await f.pg.exec(migration.sql);await f.pg.exec(migration.sql);
  assert.equal(await db.invoice.count(),2);assert.equal(await db.invoiceOrder.count(),2);
 }finally{await f.close();}
});

test('payroll payment target controls payables and evidence together without rewriting frozen wages or AP',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,a=s.people.admin;
  await db.transactionCodeBase.update({where:{id:s.code.baseId},data:{code:'SAL'}});
  const factory=await db.factory.create({data:{orgId:org,name:'Hanoi'}}),month='2026-10';
  const snapshot=await db.payrollSnapshot.create({data:{orgId:org,factoryId:factory.id,month,data:[{workerId:s.people.junior.id,currencyCode:'USD',netSalary:100}],isProvisional:true,lockedAt:new Date(),lockedBy:a.email}});
  const services=await loadSourceBindings('backend/src/payroll/payroll.service.ts',['payrollTransaction','prisma','assertPayrollMonth','lockPayrollSnapshot'],{applicationPrisma:db,AsyncLocalStorage,...require('../backend/dist/utils/editRevision'),...require('../backend/dist/utils/common'),...require('../backend/dist/utils/http'),...require('../backend/dist/services/payrollPayables'),getPayrollMonthReadiness:async()=>({invalidPayrollAttendance:[],needsRecalculation:false})});
  await services.lockPayrollSnapshot({orgId:org,actorId:a.id,month,factoryId:factory.id,lockedBy:a.email});
  const before=await db.payrollSnapshot.findUnique({where:{id:snapshot.id}}),list=(kind,excluded)=>listManagementTargets(db,org,a.id,kind,{excluded:String(excluded),q:month});
  const save=async(kind,excluded)=>{const row=(await list(kind,!excluded)).rows[0];assert.ok(row);const input={rows:[{id:row.id,excluded,revision:row.revision,snapshotRevision:row.snapshotRevision,clientKey:randomUUID()}]};await saveManagementTargets(db,org,a.id,kind,input);await saveManagementTargets(db,org,a.id,kind,input);};
  const evidence=()=>searchPayrollEvidence(db,org,{currencyCode:'USD',search:month}),overview=()=>loadAccountOverview(db,org);
  await save('EVIDENCE',true);
  assert.equal((await overview()).payables.length,0);assert.equal((await evidence()).documents.length,0);
  const item=await db.payrollPayableItem.findFirst({where:{document:{snapshotId:snapshot.id}}});
  await assert.rejects(db.$transaction(tx=>validatePayrollEvidence(tx,org,{currencyCode:'USD'},{payrollItemId:item.id,direction:'OUT',amount:'10',accountingCodeId:s.code.id,counterparty:{kind:'EMPLOYEE',id:item.employeeId},transactionDate:'2026-11-10'})),/PAYROLL_MONTH_MANAGEMENT_EXCLUDED/);
  await save('EVIDENCE',false);assert.equal((await overview()).payables[0].balance,'100.00');assert.equal((await evidence()).documents.length,1);
  await save('PAYABLE',true);assert.equal((await overview()).payables.length,0);assert.equal((await evidence()).documents.length,0);
  await save('PAYABLE',false);assert.equal((await evidence()).documents.length,1);
  const after=await db.payrollSnapshot.findUnique({where:{id:snapshot.id}});
  assert.deepEqual({...after,managementRevision:before.managementRevision,evidenceManagementExcluded:before.evidenceManagementExcluded},before);
  assert.equal(await db.payrollPayableItem.count(),1);assert.equal(await db.payrollManagementEvent.count(),4);assert.equal(await db.bankLedgerEntry.count(),0);
 }finally{await f.close();}
});
