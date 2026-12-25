import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {saveWorkTimePolicy:policy,submitWorkTimeRequest:submitAt,decideWorkTimeRequest:decide,readWorkTimeRequest:read,approvedWorkTime,workTimeAnnualBalance,registerWorkTimeRoutes}=require('../backend/dist/services/workTimeRequests');
const submit=(db,o,a,input)=>submitAt(db,o,a,input,new Date('2026-01-01T00:00:00Z'));
const {resolveSalaryAttendanceParameters:attendance}=require('../backend/dist/employees/salaryAttendanceParameters');
const {loadPayrollLeaves,grantEmployeeLeave}=require('../backend/dist/employees/employeeLeave');
const {saveApprovalActionBatch}=require('../backend/dist/services/approvalActions');

test('personal, management and inbox leave views enforce separate server scopes and preserve approval permissions',async()=>{
 const f=await fixture();try{
  const {db,org,p,worker,request}=f;
  const mine=await submit(db,org,worker.id,request());
  const colleague=await submit(db,org,worker.id,request({employeeId:p.junior.id}));
  let actorId=worker.id;
  const handlers={},app=Object.fromEntries(['get','put','post'].map(method=>[method,(path,handler)=>{handlers[method+path]=handler;}]));
  registerWorkTimeRoutes(app,db,{requireOrgRole:async()=>({organization:{id:org}}),actorId:()=>actorId});
  const call=async(method,path,{query={},params={},body={}}={})=>{let result;await handlers[method+'/work-time'+path]({method:method.toUpperCase(),query,params,body},{json:value=>{result=value;}});return result;};
  const period={start:'2026-10-01',end:'2026-10-31'};
  const catalog=await call('get','/catalog',{query:{view:'personal'}});
  assert.deepEqual(catalog.employees.map(row=>row.id),[worker.id]);assert.equal(catalog.canProxy,false);
  assert.deepEqual((await call('get','/requests',{query:{...period,view:'personal'}})).rows.map(row=>row.id),[mine.id]);
  await assert.rejects(call('get','/requests/:id',{query:{view:'personal'},params:{id:colleague.id}}),/WORK_TIME_NOT_FOUND/);
  await assert.rejects(call('get','/balance',{query:{view:'personal',employeeId:p.junior.id,year:2026}}),/WORK_TIME_ACCESS_DENIED/);
  await assert.rejects(call('post','/requests',{query:{view:'personal'},body:request({employeeId:p.junior.id})}),/WORK_TIME_ACCESS_DENIED/);
  for(const method of ['get','post'])await assert.rejects(call(method,method==='get'?'/catalog':'/leave-grants',{query:{view:'management'}}),/WORK_TIME_ACCESS_DENIED/);
  actorId=p.admin.id;
  assert.equal((await call('get','/requests',{query:{...period,view:'personal'}})).rows.length,0,'administrator personal view is still own leave only');
  actorId=p.junior.id;
  const rows=(await call('get','/requests',{query:{...period,view:'management'}})).rows;
  assert.equal(rows.length,2,'accountant management view includes company requests');
  const detail=await call('get','/requests/:id',{query:{view:'management'},params:{id:mine.id}});
  assert.equal(detail.canDecide,false,'management access does not grant approval authority');
  await assert.rejects(call('post','/requests/:id/decision',{query:{view:'management'},params:{id:mine.id},body:{decision:'APPROVED',revision:0,approvedMinutes:120}}),/WORK_TIME_ACCESS_DENIED|WORK_TIME_NOT_FOUND/);
  const original=await call('get','/leave-balance',{query:{view:'management',employeeId:worker.id,year:2026}});
  const body={employeeId:worker.id,year:2026,days:1,reason:'Reviewed entitlement adjustment',expectedGranted:original.granted,clientKey:randomUUID()};
  const saved=await call('post','/leave-grants',{query:{view:'management'},body});
  assert.equal(saved.granted,original.granted+1);
  assert.equal((await call('post','/leave-grants',{query:{view:'management'},body})).granted,saved.granted,'same receipt cannot grant twice');
  assert.equal((await call('get','/requests',{query:{...period,view:'inbox'}})).rows.length,0);
  actorId=p.senior.id;
  const outside={view:'inbox',status:'PENDING',start:'2031-01-01',end:'2031-01-31'};
  assert.equal((await call('get','/requests',{query:outside})).rows.length,0);
  assert.equal((await call('get','/requests',{query:{...outside,allPending:'1'}})).rows.length,2);
  assert.deepEqual(await call('get','/pending-count',{query:{view:'inbox'}}),{total:2});
  await assert.rejects(call('get','/pending-count',{query:{view:'personal'}}),/WORK_TIME_ACCESS_DENIED/);
  assert.equal((await call('get','/requests',{query:{...period,view:'inbox'}})).rows.length,2);
  assert.equal((await call('get','/requests/:id',{query:{view:'inbox'},params:{id:mine.id}})).canCancel,false);
 }finally{await f.close();}
});

