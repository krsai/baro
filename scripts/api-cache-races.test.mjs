import {unusedDeletionText} from '../frontend/src/constants/deletionPolicy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {referenceSettingsTopics} from '../frontend/src/utils/referenceSettingsEvents.mjs';
import {isSourceTextPayload} from '../frontend/src/utils/humanTextCase.mjs';

function harness({loadAcronyms=async()=>{},supabase=null,referenceTopics=()=>[],fetcher=null}={}) {
  const source = readFileSync(new URL('../frontend/src/utils/apiClient.js', import.meta.url), 'utf8')
    .replace(/^import .*;\r?\n/gm, '')
    .replace(/export /g, '')
    .replace(/import\.meta\.env\.VITE_API_BASE_URL/g, "''");
  const calls = [], events = [];
  const api = new Function('fetch', 'referenceSettingsTopics', 'normalizeHumanPayload', 'loadTextAcronyms', 'supabase', 'recordLastUpdaterForCurrentPath', 'emitWorkspaceDataChanged', 'WORKSPACE_DATA_TOPICS','isSourceTextPayload','unusedDeletionText','getCurrentLanguageCode',
    `${source}; return {requestJSON, fetchWorkspaceEvents, setRequestContext, getRequestContext, clearGetResponseCache};`)(
    fetcher || ((url, options) => new Promise(resolve => calls.push({url, options, resolve}))),
    referenceTopics, value => value, loadAcronyms, supabase, () => {}, event => events.push(event), {PAYROLL_SOURCES:'payroll-sources',ASSIGNMENT_BOARD:'assignment-board'},isSourceTextPayload,unusedDeletionText,()=> 'ko');
  const context = {accessToken: 'test-session', userEmail: 'test@example.test', orgId: 1};
  api.setRequestContext(context);
  const reply = (index, value, ok = true, status=ok?200:500) => calls[index].resolve({ok, status, text: async () => JSON.stringify(value)});
  return {...api, calls, reply, context, events};
}

test('identical concurrent reads share one fetch with independent cancellation and copies',async()=>{
  for (const cancelled of [0,1]) {
    const h=harness();
    const controllers=Array.from({length:3},()=>new AbortController());
    const reads=controllers.map(({signal})=>h.requestJSON('/factories?orgId=1',{signal}));
    assert.equal(h.calls.length,1);
    controllers[cancelled].abort('closed');
    await assert.rejects(reads.splice(cancelled,1)[0],e=>e.status===499&&e.details.reason==='closed');
    assert.equal(h.calls[0].options.signal.aborted,false);
    h.reply(0,[{id:1}]);
    const [a,b]=await Promise.all(reads);
    a[0].id=2;
    assert.equal(b[0].id,1);
    assert.deepEqual(await h.requestJSON('/factories?orgId=1'),[{id:1}]);
    assert.equal(h.calls.length,1);
  }
});

test('last cancellation releases the fetch immediately and a late reply cannot replace a retry',async()=>{
  const h=harness(),a=new AbortController(),b=new AbortController();
  const pending=[a,b].map(({signal})=>assert.rejects(h.requestJSON('/orders',{signal}),e=>e.status===499));
  a.abort();b.abort();
  assert.equal(h.calls[0].options.signal.aborted,true);
  const retry=h.requestJSON('/orders');
  assert.equal(h.calls.length,2);
  h.reply(1,'fresh');await retry;
  h.reply(0,'old');await Promise.all(pending);
  assert.equal(await h.requestJSON('/orders'),'fresh');
});

test('different scopes, timeouts, explicit refresh and uncached reads remain independent',async()=>{
  const h=harness();
  const options=[{}, {requestScheduler:{scopeId:'other'}}, {requestTimeoutMs:5000},
    {forceRefresh:true},{skipCache:true},{skipCache:true}];
  const reads=options.map(option=>h.requestJSON('/orders',{...option,signal:new AbortController().signal}));
  await Promise.resolve();
  assert.equal(h.calls.length,options.length);
  h.calls.forEach((_,i)=>h.reply(i,i));
  await Promise.all(reads);
});

