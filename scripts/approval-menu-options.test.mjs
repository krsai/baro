import {ROLE_ACCESS_POLICY_SCHEMA_VERSION} from '../frontend/src/utils/roleAccessPolicyCore.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import path from 'node:path';

const source=readFileSync('frontend/src/utils/approvalMenuOptions.js','utf8').replace("'./accessControl'",JSON.stringify(pathToFileURL(path.resolve('frontend/src/utils/accessControl.js')).href));
const {approvalMenuOptions}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
// Use explicit accountant grants; ADMIN inherits other roles' enabled menus.
const auth=(orgType,features)=>({isAuthenticated:true,accessProfile:{entryType:'ORG',orgType,orgRole:'ACCOUNTANT',industryMenuFeatures:[],accessPolicy:{__schemaVersion:ROLE_ACCESS_POLICY_SCHEMA_VERSION,[orgType]:{ACCOUNTANT:features}}}});
test('approval subjects follow company menu access and retain system defaults',()=>{
  assert.deepEqual(approvalMenuOptions(auth('SERVICE',['FREIGHT'])),[]);
  assert.deepEqual(approvalMenuOptions(auth('SERVICE',['SHIPPING_REQUEST'])),['SHIPPING']);
  assert.deepEqual(approvalMenuOptions(auth('MANUFACTURER',['SHIPPING_REQUEST'])),['SHIPPING']);
  const forwarder=auth('SERVICE',['OUTSOURCING_RECORD','BANK_LEDGER','INVOICE','WORK_TIME','APPROVAL_SETTINGS']);
  assert.deepEqual(approvalMenuOptions(forwarder),['EXPENSE','BANK_LEDGER','INVOICE','WORK_TIME']);
  assert.ok(approvalMenuOptions(auth('MANUFACTURER',['INVENTORY_MOVEMENTS'])).includes('INVENTORY'));
  assert.deepEqual(approvalMenuOptions(auth('SERVICE',['BANK_LEDGER'])),['BANK_LEDGER']);
  assert.deepEqual(approvalMenuOptions(auth('SERVICE',[])),[]);
  assert.deepEqual(approvalMenuOptions({},true),['EXPENSE','BANK_LEDGER','INVOICE','WORK_TIME','INVENTORY','MATERIAL','SHIPPING']);
});


test('approval options follow the live sidebar tree including nested group and child reordering',()=>{
 const tree=[{children:[{path:'/inventory/movements'},{path:'/inventory/stock'},{path:'/inventory/materials'}]},{children:[{path:'/invoices'},{path:'/outsourcing-record'},{path:'/bank-ledger'}]},{children:[{path:'/work-time'}]}];
 assert.deepEqual(approvalMenuOptions({},true,tree),['INVENTORY','MATERIAL','INVOICE','EXPENSE','BANK_LEDGER','WORK_TIME','SHIPPING']);
 const reordered=[tree[2],{children:[{path:'/bank-ledger'},{path:'/outsourcing-record'},{path:'/invoices'}]},tree[0]];
 assert.deepEqual(approvalMenuOptions({},true,reordered),['WORK_TIME','BANK_LEDGER','EXPENSE','INVOICE','INVENTORY','MATERIAL','SHIPPING']);
 const state=auth('SERVICE',['INVOICE','OUTSOURCING_RECORD','BANK_LEDGER','WORK_TIME']);
 const allowed=approvalMenuOptions(state);
 assert.deepEqual(approvalMenuOptions(state,false,reordered),approvalMenuOptions({},true,reordered).filter(menu=>allowed.includes(menu)));
 assert.deepEqual(approvalMenuOptions({},true,[{path:'/work-time'},{path:'/work-time'}]),['WORK_TIME','EXPENSE','BANK_LEDGER','INVOICE','INVENTORY','MATERIAL','SHIPPING']);
});