test('leave API allows annual, half days and evidenced sick leave while preserving historical cancellation',async()=>{
 const f=await fixture();try{
  const handlers={};const app=Object.fromEntries(['get','put','post'].map(method=>[method,(path,handler)=>{handlers[method+path]=handler;}]));
  registerWorkTimeRoutes(app,f.db,{requireOrgRole:async()=>({organization:{id:f.org}}),actorId:()=>f.worker.id});
  const post=async body=>{body={...body,startDate:body.startDate.replace('2026-10-05','2030-10-07').replace('2026-10-06','2030-10-08').replace('2026-10-07','2030-10-09'),endDate:body.endDate.replace('2026-10-05','2030-10-07').replace('2026-10-06','2030-10-08').replace('2026-10-07','2030-10-09')};let result;await handlers['post/work-time/requests']({body},{json:value=>{result=value;}});return result;};
  for(const kind of ['OVERTIME','SPECIAL','PAID','UNPAID','BUSINESS_TRIP'])await assert.rejects(post(f.request({kind})),/WORK_TIME_INVALID_INPUT/);
  const annual=await post(f.request({kind:'ANNUAL',startDate:'2026-10-05',endDate:'2026-10-06'}));assert.equal(annual.days.length,2);
  for(const kind of ['ANNUAL_AM','ANNUAL_PM']){
   const half=await post(f.request({kind,startDate:'2026-10-07',endDate:'2026-10-07'}));assert.equal(half.days[0].portion,0.5);
  }
  const old=await submit(f.db,f.org,f.worker.id,f.request({startDate:'2026-10-08',endDate:'2026-10-08'}));
  await decide(f.db,f.org,f.p.senior.id,old.id,{revision:0,decision:'APPROVED',approvedMinutes:120});
  await decide(f.db,f.org,f.p.lead.id,old.id,{revision:1,decision:'APPROVED',approvedMinutes:120});
  const cancellation=await post(f.request({cancelsRequestId:old.id}));assert.equal(cancellation.cancelsRequestId,old.id);
 }finally{await f.close();}
});

test('every active company role can proxy leave independently of self-drafter grade, and requests still await separate approval',async()=>{
 const f=await fixture();try{
  const {db,org,p,worker}=f;
  await policy(db,org,p.admin.id,{revision:1,drafterRoles:['ADMIN'],drafterScope:{role:'ADMIN',gradeId:p.admin.gradeId,gradeMatch:'MINIMUM'},proxyRoles:['ADMIN'],approverIds:[p.senior.id,p.lead.id]});
  let first;
  for(const [index,role] of ['WORKER','OPERATOR','ACCOUNTANT','ADMIN'].entries()){
   const proxy=await db.employee.create({data:{orgId:org,name:'Proxy '+role,employeeNo:'PROXY-'+role,orgRole:role,status:'ACTIVE',gradeId:p.junior.gradeId,payType:'GENERAL',joinedAt:new Date('2020-01-01')}});
   const handlers={};registerWorkTimeRoutes(Object.fromEntries(['get','put','post'].map(method=>[method,(path,handler)=>{handlers[method+path]=handler;}])),db,{requireOrgRole:async()=>({organization:{id:org}}),actorId:()=>proxy.id});
   let catalog;await handlers['get/work-time/catalog']({},{json(value){catalog=value;}});assert.equal(catalog.canProxy,true);assert.equal(catalog.canDraft,false);
   assert.deepEqual(catalog.policy.proxyRoles,['ADMIN','OPERATOR','ACCOUNTANT','WORKER']);assert.ok(catalog.employees.some(row=>row.id===worker.id));
   const input=f.request({policyRevision:2,employeeId:worker.id,kind:'ANNUAL_AM',startDate:'2030-01-'+String(7+index).padStart(2,'0'),endDate:'2030-01-'+String(7+index).padStart(2,'0')});
   const row=await submit(db,org,proxy.id,input);assert.equal(row.status,'PENDING');assert.equal(row.drafterId,proxy.id);assert.equal(row.employeeId,worker.id);assert.deepEqual(row.steps.map(step=>step.employeeId),[p.senior.id,p.lead.id]);assert.deepEqual(row.decisions,[]);
   assert.equal((await submit(db,org,proxy.id,input)).id,row.id);await assert.rejects(decide(db,org,proxy.id,row.id,{revision:0,decision:'APPROVED'}),/WORK_TIME_APPROVAL_ORDER|WORK_TIME_ACCESS_DENIED/);
   if(index===0)first=row;
  }
  assert.equal((await approvedWorkTime(db,org,'2030-01')).length,0);
  await decide(db,org,p.senior.id,first.id,{revision:0,decision:'APPROVED'});assert.equal((await read(db,org,p.lead.id,first.id)).status,'PENDING');
  await decide(db,org,p.lead.id,first.id,{revision:1,decision:'APPROVED'});assert.equal((await read(db,org,worker.id,first.id)).status,'APPROVED');
  const sql=readFileSync('backend/prisma/migrations/20261206020000_leave_approval_required/migration.sql','utf8');await f.pg.exec(sql);await f.pg.exec(sql);
  assert.equal((await read(db,org,worker.id,first.id)).status,'APPROVED');
 }finally{await f.close();}
});