test('source imports preserve exact payloads and do not depend on the acronym dictionary',async()=>{
 for(const path of ['/work-logs/import','/attendance-entries/import','/shipping-requests/presets']){
  let loads=0;
  const h=harness({loadAcronyms:async()=>{loads++;throw Error('Dictionary unavailable');}});
  const body=JSON.stringify({note:'Exact original SOURCE note',rows:[{employeeName:'AT MAI'}]});
  const pending=h.requestJSON(path,{method:'POST',body});
  assert.equal(h.calls.length,1);assert.equal(h.calls[0].options.body,body);
  h.reply(0,{ok:true});assert.deepEqual(await pending,{ok:true});assert.equal(loads,0);
 }
});

test('native fetch cancellation reasons retain the API cancellation contract',async()=>{
 for(const reason of ['tab_changed',Error('user_cancelled'),new DOMException('cancelled','AbortError'),'',0,false]){
  const controller=new AbortController();
  const h=harness({fetcher:(_url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>fetch('data:text/plain,unused',{signal}).then(resolve,reject),{once:true}))});
  const pending=h.requestJSON('/orders',{signal:controller.signal});
  controller.abort(reason);
  await assert.rejects(pending,error=>error.status===499&&error.details.reason===reason);
 }
});

test('a native timeout rejection is normalized while ordinary fetch errors remain errors',async()=>{
 const h=harness({fetcher:(_url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))});
 await assert.rejects(h.requestJSON('/orders',{requestTimeoutMs:10}),error=>error.status===499&&error.details.reason==='request_timeout');
 const original=TypeError('network unavailable');
 const offline=harness({fetcher:async()=>{throw original;}});
 await assert.rejects(offline.requestJSON('/orders'),error=>error===original);
});

test('an already cancelled request does not read auth or start a network request',async()=>{
 let authReads=0,fetches=0;
 const h=harness({supabase:{auth:{getSession:async()=>{authReads++;return {data:{session:null}};}}},fetcher:async()=>{fetches++;return new Response('{}');}});
 h.setRequestContext({...h.context,accessToken:''});
 await assert.rejects(h.requestJSON('/orders',{signal:AbortSignal.abort('tab_closed')}),error=>error.status===499);
 assert.equal(authReads,0);assert.equal(fetches,0);
});

test('an already cancelled read cannot return a cached value',async()=>{
 const h=harness();const first=h.requestJSON('/orders');h.reply(0,{id:'saved'});await first;
 await assert.rejects(h.requestJSON('/orders',{signal:AbortSignal.abort('closed')}),error=>error.status===499&&error.details.reason==='closed');
 assert.equal(h.calls.length,1);
});

test('successful mutation prevents a pending old read from refilling cache or being shared', async () => {
  const h = harness();
  const old = h.requestJSON('/orders');
  const save = h.requestJSON('/orders/1', {method: 'DELETE'});
  h.reply(1, {ok: true}); await save;
  const fresh = h.requestJSON('/orders');
  assert.equal(h.calls.length, 3);
  h.reply(0, 'old'); await old;
  h.reply(2, 'new'); await fresh;
  assert.equal(await h.requestJSON('/orders'), 'new');
});

test('successful navigation setting saves invalidate the current app without broadcasting policy values',async()=>{
 for(const path of ['/system/access-policy','/system/industry-menu-policy','/system/navigation-order']){
  const h=harness({referenceTopics:referenceSettingsTopics});
  const saving=h.requestJSON(path,{method:'PUT',body:'{}'});await new Promise(setImmediate);h.reply(0,{policy:{private:'not broadcast'}});await saving;
  assert.deepEqual(h.events,[{topics:['navigation-policy'],source:'reference-settings'}]);
  const failed=h.requestJSON(path,{method:'PUT',body:'{}'}).catch(error=>error);await new Promise(setImmediate);h.reply(1,{error:'conflict'},false,409);await failed;assert.equal(h.events.length,1);
 }
});

