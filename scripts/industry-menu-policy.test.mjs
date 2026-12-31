import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {canAccessPath} from '../frontend/src/utils/accessControl.js';
import {getDefaultRoleAccessPolicy,serializeRoleAccessPolicy} from '../frontend/src/utils/roleAccessPolicyCore.mjs';
import {codeDefinedMenuFeatures} from '../frontend/src/utils/industryMenuFeatures.mjs';
const require=createRequire(import.meta.url);
const {saveIndustryMenuPolicy,companyIndustryMenuFeatures,industryMenuMiddleware,industryMenuApiFeature,registerIndustryMenuRoutes}=require('../backend/dist/services/industryMenuPolicy.js');

test('code-defined company capabilities agree on server and client without reading archived toggles',async()=>{
 const db=new Proxy({},{get(){throw Error('Archived policy must not be queried');}});
 for(const type of ['MANUFACTURER','SERVICE','BRAND','SYSTEM','UNKNOWN'])assert.deepEqual((await companyIndustryMenuFeatures(db,1,type)).sort(),codeDefinedMenuFeatures(type).sort(),type);
 assert.ok((await companyIndustryMenuFeatures(db,1,'MANUFACTURER')).includes('PAYROLL'));
 assert.ok(!(await companyIndustryMenuFeatures(db,1,'SERVICE')).includes('STYLE'));
 assert.ok(!(await companyIndustryMenuFeatures(db,1,'MANUFACTURER')).includes('FREIGHT'));
});

test('archived menu masks cannot hide developed functions or expand role and company access',()=>{
 for(const type of ['MANUFACTURER','SERVICE']){
  const policy=serializeRoleAccessPolicy(getDefaultRoleAccessPolicy()),state={isAuthenticated:true,accessProfile:{entryType:'ORG',orgType:type,orgRole:'ADMIN',accessPolicy:policy,industryMenuFeatures:[]}};
  for(const path of ['/payroll','/bank-ledger','/account-overview','/work-time'])assert.equal(canAccessPath(path,state),true,path);
  for(const role of ['ADMIN','OPERATOR','ACCOUNTANT','WORKER'])state.accessProfile.accessPolicy[type][role]=[];
  for(const path of ['/payroll','/bank-ledger','/account-overview','/work-time'])assert.equal(canAccessPath(path,state),false,'existing role denials remain authoritative');
 }
 const state={isAuthenticated:true,accessProfile:{entryType:'ORG',orgType:'SERVICE',orgRole:'ADMIN',accessPolicy:serializeRoleAccessPolicy(getDefaultRoleAccessPolicy()),industryMenuFeatures:['STYLE','ORDER','INVENTORY']}};
 for(const path of ['/style','/order','/inventory/stock'])assert.equal(canAccessPath(path,state),false,'code-defined company boundary remains');
 state.accessProfile.orgType='MANUFACTURER';for(const path of ['/freight','/freight/jobs/123','/FrEiGhT/jobs/123'])assert.equal(canAccessPath(path,state),false);
 state.accessProfile.entryType='SYSTEM';state.accessProfile.systemRole='SYSTEM_ADMIN';assert.equal(canAccessPath('/freight',state),false);
});

test('independent role gates remain enforced after removal of menu-use settings',async()=>{
 for(const [path,feature]of [['/customer-production-reports','PRODUCTION_STATUS'],['/orders/shipments','ORDER'],['/orders/12/shipping-policy','ORDER'],['/shipping-requests','SHIPPING_REQUEST'],['/revenue-forecast','REVENUE_FORECAST'],['/approval-action-settings/batch','APPROVAL_SETTINGS']]){
  assert.equal(path.includes('approval-action')?'APPROVAL_SETTINGS':industryMenuApiFeature(path),feature);
  for(const permitted of [true,false]){
   let passed=false,status;
   const db=new Proxy({},{get(){throw Error('No legacy setting reads');}});
   await industryMenuMiddleware(db,async(_req,_res,options)=>{assert.equal(options.allowSystemAdmin,false);return {organization:{id:1,type:'MANUFACTURER'},employee:{orgRole:'ACCOUNTANT'}};},async scope=>{assert.equal(scope.feature,feature);return permitted;})({path,method:'PUT',query:{}},{status(code){status=code;return this;},json(){}},()=>{passed=true;});
   assert.equal(passed,permitted);if(!permitted)assert.equal(status,403);
  }
 }
});

test('real DB preserves archived menu settings, role grants and revisions without applying or rewriting them',async()=>{
 const f=await changeApprovalFixture();try{
  const {db}=f,s=await seedChangeApproval(db),archive={revision:37,fullScopeTypes:['MANUFACTURER','SERVICE'],menuSplitVersion:19,industries:{99:['DASHBOARD']},subscribers:{MANUFACTURER:[],SERVICE:[],BRAND:[]}};
  await db.systemSetting.create({data:{key:'INDUSTRY_MENU_POLICY:1',value:archive,updatedBy:'historical@example.test'}});
  const before=await db.systemSetting.findUnique({where:{key:'INDUSTRY_MENU_POLICY:1'}}),roleBefore=await db.systemSetting.findUnique({where:{key:'ROLE_ACCESS_POLICY'}});
  assert.ok((await companyIndustryMenuFeatures(db,s.company.id,'MANUFACTURER')).includes('PAYROLL'));
  assert.ok((await companyIndustryMenuFeatures(db,s.company.id,'SERVICE')).includes('SHIPPING_REQUEST'));
  assert.deepEqual(await companyIndustryMenuFeatures(db,s.other.id,'BRAND'),['STYLE','ORDER','PRODUCTION_STATUS','SHIPPING_REQUEST','PROFILE']);
  await assert.rejects(saveIndustryMenuPolicy(db,{revision:37,industries:{},subscribers:{SERVICE:[]}},'system@example.test'),error=>error.status===410&&error.message==='INDUSTRY_MENU_POLICY_RETIRED');
  assert.deepEqual(await db.systemSetting.findUnique({where:{key:'INDUSTRY_MENU_POLICY:1'}}),before);
  assert.deepEqual(await db.systemSetting.findUnique({where:{key:'ROLE_ACCESS_POLICY'}}),roleBefore);
 }finally{await f.close();}
});