test('late annual warnings, proxy, admin shortage approval and retrospective medical certificates',async()=>{
 const f=await fixture();try{
  const {db,org,p,worker,request}=f,now=new Date('2026-11-03T02:00:00Z');
  const annual=request({kind:'ANNUAL',startDate:'2026-11-03',endDate:'2026-11-03'});
  assert.equal((await submitAt(db,org,worker.id,annual,now)).policy.lateApplication,true);
  assert.equal((await submitAt(db,org,p.admin.id,{...annual,clientKey:randomUUID(),startDate:'2026-11-02',endDate:'2026-11-02'},now)).policy.lateApplication,true);
  const future=await submitAt(db,org,p.admin.id,{...annual,clientKey:randomUUID(),startDate:'2026-11-04',endDate:'2026-11-04'},now);
  assert.equal(future.drafterId,p.admin.id);assert.equal(future.employeeId,worker.id);
  assert.equal((await submitAt(db,org,p.admin.id,{...annual,clientKey:future.clientKey,startDate:'2026-11-04',endDate:'2026-11-04'},new Date('2026-11-05'))).id,future.id,'uncertain retries remain valid after the deadline');
  const file=await db.evidenceAttachment.create({data:{id:randomUUID(),orgId:org,createdByEmployeeId:worker.id,purpose:'SICK_LEAVE',status:'READY',readyAt:now,originalFileName:'hospital.pdf',contentType:'application/pdf',byteSize:1,sha256:'a'.repeat(64),storageRoot:'https://nas.invalid/company',storageKey:randomUUID()}});
  const sick=request({kind:'SICK',startDate:'2026-10-05',endDate:'2026-10-06',attachmentIds:[file.id],medicalCertificate:{patientName:worker.name,hospital:'Hospital',issuedDate:'2026-11-02',confirmed:true}});
  await assert.rejects(submitAt(db,org,worker.id,{...sick,clientKey:randomUUID(),attachmentIds:[]},now),/WORK_TIME_CERTIFICATE_REQUIRED/);
  await assert.rejects(submitAt(db,org,worker.id,{...sick,clientKey:randomUUID(),medicalCertificate:{...sick.medicalCertificate,patientName:'Other Person'}},now),/WORK_TIME_CERTIFICATE_REQUIRED/);
  await assert.rejects(submitAt(db,org,p.admin.id,{...sick,clientKey:randomUUID()},now),/WORK_TIME_CERTIFICATE_REQUIRED/);
  let row=await submitAt(db,org,worker.id,sick,now);assert.equal(row.kind,'SICK');assert.equal(row.files.length,1);assert.equal(row.days.length,2);
  assert.equal((await require('../backend/dist/services/employeeFeedbackAutomation').absenceFeedbackEvidence(db,org,worker.id,'2026-10-05','Asia/Ho_Chi_Minh',now)).state,'HOLD');
  await decide(db,org,p.senior.id,row.id,{revision:0,decision:'APPROVED'});
  await assert.rejects(decide(db,org,p.lead.id,row.id,{revision:1,decision:'APPROVED'}),/WORK_TIME_CERTIFICATE_REVIEW_REQUIRED/);
  row=await decide(db,org,p.lead.id,row.id,{revision:1,decision:'APPROVED',certificateReviewed:true});assert.equal(row.status,'APPROVED');
  assert.equal(await workTimeAnnualBalance(db,org,worker.id,'2026'),12);
  assert.equal((await require('../backend/dist/services/employeeFeedbackAutomation').absenceFeedbackEvidence(db,org,worker.id,'2026-10-05','Asia/Ho_Chi_Minh',now)).state,'EXCLUDED');
  assert.equal((await loadPayrollLeaves(db,org,'2026-10')).length,0,'sick leave does not invent a paid leave policy');
  await assert.rejects(db.evidenceAttachmentLink.deleteMany({where:{workTimeRequestId:row.id}}),/EVIDENCE_LINK_IMMUTABLE/);
  await assert.rejects(read(db,org,p.junior.id,row.id),/WORK_TIME_NOT_FOUND/);
  const routes=new Map();let viewerId=p.junior.id;
  require('../backend/dist/services/evidenceAttachments').registerEvidenceAttachmentRoutes({get:(path,handler)=>routes.set(path,handler),post:()=>{}},db,{requireOrgRole:async()=>({organization:f.s.company}),actorId:()=>viewerId,canAccess:async()=>true});
  const content=routes.get('/evidence-attachments/:id/content'),response={setHeader(){},json(){}};
  await assert.rejects(content({params:{id:file.id}},response),/EVIDENCE_FILE_NOT_FOUND/,'unrelated accountants cannot open medical certificates');
  const oldConfig=process.env.EVIDENCE_NAS_COMPANIES_JSON;delete process.env.EVIDENCE_NAS_COMPANIES_JSON;
  try{for(const id of [worker.id,p.senior.id,p.lead.id,p.admin.id]){viewerId=id;await assert.rejects(content({params:{id:file.id}},response),/EVIDENCE_STORAGE_NOT_CONFIGURED/,'subject and authorized reviewers reach storage only after file authorization');}}
  finally{if(oldConfig===undefined)delete process.env.EVIDENCE_NAS_COMPANIES_JSON;else process.env.EVIDENCE_NAS_COMPANIES_JSON=oldConfig;}
  const sql=readFileSync('backend/prisma/migrations/20261129030000_leave_policy_medical/migration.sql','utf8');await f.pg.exec(sql);await f.pg.exec(sql);
  assert.equal((await read(db,org,worker.id,row.id)).files.length,1);
  await policy(db,org,p.admin.id,{revision:1,drafterRoles:['WORKER'],proxyRoles:['ADMIN'],approverIds:[p.admin.id]});
  await grantEmployeeLeave(db,org,worker.id,p.admin.id,{year:2026,days:1,reason:'Limited allowance',clientKey:randomUUID()});
  const excess=await submitAt(db,org,worker.id,request({policyRevision:2,kind:'ANNUAL',startDate:'2026-11-05',endDate:'2026-11-06'}),now);
  assert.equal(excess.status,'PENDING');assert.deepEqual(excess.steps.map(s=>s.employeeId),[p.admin.id]);assert.equal(excess.policy.shortageRequested,true);
  await decide(db,org,p.admin.id,excess.id,{revision:0,decision:'APPROVED'});
  assert.equal(await workTimeAnnualBalance(db,org,worker.id,'2026'),-1);
  await db.$executeRawUnsafe('INSERT INTO "EmployeeLeaveDay"(id,"orgId","employeeId","leaveDate",kind,reason,"clientKey","requestHash","createdByEmployeeId") VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',randomUUID(),org,worker.id,'2026-09-01','ANNUAL','Preserved legacy leave',randomUUID(),'legacy-hash',p.admin.id);
  await require('../backend/dist/employees/employeeLeave').assertCompanyLeaveBalances(db,org);
  const corrected=await grantEmployeeLeave(db,org,worker.id,p.admin.id,{year:2026,days:1,expectedGranted:1,reason:'Partial correction of approved excess',clientKey:randomUUID()});
  assert.equal(corrected.remaining,-1,'an administrator can replenish part of an approved deficit');
  const {absenceFeedbackEvidence,runFeedbackAutomation,saveFeedbackAutomation}=require('../backend/dist/services/employeeFeedbackAutomation');
  const {saveEmployeeFeedback}=require('../backend/dist/services/employeeFeedback');
  const checkAt=new Date('2030-10-08T03:00:00Z'),zone='Asia/Ho_Chi_Minh';
  assert.equal((await absenceFeedbackEvidence(db,org,worker.id,'2030-10-07',zone,checkAt)).state,'HOLD','missing attendance is not proof of absence');
  const factory=await db.factory.create({data:{orgId:org,name:'Absence verification'}});
  const entry=await db.attendanceEntry.create({data:{orgId:org,factoryId:factory.id,workerId:worker.id,workDate:'2030-10-07',workedSeconds:0}});
  assert.equal((await absenceFeedbackEvidence(db,org,worker.id,'2030-10-07',zone,checkAt)).submittedAt,null);
  const menuPolicy=(await db.systemSetting.findUnique({where:{key:'ROLE_ACCESS_POLICY'}})).value;menuPolicy.__schemaVersion=21;menuPolicy.SERVICE.ADMIN.push('EMPLOYEE_FEEDBACK');menuPolicy.SERVICE.WORKER.push('FEEDBACK_INBOX');await db.systemSetting.update({where:{key:'ROLE_ACCESS_POLICY'},data:{value:menuPolicy}});
  await saveFeedbackAutomation(db,org,p.admin.id,{version:0,enabled:true},new Date('2030-10-06T00:00:00Z'));
  await saveEmployeeFeedback(db,org,p.admin.id,'rules',randomUUID(),{version:0,employeeId:worker.id,factoryId:null,definition:{name:'Unauthorized Absence',kind:'WARNING',task:'UNAUTHORIZED_ABSENCE',timeZone:zone,effectiveFrom:'2030-10-07',dueAfterDays:1,deadlineTime:'09:00',threshold:1,weekdays:[1,2,3,4,5],message:'Unauthorized absence: {workDate}',automaticDelivery:true}});
  const gates={canAccess:async()=>true,industryFeatures:async()=>['EMPLOYEE_FEEDBACK','FEEDBACK_INBOX','DASHBOARD','WORK_TIME']};
  await runFeedbackAutomation(db,gates,checkAt);await runFeedbackAutomation(db,gates,checkAt);
  const deliveries=await db.$queryRawUnsafe('SELECT * FROM "EmployeeFeedbackDelivery" WHERE "orgId"=$1',org);
  assert.equal(deliveries.length,1);assert.equal(deliveries[0].employeeId,worker.id);assert.deepEqual(deliveries[0].evidence.source.sourceIds,[String(entry.id)]);
  await db.attendanceEntry.update({where:{id:entry.id},data:{workedSeconds:null,clockIn:'08:00'}});
  assert.equal((await absenceFeedbackEvidence(db,org,worker.id,'2030-10-07',zone,checkAt)).state,'HOLD','incomplete punches are held');
  await db.attendanceEntry.update({where:{id:entry.id},data:{workedSeconds:3600,clockOut:'09:00'}});
  assert.ok((await absenceFeedbackEvidence(db,org,worker.id,'2030-10-07',zone,checkAt)).submittedAt);
 }finally{await f.close();}
});