test('a company switch during mutation preflight never sends the previous company payload',async()=>{
 let release;const h=harness({loadAcronyms:()=>new Promise(resolve=>{release=resolve;})});
 const mutation=h.requestJSON('/orders/1',{method:'PUT',body:JSON.stringify({name:'Company A Order'})}).then(value=>({value}),error=>({error}));
 h.setRequestContext({...h.context,orgId:2});release();await new Promise(setImmediate);
 if(h.calls.length)h.reply(0,{ok:true});const result=await mutation;
 assert.equal(h.calls.length,0,'a stale payload must not reach fetch under the new company');assert.equal(result.error?.status,499);
});

test('leaving and returning to the same company or logging back in does not revive an old save',async()=>{
 for(const transition of ['company','logout','user']){
  let release;const h=harness({loadAcronyms:()=>new Promise(resolve=>{release=resolve;})});
  const mutation=h.requestJSON('/orders/1',{method:'PUT',body:'{}'}).catch(error=>error);
  if(transition==='company')h.setRequestContext({...h.context,orgId:2});
  else if(transition==='logout')h.setRequestContext({});
  else h.setRequestContext({...h.context,userEmail:'another@example.test'});
  h.setRequestContext(h.context);release();const error=await mutation;
  assert.equal(error.status,499,transition);assert.equal(h.calls.length,0,transition);
 }
});

test('a scoped read waiting to execute cannot adopt a new company context',async()=>{
 const h=harness();const pending=h.requestJSON('/orders',{requestScheduler:{groupId:'workspace',scopeId:'orders-tab'}}).catch(error=>error);
 h.setRequestContext({...h.context,orgId:2});assert.equal((await pending).status,499);assert.equal(h.calls.length,0);
});

test('same-user token renewal during preflight retains the save and uses the renewed token',async()=>{
 let release;const h=harness({loadAcronyms:()=>new Promise(resolve=>{release=resolve;})});
 const mutation=h.requestJSON('/orders/1',{method:'PUT',body:'{}'});
 h.setRequestContext({...h.context,accessToken:'renewed-token'});release();await new Promise(setImmediate);
 assert.equal(h.calls.length,1);assert.equal(h.calls[0].options.headers.get('authorization'),'Bearer renewed-token');assert.equal(h.calls[0].options.headers.get('x-org-id'),'1');
 h.reply(0,{ok:true});assert.deepEqual(await mutation,{ok:true});
});

test('a company switch during 401 renewal prevents resending an old mutation',async()=>{
 let release;const h=harness({supabase:{auth:{refreshSession:()=>new Promise(resolve=>{release=resolve;})}}});
 const mutation=h.requestJSON('/orders/1',{method:'DELETE'}).catch(error=>error);
 h.reply(0,{error:'expired'},false,401);await new Promise(setImmediate);assert.equal(typeof release,'function');
 h.setRequestContext({...h.context,orgId:2});release({data:{session:{access_token:'renewed-token',user:{email:h.context.userEmail}}}});
 assert.equal((await mutation).status,499);assert.equal(h.calls.length,1);
});

test('a late refresh from a previous login cannot overwrite the current login context',async()=>{
 let release;const h=harness({supabase:{auth:{refreshSession:()=>new Promise(resolve=>{release=resolve;})}}});
 const mutation=h.requestJSON('/orders/1',{method:'DELETE'}).catch(error=>error);
 h.reply(0,{error:'expired'},false,401);await new Promise(setImmediate);
 const next={accessToken:'current-user-token',userEmail:'current@example.test',orgId:2};h.setRequestContext(next);
 release({data:{session:{access_token:'previous-user-token',user:{email:h.context.userEmail}}}});assert.equal((await mutation).status,499);
 assert.deepEqual(h.getRequestContext(),next);
});

test('a completed old-company mutation emits updates for its sent company, not the current company',async()=>{
 const h=harness();const mutation=h.requestJSON('/factories/1',{method:'DELETE'});
 assert.equal(h.calls[0].options.headers.get('x-org-id'),'1');h.setRequestContext({...h.context,orgId:2});
 h.reply(0,{ok:true});await mutation;assert.equal(h.events.length,1);assert.equal(h.events[0].orgId,'1');
});