test('API capability boundary and actual membership survive removal of stored menu switches',async()=>{
 const db=new Proxy({},{get(){throw Error('Legacy policy read');}});let next=0,status,options;
 const response={status(value){status=value;return this;},json(value){return value;}};
 const middleware=industryMenuMiddleware(db,async(_r,_s,input)=>{options=input;return {organization:{id:4,type:'MANUFACTURER'}};});
 await middleware({path:'/freight/jobs'},response,()=>next++);assert.equal(status,403);assert.equal(next,0);assert.equal(options.allowSystemAdmin,false);
 await middleware({path:'/styles/123'},response,()=>next++);assert.equal(next,1);
 await middleware({path:'/bank-ledger'},response,()=>next++);assert.equal(next,2);
 const noMember=industryMenuMiddleware(db,async()=>null);await noMember({path:'/styles'},response,()=>next++);assert.equal(next,2);
 assert.equal(industryMenuApiFeature('/bank-ledger/overview'),'ACCOUNT_OVERVIEW');assert.equal(industryMenuApiFeature('/bank-ledger/entries'),'BANK_LEDGER');
});

test('retired configuration endpoint is SYSTEM-only, read-only and rejects old clients without touching storage',async()=>{
 const routes=new Map(),db=new Proxy({},{get(){throw Error('Retired storage touched');}});let allowed=false,body;
 registerIndustryMenuRoutes({get:(p,h)=>routes.set('GET'+p,h),put:(p,h)=>routes.set('PUT'+p,h)},db,{requireSystemAdmin:async()=>allowed?{requesterEmail:'system@example.test'}:null});
 const response={json(value){body=value;}};
 for(const route of routes.values())await route({body:{}},response);assert.equal(body,undefined);
 allowed=true;await routes.get('GET/system/industry-menu-policy')({},response);assert.equal(body.mode,'CODE_DEFINED');assert.equal(body.readOnly,true);
 assert.deepEqual(body.subscribers.SERVICE,await companyIndustryMenuFeatures(db,0,'SERVICE'));
 await assert.rejects(routes.get('PUT/system/industry-menu-policy')({body:{}},response),/INDUSTRY_MENU_POLICY_RETIRED/);
});

test('standalone cost reads and old writes require the current company expense grant before reaching the route',async()=>{
 for(const path of ['/partner-transaction-costs','/outsourcing-requests','/transaction-request-options'])for(const type of ['MANUFACTURER','SERVICE'])for(const method of ['GET','POST'])for(const permitted of [false,true]){
  let next=0,status,checks=0;
  const response={status(code){status=code;return this;},json(body){return body;}};
  const middleware=industryMenuMiddleware({},async(_req,_res,options)=>{
   assert.equal(options.allowSystemAdmin,false);
   return {organization:{id:7,type},employee:{orgRole:'ACCOUNTANT'}};
  },async scope=>{checks++;assert.deepEqual(scope,{orgType:type,orgRole:'ACCOUNTANT',feature:'OUTSOURCING_RECORD'});return permitted;});
  await middleware({path,method,query:{orgId:999}},response,()=>next++);
  assert.equal(checks,1);assert.equal(next,permitted?1:0);if(!permitted)assert.equal(status,403);
 }
});

test('attendance and holiday management require their own grant while the date-only calendar remains shared',async()=>{
 for(const [method,path,query,required] of [
  ['GET','/holidays',{},null],['GET','/holidays',{details:'1'},'HOLIDAY'],
  ['PUT','/holidays',{},'HOLIDAY'],['GET','/attendance-entries',{},'ATTENDANCE'],
  ['PUT','/attendance-entries',{},'ATTENDANCE'],['POST','/attendance-entries/import',{},'ATTENDANCE']
 ])for(const orgType of ['MANUFACTURER','SERVICE','BRAND'])for(const grants of [[],['HOLIDAY'],['ATTENDANCE'],['HOLIDAY','ATTENDANCE']]){
  const context={organization:{id:5,type:orgType},employee:{orgRole:'OPERATOR'}};
  let passed=false,status;
  await industryMenuMiddleware({},async()=>context,async({feature})=>grants.includes(feature))(
    {path,method,query},{status(code){status=code;return this;},json(){}},error=>{if(error)throw error;passed=true;});
  const expected=orgType!=='BRAND'&&(!required||grants.includes(required));
  assert.equal(passed,expected,[method,path,orgType,grants].join(' '));
  if(!expected)assert.equal(status,403);
 }
});
