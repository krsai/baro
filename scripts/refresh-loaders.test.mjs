import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('../backend/node_modules/typescript');
// Execute the production callback, including its catch/finally paths, rather
// than comparing its source text to a spelling or recreating its behavior.
function callback(file,name,dependencies){
 const source=readFileSync('frontend/src/'+file,'utf8'),tree=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JSX);let target;
 const visit=node=>{if(ts.isVariableDeclaration(node)&&node.name.getText(tree)===name&&ts.isCallExpression(node.initializer)&&['useCallback','useSourceLoader'].includes(node.initializer.expression.getText(tree)))target=node.initializer.arguments[0];ts.forEachChild(node,visit);};visit(tree);assert.ok(target,file+': '+name);
 return vm.runInNewContext('('+target.getText(tree)+')',{explainUserNotice:(_error,fallback)=>fallback,languageCode:'en',setNoticeQueryErrorCause(){},setNoticeLoadErrorCause(){},...dependencies});
}
const offline=async()=>{throw Error('offline');};
test('QC expansion is local and changing factories only invalidates the plan query',()=>{
 const file='frontend/src/pages/App/QcReview.jsx';
 const tree=ts.createSourceFile(file,readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.JSX);
 const dependencies={};
 function visit(node){
  if(ts.isVariableDeclaration(node)&&['loadFactories','loadRows'].includes(node.name.getText(tree))){
   dependencies[node.name.getText(tree)]=node.initializer.arguments[1].elements.map(dep=>dep.getText(tree));
  }
  ts.forEachChild(node,visit);
 }
 visit(tree);
 assert.ok(dependencies.loadRows.includes('selectedFactoryId'));
 assert.ok(!dependencies.loadFactories.includes('selectedFactoryId'));
 for(const deps of Object.values(dependencies)){
  assert.ok(deps.includes('activeOrgId'));
  assert.ok(!deps.includes('expandedRowId'));
 }
});
test('order background refresh preserves rows and reports failure instead of acknowledging it',async()=>{
 const writes=[],deps={activeOrgId:1,excludeClosed:true,isDetailMode:false,isNewOrder:false,orderId:null,requestedOrderScope:'1:list',orderLoadRevisionRef:{current:0},setLoadedOrderScope(){},setLoadedExcludeClosed(){},setOrdersLoaded(){},setQueryFailed(){},setOrders:rows=>writes.push(rows),fetchOrdersFromApi:offline,showNotification(){},orderPageText:{ordersLoadError:'offline'}};
 const run=callback('pages/App/order/OrderList.jsx','loadOrdersFromDb',deps);
 assert.equal(await run({forceRefresh:true}),false);assert.equal(writes.length,0);assert.equal(await run(),false);assert.equal(writes.length,1);
});
test('order reference refresh preserves the current styles on background failure',async()=>{
 const writes=[],run=callback('pages/App/order/OrderList.jsx','refreshStyles',{fetchStylesFromApi:offline,setStyles:rows=>writes.push(rows),showNotification(){},orderPageText:{stylesLoadError:'offline'}});
 assert.equal(await run(1,{forceRefresh:true}),false);assert.equal(writes.length,0);
});
test('style event refresh propagates loader failure when requested by the shared refresh queue',async()=>{
 const writes=[],run=callback('pages/App/style/StyleBoard.jsx','refreshStyles',{activeOrgId:1,isBrand:false,mountedRef:{current:true},currentOrgRef:{current:1},fetchStylesFromApi:offline,setStyles:rows=>writes.push(rows),setLoading(){},setLoadError(){},showNotification(){},getUiMessage:()=> 'offline',languageCode:'en'});
 await assert.rejects(run({forceRefresh:true,throwOnError:true}),/offline/);assert.equal(writes.length,0);
});
test('dashboard background failure preserves the previous summary and reports failure',async()=>{
 const writes=[],run=callback('pages/App/WorkspaceDashboard.jsx','loadSummaryData',{isSystemProfile:false,reviewInbox:false,activeOrgId:1,authState:{},canAccessPath:()=>true,canViewEmployee:false,canViewCustomer:false,fetchOrders:offline,requestJSON:async()=>({assignments:[]}),buildQueryString:()=>'',setSummaryLoading(){},setQueryError(){},setSummaryData:rows=>writes.push(rows),createEmptySummary:()=>({empty:true}),showNotification(){},resolveText:()=> 'offline',DASHBOARD_TEXT:{summaryLoadError:'offline'},languageCode:'en'});
 assert.equal(await run({forceRefresh:true}),false);assert.equal(writes.length,0);
});
test('QC background failure preserves current row drafts and returns failure',async()=>{
 const writes=[],run=callback('pages/App/QcReview.jsx','loadRows',{selectedFactoryId:1,activeOrgId:1,toPositiveIntOrNull:Number,setRows:rows=>writes.push(rows),setLoading(){},setLoadError(){},requestJSON:offline,buildQueryString:()=>'',resolveQcReviewApiErrorMessage:()=> 'offline'});
 assert.equal(await run({forceRefresh:true}),false);assert.equal(writes.length,0);
});
test('customer production report does not acknowledge a failed refresh',async()=>{
 const writes=[],run=callback('pages/App/CustomerProductionReport.jsx','load',{activeOrgId:1,setLoading(){},setError(){},setData:rows=>writes.push(rows),requestJSON:offline,buildQueryString:()=>'',text:{loadError:'offline'}});
 assert.equal(await run(),false);assert.equal(writes.length,0);
});
test('material list failure keeps the prior catalogue and variants and remains pending',async()=>{
 const writes=[],run=callback('components/MaterialMasterList.jsx','load',{sequence:{current:0},orgId:1,setLoading(){},setError(){},setCatalogue:rows=>writes.push(rows),setVariants:rows=>writes.push(rows),requestJSON:offline,buildQueryString:()=>'',t:{failed:'offline'}});
 assert.equal(await run(),false);assert.equal(writes.length,0);
});

test('review inbox ignores superseded requests, reports timeouts and forces fresh retry',async()=>{
 const failures=[],writes=[],attempts=[];
 const run=callback('pages/App/WorkspaceDashboard.jsx','loadSummaryData',{
  activeOrgId:1,isSystemProfile:false,reviewInbox:true,authState:{},canAccessPath:()=>true,canViewEmployee:false,canViewCustomer:false,
  buildQueryString:()=>'',buildSummaryData:({orders})=>({orders}),setSummaryLoading(){},setQueryError(){},
  setNoticeQueryErrorCause:error=>{if(error)failures.push(error);},setSummaryData:data=>writes.push(data.orders),
  fetchOrders:options=>new Promise((resolve,reject)=>attempts.push({options,resolve,reject})),
 });
 const cancelledRef={current:false};
 const first=run({cancelledRef}),next=run({cancelledRef,forceRefresh:true});
 attempts[1].resolve(['new']);await next;
 attempts[0].reject(Error('late'));await first;
 const hidden=run({cancelledRef});cancelledRef.current=true;
 attempts[2].reject(Error('hidden'));await hidden;
 assert.deepEqual(failures,[]);assert.deepEqual(writes,[['new']]);
 const timeout={status:499,details:{reason:'request_timeout'}};
 const failed=run();attempts[3].reject(timeout);assert.equal(await failed,false);
 assert.deepEqual(failures,[timeout]);
 const retry=run({forceRefresh:true});assert.equal(attempts[4].options.forceRefresh,true);
 attempts[4].resolve(['fresh']);await retry;assert.deepEqual(writes,[['new'],['fresh']]);
});