test('local factory changes invalidate dependent views and quantity review emits no saved event',async()=>{
 const h=harness();const save=h.requestJSON('/factories/12?orgId=1',{method:'PUT'});h.reply(0,{ok:true});await save;
 assert.equal(h.events.length,1);assert.equal(h.events[0].orgId,'1');assert.ok(h.events[0].topics.includes('attendance'));assert.ok(h.events[0].topics.includes('payroll-sources'));
 const review=h.requestJSON('/work-logs?orgId=1',{method:'POST'});h.reply(1,{ok:true,requiresQuantityReview:true});await review;assert.equal(h.events.length,1);
 const actual=h.requestJSON('/work-logs?orgId=1',{method:'POST'});h.reply(2,{ok:true});await actual;assert.equal(h.events.length,2);assert.ok(h.events[1].topics.includes('assignment-board'));
});
test('factory status changes invalidate dependent views once after success only',async()=>{
 const h=harness();const change=h.requestJSON('/factories/12/status?orgId=1',{method:'PATCH'});h.reply(0,{ok:true});await change;
 assert.equal(h.events.length,1);assert.equal(h.events[0].orgId,'1');assert.ok(h.events[0].topics.includes('assignment-board'));
 const failure=h.requestJSON('/factories/12/status?orgId=1',{method:'PATCH'}).catch(error=>error);h.reply(1,{error:'FACTORY_CHANGED'},false,409);assert.equal((await failure).status,409);assert.equal(h.events.length,1);
});

test('force refresh wins even when an earlier read finishes later', async () => {
  const h = harness();
  const old = h.requestJSON('/orders');
  const fresh = h.requestJSON('/orders', {forceRefresh: true});
  h.reply(1, 'new'); await fresh;
  h.reply(0, 'old'); await old;
  assert.equal(await h.requestJSON('/orders'), 'new');
});

test('older request completion does not remove the current shared request', async () => {
  const h = harness();
  const old = h.requestJSON('/orders');
  const fresh = h.requestJSON('/orders', {forceRefresh: true});
  h.reply(0, 'old'); await old;
  const shared = h.requestJSON('/orders');
  assert.equal(h.calls.length, 2);
  h.reply(1, 'new');
  assert.deepEqual(await Promise.all([fresh, shared]), ['new', 'new']);
});

test('live invalidation prevents pending reads from restoring stale cache', async () => {
  const h = harness();
  const old = h.requestJSON('/orders');
  h.clearGetResponseCache();
  h.reply(0, 'old'); await old;
  const fresh = h.requestJSON('/orders');
  assert.equal(h.calls.length, 2);
  h.reply(1, 'new'); await fresh;
});

test('logout and same-account login isolate both cached and pending reads', async () => {
  const h = harness();
  const cached = h.requestJSON('/orders');
  h.reply(0, 'old'); await cached;
  const pending = h.requestJSON('/customers');
  h.setRequestContext({});
  h.setRequestContext({...h.context, accessToken: 'new-session'});
  h.reply(1, 'old customer'); await assert.rejects(pending, error => error.status === 499);
  const orders = h.requestJSON('/orders');
  const customers = h.requestJSON('/customers');
  assert.equal(h.calls.length, 4);
  h.reply(2, 'new'); h.reply(3, 'new customer');
  assert.deepEqual(await Promise.all([orders, customers]), ['new', 'new customer']);
});

test('unchanged context retains cached reads and results remain independent copies', async () => {
  const h = harness();
  const first = h.requestJSON('/orders');
  h.reply(0, {value: 'saved'});
  (await first).value = 'edited';
  h.setRequestContext(h.context);
  assert.deepEqual(await h.requestJSON('/orders'), {value: 'saved'});
  assert.equal(h.calls.length, 1);
});

