import test from 'node:test';
import assert from 'node:assert/strict';
import {canManagePageSettings} from '../frontend/src/utils/settingsAccess.mjs';
import {loadSourceBindings} from './helpers/source-bindings.mjs';
import {createRequire} from 'node:module';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';

test('page settings fail closed and only admit the current workspace administrator', () => {
  for (const activeProfile of [null, {}, {entryType:'ORG',orgRole:'OPERATOR'}, {entryType:'ORG',orgRole:'ACCOUNTANT'}, {entryType:'ORG',orgRole:'WORKER'}, {entryType:'SYSTEM',systemRole:'USER',orgRole:'ADMIN'}, {entryType:'ONBOARDING',orgRole:'ADMIN'}]) {
    assert.equal(Boolean(canManagePageSettings({activeProfile})),false);
  }
  assert.equal(Boolean(canManagePageSettings(null)),false);
  assert.equal(canManagePageSettings({activeProfile:{entryType:'ORG',orgRole:'ADMIN'}}),true);
  assert.equal(canManagePageSettings({activeProfile:{entryType:'SYSTEM',systemRole:'SYSTEM_ADMIN'}}),true);
});

test('payroll target settings reject operators and accountants in the service layer', async () => {
  const require=createRequire(import.meta.url);
  const {listManagementTargets,saveManagementTargets}=require('../backend/dist/services/managementTargets');
  const f=await changeApprovalFixture();
  try {
    const s=await seedChangeApproval(f.db);
    for(const role of ['OPERATOR','ACCOUNTANT','WORKER']) {
      const actor=await f.db.employee.create({data:{orgId:s.company.id,name:role,orgRole:role,status:'ACTIVE',gradeId:s.people.admin.gradeId}});
      for(const kind of ['PAYABLE','EVIDENCE']) {
        await assert.rejects(listManagementTargets(f.db,s.company.id,actor.id,kind,{excluded:'false'}),/PAYROLL_PAYABLE_ACCESS_DENIED/);
        await assert.rejects(saveManagementTargets(f.db,s.company.id,actor.id,kind,{rows:[{id:1,excluded:true,revision:0,snapshotRevision:0,clientKey:'admin-settings-test'}]}),/PAYROLL_PAYABLE_ACCESS_DENIED/);
      }
    }
  } finally {await f.close();}
});

test('attendance settings reject non-admin direct requests before accessing data', async () => {
  for (const role of ['ADMIN','OPERATOR','ACCOUNTANT','WORKER']) {
    const calls=[];
    const {getPayrollSettingsController,updatePayrollSettingsController}=loadSourceBindings('backend/src/payroll/payroll.controller.ts',['getPayrollSettingsController','updatePayrollSettingsController'],{
      requireOrgRole:async(req,res,options)=>options.allowedRoles.includes(role)?{organization:{id:7}}:null,
      getPayrollSettings:async()=>{calls.push('get');return {};},
      updatePayrollSettings:async()=>{calls.push('put');return {};},
      companyBusinessTimeZone:()=> 'Asia/Saigon',
    });
    const req={query:{},body:{}},res={json:()=>{}};
    await getPayrollSettingsController(req,res);
    await updatePayrollSettingsController(req,res);
    assert.deepEqual(calls,role==='ADMIN'?['get','put']:[]);
  }
});
