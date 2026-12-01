import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {actualCompanyMenuBlueprint} from './helpers/company-menu-fixture.mjs';
import {loadSourceBindings} from './helpers/source-bindings.mjs';
import {companyMenuBlueprint,companyMenuRoleState} from '../frontend/src/utils/companyMenuContract.mjs';
import {canAccessPath,resolveFeatureByPath} from '../frontend/src/utils/accessControl.js';
import {getDefaultRoleAccessPolicy,getPolicyFeatures,ROLE_ACCESS_POLICY_SCHEMA_VERSION} from '../frontend/src/utils/roleAccessPolicyCore.mjs';
const require=createRequire(import.meta.url);
const {registerBankLedgerRoutes}=require('../backend/dist/services/bankLedger');
const roles=['ADMIN','OPERATOR','ACCOUNTANT','WORKER'],types=['MANUFACTURER','SERVICE'];
const flatten=nodes=>nodes.flatMap(node=>node.type==='group'?flatten(node.children):[node]);
const rawFlatten=nodes=>nodes.flatMap(node=>node.isParent?rawFlatten(node.children):[node]);
const {buildMenuTree,mergeMenus}=loadSourceBindings('frontend/src/pages/App/system/AccessPolicyBoard.jsx',['buildMenuTree','mergeMenus'],{resolveFeatureByPath,NON_EDITABLE_FEATURE_KEYS:new Set(['SUBSCRIPTION','SYSTEM_SETTING','SYSTEM_ONBOARDING','ATTRIBUTE'])});
const empty=()=>({__schemaVersion:ROLE_ACCESS_POLICY_SCHEMA_VERSION,...Object.fromEntries(types.map(type=>[type,Object.fromEntries(roles.map(role=>[role,[]]))]))});

test('SYSTEM permission rows contain every actual company menu, including SERVICE account overview after regrouping',()=>{
 const original=actualCompanyMenuBlueprint(true);
 const trees=types.map(type=>buildMenuTree(companyMenuBlueprint(original,key=>key,type),'root',type)),merged=flatten(mergeMenus(...trees));
 for(const type of types){
  const expected=rawFlatten(companyMenuBlueprint(original,key=>key,type)).map(node=>node.path).filter(path=>!['SUBSCRIPTION','SYSTEM_SETTING','SYSTEM_ONBOARDING','ATTRIBUTE'].includes(resolveFeatureByPath(path)));
  const actual=merged.filter(row=>row.industryNodes?.[type]).map(row=>row.path);
  assert.deepEqual(actual.sort(),expected.sort(),type);
 }
 assert.ok(merged.find(row=>row.path==='/account-overview').industryNodes.SERVICE);
 assert.equal(merged.find(row=>row.path==='/revenue-analysis').industryNodes.SERVICE,undefined);
});

test('every role cell uses actual URL access, including inherited administrator and partial merged-menu permissions',()=>{
 const original=actualCompanyMenuBlueprint(true),catalog=flatten(mergeMenus(...types.map(type=>buildMenuTree(companyMenuBlueprint(original,key=>key,type),'root',type))));
 const policies=[getDefaultRoleAccessPolicy(),empty()];
 for(const type of types)for(const role of roles)for(const feature of getPolicyFeatures()){
  const policy=empty();policy[type][role]=[feature];policies.push(policy);
 }
 for(const policy of policies)for(const type of types)for(const role of roles)for(const row of catalog){
  const node=row.industryNodes?.[type],state=companyMenuRoleState(node,type,role,policy);
  const paths=node?.permissionOptions.length?node.permissionOptions.map(option=>option.path):node?[node.path]:[];
  const runtime=paths.some(path=>canAccessPath(path,{isAuthenticated:true,accessProfile:{entryType:'ORG',orgType:type,orgRole:role,accessPolicy:policy}}));
  assert.equal(state.allowed,runtime,`${type}/${role}/${row.path}`);
 }
 const policy=empty();policy.SERVICE.ACCOUNTANT=['ACCOUNT_OVERVIEW'];
 const account=catalog.find(row=>row.path==='/account-overview').industryNodes.SERVICE;
 assert.deepEqual(companyMenuRoleState(account,'SERVICE','ADMIN',policy),{supported:true,allowed:true,eligible:true,inherited:true,partial:false});
 const partner=catalog.find(row=>row.path==='/business-partner').industryNodes.MANUFACTURER;
 policy.MANUFACTURER.OPERATOR=['CUSTOMER'];assert.equal(companyMenuRoleState(partner,'MANUFACTURER','OPERATOR',policy).partial,true);
 policy.SERVICE.OPERATOR=['BANK_LEDGER'];const ledger=catalog.find(row=>row.path==='/bank-ledger').industryNodes.SERVICE;
 assert.equal(companyMenuRoleState(ledger,'SERVICE','OPERATOR',policy).eligible,false);
});

test('account overview API follows the same effective role grant as its menu and SYSTEM table',async()=>{
 for(const type of types)for(const role of roles)for(const granted of [true,false]){
  const policy=empty();if(granted)policy[type][role==='ADMIN'?'ACCOUNTANT':role]=['ACCOUNT_OVERVIEW'];
  const handlers=new Map();let reached=false,status;
  registerBankLedgerRoutes(new Proxy({},{get:(_,method)=>(path,handler)=>handlers.set(method+' '+path,handler)}),{$transaction:async()=>{reached=true;throw Error('REPORT_REACHED');}},{requireOrgRole:async()=>({organization:{id:17,type},employee:{id:23,orgRole:role},requesterEmail:'fixture@example.test'}),loadPolicy:async()=>({policy})});
  try{await handlers.get('get /bank-ledger/overview')({query:{}},{status(code){status=code;return this;},json(){}});}catch(error){assert.equal(error.message,'REPORT_REACHED');}
  assert.equal(reached,granted,`${type}/${role}/${granted}`);if(!granted)assert.equal(status,403);
 }
});
