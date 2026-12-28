import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {submitWorkTimeRequest:submit,decideWorkTimeRequest:decide,workTimeAnnualBalance:balance,workTimePolicy,readWorkTimeRequest,approvedWorkTime}=require('../backend/dist/services/workTimeRequests');
const {saveApprovalActionBatch}=require('../backend/dist/services/approvalActions');
const migration=readFileSync('backend/prisma/migrations/20261216010000_leave_request_actions/migration.sql','utf8');

async function fixture(){
 const f=await changeApprovalFixture({registration:true});
 try{
  const s=await seedChangeApproval(f.db),org=s.company.id,p=s.people,db=f.db;
  const worker=await db.employee.create({data:{orgId:org,name:'Leave Worker',gradeId:p.junior.gradeId,orgRole:'WORKER',status:'ACTIVE',payType:'GENERAL',joinedAt:new Date('2020-01-01')}});
  await db.systemSetting.upsert({where:{key:'ROLE_ACCESS_POLICY'},create:{key:'ROLE_ACCESS_POLICY',value:{SERVICE:Object.fromEntries(['ADMIN','ACCOUNTANT','WORKER','OPERATOR'].map(role=>[role,['WORK_TIME','APPROVAL_SETTINGS']]))}},update:{}});
  const settings={revision:0,drafterRoles:['ADMIN','OPERATOR','ACCOUNTANT','WORKER'],proxyRoles:['ADMIN','OPERATOR','ACCOUNTANT','WORKER'],approverIds:[p.senior.id,p.lead.id]};
  await saveApprovalActionBatch(db,org,p.admin.id,['CREATE','UPDATE','DELETE'].map(operation=>({menu:'WORK_TIME',operation,settings})));
  const request=(extra={})=>({clientKey:randomUUID(),operation:'CREATE',reason:'Annual leave',policyRevision:1,employeeId:worker.id,kind:'ANNUAL',startDate:'2030-10-07',endDate:'2030-10-07',...extra});
  const approve=async row=>{row=await decide(db,org,p.senior.id,row.id,{revision:row.revision,decision:'APPROVED',certificateReviewed:true});return decide(db,org,p.lead.id,row.id,{revision:row.revision,decision:'APPROVED',certificateReviewed:true});};
  return {...f,db,org,p,worker,request,approve,settings};
 }catch(error){await f.close();throw error;}
}

test('staged late annual and half-day applications retain the actual proxy and a server-derived warning',async()=>{
 const f=await fixture();try{
  const {db,org,p,worker,request}=f;
  const now=new Date('2026-12-16T00:00:00Z');
  await assert.rejects(submit(db,org,p.admin.id,request({reason:'  '}),now),/CHANGE_REASON_REQUIRED/);
  for(const [kind,date,late] of [['ANNUAL','2026-12-15',true],['ANNUAL_AM','2026-12-16',true],['ANNUAL_PM','2026-12-16',true],['ANNUAL','2026-12-17',false]]){
   const row=await submit(db,org,p.admin.id,request({kind,startDate:date,endDate:date}),now);
   assert.equal(row.reason,'Annual leave');assert.equal(row.employeeId,worker.id);assert.equal(row.drafterId,p.admin.id);
   assert.equal(row.policy.lateApplication,late);assert.equal(row.policy.lateWarningCode,late?'LATE_ANNUAL_LEAVE':null);
  }
  assert.equal(await db.employeeFeedbackDelivery.count(),0,'an advisory does not create HR punishment or feedback');
  const saved=await db.workTimeRequest.findFirst({where:{orgId:org,kind:'ANNUAL',startDate:'2026-12-15'}});
  await assert.rejects(db.$transaction(async tx=>{
   await tx.$queryRawUnsafe("SELECT set_config('baro.work_time_actor',$1,true)",String(p.admin.id));
   await tx.workTimeRequest.create({data:{...saved,id:randomUUID(),clientKey:randomUUID(),policy:{...saved.policy,lateApplication:false,lateWarningCode:null}}});
  }),/WORK_TIME_INVALID_INPUT/,'a direct write cannot remove the late warning');
  await f.pg.exec(migration);await f.pg.exec(migration);
  assert.equal(await db.workTimeRequest.count(),4,'migration replay preserves application history');
 }finally{await f.close();}
});

