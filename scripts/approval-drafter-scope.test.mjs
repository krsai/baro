import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {matchesApprovalDrafter,hasApprovalRole}=require('../backend/dist/services/approvalDrafterScope');
const {validateApprovalSettings,canDraftExpense,defaultApprovalSettings}=require('../backend/dist/services/expenseApproval');
const {validateApprovalRules,resolveApprovalRules}=require('../backend/dist/services/approvalRules');
const {Prisma}=require('../backend/node_modules/@prisma/client');

const grades=[
 {id:1,orgId:7,setId:10,sortOrder:1,isActive:true,set:{isActive:true}},
 {id:2,orgId:7,setId:10,sortOrder:2,isActive:true,set:{isActive:true}},
 {id:3,orgId:7,setId:10,sortOrder:3,isActive:true,set:{isActive:true}},
 {id:4,orgId:7,setId:11,sortOrder:4,isActive:true,set:{isActive:true}},
 {id:5,orgId:8,setId:10,sortOrder:5,isActive:true,set:{isActive:true}},
 {id:6,orgId:7,setId:10,sortOrder:6,isActive:false,set:{isActive:true}},
 {id:7,orgId:7,setId:10,sortOrder:7,isActive:true,set:{isActive:false}},
];
const db={employee:{findMany:async()=>[]},employeeGrade:{findFirst:async({where})=>grades.find(row=>row.id===where.id&&row.orgId===where.orgId&&row.isActive&&row.set.isActive)}};
const admin=gradeId=>({id:100,orgId:7,status:'ACTIVE',orgRole:'ADMIN',gradeId});

test('administrator drafter migration is idempotent and rolls back without weakening other inventory guards',async()=>{
 let previous,after;
 const version='20261201020000_admin_drafter_roles';
 const f=await changeApprovalFixture({beforeMigration:async(f,migration)=>{
  if(migration.version===version)previous=(await f.pg.query("SELECT pg_get_functiondef('baro_inventory_approval_guard()'::regprocedure) AS definition")).rows[0].definition;
  else if(previous&&!after)after=(await f.pg.query("SELECT pg_get_functiondef('baro_inventory_approval_guard()'::regprocedure) AS definition")).rows[0].definition;
 }});
 try{
  const definition=async()=>(await f.pg.query("SELECT pg_get_functiondef('baro_inventory_approval_guard()'::regprocedure) AS definition")).rows[0].definition;
  const latest=await definition();
  assert.ok(previous&&!previous.includes('baro_approval_role_allowed'));
  assert.ok(after.includes('baro_approval_role_allowed'));
  assert.equal(after.replaceAll('baro_approval_role_allowed(NEW.policy->\'config\'->\'drafterRoles\',"orgRole"::text)',`NEW.policy->'config'->'drafterRoles' ? "orgRole"::text`).replaceAll('baro_approval_role_allowed(NEW.policy->\'drafterRoles\',"orgRole"::text)',`NEW.policy->'drafterRoles' ? "orgRole"::text`),previous);
  const migration=readFileSync(`backend/prisma/migrations/${version}/migration.sql`,'utf8');
  await f.pg.exec(migration);await f.pg.exec(migration);assert.equal(await definition(),latest,'replaying the old migration preserves later guards');
  await f.pg.exec('BEGIN');await f.pg.exec(previous);await f.pg.exec('DROP FUNCTION baro_approval_role_allowed(jsonb,text)');
  assert.equal(await definition(),previous);await f.pg.exec('ROLLBACK');assert.equal(await definition(),latest);
  const result=await f.pg.query(`SELECT baro_approval_role_allowed('["ACCOUNTANT"]','ADMIN') AS admin,baro_approval_role_allowed('["ACCOUNTANT"]','OPERATOR') AS operator`);
  assert.deepEqual(result.rows,[{admin:true,operator:false}]);
 }finally{await f.close();}
});

test('administrators inherit each drafter role but retain exact and minimum grade boundaries',async()=>{
 for(const role of ['ALL','ADMIN','OPERATOR','ACCOUNTANT','WORKER']){
  assert.equal(await matchesApprovalDrafter(db,7,admin(null),{role,gradeId:null}),true);
  for(const gradeId of [1,2,3,4,5,6,7,null])assert.equal(await matchesApprovalDrafter(db,7,admin(gradeId),{role,gradeId:2,gradeMatch:'MINIMUM'}),[2,3].includes(gradeId));
  assert.equal(await matchesApprovalDrafter(db,7,admin(3),{role,gradeId:2}),false,'old exact scopes keep exact semantics');
 }
 assert.equal(await matchesApprovalDrafter(db,8,admin(2),{role:'ACCOUNTANT',gradeId:2,gradeMatch:'MINIMUM'}),false);
 assert.equal(await matchesApprovalDrafter(db,7,{...admin(3),orgRole:'OPERATOR'},{role:'ACCOUNTANT',gradeId:null}),false);
 assert.equal(hasApprovalRole(['ACCOUNTANT'],'ADMIN'),true);
 assert.equal(hasApprovalRole(['ACCOUNTANT'],'WORKER'),false);
});

test('minimum drafter grades survive validation and select the same amount rule for accountant and admin',async()=>{
 const scope={role:'ACCOUNTANT',gradeId:2,gradeMatch:'MINIMUM'};
 const rule={id:'accountant-senior',name:'Accountant senior',drafterRole:scope.role,drafterGradeId:scope.gradeId,drafterGradeMatch:scope.gradeMatch,currency:'USD',min:'0',max:'1000',stages:[]};
 const config=await validateApprovalSettings(db,7,{...defaultApprovalSettings(),revision:0,drafterScope:scope,rules:[rule]});
 assert.deepEqual(config.drafterScope,scope);assert.equal(config.rules[0].drafterGradeMatch,'MINIMUM');
 const totals=new Map([['USD',new Prisma.Decimal('100')]]);
 for(const role of ['ACCOUNTANT','ADMIN']){
  const actor={...admin(3),orgRole:role};
  assert.equal(await canDraftExpense(actor,config,db,7),true);
  assert.deepEqual((await resolveApprovalRules(db,7,actor,totals,config,undefined,false)).policy.ruleIds,[rule.id]);
 }
 assert.equal(await canDraftExpense(admin(1),config,db,7),false);
 const own={...rule,id:'admin',drafterRole:'ADMIN'};
 assert.deepEqual((await resolveApprovalRules(db,7,admin(3),totals,{...config,rules:[rule,own]},undefined,false)).policy.ruleIds,['admin']);
 for(const changed of [{...rule,drafterGradeMatch:'UNKNOWN'},{...rule,drafterGradeId:null},{...rule,drafterGradeId:5}])await assert.rejects(validateApprovalRules(db,7,[changed]));
 await assert.rejects(validateApprovalSettings(db,7,{...defaultApprovalSettings(),drafterScope:{role:'ACCOUNTANT',gradeId:null,gradeMatch:'MINIMUM'}}));
});
