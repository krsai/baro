import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {approvalActions,approvalActionSettings,saveApprovalActionBatch}=require('../backend/dist/services/approvalActions');
const {previewChangeApproval,requestChangeApproval,decideChangeApproval}=require('../backend/dist/services/changeApprovals');
const {submitShippingWrite}=require('../backend/dist/services/shippingWriteApproval');
const {registerJobRoutes}=require('../backend/dist/services/freightJobs');
const {saveFreight}=require('../backend/dist/services/freightOperations');
const {approvalReviewDetail}=require('../backend/dist/services/approvalReview');
const body=s=>({clientKey:randomUUID(),customerId:s.vendor.id,mode:'ROAD',service:'GENERAL',data:{origin:'Factory',destination:'Buyer',cargo:'Garments',shipperId:s.vendor.id,shipperParty:{name:'Vendor'},consigneeParty:{name:'Buyer'},customerRole:'shipper',workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'},routeLocations:{ORIGIN_DOOR:'Factory',DESTINATION_DOOR:'Buyer'}}});
const input=(value,id,entry='FORWARDER')=>({clientKey:randomUUID(),menu:'SHIPPING',operation:id?'UPDATE':'CREATE',sourceKind:id?'shipping':'shippingDraft',sourceId:id||value.clientKey,...(id?{version:value.version,reason:'Correct transport details'}:{reason:'Book transport'}),payload:{entry,input:value}});
async function configure(db,s,operation,stages){const current=(await approvalActionSettings(db,s.company.id,'SHIPPING',operation)).value;return saveApprovalActionBatch(db,s.company.id,s.people.admin.id,[{menu:'SHIPPING',operation,settings:{revision:current.revision,drafterRoles:['ADMIN','ACCOUNTANT','OPERATOR'],drafterScope:{role:'ALL',gradeId:null},stages}}]);}

test('shipping registration and editing use independent configured lines and preserve source until approval',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,author=s.people.junior.id,admin=s.people.admin.id;
  assert.deepEqual(approvalActions('SHIPPING'),['CREATE','UPDATE','DELETE']);
  for(const op of ['CREATE','UPDATE'])await configure(db,s,op,[{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]);
  await assert.rejects(saveFreight(db,org,author,'jobs',body(s)),/SHIPPING_APPROVAL_REQUIRED/);
  const value=body(s),submission=input(value),before=await db.$queryRawUnsafe('SELECT * FROM "CompanyDocumentNumberCounter"');
  await assert.rejects(requestChangeApproval(db,org,author,{...submission,reason:' ',reasonRequired:false}),/CHANGE_REASON_REQUIRED/);
  const preview=await previewChangeApproval(db,org,author,submission);assert.equal(preview.preview.complete,true);
  assert.equal((await db.$queryRawUnsafe('SELECT id FROM "FreightJob"')).length,0);
  assert.deepEqual(await db.$queryRawUnsafe('SELECT * FROM "CompanyDocumentNumberCounter"'),before);
  const pending=await requestChangeApproval(db,org,author,submission);assert.equal(pending.status,'PENDING');
  const createReview=await approvalReviewDetail(db,org,admin,'CHANGE_APPROVAL',pending.id);assert.equal(createReview.before.shipping.data.cargo,'Garments');assert.equal(createReview.canDecide,true);
  assert.equal((await db.$queryRawUnsafe('SELECT id FROM "FreightJob"')).length,0);
  await assert.rejects(decideChangeApproval(db,org,author,pending.id,{decision:'APPROVED'}),/CHANGE_APPROVER_REQUIRED/);
  const current=(await approvalActionSettings(db,org,'SHIPPING','CREATE')).value;
  await saveApprovalActionBatch(db,org,admin,[{menu:'SHIPPING',operation:'CREATE',settings:{revision:current.revision,drafterRoles:['ADMIN'],drafterScope:{role:'ADMIN',gradeId:null},stages:current.stages}}]);
  const approved=await decideChangeApproval(db,org,admin,pending.id,{decision:'APPROVED'});assert.equal(approved.status,'APPROVED');
  const job=approved.result;assert.ok(job.id);assert.equal(job.createdByEmployeeId,author);
  assert.equal((await requestChangeApproval(db,org,author,submission)).id,pending.id);
  assert.equal((await decideChangeApproval(db,org,admin,pending.id,{decision:'APPROVED'})).id,pending.id);
  assert.equal((await db.$queryRawUnsafe('SELECT id FROM "FreightJob"')).length,1);
  const original=(await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1',job.id))[0];
  await assert.rejects(saveFreight(db,org,author,'jobs',{...value,version:original.version},job.id),/SHIPPING_APPROVAL_REQUIRED/);
  const edit=input({...value,version:job.version,data:{...value.data,cargo:'Changed cargo'}},job.id);
  const queued=await requestChangeApproval(db,org,author,edit);
  const editReview=await approvalReviewDetail(db,org,admin,'CHANGE_APPROVAL',queued.id);assert.equal(editReview.before.shipping.data.cargo,'Garments');assert.equal(editReview.after.shipping.data.cargo,'Changed cargo');
  assert.deepEqual((await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1',job.id))[0],original);
  await assert.rejects(requestChangeApproval(db,org,author,{...edit,clientKey:randomUUID()}),/CHANGE_ALREADY_PENDING/);
  await decideChangeApproval(db,org,admin,queued.id,{decision:'REJECTED',reason:'Keep original'});
  assert.deepEqual((await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1',job.id))[0],original);
  const next=await requestChangeApproval(db,org,author,{...edit,clientKey:randomUUID()});
  const saved=await decideChangeApproval(db,org,admin,next.id,{decision:'APPROVED'});
  assert.equal(saved.result.version,original.version+1);assert.equal(saved.result.data.cargo,'Changed cargo');
  const stale=await requestChangeApproval(db,org,author,input({...value,version:saved.result.version,data:{...value.data,cargo:'Stale proposal'}},job.id));
  await db.$executeRawUnsafe('UPDATE "FreightJob" SET version=version+1 WHERE id=$1',job.id);
  await assert.rejects(decideChangeApproval(db,org,admin,stale.id,{decision:'APPROVED'}),/CHANGE_SOURCE_CHANGED/);
  assert.equal((await db.$queryRawUnsafe('SELECT data FROM "FreightJob" WHERE id=$1',job.id))[0].data.cargo,'Changed cargo');
  const sql=readFileSync('backend/prisma/migrations/20261214060000_shipping_create_update_approval/migration.sql','utf8');await f.pg.exec(sql);await f.pg.exec(sql);
 }finally{await f.close();}
});

test('shipping final drafter and empty lines apply atomically; the public save route queues instead of bypassing approval',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,admin=s.people.admin.id;
  await configure(db,s,'CREATE',[{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]);
  await configure(db,s,'UPDATE',[{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]);
  const value=body(s),result=await requestChangeApproval(db,org,admin,input(value));
  assert.equal(result.status,'APPROVED');assert.equal(result.policy.autoApproved,true);
  assert.equal(await db.changeApprovalDecision.count({where:{requestId:result.id}}),1);
  const edited=await requestChangeApproval(db,org,admin,{...input({...value,version:result.result.version,data:{...value.data,cargo:'Self-approved edit'}},result.result.id),reason:''});
  assert.equal(edited.status,'APPROVED');assert.equal(edited.result.data.cargo,'Self-approved edit');
  const routes=new Map(),app=Object.fromEntries(['get','post','put','delete'].map(method=>[method,(path,handler)=>routes.set(method+path,handler)]));
  registerJobRoutes(app,db,async()=>({orgId:org,actorId:s.people.junior.id}));
  let pending;await routes.get('post/freight/transport-jobs')({params:{},body:{...body(s),approval:{reason:'Book transport'}}},{json:value=>{pending=value;}});
  assert.equal(pending.approvalPending,true);assert.equal((await db.$queryRawUnsafe('SELECT id FROM "FreightJob"')).length,1);
  const express={...body(s),clientKey:randomUUID(),customerId:null,mode:'AIR',service:'EXPRESS'};
  express.data={...express.data,shipperId:null,shipperParty:{name:'KIM',phone:'00123'},customerRole:null,generalCustomer:true,actualRequesterRole:'shipper',actualRequesterName:'KIM',actualRequesterPhone:'00123'};
  const organizationCount=await db.organization.count();
  await previewChangeApproval(db,org,s.people.junior.id,input(express));
  assert.equal(await db.organization.count(),organizationCount,'a preview must not create the general-customer master');
  await configure(db,s,'CREATE',[]);const immediate=await submitShippingWrite(db,org,s.people.junior.id,'FORWARDER',body(s));assert.ok(immediate.id);
  await configure(db,s,'UPDATE',[]);await configure(db,s,'DELETE',[]);
  const directEdit={...input({...value,clientKey:randomUUID(),version:immediate.version,data:{...value.data,cargo:'Direct edit'}},immediate.id),reason:''};
  const changed=await requestChangeApproval(db,org,s.people.junior.id,directEdit);assert.equal(changed.status,'APPROVED');assert.equal(changed.reason,'');
  assert.equal((await requestChangeApproval(db,org,s.people.junior.id,directEdit)).id,changed.id);
  const deletion=await requestChangeApproval(db,org,s.people.junior.id,{menu:'SHIPPING',operation:'DELETE',sourceKind:'shipping',sourceId:immediate.id,version:changed.result.version,reason:'',clientKey:randomUUID()});
  assert.equal(deletion.status,'APPROVED');assert.equal(deletion.reason,'');

  await assert.rejects(requestChangeApproval(db,s.other.id,admin,input(body(s))),/ACTIVE_EMPLOYEE_REQUIRED|ACCESS_DENIED/);
 }finally{await f.close();}
});

test('customer registration and edit stay in the requester approval company and never expose internal transport data',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,admin=s.people.admin.id,author=s.people.junior.id,forwarder=s.other.id;
  await db.organization.update({where:{id:org},data:{type:'MANUFACTURER'}});
  const set=await db.employeeGradeSet.create({data:{orgId:forwarder,code:'FORWARDER',name:'Forwarder grades'}});
  const grade=await db.employeeGrade.create({data:{orgId:forwarder,setId:set.id,code:'ADMIN',name:'Admin',nameKo:'Admin',nameEn:'Admin',nameVi:'Admin',sortOrder:1}});
  const operator=await db.employee.create({data:{orgId:forwarder,gradeId:grade.id,name:'Forwarder',orgRole:'ADMIN',status:'ACTIVE'}});
  await db.companyPartnerLink.create({data:{orgId:org,entityId:s.vendor.id,targetOrgId:forwarder,createdByEmployeeId:admin,matchMethod:'SELECTED'}});
  const local=await db.organization.create({data:{name:'Forwarder customer',type:'MATERIAL_SUPPLIER',ownerOrgId:forwarder}});
  await db.companyPartnerLink.create({data:{orgId:forwarder,entityId:local.id,targetOrgId:org,createdByEmployeeId:operator.id,matchMethod:'SELECTED'}});
  for(const op of ['CREATE','UPDATE'])await configure(db,s,op,[{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]);
  const value={clientKey:randomUUID(),forwarderOrgId:forwarder,mode:'ROAD',data:{origin:'Factory',destination:'Buyer',shipper:'Sender',consignee:'Buyer',cargo:'Garments',workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'}}};
  const queued=await requestChangeApproval(db,org,author,input(value,null,'CUSTOMER'));
  await assert.rejects(decideChangeApproval(db,forwarder,operator.id,queued.id,{decision:'APPROVED'}),/CHANGE_NOT_FOUND/);
  const approved=await decideChangeApproval(db,org,admin,queued.id,{decision:'APPROVED'}),job=approved.result;
  assert.equal(job.ownerOrgId,forwarder);assert.equal(job.requestCreatedByOrgId,org);assert.equal(job.receiptStatus,'PENDING');
  const raw=(await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1',job.id))[0];assert.equal(raw.requestCreatedByEmployeeId,author);
  const [internal]=await db.$queryRawUnsafe('UPDATE "FreightJob" SET data=data||$1::jsonb,"updatedByEmployeeId"=$3,version=version+1 WHERE id=$2 RETURNING version',JSON.stringify({internalCost:'secret'}),job.id,operator.id);
  const proposal=input({...value,version:internal.version,data:{...value.data,cargo:'Customer edit'}},job.id,'CUSTOMER');
  const preview=await previewChangeApproval(db,org,author,proposal);assert.equal(JSON.stringify(preview.preview).includes('secret'),false);
  const edit=await requestChangeApproval(db,org,author,proposal);assert.equal(JSON.stringify(edit.beforeSnapshot).includes('secret'),false);
  await decideChangeApproval(db,org,admin,edit.id,{decision:'APPROVED'});
  const after=(await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1',job.id))[0];assert.equal(after.data.internalCost,'secret');assert.equal(after.data.cargo,'Customer edit');
  const publicEdit=await submitShippingWrite(db,forwarder,operator.id,'CUSTOMER',{action:'EDIT',mode:after.mode,version:after.version,data:{...value.data,cargo:'Forwarder public edit'},approval:{reason:'Correct the pending request'}},job.id);
  assert.equal(publicEdit.id,job.id);
  const forwarderInput={...body(s),clientKey:after.clientKey,customerId:local.id,version:publicEdit.version,data:{...body(s).data,shipperId:local.id,shipperParty:{name:local.name},cargo:'Forwarder correction'},approval:{reason:'Correct the received request'}};
  const corrected=await submitShippingWrite(db,forwarder,operator.id,'FORWARDER',forwarderInput,job.id);
  assert.equal(corrected.id,job.id);assert.equal(corrected.clientKey,after.clientKey,'an edit never replaces the customer creation key');
  assert.equal(corrected.data.cargo,'Forwarder correction');

  const {createShipmentBatch,outboundList,shippingDetail,cancelOrderShipment}=require('../backend/dist/services/orderShipments');
  const {actOnShippingRequest}=require('../backend/dist/services/shippingRequests');
  const buyer=await db.organization.create({data:{name:'Buyer',type:'BRAND',ownerOrgId:org}});
  await db.orgRelationship.create({data:{manufacturerOrgId:org,brandOrgId:buyer.id}});
  const style=await db.style.create({data:{orgId:org,customerOrgId:buyer.id,code:'GAR',name:'Shirt'}});
  const color=await db.attrColor.create({data:{code:'C'+randomUUID(),name:'White'}});
  const order=await db.workOrder.create({data:{orgId:org,sellerOrgId:org,customerId:buyer.id,orderId:randomUUID(),orderNumber:'B1',status:'IN_PROGRESS',totalQuantity:5,workOrderItems:{create:[{itemId:'white',styleId:style.id,colorId:color.id,gender:'U',sizeQuantities:{XL:5},totalQuantity:5}]}},include:{workOrderItems:true}});
  const batch='out_'+randomUUID();
  await createShipmentBatch(db,org,admin,{clientKey:batch,shipmentDate:'2026-12-31',orders:[{orderId:order.id,lines:[{itemId:order.workOrderItems[0].id,size:'XL',gender:'U',quantity:5}]}]});
  const [shipment]=(await shippingDetail(db,org,admin,order.id)).shipments;
  const created=await requestChangeApproval(db,org,admin,input({...value,mode:'SEA',data:{...value.data,incoterms:'CIP',shipmentType:'FCL',quantity:'1',weightKg:'5',cbm:'0.2'},clientKey:batch},null,'CUSTOMER'));
  const linked=created.status==='APPROVED'?created.result:(await decideChangeApproval(db,org,admin,created.id,{decision:'APPROVED'})).result;
  const list=async()=>(await outboundList(db,org,{batch}))[0];
  assert.equal((await list()).id,linked.id);
  await assert.rejects(cancelOrderShipment(db,org,admin,order.id,shipment.id,{version:shipment.version,reason:'Already linked'}),/SHIPPING_CHANGED/);
  await actOnShippingRequest(db,forwarder,operator.id,linked.id,{action:'ACCEPT',version:linked.version});
  assert.equal((await list()).receiptStatus,'ACCEPTED');
  assert.equal((await list()).number,linked.number);
  assert.equal((await list()).data,undefined);
  await db.freightBill.create({data:{id:randomUUID(),orgId:forwarder,jobId:linked.id,kind:'HOUSE',number:'HBL-B1',createdByEmployeeId:operator.id,updatedByEmployeeId:operator.id}});
  assert.equal((await list()).bills,'HBL-B1');
 }finally{await f.close();}
});