test('central approval settings use the existing work-time policy and roll back mixed changes atomically',async()=>{
 const f=await fixture();try{
  const {db,p,org}=f,original=await db.systemSetting.findUnique({where:{key:`WORK_TIME_POLICY:${org}`}});
  const settings={...original.value,approverIds:[p.lead.id]},work={menu:'WORK_TIME',operation:'CREATE',settings};
  await assert.rejects(saveApprovalActionBatch(db,org,p.admin.id,[work,{menu:'BANK_LEDGER',operation:'CREATE',settings:{revision:999}}]),/APPROVAL_SETTINGS_CHANGED/);
  assert.deepEqual(await db.systemSetting.findUnique({where:{key:`WORK_TIME_POLICY:${org}`}}),original);
  assert.equal(await db.systemSetting.findUnique({where:{key:`WORK_TIME_POLICY:${org}:REV:2`}}),null,'history write rolls back with invalid financial policy');
  await assert.rejects(saveApprovalActionBatch(db,org,p.junior.id,[work]),/ACTIVE_EMPLOYEE_REQUIRED/);
  const existing=await submit(db,org,f.worker.id,f.request());
  const [saved]=await saveApprovalActionBatch(db,org,p.admin.id,[work]);assert.equal(saved.settings.revision,2);
  assert.deepEqual((await read(db,org,p.admin.id,existing.id)).policy.approverIds,original.value.approverIds,'existing request retains its original chain');
  const newer=await submit(db,org,f.worker.id,f.request({policyRevision:2,startDate:'2026-10-06',endDate:'2026-10-06'}));
  assert.deepEqual(newer.steps.map(step=>step.employeeId),[p.lead.id]);
 }finally{await f.close();}
});
test('a short normal workday preserves historical thresholds without using them as a payroll cutoff',()=>{
 const {validateEmployeePayTypePolicy,normalizeEmployeePayTypePolicy}=require('../backend/dist/employees/employeePayTypePolicy');
 const policy={payType:'GENERAL',workWeekdays:[1,2,3,4,5],standardClockIn:'08:00',standardClockOut:'11:00',breakMinutes:0,workdayMinimumMinutes:240};
 assert.equal(validateEmployeePayTypePolicy(policy),true);
 assert.equal(validateEmployeePayTypePolicy({...policy,breakMinutes:180}),false);
 const paid=attendance({month:'2026-10',payType:'GENERAL',policy:normalizeEmployeePayTypePolicy(policy),holidayDateKeys:[],attendanceEntries:[{workDate:'2026-10-05',workedSeconds:2*3600}]});
 assert.equal(paid.ACTUAL_WORKDAYS,1);
});
test('explicit saved empty approval lines apply new requests and cancellations without changing pending snapshots',async()=>{
 const f=await fixture();try{
  const {db,p,org,worker}=f;
  const pending=await submit(db,org,worker.id,f.request());
  await policy(db,org,p.admin.id,{revision:1,drafterRoles:['WORKER'],proxyRoles:['ADMIN'],approverIds:[]});
  await saveApprovalActionBatch(db,org,p.admin.id,[{menu:'WORK_TIME',operation:'DELETE',settings:{revision:1,drafterRoles:['WORKER'],proxyRoles:['ADMIN'],approverIds:[]}}]);
  const routes=new Map();registerWorkTimeRoutes(Object.fromEntries(['get','put','post'].map(method=>[method,(path,handler)=>routes.set(method+path,handler)])),db,{requireOrgRole:async()=>({organization:{id:org}}),actorId:()=>worker.id});
  let catalog;await routes.get('get/work-time/catalog')({},{json(value){catalog=value;}});assert.equal(catalog.approvalConfigured,true);assert.equal(catalog.approvalRequired,false);
  const input=f.request({policyRevision:2,startDate:'2026-10-06',endDate:'2026-10-06'});
  const approved=await submit(db,org,worker.id,input);
  assert.equal(approved.status,'APPROVED');assert.equal(approved.policy.noApprovalRequired,true);assert.equal(approved.approvedMinutes,120);assert.deepEqual(approved.steps,[]);assert.deepEqual(approved.decisions,[]);
  assert.equal((await submit(db,org,worker.id,input)).id,approved.id);
  assert.equal((await read(db,org,worker.id,pending.id)).status,'PENDING');
  assert.equal((await read(db,org,worker.id,pending.id)).steps.length,2);
  assert.equal((await approvedWorkTime(db,org,'2026-10')).length,1);
  const cancellation=await submit(db,org,worker.id,f.request({policyRevision:2,cancelsRequestId:approved.id}));assert.equal(cancellation.status,'APPROVED');assert.equal((await read(db,org,worker.id,approved.id)).status,'CANCELLED');
  await assert.rejects(db.$executeRawUnsafe('INSERT INTO "WorkTimeRequest" (id,"orgId","drafterId",status,policy) VALUES ($1,$2,$3,\'APPROVED\',\'{"approverIds":[],"noApprovalRequired":true}\'::jsonb)',randomUUID(),org,worker.id),/WORK_TIME_APPROVERS_REQUIRED|WORK_TIME_INVALID_INPUT/);
  assert.equal((await approvedWorkTime(db,org,'2026-10')).length,0);
  const now=new Date('2026-10-10T00:00:00Z');
  const file=await db.evidenceAttachment.create({data:{id:randomUUID(),orgId:org,createdByEmployeeId:worker.id,purpose:'SICK_LEAVE',status:'READY',readyAt:now,originalFileName:'hospital.pdf',contentType:'application/pdf',byteSize:1,sha256:'a'.repeat(64),storageRoot:'https://nas.invalid/company',storageKey:randomUUID()}});
  const sickInput=f.request({policyRevision:2,kind:'SICK',startDate:'2026-10-07',endDate:'2026-10-07',attachmentIds:[file.id],medicalCertificate:{patientName:worker.name,hospital:'Hospital',issuedDate:'2026-10-07',confirmed:true}});
  await assert.rejects(submitAt(db,org,worker.id,{...sickInput,attachmentIds:[]},now),/WORK_TIME_CERTIFICATE_REQUIRED/);
  const sick=await submitAt(db,org,worker.id,sickInput,now);assert.equal(sick.status,'APPROVED');assert.equal(sick.files.length,1);assert.deepEqual(sick.steps,[]);
  await grantEmployeeLeave(db,org,worker.id,p.admin.id,{year:2026,days:1,reason:'Limited allowance',clientKey:randomUUID()});
  const excess=await submit(db,org,worker.id,f.request({policyRevision:2,kind:'ANNUAL',startDate:'2026-11-05',endDate:'2026-11-06'}));assert.equal(excess.status,'APPROVED');assert.equal(excess.policy.shortageRequested,true);assert.deepEqual(excess.steps,[]);
  assert.equal(await workTimeAnnualBalance(db,org,worker.id,'2026'),-1);
  await db.$executeRawUnsafe('INSERT INTO "EmployeeLeaveDay"(id,"orgId","employeeId","leaveDate",kind,reason,"clientKey","requestHash","createdByEmployeeId") VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',randomUUID(),org,worker.id,'2026-09-01','ANNUAL','Preserved legacy leave',randomUUID(),'legacy-hash',p.admin.id);
  await require('../backend/dist/employees/employeeLeave').assertCompanyLeaveBalances(db,org);
 }finally{await f.close();}
});

