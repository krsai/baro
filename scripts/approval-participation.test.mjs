import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {readApprovalParticipation,saveApprovalParticipation}=require('../backend/dist/services/approvalParticipation');
const {resolveExpenseApproval,defaultApprovalSettings}=require('../backend/dist/services/expenseApproval');
const {canSkipApprovalStage}=require('../backend/dist/services/approvalStageAuthority');
const {saveApprovalActionBatch}=require('../backend/dist/services/approvalActions');
const {registerExpenseRequest}=require('../backend/dist/services/expenseRequest');
const {approvalState,approveExpense}=require('../backend/dist/services/bankEvidence');
test('participation migration rolls back its schema, functions and triggers before the versioned rollout',async()=>{
 let checked=false;
 const f=await changeApprovalFixture({registration:true,beforeMigration:async(f,migration)=>{
  if(migration.version!=='20261201070000_approval_participation')return;
  await f.pg.exec('ALTER TABLE "Employee" DROP COLUMN "approvalExcluded",DROP COLUMN "approvalParticipationRevision"');
  await f.pg.exec('BEGIN;'+migration.sql+';ROLLBACK;');
  assert.equal((await f.pg.query(`SELECT count(*)::integer AS count FROM information_schema.columns WHERE table_name='Employee' AND column_name IN ('approvalExcluded','approvalParticipationRevision')`)).rows[0].count,0);
  assert.equal((await f.pg.query(`SELECT to_regclass('"ApprovalParticipationEvent"') AS table_name`)).rows[0].table_name,null);checked=true;
  assert.equal((await f.pg.query(`SELECT to_regproc('baro_approval_participation_manager') AS function_name`)).rows[0].function_name,null);
 }});try{assert.equal(checked,true);}finally{await f.close();}
});
test('support staff keep employment, payroll history and viewing identity while approval candidates and authority exclude them',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id;
  await db.systemSetting.upsert({where:{key:'ROLE_ACCESS_POLICY'},create:{key:'ROLE_ACCESS_POLICY',value:{__schemaVersion:22,SERVICE:{ADMIN:['APPROVAL_SETTINGS'],ACCOUNTANT:[],OPERATOR:[],WORKER:[]}}},update:{value:{__schemaVersion:22,SERVICE:{ADMIN:['APPROVAL_SETTINGS'],ACCOUNTANT:[],OPERATOR:[],WORKER:[]}}}});
  const supporter=s.people.senior;
  const config={...defaultApprovalSettings(),kind:'EXPENSE',version:2,stageAuthorityVersion:1,rules:[{id:'all',name:'Any amount',currency:'USD',min:'0',max:null,drafterRole:'ALL',drafterGradeId:null,stages:[{role:'ACCOUNTANT',gradeId:supporter.gradeId,gradeMatch:'MINIMUM'}]}]};
  const items=[{currency:'USD',quantity:'1',unitPrice:'10',vatRate:'0'}],before=await db.employee.findUnique({where:{id:supporter.id}});
  const saved=await saveApprovalParticipation(db,org,s.people.admin.id,{changes:[{id:supporter.id,revision:0,excluded:true}]});
  assert.equal(saved.employees.find(p=>p.id===supporter.id).excluded,true);
  assert.equal(saved.employees.some(p=>'payrollExcluded' in p||'payrollManagementVersions' in p),false,'approval settings do not disclose payroll settings');
  const employee=await db.employee.findUnique({where:{id:supporter.id}});for(const key of ['orgRole','status','payrollExcluded','alwaysFullAttendance','gradeId'])assert.equal(employee[key],before[key]);
  const preview=await resolveExpenseApproval(db,org,s.people.junior.id,items,{},true,config);assert.ok(preview.stages.every(stage=>stage.candidates.every(p=>p.id!==supporter.id)));
  assert.equal((await db.$queryRawUnsafe('SELECT baro_inventory_stage_eligible($1::integer,$2::integer,$3::jsonb) AS allowed',org,supporter.id,JSON.stringify({role:'ACCOUNTANT',gradeMatch:'ANY'})))[0].allowed,false);
  const own=await resolveExpenseApproval(db,org,supporter.id,items,{},true,config);assert.notEqual(own.policy.exemptionReason,'FINAL_DRAFTER');assert.ok(own.stages.length);
  const noApproval=await resolveExpenseApproval(db,org,supporter.id,items,{},true,{...config,rules:config.rules.map(rule=>({...rule,stages:[]}))});assert.equal(noApproval.complete,true);assert.equal(noApproval.policy.noApprovalRequired,true,'exclusion does not block drafting under an explicit no-approval policy');
  assert.equal(await canSkipApprovalStage(db,org,supporter,{role:'ACCOUNTANT',gradeId:supporter.gradeId},false),false);
  await assert.rejects(resolveExpenseApproval(db,org,s.people.junior.id,items,{step1EmployeeId:supporter.id},false,config));
  assert.equal(await db.employeePayrollManagementVersion.count({where:{employeeId:supporter.id}}),0);
  assert.equal((await db.$queryRawUnsafe('SELECT count(*)::integer AS count FROM "ApprovalParticipationEvent" WHERE "employeeId"=$1',supporter.id))[0].count,1);
  await saveApprovalParticipation(db,org,s.people.admin.id,{changes:[{id:supporter.id,revision:0,excluded:true}]});
  await assert.rejects(saveApprovalParticipation(db,org,s.people.admin.id,{changes:[{id:supporter.id,revision:0,excluded:false}]}),/APPROVAL_PARTICIPATION_CHANGED/);
  await assert.rejects(saveApprovalParticipation(db,s.other.id,s.people.admin.id,{changes:[{id:supporter.id,revision:1,excluded:false}]}),/ACTIVE_EMPLOYEE_REQUIRED/);
  await assert.rejects(db.employee.update({where:{id:supporter.id},data:{approvalExcluded:false,approvalParticipationRevision:2}}),/APPROVAL_PARTICIPATION_INVALID/);
  await assert.rejects(db.$executeRawUnsafe('DELETE FROM "ApprovalParticipationEvent" WHERE "employeeId"=$1',supporter.id),/APPROVAL_PARTICIPATION_IMMUTABLE/);
  await saveApprovalParticipation(db,org,s.people.admin.id,{changes:[{id:supporter.id,revision:1,excluded:false}]});
  assert.equal((await readApprovalParticipation(db,org)).employees.find(p=>p.id===supporter.id).excluded,false);
  await saveApprovalActionBatch(db,org,s.people.admin.id,[{menu:'EXPENSE',operation:'CREATE',settings:{...config,revision:0,drafterScope:{role:'ALL',gradeId:null}}}]);
  const request=await db.$transaction(tx=>registerExpenseRequest(tx,org,s.people.junior.id,{evidenceFiles:[s.expenseEvidence],remark:'Fixture expense',partnerOrgId:s.vendor.id,automaticRequestDate:true,scheduledPaymentDate:'2026-12-06',clientKey:crypto.randomUUID(),approvalSelection:{requestReason:'Approve expense',step1EmployeeId:supporter.id},items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'10',vatRate:'0',details:{reference:'EXPENSE'}}]}));
  await saveApprovalParticipation(db,org,s.people.admin.id,{changes:[{id:supporter.id,revision:2,excluded:true}]});
  assert.equal((await approvalState(db,org,request.id,supporter.id)).canApprove,false);
  await assert.rejects(approveExpense(db,org,supporter.id,request.id,1),/APPROVER|APPROVAL/);
  await assert.rejects(db.expenseApprovalDecision.create({data:{orgId:org,requestId:request.id,version:1,position:1,employeeId:supporter.id,decision:'APPROVED'}}),/APPROVAL_PARTICIPANT_EXCLUDED/);
  const delegated=await db.$queryRawUnsafe('SELECT baro_approval_delegate_allowed($1::integer,$2::integer,$3::integer,$4::integer) AS allowed',org,s.people.junior.id,supporter.id,s.people.lead.id);assert.equal(delegated[0].allowed,true);
  assert.equal((await db.expenseRequestApprovalStep.findFirst({where:{requestId:request.id}})).employeeId,supporter.id,'the original approval slot remains immutable');
  const foreignSet=await db.employeeGradeSet.create({data:{orgId:s.other.id,code:'TEST',name:'Other grades'}}),foreignGrade=await db.employeeGrade.create({data:{orgId:s.other.id,setId:foreignSet.id,code:'CL1',name:'Other grade',nameKo:'Other grade',nameEn:'Other grade',nameVi:'Other grade',sortOrder:1}});
  const foreign=await db.employee.create({data:{orgId:s.other.id,gradeId:foreignGrade.id,name:'Other company',status:'ACTIVE',orgRole:'ADMIN'}});
  await assert.rejects(saveApprovalParticipation(db,org,s.people.admin.id,{changes:[{id:s.people.lead.id,revision:0,excluded:true},{id:foreign.id,revision:0,excluded:true}]}),/APPROVAL_PARTICIPATION_INVALID/);
  assert.equal((await db.employee.findUnique({where:{id:s.people.lead.id}})).approvalExcluded,false);
  await db.systemSetting.update({where:{key:'ROLE_ACCESS_POLICY'},data:{value:{__schemaVersion:22,SERVICE:{ADMIN:[],ACCOUNTANT:[],OPERATOR:[],WORKER:[]}}}});
  await assert.rejects(saveApprovalParticipation(db,org,s.people.admin.id,{changes:[{id:s.people.lead.id,revision:0,excluded:true}]}),/ACTIVE_EMPLOYEE_REQUIRED/);
 }finally{await f.close();}
});


