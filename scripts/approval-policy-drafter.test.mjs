import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {policyDrafterScope,rolesForDrafterScope,policyDrafterRoles} from '../frontend/src/utils/approvalPolicyDrafter.mjs';
const require=createRequire(import.meta.url);
const {saveApprovalActionBatch,approvalActionSettings}=require('../backend/dist/services/approvalActions');
const {canDraftApprovalPolicy}=require('../backend/dist/services/approvalDrafterScope');
const {resolveInventoryApproval}=require('../backend/dist/services/inventoryApprovalPolicy');
const {registerMaterialRegistrationRoutes}=require('../backend/dist/services/materialRegistration');
const {registerWorkTimeRoutes,submitWorkTimeRequest}=require('../backend/dist/services/workTimeRequests');

test('legacy role combinations are rendered without widening permission or silently converting saved settings',()=>{
 const worker=policyDrafterRoles(true),ordinary=policyDrafterRoles(false);
 for(const roles of [['ADMIN'],['ADMIN','OPERATOR'],['ADMIN','ACCOUNTANT'],['ADMIN','WORKER'],worker]){
  const form={drafterRoles:roles},before=JSON.stringify(form),scope=policyDrafterScope(form,worker);
  assert.deepEqual(rolesForDrafterScope(scope,worker).sort(),[...roles].sort());assert.equal(JSON.stringify(form),before);
 }
 assert.equal(policyDrafterScope({drafterRoles:['ADMIN','OPERATOR','ACCOUNTANT']},worker).role,'LEGACY');
 assert.equal(policyDrafterScope({drafterRoles:ordinary},ordinary).role,'ALL');
});