test('selective mutation keeps unrelated requests shared', async () => {
  const h = harness();
  const customers = h.requestJSON('/customers');
  const save = h.requestJSON('/orders/1', {method: 'DELETE'});
  h.reply(1, {ok: true}); await save;
  const shared = h.requestJSON('/customers');
  assert.equal(h.calls.length, 2);
  h.reply(0, 'customers');
  assert.deepEqual(await Promise.all([customers, shared]), ['customers', 'customers']);
});

test('failed mutations keep valid cache and failed refreshes can be retried', async () => {
  const h = harness();
  const first = h.requestJSON('/orders');
  h.reply(0, 'saved'); await first;
  const save = h.requestJSON('/orders/1', {method: 'DELETE'});
  h.reply(1, {error: 'save failed'}, false);
  await assert.rejects(save, /save failed/);
  assert.equal(await h.requestJSON('/orders'), 'saved');
  const refresh = h.requestJSON('/orders', {forceRefresh: true});
  h.reply(2, {error: 'read failed'}, false);
  await assert.rejects(refresh, /read failed/);
  const retry = h.requestJSON('/orders', {forceRefresh: true});
  h.reply(3, 'new'); await retry;
  assert.equal(await h.requestJSON('/orders'), 'new');
});

test('used-record deletion errors retain a stable code and localized explanation',async()=>{const h=harness();const pending=h.requestJSON('/styles/1',{method:'DELETE'}).catch(e=>e);h.reply(0,{error:'RECORD_DELETE_IN_USE'},false,409);const error=await pending;assert.equal(error.code,'RECORD_DELETE_IN_USE');assert.equal(error.message,unusedDeletionText.ko.blocked);assert.equal(h.events.length,0);});

test('a completed read from a former workspace cannot deliver data or renew the current login', async () => {
  for (const options of [{}, {skipCache:true}, {signal:new AbortController().signal}]) {
    let renewals=0;
    const h=harness({supabase:{auth:{refreshSession:async()=>{renewals++;return {data:{session:null}};}}}});
    const pending=h.requestJSON('/employees',options);
    const shared=h.requestJSON('/employees',options);
    const checked=Promise.all([pending,shared].map(request=>assert.rejects(request,
      error=>error.status===499&&error.details.reason==='workspace_context_changed')));
    h.setRequestContext({...h.context,orgId:2});
    h.setRequestContext(h.context);
    h.calls.forEach((_,i)=>h.reply(i,[{name:'old'}]));
    await checked;
    const expired=h.requestJSON('/employees',options);
    h.setRequestContext({...h.context,orgId:2});
    h.reply(h.calls.length-1,{},false,401);
    await assert.rejects(expired,error=>error.status===499);
    assert.equal(renewals,0);
  }
});

test('concurrent and late 401 responses reuse one renewal', async () => {
  let renewals = 0;
  const h = harness({supabase:{auth:{refreshSession:async()=>{
    renewals++;
    return {data:{session:{access_token:'fresh'}}};
  }}}});
  const reads = ['/a','/b','/c'].map(path=>h.requestJSON(path));
  h.reply(0,{},false,401);
  h.reply(1,{},false,401);
  await new Promise(setImmediate);
  h.reply(2,{},false,401);
  await new Promise(setImmediate);
  assert.equal(renewals,1);
  for (const index of [3,4,5]) {
    assert.equal(h.calls[index].options.headers.get('Authorization'),'Bearer fresh');
    h.reply(index,{ok:true});
  }
  await Promise.all(reads);
});

test('expired credentials are replaced before the first fetch after resume', async () => {
  const h = harness({supabase:{auth:{refreshSession:async()=>({data:{session:{access_token:'fresh'}}})}}});
  h.setRequestContext({...h.context,accessToken:'header.'+btoa(JSON.stringify({exp:1}))+'.signature'});
  const read = h.requestJSON('/work');
  await new Promise(setImmediate);
  assert.equal(h.calls.length,1);
  assert.equal(h.calls[0].options.headers.get('Authorization'),'Bearer fresh');
  h.reply(0,[]);
  await read;
});

