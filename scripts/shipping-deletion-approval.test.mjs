import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {saveFreight}=require('../backend/dist/services/freightOperations');
const {deleteUnusedShippingRequest}=require('../backend/dist/services/shippingRequests');
const {requestChangeApproval,previewChangeApproval,decideChangeApproval}=require('../backend/dist/services/changeApprovals');
const {saveApprovalActionBatch,approvalActionSettings}=require('../backend/dist/services/approvalActions');

test('shipment deletion uses the saved empty or separate line and preserves source, retry and linked-document protections',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,drafter=s.people.admin.id,approver=s.people.senior.id;
  const make=()=>saveFreight(db,org,drafter,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'ROAD',data:{origin:'Factory',destination:'Buyer'}});
  const job=await make(),input={clientKey:randomUUID(),menu:'SHIPPING',operation:'DELETE',sourceKind:'shipping',sourceId:job.id,version:job.version,reason:'Duplicate transport'};
  await assert.rejects(deleteUnusedShippingRequest(db,org,drafter,job.id,{version:job.version}),/SHIPPING_APPROVAL_REQUIRED/);
  await assert.rejects(db.$executeRawUnsafe('DELETE FROM "FreightJob" WHERE id=$1',job.id),/SHIPPING_APPROVAL_REQUIRED|SHIPPING_DELETE_BLOCKED/);
  await assert.rejects(previewChangeApproval(db,org,drafter,input),/SHIPPING_APPROVAL_REQUIRED/);
  const configure=async stages=>{
   const settings=(await approvalActionSettings(db,org,'SHIPPING','DELETE')).value;
   return saveApprovalActionBatch(db,org,drafter,[{menu:'SHIPPING',operation:'DELETE',settings:{revision:settings.revision,drafterRoles:['ADMIN','ACCOUNTANT','OPERATOR'],drafterScope:{role:'ALL',gradeId:null},stages}}]);
  };
  await configure([]);
  await assert.rejects(deleteUnusedShippingRequest(db,org,drafter,job.id,{version:job.version}),/SHIPPING_APPROVAL_REQUIRED/,'empty settings alone cannot authorize direct deletion');
  const empty=(await approvalActionSettings(db,org,'SHIPPING','DELETE')).value;
  await saveApprovalActionBatch(db,org,drafter,[{menu:'SHIPPING',operation:'DELETE',settings:{revision:empty.revision,drafterRoles:['ADMIN','ACCOUNTANT'],drafterScope:{role:'ACCOUNTANT',gradeId:s.people.senior.gradeId,gradeMatch:'MINIMUM'},stages:[]}}]);
  const automaticJob=await make(),automaticInput={...input,clientKey:randomUUID(),sourceId:automaticJob.id,version:automaticJob.version};
  await assert.rejects(requestChangeApproval(db,org,s.people.junior.id,automaticInput),/EXPENSE_DRAFTER_NOT_ALLOWED/);
  const operator=await db.employee.create({data:{orgId:org,name:'Different occupation',orgRole:'OPERATOR',status:'ACTIVE',gradeId:s.people.admin.gradeId}});
  await assert.rejects(requestChangeApproval(db,org,operator.id,automaticInput),/EXPENSE_DRAFTER_NOT_ALLOWED/);
  const automatic=await requestChangeApproval(db,org,s.people.lead.id,automaticInput);
  assert.equal(automatic.status,'APPROVED');assert.equal(automatic.decidedByEmployeeId,s.people.lead.id);
  assert.equal(automatic.policy.noApprovalRequired,true);assert.deepEqual(automatic.policy.resolvedStages,[]);
  assert.equal(automatic.result.deleted,true);assert.equal(await db.freightJob.findUnique({where:{id:automaticJob.id}}),null);
  assert.equal((await requestChangeApproval(db,org,s.people.lead.id,automaticInput)).id,automatic.id);
  assert.equal(automatic.beforeSnapshot.shipping.id,automaticJob.id);

  await configure([{role:'ACCOUNTANT',gradeId:null,gradeMatch:'ANY'}]);
  input.selection={step1EmployeeId:approver};
  const preview=await previewChangeApproval(db,org,drafter,input);assert.equal(preview.preview.policy.autoApproved,false);assert.equal(preview.preview.policy.resolvedStages[0].employeeId,approver);
  const pending=await requestChangeApproval(db,org,drafter,input);assert.equal(pending.status,'PENDING');assert.ok(await db.freightJob.findUnique({where:{id:job.id}}));
  assert.equal((await requestChangeApproval(db,org,drafter,input)).id,pending.id);
  await assert.rejects(requestChangeApproval(db,org,drafter,{...input,clientKey:randomUUID()}),/CHANGE_ALREADY_PENDING/);
  await assert.rejects(decideChangeApproval(db,org,drafter,pending.id,{decision:'APPROVED'}),/CHANGE_APPROVER_REQUIRED/);
  const approved=await decideChangeApproval(db,org,approver,pending.id,{decision:'APPROVED'});assert.equal(approved.status,'APPROVED');assert.equal(approved.result.deleted,true);assert.equal(await db.freightJob.findUnique({where:{id:job.id}}),null);
  assert.equal((await decideChangeApproval(db,org,approver,pending.id,{decision:'APPROVED'})).id,pending.id);
  assert.equal((await requestChangeApproval(db,org,drafter,input)).id,pending.id);
  assert.equal((await db.changeApprovalRequest.findUnique({where:{id:pending.id}})).beforeSnapshot.shipping.number,job.number);
  const changed=await make(),changeInput={...input,clientKey:randomUUID(),sourceId:changed.id,version:changed.version};
  const stale=await requestChangeApproval(db,org,drafter,changeInput);
  await db.$executeRawUnsafe('UPDATE "FreightJob" SET version=version+1 WHERE id=$1',changed.id);
  await assert.rejects(decideChangeApproval(db,org,approver,stale.id,{decision:'APPROVED'}),/CHANGE_SOURCE_CHANGED/);
  assert.equal((await db.changeApprovalRequest.findUnique({where:{id:stale.id}})).status,'PENDING');
  await decideChangeApproval(db,org,approver,stale.id,{decision:'REJECTED',reason:'Source changed'});assert.ok(await db.freightJob.findUnique({where:{id:changed.id}}));
  await assert.rejects(requestChangeApproval(db,s.other.id,approver,{...input,clientKey:randomUUID(),sourceId:changed.id}),/ACTIVE_EMPLOYEE_REQUIRED|SHIPPING_NOT_FOUND/);
  const {saveJobBill}=require('../backend/dist/services/freightJobs');
  const linked=await make(),linkedRequest=await requestChangeApproval(db,org,drafter,{...input,clientKey:randomUUID(),sourceId:linked.id,version:linked.version});
  await saveJobBill(db,org,drafter,linked.id,{id:randomUUID(),kind:'MASTER',number:'LINKED-AFTER-REQUEST',data:{}});
  const {shippingDeletionSource}=require('../backend/dist/services/shippingDeletionApproval');
  await assert.rejects(shippingDeletionSource(db,org,linked.id),error=>{
   assert.equal(error.message,'SHIPPING_DELETE_BLOCKED');assert.equal(error.shippingDeletionIssue.version,1);
   assert.ok(error.shippingDeletionIssue.reasons.some(reason=>reason.kind==='BL'&&reason.count===1));return true;
  });
  const {assertShippingDeletable}=require('../backend/dist/services/shippingDeletionReasons');
  const linkedSource=(await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1',linked.id))[0];
  await assert.rejects(assertShippingDeletable(db,linkedSource,s.other.id),error=>{
   assert.ok(error.shippingDeletionIssue.reasons.some(reason=>reason.kind==='FORWARDER_RECORDS'));
   assert.ok(error.shippingDeletionIssue.reasons.every(reason=>!reason.count&&reason.kind!=='BL'));return true;
  });
  await assert.rejects(decideChangeApproval(db,org,approver,linkedRequest.id,{decision:'APPROVED'}),/SHIPPING_DELETE_BLOCKED|CHANGE_SOURCE_CHANGED/);assert.ok(await db.freightJob.findUnique({where:{id:linked.id}}));
  const final=await db.employee.create({data:{orgId:org,name:'Final separate approver',orgRole:'ADMIN',status:'ACTIVE',gradeId:s.people.admin.gradeId}});
  await configure([{role:'ACCOUNTANT',gradeId:null,gradeMatch:'ANY'},{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]);
  const chained=await make(),chain=await requestChangeApproval(db,org,drafter,{...input,clientKey:randomUUID(),sourceId:chained.id,version:chained.version,selection:{step1EmployeeId:approver,step2EmployeeId:final.id}});
  assert.equal((await decideChangeApproval(db,org,approver,chain.id,{decision:'APPROVED'})).status,'PENDING');assert.ok(await db.freightJob.findUnique({where:{id:chained.id}}));
  assert.equal((await decideChangeApproval(db,org,final.id,chain.id,{decision:'APPROVED'})).status,'APPROVED');assert.equal(await db.freightJob.findUnique({where:{id:chained.id}}),null);
  const sql=require('node:fs').readFileSync('backend/prisma/migrations/20261214030000_shipping_optional_approval/migration.sql','utf8');await f.pg.exec(sql);await f.pg.exec(sql);
 }finally{await f.close();}
});