test('inventory, material and leave share role/grade drafting boundaries, atomic settings, DB guards and legacy compatibility',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const {db}=f,s=await seedChangeApproval(db),org=s.company.id,admin=s.people.admin.id;
  await db.systemSetting.upsert({where:{key:'ROLE_ACCESS_POLICY'},create:{key:'ROLE_ACCESS_POLICY',value:{SERVICE:Object.fromEntries(['ADMIN','OPERATOR','ACCOUNTANT','WORKER'].map(role=>[role,['WORK_TIME']]))}},update:{}});
  const scope={role:'ACCOUNTANT',gradeId:s.people.senior.gradeId,gradeMatch:'MINIMUM'};
  const subjects=[['INVENTORY','CREATE'],['INVENTORY','DELETE'],['MATERIAL','CREATE'],['WORK_TIME','CREATE']];
  for(const [menu,operation] of subjects){
   const current=(await approvalActionSettings(db,org,menu,operation)).value;
   const settings={revision:current.revision,drafterScope:scope,stages:menu==='MATERIAL'?[{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]:[],...(menu==='WORK_TIME'?{proxyRoles:['ADMIN','ACCOUNTANT'],approverIds:[s.people.admin.id]}: {})};
   const [saved]=await saveApprovalActionBatch(db,org,admin,[{menu,operation,settings}]);
   assert.deepEqual(saved.settings.drafterScope,scope);assert.deepEqual(saved.settings.drafterRoles,['ADMIN','ACCOUNTANT']);
   const policy=(await approvalActionSettings(db,org,menu,operation)).value;
   for(const [actor,expected] of [[s.people.junior,false],[s.people.senior,true],[s.people.lead,true],[s.people.admin,true]]){
    assert.equal(await canDraftApprovalPolicy(db,org,actor,policy),expected);
    const [sql]=await db.$queryRawUnsafe('SELECT baro_policy_drafter_matches($1::integer,$2::integer,$3::jsonb) AS allowed',org,actor.id,JSON.stringify(policy));
    assert.equal(sql.allowed,expected,menu+' SQL grade boundary');
   }
   await assert.rejects(saveApprovalActionBatch(db,org,admin,[{menu,operation,settings:{...settings,revision:policy.revision,drafterRoles:['ADMIN'],drafterScope:undefined}}]),/APPROVAL_SETTINGS_CHANGED/,'old clients cannot remove a grade restriction');
   const otherSet=await db.employeeGradeSet.create({data:{orgId:s.other.id,code:menu+operation,name:'Other'}});
   const foreign=await db.employeeGrade.create({data:{orgId:s.other.id,setId:otherSet.id,code:'FOREIGN_'+menu+operation,name:'Foreign',nameKo:'Foreign',nameEn:'Foreign',nameVi:'Foreign',sortOrder:99}});
   const before=JSON.stringify((await approvalActionSettings(db,org,menu,operation)).value);
   await assert.rejects(saveApprovalActionBatch(db,org,admin,[{menu,operation,settings:{...settings,revision:policy.revision,drafterScope:{...scope,gradeId:foreign.id}}}]),/INVALID_APPROVAL_RULE/);
   assert.equal(JSON.stringify((await approvalActionSettings(db,org,menu,operation)).value),before);
  }
  const lowAdmin=await db.employee.create({data:{orgId:org,name:'Lower grade admin',orgRole:'ADMIN',gradeId:s.people.junior.gradeId,status:'ACTIVE'}});
  const separate=await db.employeeGradeSet.create({data:{orgId:org,code:'SEPARATE',name:'Separate grade hierarchy'}});
  const unrelated=await db.employeeGrade.create({data:{orgId:org,setId:separate.id,code:'HIGH',name:'Other high',nameKo:'Other high',nameEn:'Other high',nameVi:'Other high',sortOrder:999}});
  const wrongSet=await db.employee.create({data:{orgId:org,name:'Different grade set',orgRole:'ACCOUNTANT',gradeId:unrelated.id,status:'ACTIVE'}});
  const inv=(await approvalActionSettings(db,org,'INVENTORY','CREATE')).value;
  for(const actor of [lowAdmin,wrongSet]){assert.equal(await canDraftApprovalPolicy(db,org,actor,inv),false);await assert.rejects(resolveInventoryApproval(db,org,actor.id,'CREATE',undefined,{},true),/INVENTORY_DRAFTER_NOT_ALLOWED/);}
  const routes=new Map(),app=Object.fromEntries(['get','post','put'].map(method=>[method,(p,h)=>routes.set(method+p,h)]));
  registerMaterialRegistrationRoutes(app,db,async()=>({orgId:org,actorId:s.people.junior.id}));
  await assert.rejects(routes.get('get/material-items/registration-preview')({query:{}},{json(){}}),/INVENTORY_DRAFTER_NOT_ALLOWED/);
  registerWorkTimeRoutes(app,db,{requireOrgRole:async()=>({organization:{id:org}}),actorId:()=>s.people.junior.id});
  let catalog;await routes.get('get/work-time/catalog')({},{json(value){catalog=value;}});assert.equal(catalog.canDraft,false);assert.equal(catalog.canProxy,true);
  const leave=(await approvalActionSettings(db,org,'WORK_TIME','CREATE')).value;
  for(const employeeId of [s.people.junior.id])await assert.rejects(submitWorkTimeRequest(db,org,s.people.junior.id,{clientKey:randomUUID(),policyRevision:leave.revision,employeeId,kind:'ANNUAL_AM',startDate:'2030-01-07',endDate:'2030-01-07',reason:'Boundary test'}),/WORK_TIME_ACCESS_DENIED/,'self submissions still obey the actual drafter grade');
  // Malformed direct inserts are rejected before policy resolution; service-level
  // self submissions above separately exercise the actual grade boundary.
  // Direct inserts cannot bypass the same restrictions, including no-line or
  // automatic approval paths. Reject before any business row/FK is written.
  await assert.rejects(db.$executeRawUnsafe('INSERT INTO "MaterialRegistrationRequest"(id,"orgId","drafterId",payload,policy,"requestHash","baseId") VALUES($1,$2,$3,\'{}\',\'{}\',\'test\',$4)',randomUUID(),org,s.people.junior.id,s.code.baseId),/INVENTORY_DRAFTER_NOT_ALLOWED/);
  await assert.rejects(db.$executeRawUnsafe('INSERT INTO "InventoryApprovalRequest"(id,"orgId","drafterId","movementId",operation,"targetRevision","clientKey","requestHash",policy) VALUES($1,$2,$3,$4,\'CREATE\',0,$5,\'test\',\'{}\')',randomUUID(),org,s.people.junior.id,randomUUID(),randomUUID()),/INVENTORY_DRAFTER_NOT_ALLOWED/);
  await assert.rejects(db.$executeRawUnsafe('INSERT INTO "WorkTimeRequest"(id,"orgId","drafterId") VALUES($1,$2,$3)',randomUUID(),org,s.people.junior.id),/WORK_TIME_INVALID_INPUT/);
  const exact={...inv,drafterScope:{...scope,gradeMatch:'EXACT'}};
  assert.equal(await canDraftApprovalPolicy(db,org,s.people.senior,exact),true);assert.equal(await canDraftApprovalPolicy(db,org,s.people.admin,exact),false);
  assert.equal(await canDraftApprovalPolicy(db,org,s.people.junior,{drafterRoles:['ACCOUNTANT']}),true,'unchanged legacy roles keep their previous meaning');
  const sql=readFileSync('backend/prisma/migrations/20261205020000_approval_drafter_scope/migration.sql','utf8');await f.pg.exec(sql);await f.pg.exec(sql);
 }finally{await f.close();}
});