test('persistent 401 cannot trigger a new refresh on each profile reload', async () => {
  let renewals=0;
  const h=harness({
    supabase:{auth:{refreshSession:async()=>({data:{session:{access_token:'new-'+(++renewals)}}})}},
    fetcher:async()=>new Response('{}',{status:401}),
  });
  for(let i=0;i<4;i++) await assert.rejects(h.requestJSON('/auth/workspaces',{skipCache:true}),e=>e.status===401);
  assert.equal(renewals,1);
});

test('failed renewal never sends an expired token or repeats refresh on focus', async () => {
  let renewals=0, sent=0;
  const h=harness({
    supabase:{auth:{refreshSession:async()=>{renewals++;throw Error('offline');}}},
    fetcher:async()=>{sent++;return new Response('{}',{status:401});},
  });
  h.setRequestContext({...h.context,accessToken:'a.'+btoa('{"exp":1}')+'.b'});
  for(let i=0;i<3;i++) await assert.rejects(h.requestJSON('/work'),e=>[401,503].includes(e.status));
  assert.deepEqual([renewals,sent],[1,0]);
});

test('live events recover from 401 alongside an ordinary read with one renewal', async () => {
  let renewals=0;
  const h=harness({
    supabase:{auth:{refreshSession:async()=>({data:{session:{access_token:'new-'+(++renewals)}}})}},
    fetcher:async(url,{headers})=>new Response('{}',{status:new Headers(headers).get('authorization')==='Bearer new-1'?200:401}),
  });
  const [stream]=await Promise.all([h.fetchWorkspaceEvents(1,new AbortController().signal,h.context.accessToken),h.requestJSON('/work')]);
  assert.equal(stream.status,200);
  assert.equal(renewals,1);
});

test('a delayed live renewal cannot reconnect after a company switch', async () => {
  let release;
  const h=harness({supabase:{auth:{refreshSession:()=>new Promise(resolve=>{release=resolve;})}}});
  const stream=h.fetchWorkspaceEvents(1,new AbortController().signal,h.context.accessToken);
  h.reply(0,{},false,401);
  await new Promise(setImmediate);
  h.setRequestContext({...h.context,orgId:2});
  release({data:{session:{access_token:'late'}}});
  await assert.rejects(stream,e=>e.name==='AbortError');
  assert.equal(h.calls.length,1);
  assert.equal(h.getRequestContext().orgId,2);
});

test('a transient renewal failure can recover after cooldown', async t => {
  let now=100, attempts=0;
  t.mock.method(performance,'now',()=>now);
  const h=harness({supabase:{auth:{refreshSession:async()=>{
    if (++attempts===1) throw Error('offline');
    return {data:{session:{access_token:'recovered'}}};
  }}},fetcher:async()=>new Response('[]')});
  h.setRequestContext({...h.context,accessToken:'a.'+btoa('{"exp":1}')+'.b'});
  await assert.rejects(h.requestJSON('/work'),e=>e.status===503);
  now+=30001;
  assert.deepEqual(await h.requestJSON('/work'),[]);
  assert.equal(h.getRequestContext().accessToken,'recovered');
});

test('GET snapshots are bounded and recent reads survive eviction',async()=>{
 const h=harness();
 const load=async path=>{
  const index=h.calls.length,read=h.requestJSON(path);
  h.reply(index,path);assert.equal(await read,path);
 };
 for(let n=0;n<128;n++)await load('/orders/'+n);
 assert.equal(await h.requestJSON('/orders/0'),'/orders/0');
 await load('/orders/128');
 assert.equal(await h.requestJSON('/orders/0'),'/orders/0');
 await load('/orders/1');
 assert.equal(h.calls.length,130);
});
test('short cache TTL is respected between full sweeps',async()=>{
 const h=harness();
 const first=h.requestJSON('/styles',{cacheTtlMs:1});h.reply(0,'old');await first;
 await new Promise(resolve=>setTimeout(resolve,10));
 const second=h.requestJSON('/styles');assert.equal(h.calls.length,2);
 h.reply(1,'fresh');assert.equal(await second,'fresh');
});
