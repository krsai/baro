import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {getAllowedFeaturesForRole,getDefaultRoleAccessPolicy} from '../frontend/src/utils/roleAccessPolicyCore.mjs';
const require=createRequire(import.meta.url);
const {companyRoleFeatures,companyRoleMatches}=require('../backend/dist/utils/companyRoleAccess');
const {resolveApprovalRules}=require('../backend/dist/services/approvalRules');
const {Prisma}=require('../backend/node_modules/@prisma/client');
const {saveApprovalActionBatch}=require('../backend/dist/services/approvalActions');
const {requestChangeApproval,decideChangeApproval}=require('../backend/dist/services/changeApprovals');

test('administrator menu access inherits other company roles without changing the saved policy or crossing company types',()=>{
 const policy=getDefaultRoleAccessPolicy();
 policy.MANUFACTURER.ADMIN=[];policy.MANUFACTURER.ACCOUNTANT=['OUTSOURCING_RECORD'];policy.MANUFACTURER.OPERATOR=['ORDER'];policy.MANUFACTURER.WORKER=['WORK_TIME'];
 policy.SERVICE.ACCOUNTANT=['FREIGHT'];const before=JSON.stringify(policy);
 const ui=getAllowedFeaturesForRole({orgType:'MANUFACTURER',orgRole:'ADMIN',policy});
 for(const feature of ['OUTSOURCING_RECORD','ORDER','WORK_TIME'])assert.ok(ui.includes(feature));
 assert.equal(ui.includes('FREIGHT'),false);
 assert.deepEqual(companyRoleFeatures(policy,'MANUFACTURER','ADMIN').sort(),['ORDER','OUTSOURCING_RECORD','WORK_TIME']);
 assert.equal(companyRoleFeatures(policy,'MANUFACTURER','OPERATOR').includes('OUTSOURCING_RECORD'),false);
 assert.equal(companyRoleMatches('ADMIN','ACCOUNTANT'),true);assert.equal(companyRoleMatches('OPERATOR','ACCOUNTANT'),false);assert.equal(companyRoleMatches('ADMIN','SYSTEM_ADMIN'),false);assert.equal(companyRoleMatches('SYSTEM_ADMIN','ALL'),false);
 assert.equal(JSON.stringify(policy),before);
});

