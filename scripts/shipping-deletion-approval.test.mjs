import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {saveFreight,listFreight,freightDetail}=require('../backend/dist/services/freightOperations');
const {deleteUnusedShippingRequest,listShippingRequests,readShippingRequest,saveShippingCharge}=require('../backend/dist/services/shippingRequests');
const {requestChangeApproval,previewChangeApproval,decideChangeApproval}=require('../backend/dist/services/changeApprovals');
const {saveApprovalActionBatch,approvalActionSettings}=require('../backend/dist/services/approvalActions');
const {saveJobBill,jobDetail}=require('../backend/dist/services/freightJobs');
const {changeJobMasterLink,searchJobMasters}=require('../backend/dist/services/freightMasterLinks');
const {createJobDocument,saveJobProgress}=require('../backend/dist/services/freightJobWorkflow');
const {shippingDeletionSource}=require('../backend/dist/services/shippingDeletionApproval');

test('shared final-drafter and empty-line authority apply to shipping without an added administrator',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,admin=s.people.admin.id;
  const configure=async stages=>{const current=(await approvalActionSettings(db,org,'SHIPPING','DELETE')).value;await saveApprovalActionBatch(db,org,admin,[{menu:'SHIPPING',operation:'DELETE',settings:{revision:current.revision,drafterRoles:['ADMIN','ACCOUNTANT','OPERATOR'],drafterScope:{role:'ALL',gradeId:null},stages}}]);};
  const make=()=>saveFreight(db,org,admin,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'ROAD',data:{incoterms:'EXW'}});
  const input=job=>({clientKey:randomUUID(),menu:'SHIPPING',operation:'DELETE',sourceKind:'shipping',sourceId:job.id,version:job.version,reason:'Duplicate'});
  for(const stages of [[],[{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}],[{role:'ACCOUNTANT',gradeId:s.people.senior.gradeId,gradeMatch:'MINIMUM'},{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]]){
   await configure(stages);const job=await make(),body=input(job);
   const preview=await previewChangeApproval(db,org,admin,body);
   assert.equal(preview.preview.complete,true);
   assert.equal(preview.policy.autoApproved,stages.length>0);
   assert.equal(Boolean(preview.policy.noApprovalRequired),stages.length===0);
   const result=await requestChangeApproval(db,org,admin,body);
   assert.equal(result.status,'APPROVED');assert.equal(result.result.deleted,true);
   assert.equal((await requestChangeApproval(db,org,admin,body)).id,result.id);
   const decisions=await db.changeApprovalDecision.findMany({where:{requestId:result.id}});
   assert.equal(decisions.length,stages.length?1:0);
   if(stages.length)assert.equal(decisions[0].employeeId,admin);
  }
  await configure([{role:'ACCOUNTANT',gradeId:s.people.senior.gradeId,gradeMatch:'MINIMUM'}]);
  const job=await make(),body=input(job),pending=await requestChangeApproval(db,org,s.people.junior.id,{...body,selection:{step1EmployeeId:s.people.senior.id}});
  assert.equal(pending.status,'PENDING');assert.equal(pending.policy.resolvedStages.length,1);
  assert.equal((await decideChangeApproval(db,org,s.people.senior.id,pending.id,{decision:'APPROVED'})).status,'APPROVED');
  // Direct DB insertion cannot turn a junior drafter into a final approver.
  const forgedJob=await make(),forged=await previewChangeApproval(db,org,s.people.junior.id,input(forgedJob));
  const policy={...forged.policy,autoApproved:true,exemptionReason:'FINAL_DRAFTER',finalDrafterStage:forged.policy.config.stages.at(-1),resolvedStages:[{employeeId:s.people.junior.id,role:'ACCOUNTANT',gradeId:s.people.junior.gradeId}]};
  await assert.rejects(db.changeApprovalRequest.create({data:{orgId:org,clientKey:randomUUID(),requestHash:'forged',menu:'SHIPPING',operation:'DELETE',sourceKind:'shipping',sourceId:forgedJob.id,sourceVersion:forgedJob.version,revision:forged.source.revision,requestedByEmployeeId:s.people.junior.id,reason:'Forged authority',beforeSnapshot:forged.source.snapshot,payload:{},policy}}),/CHANGE_INVALID_REQUEST|SHIPPING_APPROVAL_REQUIRED/);
 }finally{await f.close();}
});

