import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('../backend/node_modules/typescript');

test('retired raw-cost route authenticates actual company roles and never touches financial storage',async()=>{
 const source=readFileSync('backend/src/index.ts','utf8');
 const start=source.indexOf('app.post("/partner-transaction-costs"');
 assert.ok(start>=0);
 const route=source.slice(start,source.indexOf('\napp.',start+1));
 let handler,authorized=false,roleChecks=0;
 const requireOrgRole=async(_req,_res,options)=>{
  roleChecks++;assert.equal(options.allowSystemAdmin,false);
  assert.deepEqual(options.allowedRoles,['ADMIN','OPERATOR','ACCOUNTANT']);
  return authorized?{organization:{id:7},employee:{id:11}}:null;
 };
 const code=ts.transpileModule(route,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 new Function('app','requireOrgRole','ORG_MANAGEMENT_ROLES',code)({post:(_path,callback)=>handler=callback},requireOrgRole,['ADMIN','OPERATOR','ACCOUNTANT']);
 let status,body;const res={status(code){status=code;return this;},json(value){body=value;return this;}};
 await handler({body:{orgId:999}},res);assert.equal(status,undefined);
 authorized=true;await handler({body:{orgId:999}},res);
 assert.equal(roleChecks,2);assert.equal(status,410);assert.equal(body.error,'LEGACY_COST_REGISTRATION_RETIRED');
});
