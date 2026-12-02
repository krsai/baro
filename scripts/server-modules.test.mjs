import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {serverModules} from './helpers/server-source.mjs';
import handler from '../backend/dist/middleware/apiErrorHandler.js';
const require=createRequire(import.meta.url),ts=require('../backend/node_modules/typescript');

test('extracted server modules have no path back to the entry or circular runtime dependencies',()=>{
 const root=path.resolve('backend/src'),visiting=new Set(),done=new Set();
 function visit(file){
  assert.notEqual(file,path.join(root,'index.ts'),'Domain modules must not initialize the API');
  assert.ok(!visiting.has(file),'Circular import: '+path.relative(root,file));
  if(done.has(file))return;
  visiting.add(file);
  const source=readFileSync(file,'utf8'),tree=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
  for(const node of tree.statements){
   if(!ts.isImportDeclaration(node)||node.importClause?.isTypeOnly||!node.moduleSpecifier.text.startsWith('.'))continue;
   const base=path.resolve(path.dirname(file),node.moduleSpecifier.text);
   const target=[base,base+'.ts',base+'.js',path.join(base,'index.ts')].find(existsSync);
   assert.ok(target,'Missing module '+base);visit(target);
  }
  visiting.delete(file);done.add(file);
 }
 for(const module of serverModules)visit(path.join(root,module));
 const entry=readFileSync(path.join(root,'index.ts'),'utf8');
 assert.match(entry,/app\.use\(apiErrorHandler\)/);
 assert.match(entry,/await ensureRuntimeSchemaReady\(\)/);
 assert.match(entry,/assertGeneratedPrismaClientShape\(\)/);
});

function response(error,request={}){
 const res={statusCode:200,headers:{},status(code){this.statusCode=code;return this;},setHeader(key,value){this.headers[key]=value;},json(body){this.body=body;return this;}};
 handler.apiErrorHandler(error,{method:'POST',originalUrl:'/probe',...request},res,()=>assert.fail('Error was not handled'));
 return res;
}
test('real error middleware preserves business conflicts and does not expose unknown internals',t=>{
 assert.equal(handler.apiErrorHandler.length,4,'Express requires four arguments for error middleware');
 assert.deepEqual(response(Error('RECORD_DELETE_IN_USE')).body,{error:'RECORD_DELETE_IN_USE'});
 for(const code of ['DOCUMENT_NUMBER_PREFIX_REQUIRED','DOCUMENT_NUMBER_EXHAUSTED','DOCUMENT_NUMBER_ALREADY_EXISTS']){
  const res=response(Error(code));assert.equal(res.statusCode,409);assert.equal(res.body.error,code);
 }
 const items=[{key:'original',assignmentPlanIds:[7]}],alternatives=[{quantity:60}];
 const quantity=response(Object.assign(Error('review'),{quantityReviewItems:items,quantityAlternatives:alternatives}));
 assert.equal(quantity.statusCode,409);assert.deepEqual(quantity.body,{error:'WORK_QUANTITY_REVIEW_REQUIRED',quantityReviewItems:items,quantityAlternatives:alternatives});
 assert.equal(response(Error('SHIPPING_SCOPE_DENIED')).statusCode,403);
 t.mock.method(console,'error',()=>{});
 const known=response(Object.assign(Error('revision changed'),{status:409}),{__workLogTrace:{requestId:'request-7'}});
 assert.equal(known.statusCode,409);assert.equal(known.body.requestId,'request-7');assert.equal(known.headers['X-WorkLog-Request-Id'],'request-7');
 const unknown=response(Error('PRIVATE DATABASE DETAIL'));
 assert.equal(unknown.statusCode,500);assert.deepEqual(unknown.body,{ok:false,error:'internal server error'});
});