test('staged edits preserve the original until approval, consume leave once, and retain both applicants',async()=>{
 const f=await fixture();try{
  const {db,org,p,worker,request,approve}=f;
  const original=await approve(await submit(db,org,worker.id,request()));
  const before=await db.workTimeRequest.findUnique({where:{id:original.id}});
  const input=request({operation:'UPDATE',sourceRequestId:original.id,sourceRevision:original.revision,startDate:'2030-10-08',endDate:'2030-10-08'});
  let edit=await submit(db,org,p.admin.id,input);
  assert.deepEqual(await db.workTimeRequest.findUnique({where:{id:original.id}}),before);
  assert.equal((await submit(db,org,p.admin.id,input)).id,edit.id);
  assert.equal((await approvedWorkTime(db,org,'2030-10'))[0].workDate,'2030-10-07');
  await assert.rejects(submit(db,org,p.admin.id,{...input,clientKey:randomUUID()}),/WORK_TIME_SOURCE_CHANGED/);
  edit=await approve(edit);
  assert.equal((await db.workTimeRequest.findUnique({where:{id:original.id}})).status,'CANCELLED');
  assert.deepEqual((await approvedWorkTime(db,org,'2030-10')).map(row=>row.workDate),['2030-10-08']);
  assert.equal(await balance(db,org,worker.id,'2030'),11);
  assert.equal(edit.policy.sourceSnapshot.drafterId,worker.id);assert.equal(edit.drafterId,p.admin.id);
  assert.equal((await submit(db,org,p.admin.id,input)).id,edit.id,'finalized retries return the same approved replacement');
 }finally{await f.close();}
});

test('delete uses its own policy, retains history, and a rejected edit cannot change leave',async()=>{
 const f=await fixture();try{
  const {db,org,p,worker,request,approve,settings}=f;
  const original=await approve(await submit(db,org,worker.id,request()));
  const edit=await submit(db,org,worker.id,request({operation:'UPDATE',sourceRequestId:original.id,sourceRevision:original.revision,startDate:'2030-10-09',endDate:'2030-10-09'}));
  await decide(db,org,p.senior.id,edit.id,{revision:0,decision:'REJECTED',reason:'Keep the original leave'});
  assert.equal((await readWorkTimeRequest(db,org,worker.id,original.id)).status,'APPROVED');
  await saveApprovalActionBatch(db,org,p.admin.id,[{menu:'WORK_TIME',operation:'DELETE',settings:{...settings,revision:1,approverIds:[]}}]);
  assert.equal((await workTimePolicy(db,org,'CREATE')).revision,1);
  const input=request({operation:'DELETE',policyRevision:2,sourceRequestId:original.id,sourceRevision:original.revision});
  const deletion=await submit(db,org,worker.id,input);
  assert.equal(deletion.status,'APPROVED');assert.equal(deletion.cancelsRequestId,original.id);
  assert.equal((await db.workTimeRequest.findUnique({where:{id:original.id}})).status,'CANCELLED');
  assert.equal((await approvedWorkTime(db,org,'2030-10')).length,0);assert.equal(await balance(db,org,worker.id,'2030'),12);
  assert.equal((await submit(db,org,worker.id,input)).id,deletion.id);
  assert.equal(await db.workTimeRequest.count(),3);assert.equal(await db.workTimeDecision.count(),3);
  await assert.rejects(db.workTimeRequest.delete({where:{id:original.id}}),/WORK_TIME_HISTORY_IMMUTABLE|DELETE_POLICY/);
 }finally{await f.close();}
});