test('administrator approval candidates retain actual role snapshots and the same company grade threshold in server and SQL',async()=>{
 const previous={};let migrationChecked=false;const version='20261201030000_admin_role_inheritance';
 const signatures=['baro_inventory_stage_eligible(integer,integer,jsonb)','baro_final_drafter_allowed(jsonb,integer,integer)','baro_approval_effective(integer,text,text,boolean)'];
 const f=await changeApprovalFixture({registration:true,beforeMigration:async(f,m)=>{
  if(m.version===version)for(const signature of signatures)previous[signature]=(await f.pg.query('SELECT pg_get_functiondef($1::regprocedure) AS definition',[signature])).rows[0].definition;
  else if(Object.keys(previous).length&&!migrationChecked){
   const definitions=async()=>Object.fromEntries(await Promise.all(signatures.map(async signature=>[signature,(await f.pg.query('SELECT pg_get_functiondef($1::regprocedure) AS definition',[signature])).rows[0].definition])));
   const after=await definitions(),migration=readFileSync(`backend/prisma/migrations/${version}/migration.sql`,'utf8');
   await f.pg.exec(migration);await f.pg.exec(migration);assert.deepEqual(await definitions(),after);
   await f.pg.exec('BEGIN');for(const definition of Object.values(previous))await f.pg.exec(definition);await f.pg.exec('DROP FUNCTION baro_company_role_matches(text,text)');assert.deepEqual(await definitions(),previous);await f.pg.exec('ROLLBACK');assert.deepEqual(await definitions(),after);
   migrationChecked=true;
  }
 }});
 try{
  const {db}=f,s=await seedChangeApproval(db),org=s.company.id;
  const inherited=await db.employee.create({data:{orgId:org,name:'Inherited accountant authority',orgRole:'ADMIN',status:'ACTIVE',gradeId:s.people.senior.gradeId}});
  const stage={role:'ACCOUNTANT',gradeId:s.people.senior.gradeId,gradeMatch:'MINIMUM'};
  const eligible=async(id,company=org)=>(await f.pg.query('SELECT baro_inventory_stage_eligible($1,$2,$3::jsonb) AS ok',[company,id,JSON.stringify(stage)])).rows[0].ok;
  assert.equal(await eligible(inherited.id),true);
  await db.employee.update({where:{id:inherited.id},data:{gradeId:s.people.junior.gradeId}});assert.equal(await eligible(inherited.id),false);
  await db.employee.update({where:{id:inherited.id},data:{gradeId:s.people.lead.gradeId}});assert.equal(await eligible(inherited.id),true);
  const separate=await db.employeeGradeSet.create({data:{orgId:org,code:'OTHER',name:'Other grades'}});
  const foreignGrade=await db.employeeGrade.create({data:{orgId:org,setId:separate.id,code:'HIGH',name:'Higher name',nameKo:'Higher name',nameEn:'Higher name',nameVi:'Higher name',sortOrder:100}});
  await db.employee.update({where:{id:inherited.id},data:{gradeId:foreignGrade.id}});assert.equal(await eligible(inherited.id),false);
  await db.employee.update({where:{id:inherited.id},data:{gradeId:s.people.senior.gradeId,status:'TERMINATED'}});assert.equal(await eligible(inherited.id),false);
  await db.employee.update({where:{id:inherited.id},data:{status:'ACTIVE'}});assert.equal(await eligible(inherited.id,s.other.id),false);
  const leaveDefault={revision:1,policy:{drafterRoles:['WORKER'],proxyRoles:['ADMIN'],stages:[{...stage,gradeMatch:'EXACT'}]}};
  await db.systemSetting.upsert({where:{key:'APPROVAL_DEFAULT:WORK_TIME:CREATE'},create:{key:'APPROVAL_DEFAULT:WORK_TIME:CREATE',value:leaveDefault},update:{value:leaveDefault}});
  const leaveApprovers=async()=>(await f.pg.query("SELECT baro_approval_effective($1,'WORK_TIME','CREATE')->'approverIds' AS ids",[org])).rows[0].ids;
  assert.deepEqual(await leaveApprovers(),[s.people.senior.id],'a single configured-role employee remains automatic when an administrator is also eligible');
  await db.employee.update({where:{id:s.people.senior.id},data:{status:'SUSPENDED'}});assert.deepEqual(await leaveApprovers(),[inherited.id]);
  await db.employee.update({where:{id:s.people.senior.id},data:{status:'ACTIVE'}});
  const rule={id:'inherit',name:'Inherited',drafterRole:'ALL',drafterGradeId:null,currency:'USD',min:'0',max:null,stages:[stage,{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]};
  const config={version:2,kind:'EXPENSE',stageAuthorityVersion:1,rules:[rule]};
  const actor=await db.employee.findUnique({where:{id:s.people.junior.id},include:{grade:{include:{set:true}}}});
  const result=await resolveApprovalRules(db,org,actor,new Map([['USD',new Prisma.Decimal(100)]]),config,{step1EmployeeId:inherited.id,step2EmployeeId:s.people.admin.id},false);
  assert.deepEqual(result.ids,[inherited.id,s.people.admin.id]);assert.equal(result.policy.resolvedStages[0].role,'ADMIN');assert.equal(result.policy.config.rules[0].stages[0].role,'ACCOUNTANT');
  await saveApprovalActionBatch(db,org,s.people.admin.id,[{menu:'BANK_LEDGER',operation:'CREATE',settings:{...config,kind:'BANK_LEDGER',revision:0,drafterScope:{role:'ALL',gradeId:null}}}]);
  const base=await db.transactionCodeBase.findUniqueOrThrow({where:{id:s.code.baseId}});
  await db.settingServiceDefault.update({where:{id:base.serviceTypeId},data:{noEvidenceAllowed:true,noEvidenceRevision:1}});
  await db.accountingCodeIndustry.create({data:{baseId:base.id,systemIndustryId:base.serviceTypeId}});
  const key=randomUUID(),payload={documentVersion:1,evidenceFiles:[],schemaVersion:2,accountingCodeVersion:1,clientKey:key,rows:[{entryKind:'BANK',accountId:s.account.id,transactionDate:'2026-11-05',direction:'IN',amount:'100',remark:'Inherited role test',purpose:'Inherited role test',evidenceType:'NONE',evidenceNumber:'Receipt',accountingCodeId:s.code.id,counterparty:{kind:'PARTNER',id:s.vendor.id},clientKey:randomUUID()}]};
  const request=await requestChangeApproval(db,org,actor.id,{menu:'BANK_LEDGER',operation:'CREATE',reason:'Record bank transfer',sourceKind:'batch',sourceId:key,clientKey:randomUUID(),payload,selection:{step1EmployeeId:inherited.id,step2EmployeeId:s.people.admin.id}});
  assert.equal(request.policy.resolvedStages[0].role,'ADMIN');assert.equal(await db.bankLedgerEntry.count(),0);
  await assert.rejects(decideChangeApproval(db,org,s.people.lead.id,request.id,{decision:'APPROVED'}),/CHANGE_APPROVER_REQUIRED/);
  await decideChangeApproval(db,org,inherited.id,request.id,{decision:'APPROVED'});assert.equal(await db.bankLedgerEntry.count(),0);
  await decideChangeApproval(db,org,s.people.admin.id,request.id,{decision:'APPROVED'});assert.equal(await db.bankLedgerEntry.count(),1);
  const self=await db.employee.findUnique({where:{id:inherited.id},include:{grade:{include:{set:true}}}});
  const selfConfig={...config,rules:[{...rule,stages:[stage]}]};
  const own=await resolveApprovalRules(db,org,self,new Map([['USD',new Prisma.Decimal(100)]]),selfConfig,undefined,false);
  assert.equal(own.policy.exemptionReason,'FINAL_DRAFTER');
  const policy={...own.policy,autoApproved:true,resolvedStages:[{employeeId:self.id,role:'ADMIN',gradeId:self.gradeId}]};
  const finalAllowed=async()=>(await f.pg.query('SELECT baro_final_drafter_allowed($1::jsonb,$2,$3) AS ok',[JSON.stringify(policy),org,self.id])).rows[0].ok;
  assert.equal(await finalAllowed(),true);
  await db.employee.update({where:{id:self.id},data:{gradeId:s.people.junior.gradeId}});assert.ok(!await finalAllowed());
  policy.vacancy={reason:'NO_ACTIVE_AT_OR_ABOVE'};assert.ok(!await finalAllowed(),'inherited role cannot downgrade the administrator grade through vacancy');

  assert.equal(migrationChecked,true,'migration retry and rollback are checked before later migrations replace its functions');
 }finally{await f.close();}
});