test('deletion follows configured stages, retains operational originals, and hides active access',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,drafter=s.people.junior.id;
  const inputs=new Map();
  const make=async()=>{const body={clientKey:randomUUID(),customerId:s.vendor.id,mode:'ROAD',data:{incoterms:'EXW',origin:'Factory',destination:'Buyer',shipperId:s.vendor.id,shipper:'Sender',consignee:'Receiver'}};const row=await saveFreight(db,org,drafter,'jobs',body);inputs.set(row.id,body);return row;};
  const input=job=>({clientKey:randomUUID(),menu:'SHIPPING',operation:'DELETE',sourceKind:'shipping',sourceId:job.id,version:job.version,reason:'Duplicate transport'});
  const configure=async stages=>{const settings=(await approvalActionSettings(db,org,'SHIPPING','DELETE')).value;return saveApprovalActionBatch(db,org,s.people.admin.id,[{menu:'SHIPPING',operation:'DELETE',settings:{revision:settings.revision,drafterRoles:['ADMIN','ACCOUNTANT','OPERATOR'],drafterScope:{role:'ALL',gradeId:null},stages}}]);};
  let job=await make();
  await assert.rejects(deleteUnusedShippingRequest(db,org,drafter,job.id,{version:job.version}),/SHIPPING_APPROVAL_REQUIRED/);
  await assert.rejects(db.$executeRawUnsafe('DELETE FROM "FreightJob" WHERE id=$1',job.id),/SHIPPING_APPROVAL_REQUIRED|SHIPPING_DELETE_BLOCKED/);
  await configure([]);
  let preview=await previewChangeApproval(db,org,drafter,input(job));
  assert.equal(preview.preview.complete,true,'a saved empty line uses the shared no-approval condition');
  assert.equal(preview.preview.stages.length,0);
  assert.equal(preview.preview.policy.noApprovalRequired,true);
  await configure([{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]);
  const final=s.people.admin;
  preview=await previewChangeApproval(db,org,drafter,input(job));assert.equal(preview.preview.complete,true);
  const bill=await saveJobBill(db,org,drafter,job.id,{id:randomUUID(),kind:'MASTER',number:'MASTER-PRESERVED',data:{}});
  const doc=await createJobDocument(db,org,drafter,job.id,{clientKey:randomUUID(),version:job.version,kind:'AN'});
  job=await saveJobProgress(db,org,drafter,job.id,{version:job.version,requestId:randomUUID(),status:'BOOKED',tasks:[]});
  // Contact snapshot rollout stopped creating references, but deliberately
  // retained older automatic rows. These must not keep old shipments undeletable.
  await db.$executeRawUnsafe('INSERT INTO "FreightJobPartyReference"("jobId","orgId",role,"entityId") VALUES($1,$2,$3,$4)',job.id,org,'shipper',s.vendor.id);
  // Automatic party references, BL, documents and progress no longer block.
  await shippingDeletionSource(db,org,job.id);
  const original=(await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1',job.id))[0];
  const bills=await db.$queryRawUnsafe('SELECT * FROM "FreightBill" WHERE "jobId"=$1',job.id);
  const events=await db.$queryRawUnsafe('SELECT * FROM "ShippingRequestEvent" WHERE "jobId"=$1 ORDER BY version',job.id);
  const documents=await db.$queryRawUnsafe('SELECT * FROM "FreightDocument" WHERE "jobId"=$1',job.id);
  const audit=await db.$queryRawUnsafe('SELECT * FROM "FreightAudit" WHERE "sourceId"=$1 ORDER BY id',job.id);
  const references=await db.$queryRawUnsafe('SELECT * FROM "FreightJobPartyReference" WHERE "jobId"=$1 ORDER BY role',job.id);
  assert.ok(references.length,'reproduce retained automatic party references blocking a saved shipment');
  const payload=input(job),pending=await requestChangeApproval(db,org,drafter,payload);
  assert.equal(pending.status,'PENDING');assert.equal(pending.policy.resolvedStages.at(-1).employeeId,final.id);
  assert.equal((await listShippingRequests(db,org,drafter)).some(row=>row.id===job.id),true);
  await assert.rejects(decideChangeApproval(db,org,drafter,pending.id,{decision:'APPROVED'}),/CHANGE_APPROVER_REQUIRED/);
  const approved=await decideChangeApproval(db,org,final.id,pending.id,{decision:'APPROVED'});
  assert.equal(approved.status,'APPROVED');assert.equal(approved.result.deleted,true);
  assert.deepEqual((await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1',job.id))[0],original);
  assert.deepEqual(await db.$queryRawUnsafe('SELECT * FROM "FreightBill" WHERE "jobId"=$1',job.id),bills);
  assert.deepEqual(await db.$queryRawUnsafe('SELECT * FROM "ShippingRequestEvent" WHERE "jobId"=$1 ORDER BY version',job.id),events);
  assert.deepEqual(await db.$queryRawUnsafe('SELECT * FROM "FreightDocument" WHERE "jobId"=$1',job.id),documents);
  assert.deepEqual(await db.$queryRawUnsafe('SELECT * FROM "FreightAudit" WHERE "sourceId"=$1 ORDER BY id',job.id),audit);
  assert.deepEqual(await db.$queryRawUnsafe('SELECT * FROM "FreightJobPartyReference" WHERE "jobId"=$1 ORDER BY role',job.id),references);
  assert.equal((await listShippingRequests(db,org,drafter)).some(row=>row.id===job.id),false);
  assert.equal((await listFreight(db,org,drafter,'jobs')).rows.some(row=>row.id===job.id),false);
  await assert.rejects(readShippingRequest(db,org,drafter,job.id),/SHIPPING_NOT_FOUND/);
  await assert.rejects(freightDetail(db,org,drafter,'jobs',job.id),/FREIGHT_NOT_FOUND/);
  await assert.rejects(db.$executeRawUnsafe('UPDATE "FreightJob" SET version=version+1 WHERE id=$1',job.id),/SHIPPING_DELETED/);
  await assert.rejects(db.$executeRawUnsafe('UPDATE "FreightBill" SET version=version+1 WHERE "jobId"=$1',job.id),/SHIPPING_DELETED/);
  await assert.rejects(db.$executeRawUnsafe('DELETE FROM "ShippingJobDeletion" WHERE "jobId"=$1',job.id),/SHIPPING_DELETION_IMMUTABLE/);
  await assert.rejects(saveFreight(db,org,drafter,'jobs',inputs.get(job.id)),/SHIPPING_DELETED/,'a creation retry cannot resurrect the archived clientKey');
  await assert.rejects(saveShippingCharge(db,org,drafter,job.id,{id:randomUUID(),direction:'SALES',description:'Late DN',currencyCode:'USD',amount:'1'}),/SHIPPING_NOT_FOUND/);
  assert.equal((await requestChangeApproval(db,org,drafter,payload)).id,pending.id);
  assert.equal((await decideChangeApproval(db,org,final.id,pending.id,{decision:'APPROVED'})).id,pending.id);
  const chainJob=await make();await configure([{role:'ACCOUNTANT',gradeId:s.people.senior.gradeId,gradeMatch:'MINIMUM'},{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]);
  const chain=await requestChangeApproval(db,org,drafter,{...input(chainJob),selection:{step1EmployeeId:s.people.senior.id,step2EmployeeId:final.id}});
  assert.equal(chain.policy.resolvedStages.length,2);
  assert.equal((await decideChangeApproval(db,org,s.people.senior.id,chain.id,{decision:'APPROVED'})).status,'PENDING');
  assert.equal((await decideChangeApproval(db,org,final.id,chain.id,{decision:'APPROVED'})).status,'APPROVED');
  const staleJob=await make(),stale=await requestChangeApproval(db,org,drafter,{...input(staleJob),selection:{step1EmployeeId:s.people.senior.id,step2EmployeeId:final.id}});
  await db.$executeRawUnsafe('UPDATE "FreightJob" SET version=version+1 WHERE id=$1',staleJob.id);
  await assert.rejects(decideChangeApproval(db,org,s.people.senior.id,stale.id,{decision:'APPROVED'}),/CHANGE_SOURCE_CHANGED/);
  await decideChangeApproval(db,org,s.people.senior.id,stale.id,{decision:'REJECTED',reason:'Source changed'});
  await assert.rejects(requestChangeApproval(db,s.other.id,drafter,input(staleJob)),/ACTIVE_EMPLOYEE_REQUIRED|SHIPPING_NOT_FOUND/);
  await configure([{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]);
  const sharedOwner=await make(),sharedUser=await make();
  const shared=await saveJobBill(db,org,drafter,sharedOwner.id,{id:randomUUID(),kind:'MASTER',number:'SHARED-MASTER',data:{vessel:'Original vessel'}});
  const link=await changeJobMasterLink(db,org,drafter,sharedUser.id,shared.id,{version:sharedUser.version,requestId:randomUUID()});
  const removeShared=await requestChangeApproval(db,org,drafter,{...input(sharedOwner),selection:{step1EmployeeId:final.id}});
  await decideChangeApproval(db,org,final.id,removeShared.id,{decision:'APPROVED'});
  assert.ok((await jobDetail(db,org,drafter,sharedUser.id)).bills.some(row=>row.id===shared.id));
  assert.ok((await searchJobMasters(db,org,drafter,sharedUser.id,'SHARED')).rows.some(row=>row.id===shared.id));
  const edited=await saveJobBill(db,org,drafter,sharedUser.id,{version:shared.version,number:shared.number,data:{...shared.data,vessel:'Updated vessel'}},shared.id);
  assert.equal(edited.data.vessel,'Updated vessel');
  const [archive]=await db.$queryRawUnsafe('SELECT "billSnapshots" FROM "ShippingJobDeletion" WHERE "jobId"=$1',sharedOwner.id);
  assert.equal(archive.billSnapshots.find(row=>row.id===shared.id).data.vessel,'Original vessel');
  await changeJobMasterLink(db,org,drafter,sharedUser.id,shared.id,{version:link.version,requestId:randomUUID()},true);
  const sql=readFileSync('backend/prisma/migrations/20261214050000_shared_approval_authority/migration.sql','utf8');await f.pg.exec(sql);await f.pg.exec(sql);
 }finally{await f.close();}
});

test('saved DN and CN block submission and are rechecked at final approval without disclosing internal counts to customers',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.senior.id,admin=s.people.admin.id;
  const settings=(await approvalActionSettings(db,org,'SHIPPING','DELETE')).value;
  await saveApprovalActionBatch(db,org,admin,[{menu:'SHIPPING',operation:'DELETE',settings:{revision:settings.revision,drafterRoles:['ADMIN','ACCOUNTANT'],stages:[{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]}}]);
  for(const direction of ['SALES','PURCHASE']){
   const job=await saveFreight(db,org,admin,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'ROAD',data:{origin:'Factory',destination:'Buyer'}});
   const body={clientKey:randomUUID(),menu:'SHIPPING',operation:'DELETE',sourceKind:'shipping',sourceId:job.id,version:job.version,reason:'Duplicate'};
   const request=await requestChangeApproval(db,org,actor,body);
   // Use actual saved charge records, including zero/unissued drafts. The FK and
   // job locks are the same ones used by ordinary DN/CN creation.
   await db.$executeRawUnsafe('INSERT INTO "ShippingChargeDraft"(id,"orgId","jobId",direction,description,"currencyCode",amount,"createdByEmployeeId","updatedByEmployeeId") VALUES($1,$2,$3,$4,$6,$7,0,$5,$5)',randomUUID(),org,job.id,direction,admin,'Draft','USD');
   await assert.rejects(shippingDeletionSource(db,org,job.id),error=>{assert.equal(error.message,'SHIPPING_DELETE_BLOCKED');assert.ok(error.shippingDeletionIssue.reasons.some(r=>r.kind===(direction==='SALES'?'DN':'CN')&&r.count===1));return true;});
   const {assertShippingDeletable}=require('../backend/dist/services/shippingDeletionReasons');
   await assert.rejects(assertShippingDeletable(db,job,s.other.id),error=>{assert.deepEqual(error.shippingDeletionIssue.reasons,[{kind:'FINANCIAL_DOCUMENTS'}]);return true;});
   await assert.rejects(decideChangeApproval(db,org,admin,request.id,{decision:'APPROVED'}),/SHIPPING_DELETE_BLOCKED/);
   assert.equal((await db.changeApprovalRequest.findUnique({where:{id:request.id}})).status,'PENDING');
   assert.equal((await db.$queryRawUnsafe('SELECT * FROM "ShippingJobDeletion" WHERE "jobId"=$1',job.id)).length,0);
   await assert.rejects(requestChangeApproval(db,org,actor,{...body,clientKey:randomUUID()}),/SHIPPING_DELETE_BLOCKED/);
  }
 }finally{await f.close();}
});