test('pending deletion, stale source decisions and empty edit policies cannot duplicate leave or bypass company scope',async()=>{
 const f=await fixture();try{
  const {db,org,p,worker,request,approve,settings}=f;
  const original=await submit(db,org,worker.id,request());
  const edit=await submit(db,org,worker.id,request({operation:'UPDATE',sourceRequestId:original.id,sourceRevision:0,startDate:'2030-10-08',endDate:'2030-10-08'}));
  await decide(db,org,worker.id,original.id,{revision:0,decision:'WITHDRAWN'});
  await decide(db,org,p.senior.id,edit.id,{revision:0,decision:'APPROVED'});
  await assert.rejects(decide(db,org,p.lead.id,edit.id,{revision:1,decision:'APPROVED'}),/WORK_TIME_SOURCE_CHANGED/);
  assert.equal((await db.workTimeRequest.findUnique({where:{id:edit.id}})).status,'PENDING');
  await decide(db,org,worker.id,edit.id,{revision:1,decision:'WITHDRAWN'});
  const pending=await submit(db,org,worker.id,request({startDate:'2030-10-09',endDate:'2030-10-09'}));
  const deletion=await submit(db,org,worker.id,request({operation:'DELETE',sourceRequestId:pending.id,sourceRevision:0}));
  assert.equal((await db.workTimeRequest.findUnique({where:{id:pending.id}})).status,'PENDING');
  await approve(deletion);assert.equal((await db.workTimeRequest.findUnique({where:{id:pending.id}})).status,'CANCELLED');
  const current=await approve(await submit(db,org,worker.id,request({startDate:'2030-10-10',endDate:'2030-10-10'})));
  await saveApprovalActionBatch(db,org,p.admin.id,[{menu:'WORK_TIME',operation:'UPDATE',settings:{...settings,revision:1,approverIds:[]}}]);
  const input=request({operation:'UPDATE',policyRevision:2,sourceRequestId:current.id,sourceRevision:current.revision,startDate:'2030-10-11',endDate:'2030-10-11'});
  await assert.rejects(submit(db,org,p.admin.id,{...input,employeeId:p.admin.id}),/WORK_TIME_SOURCE_CHANGED/);
  const replacement=await submit(db,org,worker.id,input);
  assert.equal(replacement.status,'APPROVED');assert.deepEqual(replacement.steps,[]);
  assert.deepEqual((await approvedWorkTime(db,org,'2030-10')).map(row=>row.workDate),['2030-10-11']);
  assert.equal(await balance(db,org,worker.id,'2030'),11);
 }finally{await f.close();}
});

test('a proxy edits sick leave with the original verified certificate without copying or changing the attachment',async()=>{
 const f=await fixture();try{
  const {db,org,p,worker,request,approve}=f;
  const file=await db.evidenceAttachment.create({data:{id:randomUUID(),orgId:org,createdByEmployeeId:worker.id,purpose:'SICK_LEAVE',status:'READY',readyAt:new Date(),originalFileName:'hospital.pdf',contentType:'application/pdf',byteSize:1,sha256:'a'.repeat(64),storageRoot:'https://nas.invalid/company',storageKey:randomUUID()}});
  const medicalCertificate={patientName:worker.name,hospital:'Hospital',issuedDate:'2026-12-01',confirmed:true};
  const input=request({kind:'SICK',medicalCertificate,attachmentIds:[file.id]});
  const original=await approve(await submit(db,org,worker.id,input));
  const edit=await submit(db,org,p.admin.id,request({kind:'SICK',operation:'UPDATE',sourceRequestId:original.id,sourceRevision:original.revision,startDate:'2030-10-08',endDate:'2030-10-08',medicalCertificate,attachmentIds:[file.id]}));
  await approve(edit);
  assert.deepEqual(await db.evidenceAttachment.findUnique({where:{id:file.id}}),file);
  assert.equal(await db.evidenceAttachment.count(),3,'the two seed evidence files and one certificate remain unchanged');
  assert.equal(await db.evidenceAttachmentLink.count({where:{attachmentId:file.id}}),2);
  assert.deepEqual((await approvedWorkTime(db,org,'2030-10')).map(row=>row.workDate),['2030-10-08']);
 }finally{await f.close();}
});

test('legacy proxy settings normalize at execution while the original settings and later action edits are preserved',async()=>{
 const f=await fixture();try{
  const {db}=f;
  const company=await db.organization.create({data:{name:'Legacy leave company',type:'SERVICE'}});
  const legacy={revision:7,drafterRoles:['WORKER'],proxyRoles:['ADMIN'],approverIds:[]};
  await db.systemSetting.create({data:{key:'WORK_TIME_POLICY:'+company.id,value:legacy}});
  await f.pg.exec(migration);
  for(const operation of ['CREATE','UPDATE','DELETE']){
   const policy=await workTimePolicy(db,company.id,operation);
   const [stored]=await db.$queryRawUnsafe("SELECT baro_leave_effective_policy($1::integer,$2::text) AS policy",company.id,operation);
   assert.deepEqual(stored.policy,policy);
   assert.deepEqual(policy.proxyRoles,['ADMIN','OPERATOR','ACCOUNTANT','WORKER']);
  }
  assert.deepEqual((await db.systemSetting.findUnique({where:{key:'WORK_TIME_POLICY:'+company.id}})).value,legacy);
 }finally{await f.close();}
});

