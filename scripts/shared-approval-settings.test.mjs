import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {approvalActionSettings,saveApprovalActionBatch}=require('../backend/dist/services/approvalActions');
const {registerSystemApprovalDefaults}=require('../backend/dist/services/systemApprovalDefaults');
const {approvalMenus,approvalOperations}=require('../backend/dist/services/approvalDefaults');
const migration=readFileSync('backend/prisma/migrations/20261201010000_shared_approval_settings/migration.sql','utf8');
const original=readFileSync('backend/prisma/migrations/20261120080000_system_approval_defaults/migration.sql','utf8');

test('BARO, DEX and SYSTEM share all fourteen policies with scoped grade FKs, stale-write protection and atomic batches',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const {db}=f,s=await seedChangeApproval(db);
  await db.organization.update({where:{id:1},data:{name:'BARO GARMENT',type:'MANUFACTURER'}});
  await db.organization.create({data:{id:1845,name:'DEX',type:'SERVICE'}});
  const set=await db.employeeGradeSet.create({data:{orgId:1845,code:'TEST',name:'DEX grades'}}),dexGrades={};
  for(const code of ['CL1','CL2','CL3','ADMIN'])dexGrades[code]=await db.employeeGrade.create({data:{orgId:1845,setId:set.id,code,name:code,nameKo:code,nameEn:code,nameVi:code,sortOrder:Object.keys(dexGrades).length}});
  const dexAdmin=await db.employee.create({data:{orgId:1845,name:'Dex admin',orgRole:'ADMIN',gradeId:dexGrades.ADMIN.id,status:'ACTIVE'}});
  await db.systemSetting.upsert({where:{key:'ROLE_ACCESS_POLICY'},create:{key:'ROLE_ACCESS_POLICY',value:{MANUFACTURER:{ADMIN:['WORK_TIME']},SERVICE:{ADMIN:['WORK_TIME']}}},update:{value:{MANUFACTURER:{ADMIN:['WORK_TIME']},SERVICE:{ADMIN:['WORK_TIME']}}}});
  await f.pg.exec(original);
  // Deliberately make the most recent effective local policy differ from the old default.
  await db.systemSetting.create({data:{key:'APPROVAL_POLICY:INVENTORY:CREATE:1845',value:{revision:7,version:2,drafterRoles:['ACCOUNTANT'],stages:[{role:'ACCOUNTANT',gradeId:dexGrades.CL2.id,gradeMatch:'MINIMUM'}]}}});
  await db.systemSetting.update({where:{key:'APPROVAL_MODE:INVENTORY:CREATE:1845'},data:{value:{mode:'LOCAL'}}});
  const oldLocal=await db.systemSetting.findUnique({where:{key:'EXPENSE_APPROVAL_POLICY:1'}});
  await f.pg.exec(migration);
  await f.pg.exec(readFileSync('backend/prisma/migrations/20261206010000_invoice_registration_approval/migration.sql','utf8'));
  await f.pg.exec(readFileSync('backend/prisma/migrations/20261208030000_shipping_deletion_approval/migration.sql','utf8'));
  const migrated=(await approvalActionSettings(db,1,'INVENTORY','CREATE')).value;
  assert.equal(migrated.synchronized,true);assert.equal(migrated.stages[0].gradeId,s.people.senior.gradeId);
  assert.equal((await approvalActionSettings(db,1845,'INVENTORY','CREATE')).value.revision,migrated.revision);
  assert.deepEqual((await db.systemSetting.findUnique({where:{key:oldLocal.key}})).value,oldLocal.value);
  const isolatedBefore=await approvalActionSettings(db,s.other.id,'INVENTORY','CREATE');
  const routes=new Map();await db.systemUser.create({data:{email:'system@example.test',systemRole:'SYSTEM_ADMIN'}});
  registerSystemApprovalDefaults({get:(p,h)=>routes.set('GET '+p,h),put:(p,h)=>routes.set('PUT '+p,h)},db,{requireSystemAdmin:async()=>({requesterEmail:'system@example.test'}),requireOrgRole:async()=>({organization:{id:1}}),actorId:()=>s.people.admin.id});
  const subjects=approvalMenus.flatMap(menu=>approvalOperations(menu).map(operation=>({menu,operation})));assert.equal(subjects.length,14);
  const input=(menu,revision,gradeId)=>['WORK_TIME','INVENTORY','MATERIAL','SHIPPING'].includes(menu)?{
   revision,drafterRoles:['ADMIN','ACCOUNTANT'],drafterScope:{role:'ACCOUNTANT',gradeId,gradeMatch:'MINIMUM'},...(menu==='WORK_TIME'?{proxyRoles:['ADMIN']}:{}),stages:[{role:menu==='MATERIAL'?'ADMIN':'ACCOUNTANT',gradeMatch:menu==='MATERIAL'?'ANY':'MINIMUM',gradeId:menu==='MATERIAL'?null:gradeId}]
  }:{revision,version:2,kind:menu==='BANK_LEDGER'?'BANK_LEDGER':'EXPENSE',limits:s.config.limits,drafterScope:{role:'ACCOUNTANT',gradeId,gradeMatch:'MINIMUM'},rules:[{id:'shared',name:'Shared',drafterRole:'ACCOUNTANT',drafterGradeId:gradeId,drafterGradeMatch:'MINIMUM',currency:'USD',min:'0',max:null,stages:[{role:'ACCOUNTANT',gradeId,gradeMatch:'MINIMUM'}]}]};
  for(const {menu,operation} of subjects){
   const before=(await approvalActionSettings(db,1,menu,operation)).value;
   const companyInput=input(menu,before.revision,s.people.senior.gradeId);
   // Only BANK_LEDGER CREATE uses its separate registration validator.
   if(menu==='BANK_LEDGER'&&operation!=='CREATE')companyInput.kind='EXPENSE';
   const saved=await saveApprovalActionBatch(db,1,s.people.admin.id,[{menu,operation,settings:companyInput}]);
   const dex=(await approvalActionSettings(db,1845,menu,operation)).value;
   assert.equal(dex.revision,saved[0].settings.revision);assert.equal(dex.synchronized,true);
   assert.deepEqual(dex.drafterScope,{role:'ACCOUNTANT',gradeId:dexGrades.CL2.id,gradeMatch:'MINIMUM'},'every shared subject resolves drafter grades using the actual destination company FK');
   const line=menu==='WORK_TIME'?dex.approvalTemplateStages:dex.stages||dex.rules[0].stages;
   if(menu!=='MATERIAL')assert.equal(line[0].gradeId,dexGrades.CL2.id);
   if(dex.rules){assert.deepEqual(dex.drafterScope,{role:'ACCOUNTANT',gradeId:dexGrades.CL2.id,gradeMatch:'MINIMUM'});assert.equal(dex.rules[0].drafterGradeId,dexGrades.CL2.id);assert.equal(dex.rules[0].drafterGradeMatch,'MINIMUM');}
   const dexInput=input(menu,dex.revision,dexGrades.CL2.id);
   if(menu==='BANK_LEDGER'&&operation!=='CREATE')dexInput.kind='EXPENSE';
   await saveApprovalActionBatch(db,1845,dexAdmin.id,[{menu,operation,settings:dexInput}]);
   await assert.rejects(saveApprovalActionBatch(db,1,s.people.admin.id,[{menu,operation,settings:companyInput}]),/APPROVAL_SETTINGS_CHANGED|WORK_TIME_POLICY_CHANGED/);
   let response;await routes.get('GET /system-approval-action-settings')({query:{menu,operation}},{json:value=>{response=value;}});
   assert.equal(response.settings.revision,dex.revision+1);
   const systemInput=input(menu,response.settings.revision,dexGrades.CL2.id);
   if(menu==='BANK_LEDGER'&&operation!=='CREATE')systemInput.kind='EXPENSE';
   await routes.get('PUT /system-approval-action-settings/batch')({body:{changes:[{menu,operation,settings:systemInput}]}},{json(){}});
   assert.equal((await approvalActionSettings(db,1,menu,operation)).value.revision,response.settings.revision+1);
   assert.equal((await approvalActionSettings(db,1845,menu,operation)).value.revision,response.settings.revision+1);
  }
  const current=(await approvalActionSettings(db,1,'INVENTORY','CREATE')).value;
  await assert.rejects(routes.get('PUT /approval-action-settings/source')({body:{menu:'INVENTORY',operation:'CREATE',revision:current.revision,mode:'LOCAL'}},{json(){}}),/APPROVAL_SHARED_SOURCE_FIXED/);
  const count=await db.systemSetting.count({where:{key:{contains:':REV:'}}});
  await assert.rejects(saveApprovalActionBatch(db,1,s.people.admin.id,[{menu:'INVENTORY',operation:'CREATE',settings:input('INVENTORY',current.revision,s.people.senior.gradeId)},{menu:'INVENTORY',operation:'DELETE',settings:{revision:-1}}]));
  assert.equal((await approvalActionSettings(db,1,'INVENTORY','CREATE')).value.revision,current.revision);
  assert.equal(await db.systemSetting.count({where:{key:{contains:':REV:'}}}),count);
  await assert.rejects(saveApprovalActionBatch(db,1,s.people.junior.id,[{menu:'INVENTORY',operation:'CREATE',settings:input('INVENTORY',current.revision,s.people.senior.gradeId)}]),/ACTIVE_EMPLOYEE_REQUIRED/);
  assert.equal(await db.systemSetting.count({where:{key:'WORKSPACE_CHANGE:ORG:1845:approval-settings'}}),1);
  assert.equal(await db.systemSetting.count({where:{key:'WORKSPACE_CHANGE:SYSTEM_USAGE:approval-settings'}}),1);
  const finalDefaults=await db.systemSetting.findMany({where:{key:{startsWith:'APPROVAL_DEFAULT:'}},orderBy:{key:'asc'}});
  await f.pg.exec(migration);assert.deepEqual(await db.systemSetting.findMany({where:{key:{startsWith:'APPROVAL_DEFAULT:'}},orderBy:{key:'asc'}}),finalDefaults);
  // An unrelated company keeps its independent source behavior.
  assert.equal((await approvalActionSettings(db,s.other.id,'INVENTORY','CREATE')).inherited,isolatedBefore.inherited);
 }finally{await f.close();}
});
