import {approveShippingDeletion as deleteRejectedShippingRequest} from './helpers/shipping-deletion-approval.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {shippingState} from '../frontend/src/utils/shippingState.mjs';
const require=createRequire(import.meta.url);
const {saveFreight,listFreight}=require('../backend/dist/services/freightOperations');
const {actOnShippingRequest,submitShippingRequest,listShippingRequests}=require('../backend/dist/services/shippingRequests');
const {saveJobOperationDetails,createJobDocument,saveJobProgress}=require('../backend/dist/services/freightJobWorkflow');

test('receipt display distinguishes received/rejected and active transport',()=>{
 assert.equal(shippingState({receiptStatus:'ACCEPTED',status:'DRAFT'}),'ACCEPTED');
 assert.equal(shippingState({receiptStatus:'REJECTED',status:'DRAFT'}),'REJECTED');
 assert.equal(shippingState({receiptStatus:'ACCEPTED',status:'IN_TRANSIT'}),'IN_TRANSIT');
});

test('approved unused deletion keeps the customer source owner and preserves accepted audit history',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),source=s.company.id,actor=s.people.admin.id,forwarder=s.other.id;
  await db.organization.update({where:{id:source},data:{type:'MANUFACTURER'}});
  const set=await db.employeeGradeSet.create({data:{orgId:forwarder,code:'F',name:'Forwarder'}});
  const grade=await db.employeeGrade.create({data:{orgId:forwarder,setId:set.id,code:'F',name:'Admin',nameKo:'Admin',nameEn:'Admin',nameVi:'Admin',sortOrder:0}});
  const admin=await db.employee.create({data:{orgId:forwarder,gradeId:grade.id,name:'Forwarder Admin',orgRole:'ADMIN',status:'ACTIVE'}});
  await db.companyPartnerLink.create({data:{orgId:source,entityId:s.vendor.id,targetOrgId:forwarder,createdByEmployeeId:actor,matchMethod:'SELECTED'}});
  const local=await db.organization.create({data:{name:'Local Customer',type:'MATERIAL_SUPPLIER',ownerOrgId:forwarder}});
  await db.companyPartnerLink.create({data:{orgId:forwarder,entityId:local.id,targetOrgId:source,createdByEmployeeId:admin.id,matchMethod:'SELECTED'}});
  const sent=await submitShippingRequest(db,source,actor,{clientKey:randomUUID(),forwarderOrgId:forwarder,mode:'ROAD',data:{incoterms:'EXW',origin:'Hanoi',destination:'Seoul',shipper:'Sender',consignee:'Buyer',cargo:'Garment',workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'}}});
  const accepted=await actOnShippingRequest(db,forwarder,admin.id,sent.id,{action:'ACCEPT',version:sent.version});
  const working=await saveJobOperationDetails(db,forwarder,admin.id,sent.id,{version:accepted.version,requestId:randomUUID(),fields:{remark:'Forwarder Work'}});
  await assert.rejects(actOnShippingRequest(db,forwarder,admin.id,sent.id,{action:'REJECT',version:working.version}),/SHIPPING_INVALID/);
  const rejected=working;
  await assert.rejects(deleteRejectedShippingRequest(db,forwarder,admin.id,sent.id,{version:rejected.version}),/SHIPPING_ACCESS_DENIED/);
  await deleteRejectedShippingRequest(db,source,actor,sent.id,{version:rejected.version});
  assert.equal((await listShippingRequests(db,source,actor)).some(row=>row.id===sent.id),false);
  assert.equal((await listShippingRequests(db,forwarder,admin.id)).some(row=>row.id===sent.id),false);
  assert.deepEqual(await deleteRejectedShippingRequest(db,source,actor,sent.id,{version:rejected.version}),{id:sent.id,deleted:true});
  assert.ok((await db.$queryRawUnsafe('SELECT id FROM "FreightAudit" WHERE "sourceId"=$1',sent.id)).length>0);
 }finally{await f.close();}
});

test('approved deletion protects use, ownership, stale revisions and issued documents',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const create=()=>saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'ROAD',data:{incoterms:'EXW',origin:'Hanoi',destination:'Seoul',shipper:'Sender',consignee:'Buyer'}});
  let job=await create();const second=await create();
  await assert.rejects(db.$executeRawUnsafe('DELETE FROM "FreightJob" WHERE id=$1',job.id),/SHIPPING_DELETE_BLOCKED|SHIPPING_APPROVAL_REQUIRED/);
  await assert.rejects(actOnShippingRequest(db,org,actor,job.id,{action:'REJECT',version:job.version}),/SHIPPING_INVALID/);
  job=await saveJobOperationDetails(db,org,actor,job.id,{version:job.version,requestId:randomUUID(),fields:{remark:'Revised'}});
  await assert.rejects(deleteRejectedShippingRequest(db,org,actor,job.id,{version:job.version-1}),/SHIPPING_CHANGED|CHANGE_SOURCE_CHANGED/);
  await deleteRejectedShippingRequest(db,org,actor,job.id,{version:job.version});
  assert.equal((await db.$queryRawUnsafe('SELECT id FROM "FreightJob" WHERE id=$1',job.id)).length,1);
  assert.equal((await db.$queryRawUnsafe('SELECT "jobId" FROM "ShippingJobDeletion" WHERE "jobId"=$1',job.id)).length,1);
  assert.ok((await db.$queryRawUnsafe('SELECT id FROM "FreightAudit" WHERE "sourceId"=$1',job.id)).length>0);
  const third=await create();assert.notEqual(third.number,second.number);
  const document=await createJobDocument(db,org,actor,second.id,{clientKey:randomUUID(),version:second.version,kind:'AN'});
  await deleteRejectedShippingRequest(db,org,actor,second.id,{version:second.version});
  job=await saveJobProgress(db,org,actor,third.id,{version:third.version,requestId:randomUUID(),status:'BOOKED',tasks:[]});
  await deleteRejectedShippingRequest(db,org,actor,third.id,{version:job.version});
  assert.equal((await db.$queryRawUnsafe('SELECT id FROM "FreightDocument" WHERE id=$1',document.id)).length,1);
 }finally{await f.close();}
});