test('current payroll exclusion blocks all approval authority, preserves attendance-only approvers and delegates pending support slots without rewriting them',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const {db}=f,s=await seedChangeApproval(db),org=s.company.id,support=s.people.senior;
  await db.systemSetting.create({data:{key:'ROLE_ACCESS_POLICY',value:{__schemaVersion:22,SERVICE:{ADMIN:['APPROVAL_SETTINGS'],ACCOUNTANT:[],OPERATOR:[],WORKER:[]}}}});
  const config={...defaultApprovalSettings(),kind:'EXPENSE',version:2,stageAuthorityVersion:1,revision:0,rules:[{id:'all',name:'Any amount',currency:'USD',min:'0',max:null,drafterRole:'ALL',drafterGradeId:null,stages:[{role:'ACCOUNTANT',gradeId:support.gradeId,gradeMatch:'MINIMUM'},{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]}]};
  await saveApprovalActionBatch(db,org,s.people.admin.id,[{menu:'EXPENSE',operation:'CREATE',settings:config}]);
  const request=await db.$transaction(tx=>registerExpenseRequest(tx,org,s.people.junior.id,{evidenceFiles:[s.expenseEvidence],remark:'Support approval fixture',partnerOrgId:s.vendor.id,automaticRequestDate:true,scheduledPaymentDate:'2026-12-20',clientKey:crypto.randomUUID(),approvalSelection:{requestReason:'Approve expense',step1EmployeeId:support.id,step2EmployeeId:s.people.admin.id},items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'10',vatRate:'0',details:{reference:'SUPPORT'}}]}));
  const steps=await db.expenseRequestApprovalStep.findMany({where:{requestId:request.id},orderBy:{position:'asc'}});
  const [{month}]=await db.$queryRaw`SELECT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM') AS month`;
  await db.employeePayrollManagementVersion.create({data:{orgId:org,employeeId:support.id,effectiveMonth:'2099-01',payrollExcluded:true}});
  const {approvalParticipant}=require('../backend/dist/services/approvalParticipation');
  assert.equal(await approvalParticipant(db,org,support.id),true,'future exclusion is not current');
  await db.employeePayrollManagementVersion.create({data:{orgId:org,employeeId:support.id,effectiveMonth:month,payrollExcluded:true}});
  await db.employeePayrollManagementVersion.create({data:{orgId:org,employeeId:s.people.admin.id,effectiveMonth:month,alwaysFullAttendance:true,payrollExcluded:false}});
  assert.equal(await approvalParticipant(db,org,support.id),false);
  assert.equal(await approvalParticipant(db,org,s.people.admin.id),true,'attendance-only exemption keeps approval authority');
  const {approvalProgressRows}=require('../backend/dist/services/approvalProgress');
  const progress=await approvalProgressRows(db,org,s.people.admin.id,[{id:request.id,kind:'EXPENSE_REQUEST',status:'REQUESTED'}]);assert.equal(progress[0].approvalProgress.pendingName,support.name);assert.equal(progress[0].approvalProgress.pendingExcluded,true);assert.equal(progress[0].approvalProgress.approved,0);assert.equal(progress[0].approvalProgress.total,2);
  const participation=await readApprovalParticipation(db,org),listed=participation.employees.find(e=>e.id===support.id);
  assert.equal(listed.excluded,true);assert.equal(listed.automaticExcluded,true);
  await assert.rejects(saveApprovalParticipation(db,org,s.people.admin.id,{changes:[{id:support.id,revision:0,excluded:false}]}),/APPROVAL_PAYROLL_EXCLUDED/);
  const preview=await resolveExpenseApproval(db,org,s.people.junior.id,[{currency:'USD',quantity:'1',unitPrice:'10',vatRate:'0'}],{},true,{...config,revision:1});
  assert.ok(preview.stages.every(stage=>stage.candidates.every(e=>e.id!==support.id)));
  assert.equal((await approvalState(db,org,request.id,support.id)).canApprove,false);
  await assert.rejects(db.expenseApprovalDecision.create({data:{orgId:org,requestId:request.id,employeeId:support.id,position:1,decision:'APPROVED',version:1}}),/APPROVAL|APPROVER/);
  const owner=await approvalState(db,org,request.id,s.people.admin.id);assert.equal(owner.delegated,true);assert.equal(owner.canApprove,true);
  await approveExpense(db,org,s.people.admin.id,request.id,1);
  const decision=await db.expenseApprovalDecision.findFirst({where:{requestId:request.id,position:1}});
  assert.equal(decision.employeeId,support.id);assert.equal(decision.actingEmployeeId,s.people.admin.id);
  assert.deepEqual(await db.expenseRequestApprovalStep.findMany({where:{requestId:request.id},orderBy:{position:'asc'}}),steps);
  assert.equal((await db.employee.findUnique({where:{id:support.id}})).approvalExcluded,false,'derived exclusion does not rewrite independent approval settings');
  const sql=require('node:fs').readFileSync('backend/prisma/migrations/20261210040000_payroll_excluded_approvers/migration.sql','utf8');await f.pg.exec(sql);await f.pg.exec(sql);assert.deepEqual(await db.expenseRequestApprovalStep.findMany({where:{requestId:request.id},orderBy:{position:'asc'}}),steps);
  await db.employeePayrollManagementVersion.create({data:{orgId:org,employeeId:support.id,effectiveMonth:month,payrollExcluded:false}});assert.equal(await approvalParticipant(db,org,support.id),true,'a newer current-month inclusion wins; future exclusions stay future');
  assert.equal((await db.$queryRaw`SELECT baro_delete_policy_ready() AS ready`)[0].ready,true);
 }finally{await f.close();}
});