async function fixture(){
 const f=await changeApprovalFixture({registration:true});const db=f.db,s=await seedChangeApproval(db),org=s.company.id,p=s.people;
 const worker=await db.employee.create({data:{orgId:org,name:'Worker',employeeNo:'W1',gradeId:p.junior.gradeId,orgRole:'WORKER',status:'ACTIVE',payType:'GENERAL',joinedAt:new Date('2020-01-01')}});
 const alien=p.admin;
 const otherOrg=s.other.id;
 await db.systemSetting.upsert({where:{key:'ROLE_ACCESS_POLICY'},create:{key:'ROLE_ACCESS_POLICY',value:{SERVICE:Object.fromEntries(['ADMIN','ACCOUNTANT','WORKER','OPERATOR'].map(r=>[r,['WORK_TIME','HOLIDAY','PAYROLL']]))}},update:{}});
 await policy(db,org,p.admin.id,{revision:0,drafterRoles:['ADMIN','ACCOUNTANT','WORKER','OPERATOR'],proxyRoles:['ADMIN','ACCOUNTANT','OPERATOR'],approverIds:[p.senior.id,p.lead.id]});
 await saveApprovalActionBatch(db,org,p.admin.id,['UPDATE','DELETE'].map(operation=>({menu:'WORK_TIME',operation,settings:{revision:0,drafterRoles:['ADMIN','ACCOUNTANT','WORKER','OPERATOR'],proxyRoles:['ADMIN','ACCOUNTANT','OPERATOR'],approverIds:[p.senior.id,p.lead.id]}})));
 const request=(overrides={})=>({policyRevision:1,employeeId:worker.id,kind:'OVERTIME',startDate:'2026-10-05',endDate:'2026-10-05',startTime:'17:00',endTime:'19:00',reason:'Actual approved work',clientKey:randomUUID(),...overrides});
 return {...f,db,s,p,org,worker,alien,otherOrg,request};
}

