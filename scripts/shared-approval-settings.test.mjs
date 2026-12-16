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

test('BARO, DEX and SYSTEM share all policies with scoped grade FKs, stale-write protection and atomic batches',async()=>{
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
  await f.pg.exec(readFileSync('backend/prisma/migrations/20261214060000_shipping_create_update_approval/migration.sql','utf8'));
  await f.pg.exec(readFileSync('backend/prisma/migrations/20261214070000_inventory_update_approval/migration.sql','utf8'));
  await f.pg.exec(readFileSync('backend/prisma/migrations/20261216010000_leave_request_actions/migration.sql','utf8'));
  const subjects=approvalMenus.flatMap(menu=>approvalOperations(menu).map(operation=>({menu,operation})));assert.equal(subjects.length,19);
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
  const {planUniformApprovalLines,applyUniformApprovalLines}=require('../backend/scripts/set-uniform-approval-lines');
  const plan=await planUniformApprovalLines(db,{orgId:1,actorId:s.people.admin.id});
  assert.equal(plan.changes.length,19);
  const options={orgId:1,actorId:s.people.admin.id,requestKey:'uniform-test-request',expectedDigest:plan.digest};
  await assert.rejects(applyUniformApprovalLines(db,{...options,expectedDigest:'0'.repeat(64)}),/Approval settings changed/);
  const receipt=await applyUniformApprovalLines(db,options);
  assert.equal(receipt.subjects.length,19);assert.deepEqual(await applyUniformApprovalLines(db,options),receipt);
  for(const {menu,operation} of subjects)for(const company of [1,1845]){
   const policy=(await approvalActionSettings(db,company,menu,operation)).value;
   assert.deepEqual(policy.drafterScope,{role:'ALL',gradeId:null});
   const lines=policy.rules?.map(rule=>rule.stages)||[policy.stages||policy.approvalTemplateStages];
   for(const line of lines)assert.deepEqual(line,operation==='DELETE'?[{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]:[]);
  }
 }finally{await f.close();}
});