test('Vietnam start day locks annual, half-day, sick and legacy leave but not work or business trips',()=>{
 const {startedLeave,leaveToday}=require('../backend/dist/services/workTimeRequests');
 const before=leaveToday(new Date('2026-12-24T16:59:59Z')),today=leaveToday(new Date('2026-12-24T17:00:00Z'));
 for(const kind of ['ANNUAL','ANNUAL_AM','ANNUAL_PM','SICK','PAID','UNPAID']){
  const row={kind,startDate:'2026-12-25'};
  assert.equal(startedLeave(row,before),false);
  assert.equal(startedLeave(row,today),true);
  assert.equal(startedLeave(row,'2026-12-26'),true);
 }
 for(const kind of ['BUSINESS_TRIP','OVERTIME','SPECIAL'])assert.equal(startedLeave({kind,startDate:today},today),false);
});

test('started leave requires the current company admin even with empty lines, proxy or a replacement date',async()=>{
 const f=await fixture();try{
  const {db,org,p,worker,request,settings}=f;
  const original=await submit(db,org,worker.id,request({kind:'ANNUAL_AM',startDate:'2025-10-06',endDate:'2025-10-06'}));
  assert.equal(original.canEdit,false);assert.equal(original.canCancel,false);assert.equal(original.canWithdraw,false);
  await assert.rejects(decide(db,org,worker.id,original.id,{revision:0,decision:'WITHDRAWN'}),/WORK_TIME_LEAVE_ADMIN_ONLY/);
  await assert.rejects(db.$transaction(async tx=>{
   await tx.$queryRawUnsafe("SELECT set_config('baro.work_time_actor',$1,true)",String(worker.id));
   await tx.workTimeRequest.update({where:{id:original.id},data:{status:'WITHDRAWN',revision:{increment:1},decidedAt:new Date()}});
  }),/WORK_TIME_LEAVE_ADMIN_ONLY/);
  const future=await submit(db,org,worker.id,request());
  assert.equal(future.canEdit,true);assert.equal(future.canCancel,true);
  const edit=request({operation:'UPDATE',sourceRequestId:original.id,sourceRevision:original.revision,startDate:'2030-10-08',endDate:'2030-10-08'});
  await assert.rejects(submit(db,org,worker.id,edit),/WORK_TIME_LEAVE_ADMIN_ONLY/);
  await assert.rejects(submit(db,org,worker.id,{...edit,sourceRequestId:future.id,startDate:'2025-10-07',endDate:'2025-10-07'}),/WORK_TIME_LEAVE_ADMIN_ONLY/);
  const admin=await readWorkTimeRequest(db,org,p.admin.id,original.id,true);
  assert.equal(admin.canEdit,true);assert.equal(admin.canCancel,true);
  await saveApprovalActionBatch(db,org,p.admin.id,['UPDATE','DELETE'].map(operation=>({menu:'WORK_TIME',operation,settings:{...settings,revision:1,approverIds:[]}})));
  const remove=request({operation:'DELETE',sourceRequestId:original.id,sourceRevision:original.revision,policyRevision:2});
  await assert.rejects(submit(db,org,worker.id,remove),/WORK_TIME_LEAVE_ADMIN_ONLY/);
  await assert.rejects(submit(db,org,p.senior.id,remove),/WORK_TIME_LEAVE_ADMIN_ONLY/);
  await assert.rejects(submit(db,org,worker.id,request({operation:undefined,cancelsRequestId:original.id,policyRevision:2})),/WORK_TIME_LEAVE_ADMIN_ONLY/);
  const changed=await submit(db,org,p.admin.id,{...edit,policyRevision:2,startDate:'2025-10-07',endDate:'2025-10-07'});
  assert.equal(changed.status,'APPROVED');
  const removal={...remove,sourceRequestId:changed.id,sourceRevision:changed.revision};
  const receipt=await submit(db,org,p.admin.id,removal);
  assert.equal(receipt.status,'APPROVED');
  assert.equal((await submit(db,org,p.admin.id,removal)).id,receipt.id);
  assert.equal((await readWorkTimeRequest(db,org,worker.id,changed.id)).status,'CANCELLED');
 }finally{await f.close();}
});
