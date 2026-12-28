import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {personalProfileEmployee}=require('../backend/dist/employees/personalProfile');

test('personal information resolves the current company employee, even with the same login in other companies',async()=>{
 const rows=[{id:1,orgId:1,status:'ACTIVE',phone:'Other company'},{id:125,orgId:1845,status:'ACTIVE',phone:'DEX contact'}];
 for(const row of rows){row.orgRole='OPERATOR';row.organization={type:'MANUFACTURER'};}
 const db={systemSetting:{findUnique:async()=>({value:{__schemaVersion:21,MANUFACTURER:{OPERATOR:[]}}})},employee:{findFirst:async({where})=>rows.find(row=>Object.entries(where).every(([key,value])=>key==='organization'||row[key]===value))}};
 assert.equal((await personalProfileEmployee(db,{organization:{id:1845},employee:rows[1]})).phone,'DEX contact');
 for(const employee of [null,rows[0],{...rows[1],status:'INACTIVE'}])
  await assert.rejects(personalProfileEmployee(db,{organization:{id:1845},employee}),/ACTIVE_EMPLOYEE_REQUIRED/);
 rows[1].status='INACTIVE';
 await assert.rejects(personalProfileEmployee(db,{organization:{id:1845},employee:{id:125,orgId:1845,status:'ACTIVE'}}),/ACTIVE_EMPLOYEE_REQUIRED/);
});

test('fixed personal settings keep company, role and feedback checks separate',async()=>{
 const {independentMenuActor}=require('../backend/dist/services/independentMenuAccess');
 for(const type of ['MANUFACTURER','SERVICE','BRAND'])for(const orgRole of ['ADMIN','ACCOUNTANT','OPERATOR','WORKER']){
  const employee={id:125,orgId:1845,status:'ACTIVE',orgRole};
  const context={organization:{id:1845},employee};
  let reads=0;
  const db={
   systemSetting:{findUnique:async()=>{reads++;return {value:{__schemaVersion:22,[type]:{[orgRole]:[]}}};}},
   employee:{findFirst:async({where})=>{
    assert.equal(where.orgId,employee.orgId);
    assert.equal(where.id,employee.id);
    assert.equal(where.status,'ACTIVE');
    if(where.organization)assert.deepEqual(where.organization,{isActive:true,ownerOrgId:null});
    return {...employee,organization:{type}};
   }},
  };
  assert.equal((await personalProfileEmployee(db,context)).id,employee.id);
  assert.equal(reads,0);
  await assert.rejects(independentMenuActor(db,1845,125,'EMPLOYEE_FEEDBACK'),/MENU_ACCESS_DENIED/);
  await assert.rejects(independentMenuActor(db,1845,125,'FEEDBACK_INBOX'),/MENU_ACCESS_DENIED/);
  db.employee.findFirst=async({where})=>where.organization?null:employee;
  await assert.rejects(personalProfileEmployee(db,context),/MENU_ACCESS_DENIED/);
 }
});

test('profile saves require a complete read, matching account confirmation and an unchanged employee',async()=>{
 const {profileResponse,savePersonalProfile}=require('../backend/dist/employees/personalProfile');
 const {changeApprovalFixture,seedChangeApproval}=await import('./helpers/change-approval-fixture.mjs');
 const fixture=await changeApprovalFixture({registration:true});
 try{
  const {db}=fixture;
  const {people,company}=await seedChangeApproval(db);
  const read=()=>db.employee.findUniqueOrThrow({where:{id:people.admin.id}});
  const initial=await read();
  assert.equal(initial.orgId,company.id);
  const {revision}=profileResponse(initial);
  const save=body=>savePersonalProfile(db,initial,body);
  await assert.rejects(save({phone:''}),/PROFILE_CHANGED/);
  await assert.rejects(save({revision,bankAccountNumber:'0123'}),/ACCOUNT_CONFIRMATION_REQUIRED/);
  await assert.rejects(save({revision,bankAccountNumber:'0123',accountConfirmation:'123'}),/ACCOUNT_CONFIRMATION_REQUIRED/);
  const saved=await save({revision,bankAccountNumber:'0123',accountConfirmation:'0123',orgRole:'WORKER'});
  assert.equal(saved.bankAccountNumber,'0123');
  assert.notEqual(saved.revision,revision);
  const current=await read();
  assert.equal(current.orgRole,initial.orgRole);
  assert.equal(current.phone,initial.phone);
  await assert.rejects(savePersonalProfile(db,current,{revision,name:'Stale'}),/PROFILE_CHANGED/);
  await assert.rejects(save({revision,name:'Racing write'}),/PROFILE_CHANGED/);
  assert.equal((await read()).name,initial.name);
  const removal={revision:saved.revision,bankAccountNumber:''};
  await assert.rejects(savePersonalProfile(db,current,removal),/ACCOUNT_CONFIRMATION_REQUIRED/);
  assert.equal((await savePersonalProfile(db,current,{...removal,confirmRemoval:true})).bankAccountNumber,null);
 }finally{await fixture.close();}
});