test('business trips use dates and approval, count attendance once and never consume annual leave',async()=>{
 const f=await fixture();try{
  const {db,p,org,worker,request}=f;
  const before=await workTimeAnnualBalance(db,org,worker.id,'2026');assert.equal(before,12);
  const input=request({kind:'BUSINESS_TRIP',startDate:'2026-10-05',endDate:'2026-10-06',startTime:null,endTime:null});
  let trip=await submit(db,org,worker.id,input);
  assert.equal(trip.requestedMinutes,null);assert.equal(trip.days.length,2);
  assert.equal((await approvedWorkTime(db,org,'2026-10')).length,0);
  await decide(db,org,p.senior.id,trip.id,{revision:0,decision:'APPROVED'});
  trip=await decide(db,org,p.lead.id,trip.id,{revision:1,decision:'APPROVED'});
  assert.equal(trip.status,'APPROVED');assert.equal(await workTimeAnnualBalance(db,org,worker.id,'2026'),before);
  const migration=readFileSync('backend/prisma/migrations/20261127010000_leave_request_business_trip/migration.sql','utf8');
  await f.pg.exec(migration);await f.pg.exec(migration);
  assert.equal((await read(db,org,worker.id,trip.id)).status,'APPROVED');
  const approved=await approvedWorkTime(db,org,'2026-10');assert.equal((await loadPayrollLeaves(db,org,'2026-10')).length,0);
  for(const attendanceEntries of [[],[{workDate:'2026-10-05',workedSeconds:28800}]]){
   const result=attendance({month:'2026-10',payType:'GENERAL',holidayDateKeys:[],attendanceEntries,approvedWork:approved});
   assert.equal(result.ACTUAL_WORKDAYS,2);assert.equal(result.PAYABLE_WORKDAYS,2);assert.equal(result.ANNUAL_LEAVE_WORKDAYS,0);
  }
  const cancellation=await submit(db,org,worker.id,request({cancelsRequestId:trip.id,reason:'Trip cancelled'}));
  await decide(db,org,p.senior.id,cancellation.id,{revision:0,decision:'APPROVED'});
  await decide(db,org,p.lead.id,cancellation.id,{revision:1,decision:'APPROVED'});
  assert.equal((await approvedWorkTime(db,org,'2026-10')).length,0);
  const annual=await submit(db,org,worker.id,request({kind:'ANNUAL',startDate:'2026-12-31',endDate:'2027-01-02',startTime:null,endTime:null}));
  await decide(db,org,p.senior.id,annual.id,{revision:0,decision:'APPROVED'});
  await decide(db,org,p.lead.id,annual.id,{revision:1,decision:'APPROVED'});
  for(const year of ['2026','2027'])assert.equal(await workTimeAnnualBalance(db,org,worker.id,year),12-annual.days.filter(d=>d.workDate.startsWith(year)).length);
 }finally{await f.close();}
});
test('ordered approval gates payroll time, supports retrospective requests, immutable decisions and approved cancellation',async()=>{
 const f=await fixture();try{
  const {db,p,org,worker,request}=f;
  const initialCount=await db.workTimeRequest.count();
  await assert.rejects(db.$transaction(async tx=>{
   await tx.$queryRawUnsafe("SELECT set_config('baro.work_time_actor',$1,true)",String(worker.id));
   await tx.workTimeRequest.create({data:{orgId:org,employeeId:worker.id,drafterId:worker.id,kind:'ANNUAL',startDate:'2026-10-05',endDate:'2026-10-05',reason:'Incomplete source',policy:{},clientKey:randomUUID(),requestHash:'test'}});
  }),/WORK_TIME_INCOMPLETE_APPROVAL|WORK_TIME_APPROVERS_REQUIRED|WORK_TIME_INVALID_INPUT/);
  assert.equal(await db.workTimeRequest.count(),initialCount,'deferred validation rolls back the entire request');
  const input=request();let row=await submit(db,org,worker.id,input);assert.equal((await submit(db,org,worker.id,input)).id,row.id);
  assert.equal((await approvedWorkTime(db,org,'2026-10')).length,0);
  await assert.rejects(decide(db,org,p.lead.id,row.id,{revision:0,decision:'APPROVED',approvedMinutes:120}),/WORK_TIME_ACCESS_DENIED/);
  row=await decide(db,org,p.senior.id,row.id,{revision:0,decision:'APPROVED'});assert.equal(row.status,'PENDING');assert.equal(row.decisions.length,1);
  await decide(db,org,p.senior.id,row.id,{revision:0,decision:'APPROVED'});assert.equal(await db.workTimeDecision.count({where:{requestId:row.id}}),1);
  assert.equal((await approvedWorkTime(db,org,'2026-10')).length,0,'partial approval does not create payroll hours');
  await assert.rejects(decide(db,org,p.lead.id,row.id,{revision:1,decision:'APPROVED',approvedMinutes:121}),/WORK_TIME_INVALID_MINUTES/);
  row=await decide(db,org,p.lead.id,row.id,{revision:1,decision:'APPROVED',approvedMinutes:90});assert.equal(row.status,'APPROVED');
  assert.equal((await approvedWorkTime(db,org,'2026-10'))[0].approvedMinutes,90);
  await decide(db,org,p.lead.id,row.id,{revision:1,decision:'APPROVED',approvedMinutes:90});
  await assert.rejects(decide(db,org,p.lead.id,row.id,{revision:1,decision:'APPROVED',approvedMinutes:80}),/WORK_TIME_SOURCE_CHANGED/);
  await assert.rejects(db.workTimeRequest.update({where:{id:row.id},data:{reason:'rewrite'}}),/WORK_TIME_(HISTORY_IMMUTABLE|ACCESS_DENIED)/);
  await assert.rejects(db.workTimeDecision.deleteMany({where:{requestId:row.id}}),/WORK_TIME_HISTORY_IMMUTABLE/);
  const cancel=await submit(db,org,worker.id,request({cancelsRequestId:row.id,reason:'Wrong actual work'}));
  assert.equal((await approvedWorkTime(db,org,'2026-10')).length,1,'cancellation requires final approval');
  await decide(db,org,p.senior.id,cancel.id,{revision:0,decision:'APPROVED'});
  await decide(db,org,p.lead.id,cancel.id,{revision:1,decision:'APPROVED'});
  assert.equal((await read(db,org,worker.id,row.id)).status,'CANCELLED');assert.equal((await approvedWorkTime(db,org,'2026-10')).length,0);
  assert.equal(await db.workTimeDay.count({where:{requestId:row.id}}),1,'original approved evidence is retained');
 }finally{await f.close();}
});
test('half-day annual leave, pending reservations, balance at final approval and day based normal pay',async()=>{
 const f=await fixture();try{
  const {db,p,org,worker,request}=f;
  await grantEmployeeLeave(db,org,worker.id,p.admin.id,{year:2026,days:1,reason:'Annual allowance',clientKey:randomUUID()});
  const leave=kind=>request({kind,startTime:null,endTime:null});
  let am=await submit(db,org,worker.id,leave('ANNUAL_AM'));
  await assert.rejects(submit(db,org,worker.id,leave('ANNUAL_AM')),/WORK_TIME_OVERLAP/);
  assert.equal(await workTimeAnnualBalance(db,org,worker.id,'2026'),1);
  await decide(db,org,p.senior.id,am.id,{revision:0,decision:'APPROVED'});
  await decide(db,org,p.lead.id,am.id,{revision:1,decision:'APPROVED'});
  assert.equal(await workTimeAnnualBalance(db,org,worker.id,'2026'),0.5);
  const leaves=await loadPayrollLeaves(db,org,'2026-10');assert.equal(leaves[0].portion,0.5);
  const one=attendance({month:'2026-10',payType:'GENERAL',holidayDateKeys:[],attendanceEntries:[{workDate:'2026-10-05',workedSeconds:3*3600}],leaveEntries:leaves});
  assert.equal(one.ACTUAL_WORKDAYS,0.5);assert.equal(one.ANNUAL_LEAVE_WORKDAYS,0.5);assert.equal(one.PAYABLE_WORKDAYS,1);assert.equal(one.LEAVE_CONFLICT_DAYS,0);
  const pm=await submit(db,org,worker.id,leave('ANNUAL_PM'));await decide(db,org,p.senior.id,pm.id,{revision:0,decision:'APPROVED'});await decide(db,org,p.lead.id,pm.id,{revision:1,decision:'APPROVED'});
  assert.equal(await workTimeAnnualBalance(db,org,worker.id,'2026'),0);
  const next=await submit(db,org,worker.id,request({kind:'ANNUAL',startDate:'2026-10-06',endDate:'2026-10-06'}));await decide(db,org,p.senior.id,next.id,{revision:0,decision:'APPROVED'});
  const pending=await decide(db,org,p.lead.id,next.id,{revision:1,decision:'APPROVED'});assert.equal(pending.status,'PENDING');assert.equal(pending.steps.at(-1).role,'ADMIN');
  await decide(db,org,p.admin.id,next.id,{revision:2,decision:'APPROVED'});assert.equal(await workTimeAnnualBalance(db,org,worker.id,'2026'),-1);
  for(const seconds of [5*60,7.5*3600,9.5*3600])assert.equal(attendance({month:'2026-10',payType:'GENERAL',holidayDateKeys:[],attendanceEntries:[{workDate:'2026-10-05',workedSeconds:seconds}]}).ACTUAL_WORKDAYS,1);
  const holiday={month:'2026-10',payType:'GENERAL',holidayDateKeys:[],attendanceEntries:[{workDate:'2026-10-04',workedSeconds:12*3600}]};assert.equal(attendance(holiday).HOLIDAY_WORKDAYS,0);assert.equal(attendance({...holiday,approvedWork:[{workDate:'2026-10-04',kind:'SPECIAL',approvedMinutes:60}]}).HOLIDAY_WORKDAYS,1);
 }finally{await f.close();}
});
test('company feature, subject privacy, self approval, calendar checks, rejection and frozen payroll',async()=>{
 const f=await fixture();try{
  const {db,s,p,org,worker,alien,request}=f;
  await assert.rejects(submit(db,f.otherOrg,alien.id,request()),/WORK_TIME_ACCESS_DENIED/);
  await assert.rejects(submit(db,org,p.senior.id,request({employeeId:p.senior.id})),/WORK_TIME_SELF_APPROVAL/);
  const proxyRequest=await submit(db,org,worker.id,request({employeeId:p.junior.id}));assert.equal(proxyRequest.status,'PENDING');assert.equal(proxyRequest.drafterId,worker.id);
  await assert.rejects(submit(db,org,worker.id,request({startTime:'22:00',endTime:'02:00'})),/WORK_TIME_SPLIT_DAY/);
  await assert.rejects(submit(db,org,worker.id,request({startTime:'16:00'})),/WORK_TIME_OVERLAPS_SHIFT/);
  await assert.rejects(submit(db,org,worker.id,request({startDate:'2026-10-04',endDate:'2026-10-04'})),/WORK_TIME_WRONG_DAY/);
  await assert.rejects(policy(db,org,p.admin.id,{revision:0,drafterRoles:['WORKER'],proxyRoles:[],approverIds:[p.lead.id]}),/WORK_TIME_POLICY_CHANGED/);
  assert.equal(await db.systemSetting.count({where:{key:{startsWith:'WORK_TIME_POLICY:'+org+':REV:'}}}),1);
  await assert.rejects(db.systemSetting.update({where:{key:'WORK_TIME_POLICY:'+org+':REV:1'},data:{value:{}}}),/WORK_TIME_HISTORY_IMMUTABLE/);
  const factory=await db.factory.create({data:{orgId:org,name:'Payroll factory'}}),data=[{workerId:worker.id,netSalary:100,currencyCode:'USD'}];
  const snapshot=await db.payrollSnapshot.create({data:{orgId:org,factoryId:factory.id,month:'2026-10',data,isProvisional:false,lockedAt:new Date(),lockedBy:'test'}});
  // Lock as an old frozen salary to verify approval never rewrites its contents.
  await db.transactionCodeBase.update({where:{id:s.code.baseId},data:{code:'SAL'}});
  await db.$transaction(tx=>require('../backend/dist/services/payrollPayables').ensurePayrollPayables(tx,snapshot,p.admin.id));
  const row=await submit(db,org,worker.id,request());assert.equal(row.payrollLocked,true);
  await assert.rejects(read(db,org,p.junior.id,row.id),/WORK_TIME_NOT_FOUND/);
  await decide(db,org,p.senior.id,row.id,{revision:0,decision:'REJECTED',reason:'Not worked'});
  assert.deepEqual((await db.payrollSnapshot.findUnique({where:{id:snapshot.id}})).data,data);
  assert.equal((await approvedWorkTime(db,org,'2026-10')).length,0);
  const withdrawn=await submit(db,org,worker.id,request());await decide(db,org,worker.id,withdrawn.id,{revision:0,decision:'WITHDRAWN'});
  assert.equal((await read(db,org,worker.id,withdrawn.id)).status,'WITHDRAWN');
  await db.employee.update({where:{id:worker.id},data:{status:'SUSPENDED'}});
  await assert.rejects(read(db,org,worker.id,row.id),/WORK_TIME_ACCESS_DENIED/);
 }finally{await f.close();}
});