test('all existing and new companies use BARO current system defaults and cannot return to a private policy',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const {db}=f,s=await seedChangeApproval(db);
  await db.organization.update({where:{id:1},data:{name:'BARO GARMENT',type:'MANUFACTURER'}});
  await db.organization.create({data:{id:1845,name:'DEX',type:'SERVICE'}});
  const makeGrades=async(orgId)=>{
   const set=await db.employeeGradeSet.create({data:{orgId,code:'TEST',name:'Company grades'}}),grades={};
   for(const code of ['CL1','CL2','CL3','ADMIN'])grades[code]=await db.employeeGrade.create({data:{orgId,setId:set.id,code,name:code,nameKo:code,nameEn:code,nameVi:code,sortOrder:Object.keys(grades).length}});
   return grades;
  };
  const dex=await makeGrades(1845),third=await makeGrades(s.other.id);
  const admin=await db.employee.create({data:{orgId:s.other.id,name:'Third admin',orgRole:'ADMIN',gradeId:third.ADMIN.id,status:'ACTIVE'}});
  await f.pg.exec(original);await f.pg.exec(migration);
  await f.pg.exec(readFileSync('backend/prisma/migrations/20261206010000_invoice_registration_approval/migration.sql','utf8'));
  await f.pg.exec(readFileSync('backend/prisma/migrations/20261208030000_shipping_deletion_approval/migration.sql','utf8'));
  await db.systemSetting.create({data:{key:'APPROVAL_POLICY:INVENTORY:CREATE:'+s.other.id,value:{revision:99,drafterRoles:['ADMIN'],stages:[]}}});
  await db.systemSetting.create({data:{key:'APPROVAL_MODE:INVENTORY:CREATE:'+s.other.id,value:{mode:'LOCAL'}}});
  const oldLocal=await db.systemSetting.findUnique({where:{key:'APPROVAL_POLICY:INVENTORY:CREATE:'+s.other.id}});
  await f.pg.exec(readFileSync('backend/prisma/migrations/20261214060000_shipping_create_update_approval/migration.sql','utf8'));
  await f.pg.exec(readFileSync('backend/prisma/migrations/20261214070000_inventory_update_approval/migration.sql','utf8'));
  await f.pg.exec(readFileSync('backend/prisma/migrations/20261216010000_leave_request_actions/migration.sql','utf8'));
  const subjects=approvalMenus.flatMap(menu=>approvalOperations(menu).map(operation=>({menu,operation}))),before=new Map();
  for(const {menu,operation} of subjects){const [row]=await db.$queryRaw`SELECT baro_approval_portable(baro_approval_effective(1,${menu}::text,${operation}::text,true),1) AS policy`;before.set(menu+operation,(menu==='INVENTORY'&&operation==='UPDATE'||menu==='WORK_TIME'&&operation!=='CREATE')?(await db.systemSetting.findUnique({where:{key:'APPROVAL_DEFAULT:'+menu+':'+operation}})).value.policy:row.policy);}
  const globalSql=readFileSync('backend/prisma/migrations/20261210030000_all_company_approval_defaults/migration.sql','utf8');
  await f.pg.exec(globalSql);
  for(const {menu,operation} of subjects){
   const stored=await db.systemSetting.findUnique({where:{key:'APPROVAL_DEFAULT:'+menu+':'+operation}});
   assert.deepEqual(stored.value.policy,before.get(menu+operation));if(menu!=='SHIPPING'||operation==='DELETE')assert.equal(stored.value.sourceOrgId,1);
   for(const orgId of [1,1845,s.other.id]){const effective=await approvalActionSettings(db,orgId,menu,operation);assert.equal(effective.value.source,'SYSTEM');assert.equal(effective.value.synchronized,true);assert.equal(effective.value.revision,stored.value.revision);}
  }
  assert.deepEqual(await db.systemSetting.findUnique({where:{key:oldLocal.key}}),oldLocal,'private originals remain intact but inactive');
  const current=(await approvalActionSettings(db,s.other.id,'INVENTORY','CREATE')).value;
  const settings={revision:current.revision,drafterRoles:['ADMIN','ACCOUNTANT'],stages:[{role:'ACCOUNTANT',gradeId:third.CL2.id,gradeMatch:'MINIMUM'}]};
  await saveApprovalActionBatch(db,s.other.id,admin.id,[{menu:'INVENTORY',operation:'CREATE',settings}]);
  assert.equal((await approvalActionSettings(db,1,'INVENTORY','CREATE')).value.stages[0].gradeId,s.people.senior.gradeId);
  assert.equal((await approvalActionSettings(db,1845,'INVENTORY','CREATE')).value.stages[0].gradeId,dex.CL2.id);
  await assert.rejects(saveApprovalActionBatch(db,s.other.id,admin.id,[{menu:'INVENTORY',operation:'CREATE',settings}]),/APPROVAL_SETTINGS_CHANGED/);
  const future=await db.organization.create({data:{name:'Future company',type:'MANUFACTURER'}}),futureGrades=await makeGrades(future.id);
  const futurePolicy=(await approvalActionSettings(db,future.id,'INVENTORY','CREATE')).value;
  assert.equal(futurePolicy.synchronized,true);assert.equal(futurePolicy.stages[0].gradeId,futureGrades.CL2.id);
  const missing=await db.organization.create({data:{name:'No matching grades',type:'MANUFACTURER'}});
  assert.equal((await approvalActionSettings(db,missing.id,'INVENTORY','CREATE')).value.stages[0].gradeId,-1,'missing matching grade never becomes unrestricted');
  const routes=new Map();registerSystemApprovalDefaults({get:(p,h)=>routes.set('GET '+p,h),put:(p,h)=>routes.set('PUT '+p,h)},db,{requireOrgRole:async()=>({organization:{id:s.other.id}}),actorId:()=>admin.id});
  await assert.rejects(routes.get('PUT /approval-action-settings/source')({body:{menu:'INVENTORY',operation:'CREATE',revision:current.revision+1,mode:'LOCAL'}},{json(){}}),/APPROVAL_SHARED_SOURCE_FIXED/);
  const finalDefaults=await db.systemSetting.findMany({where:{key:{startsWith:'APPROVAL_DEFAULT:'}},orderBy:{key:'asc'}});
  await f.pg.exec(globalSql);assert.deepEqual(await db.systemSetting.findMany({where:{key:{startsWith:'APPROVAL_DEFAULT:'}},orderBy:{key:'asc'}}),finalDefaults);
  assert.equal((await db.$queryRaw`SELECT baro_delete_policy_ready() AS ready`)[0].ready,true);
 }finally{await f.close();}
});
