import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
const fixture=path.resolve('frontend/navigation-order-acceptance.html'),port=43321;
assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<!doctype html><html><meta charset="UTF-8"><body><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter} from 'react-router-dom';import {ThemeProvider,CssBaseline} from '@mui/material';import {createAppTheme} from '/src/theme';const theme=createAppTheme(new URLSearchParams(location.search).get('theme'));import Board from '/src/pages/App/system/AccessPolicyBoard';import {MenuBlueprintContext} from '/src/context/MenuBlueprintContext';import useOrder from '/src/hooks/useNavigationOrder';import {applyNavigationOrder} from '/src/utils/navigationOrder.mjs';
const e=React.createElement,tree=[{path:'/dashboard',label:'Dashboard'},{isParent:true,menuGroupKey:'ACCOUNTING',label:'Finance',children:[{path:'/invoices',label:'Invoice'},{path:'/payroll',label:'Payroll'},{path:'/bank-ledger',label:'Ledger'}]},{isParent:true,menuGroupKey:'ADMIN',label:'People',children:[{path:'/employee',label:'Employee'},{path:'/attendance',label:'Attendance'},{path:'/my-feedback',label:'Inbox'}]},{isParent:true,menuGroupKey:'SETTINGS',label:'Settings',children:[{path:'/business',label:'Business'},{path:'/employee-system',label:'Employee Settings'},{path:'/employee-system/feedback',label:'Feedback Settings'}]}];
function Observer(){const order=useOrder(true,'observer');return e('output',{'data-observer':true},JSON.stringify(applyNavigationOrder(tree,order.loaded?.order).map(n=>[n.menuGroupKey||n.path,(n.children||[]).map(c=>c.path)])));}
function Catalog(){const[nodes,setNodes]=React.useState(tree);window.initialBlueprint=tree;window.replaceBlueprint=setNodes;return e(MenuBlueprintContext.Provider,{value:nodes},e(Observer),e(Board));}createRoot(document.getElementById('root')).render(e(ThemeProvider,{theme},e(CssBaseline),e(MemoryRouter,null,e(Catalog))));
</script></body></html>`);
const vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});let browser;
try{
 for(let i=0;i<150;i++){try{if((await fetch(`http://127.0.0.1:${port}/navigation-order-acceptance.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const theme of ['standard','compact'])for(const language of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},hasTouch:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({activeProfile:{entryType:"SYSTEM",systemRole:"SYSTEM_ADMIN"}});'}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useLanguage=()=>({languageCode:${JSON.stringify(language)}});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const a={showNotification:()=>{},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{}};export const useAppActions=()=>a;'}));
  await page.route('**/src/utils/apiClient*',r=>r.fulfill({contentType:'application/javascript',body:`import {getDefaultRoleAccessPolicy,getPolicyFeatures,ROLE_ACCESS_POLICY_SCHEMA_VERSION} from '/src/utils/roleAccessPolicyCore.mjs';import {SERVICE_FEATURES} from '/src/utils/serviceCompany.mjs';export const activateRequestScope=()=>{};export const deactivateRequestScope=()=>{};
export async function requestJSON(url,options={}){window.calls??=[];window.calls.push([url,options.method||'GET']);window.order??={revision:0,order:{}};
if(url==='/navigation/menu-order'||url==='/system/navigation-order'&&!options.method)return structuredClone(window.order);
if(url==='/system/navigation-order'){if(window.fail){const e=Error('conflict');e.status=409;throw e;}window.order={...JSON.parse(options.body),revision:window.order.revision+1};return structuredClone(window.order);}
if(url.includes('industry-menu-policy'))return {revision:1,industries:{},fullScopeTypes:['MANUFACTURER','SERVICE'],features:getPolicyFeatures(),subscribers:{MANUFACTURER:getPolicyFeatures().filter(f=>f!=='FREIGHT'),SERVICE:SERVICE_FEATURES}};
window.roles??={__schemaVersion:ROLE_ACCESS_POLICY_SCHEMA_VERSION,...getDefaultRoleAccessPolicy()};return {policy:structuredClone(window.roles)};}`}));
  await page.goto(`http://127.0.0.1:${port}/navigation-order-acceptance.html?theme=${theme}`);
  const group=key=>page.locator('[data-menu-group="'+key+'"]'),row=p=>page.locator('[data-menu-path="'+p+'"]');
  await group('ADMIN').locator('[data-menu-drag-handle]').waitFor();
  await page.waitForFunction(()=>!document.querySelector('[data-menu-group="ADMIN"] [data-menu-drag-handle]').disabled);
  const branch=path=>row(path).locator('td').first().evaluate(cell=>[
   getComputedStyle(cell,'::before').borderBottomLeftRadius,getComputedStyle(cell,'::after').content
  ]);
  assert.deepEqual(await branch('/invoices'),['8px','""']);
  assert.deepEqual(await branch('/bank-ledger'),['8px','none']);
  assert.deepEqual(await branch('/dashboard'),['0px','none']);
  if(process.argv.includes('--branches-only')){
   await row('/invoices').locator('[data-menu-drag-handle]').press('ArrowDown');
   await page.waitForFunction(()=>document.querySelector('[data-menu-path="/payroll"]').nextElementSibling?.dataset.menuPath==='/invoices');
   assert.deepEqual(await branch('/invoices'),['8px','""']);
   assert.deepEqual(errors,[]);await page.close();continue;
  }
  const expectedRoles={ko:['회계사','작업자'],en:['Accountant','Worker'],vi:['Kế toán','Cong nhan']}[language];
  for(const label of expectedRoles)assert.equal(await page.getByRole('columnheader',{name:label,exact:true}).count(),2);
  const grants=()=>page.locator('[data-menu-path]').evaluateAll(nodes=>Object.fromEntries(nodes.map(row=>[row.dataset.menuPath,[...row.querySelectorAll('input')].map(n=>[n.checked,n.disabled])])));
  assert.equal(await row('/my-feedback').count(),1);assert.equal(await row('/employee-system/feedback').count(),1);
  for(const box of await row('/employee-system/feedback').getByRole('checkbox').all())assert.equal(await box.isDisabled(),true);
  const bankAccountant=row('/bank-ledger').locator('[data-menu-role="MANUFACTURER:ACCOUNTANT"] input');await bankAccountant.uncheck();
  await page.evaluate(()=>{const nodes=structuredClone(window.initialBlueprint);nodes.find(n=>n.menuGroupKey==='ADMIN').children.push({path:'/holiday',label:'Live Holiday'});window.replaceBlueprint(nodes);});
  await row('/holiday').waitFor();assert.equal(await bankAccountant.isChecked(),false,'Live blueprint updates preserve permission drafts');
  await page.evaluate(()=>window.replaceBlueprint(window.initialBlueprint));await row('/holiday').waitFor({state:'detached'});await bankAccountant.check();await page.reload();await page.waitForFunction(()=>document.querySelector('[data-menu-group="ADMIN"] [data-menu-drag-handle]')?.disabled===false);
  await page.evaluate(()=>{window.roles.MANUFACTURER.ACCOUNTANT=window.roles.MANUFACTURER.ACCOUNTANT.filter(f=>f!=='BANK_LEDGER');window.dispatchEvent(new CustomEvent('baro:workspace-data-changed',{detail:{topics:['navigation-policy'],orgId:null}}));});
  await page.waitForFunction(()=>document.querySelector('[data-menu-path="/bank-ledger"] [data-menu-role="MANUFACTURER:ACCOUNTANT"] input')?.checked===false,{},{timeout:10000}).catch(async error=>{console.error('live debug',await page.evaluate(()=>({calls:window.calls,visibility:document.visibilityState,saveDisabled:document.querySelector('.app-page-header button')?.disabled,bank:document.querySelector('[data-menu-path="/bank-ledger"] [data-menu-role="MANUFACTURER:ACCOUNTANT"] input')?.checked})));throw error;});
  assert.equal(await bankAccountant.isChecked(),false,'Remote role changes update an idle matrix');await bankAccountant.tap();
  await page.evaluate(()=>{window.dispatchEvent(new CustomEvent('baro:workspace-data-changed',{detail:{topics:['navigation-policy'],orgId:null}}));});
  assert.equal(await bankAccountant.isChecked(),true,'Remote changes keep unsaved role input');await bankAccountant.uncheck();
  await page.evaluate(()=>{window.roles.MANUFACTURER.ACCOUNTANT.push('BANK_LEDGER');window.dispatchEvent(new CustomEvent('baro:workspace-data-changed',{detail:{topics:['navigation-policy'],orgId:null}}));});
  await page.waitForFunction(()=>document.querySelector('[data-menu-path="/bank-ledger"] [data-menu-role="MANUFACTURER:ACCOUNTANT"] input')?.checked);
  assert.equal(await page.locator('[data-menu-availability]').count(),0);assert.equal(await row('/bank-ledger').getByRole('checkbox').count(),8);assert.equal(await page.evaluate(()=>window.calls.some(([url])=>url.includes('industry-menu-policy'))),false);
  const policyBefore=await grants();
  await group('ADMIN').locator('[data-menu-drag-handle]').press('ArrowUp');
  assert.deepEqual(await page.locator('[data-menu-group]').evaluateAll(nodes=>nodes.map(n=>n.dataset.menuGroup)),['ADMIN','ACCOUNTING','SETTINGS']);
  assert.ok((await page.locator('output').textContent()).indexOf('ACCOUNTING')<(await page.locator('output').textContent()).indexOf('ADMIN'),'Sidebar observer waits for save');
  await row('/payroll').locator('[data-menu-drag-handle]').press('ArrowUp');
  const save=page.locator('.app-page-header button').last();await save.click();
  await page.waitForFunction(()=>window.order.revision===1);
  const observed=JSON.parse(await page.locator('output').textContent());assert.equal(observed[1][0],'ADMIN');assert.equal(observed[2][1][0],'/payroll');
  assert.equal(await page.evaluate(()=>window.calls.some(([url,method])=>method==='PUT'&&url!=='/system/navigation-order')),false,'Order-only edit never writes permissions');
  // Check each path retains its grants after moving, rather than comparing row order.
  assert.deepEqual(await grants(),policyBefore,'Each menu retains its own availability and role grants');
  await page.evaluate(()=>window.fail=true);await row('/invoices').locator('[data-menu-drag-handle]').press('ArrowUp');await save.click();
  await page.waitForFunction(()=>document.querySelector('[data-app-notice]'));
  assert.equal(await page.locator('[data-menu-path]').first().getAttribute('data-menu-path'),'/dashboard');assert.deepEqual(await page.locator('[data-menu-path]').evaluateAll(nodes=>nodes.map(n=>n.dataset.menuPath).filter(p=>['/invoices','/payroll'].includes(p))),['/invoices','/payroll'],'Failed save keeps the draft order');
  assert.equal(await page.evaluate(()=>window.order.revision),1);
  await page.evaluate(()=>{window.order={revision:2,order:{}};window.dispatchEvent(new Event('focus'));});
  await page.waitForFunction(()=>JSON.parse(document.querySelector('output').textContent)[1][0]==='ACCOUNTING');
  assert.deepEqual(await page.locator('[data-menu-path]').evaluateAll(nodes=>nodes.map(n=>n.dataset.menuPath).filter(p=>['/invoices','/payroll'].includes(p))),['/invoices','/payroll'],'Focus refresh preserves the draft');
  assert.deepEqual(errors,[]);await page.close();console.log('PASS navigation order and live catalog '+theme+' '+language+' '+width);
 }
}finally{await browser?.close();vite.kill();unlinkSync(fixture);}
