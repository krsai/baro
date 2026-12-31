import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {readOperationsReview,registerOperationsReview} from '../backend/dist/services/operationsReview.js';
test('read-only review checks cross-module SQL and isolates company data',async()=>{
 const f=await changeApprovalFixture();
 try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,admin=s.people.admin.id;
  await db.organization.update({where:{id:org},data:{type:'MANUFACTURER'}});
  const factory=await db.factory.create({data:{orgId:org,name:'Production'}});
  await db.orgRelationship.create({data:{manufacturerOrgId:org,brandOrgId:s.vendor.id}});
  const style=await db.style.create({data:{orgId:org,customerOrgId:s.vendor.id,code:'CONTROL',name:'Control'}});
  const proc=await db.styleProcess.create({data:{orgId:org,styleId:style.id,processCode:'SEW',processName:'Sew'}});
  const order=await db.workOrder.create({data:{orgId:org,sellerOrgId:org,buyerOrgId:s.vendor.id,orderId:randomUUID(),orderNumber:'CONTROL',workOrderItems:{create:{totalQuantity:20,styleId:style.id}}}});
  const snapshot={processes:[{styleProcessId:proc.id}]};
  for(let i=0;i<2;i++)await db.assignmentPlan.create({data:{orgId:org,factoryId:factory.id,externalId:randomUUID(),workOrderId:order.id,styleId:style.id,assignmentQuantity:11,isCompleted:true,startIndex:i,endIndex:i+1,assignmentCtSnapshot:snapshot,assignmentStSnapshot:snapshot}});

  let route,actor=admin;
  const gates={actorId:()=>actor,requireOrgRole:async(_req,_res,config)=>{
   assert.deepEqual(config,{allowedRoles:['ADMIN'],allowSystemAdmin:false});
   return {organization:{id:org,type:'MANUFACTURER'}};
  },canAccess:async({feature})=>feature!=='ATTENDANCE'};
  registerOperationsReview({get:(_path,handler)=>{route=handler;}},db,gates);
  let response;
  const request=()=>route({query:{orgId:s.other.id}},{set(){},json(data){response=data;}});
  await request();
  assert.ok(response.areas.includes('production'));
  assert.ok(!response.areas.includes('attendance')&&!response.areas.includes('shipping'));
  assert.ok(response.rows.some(row=>row.source===order.orderId));
  actor=s.people.junior.id;
  await assert.rejects(request,/REVIEW_DENIED/);
  const areas=['production','attendance','finance','approvals','shipping'];
  const scan=id=>readOperationsReview(db,id,areas);
  const {rows}=await scan(org);
  assert.equal(rows.find(x=>x.reason==='OVER').source,order.orderId);
  assert.equal(rows.filter(x=>x.reason==='EMPTY').length,2);
  assert.deepEqual(await scan(org),{areas,rows});
  assert.deepEqual((await scan(s.other.id)).rows,[]);
 } finally {await f.close();}
});
