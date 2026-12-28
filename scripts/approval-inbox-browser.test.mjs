import {workTimeText} from '../frontend/src/constants/workTime.js';
import {materialRegistrationText} from '../frontend/src/constants/materialRegistration.js';
import {approvalReviewText} from '../frontend/src/constants/approvalReview.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {personalWorkspaceText} from '../frontend/src/constants/personalWorkspace.js';
import {approvalWorkflowText} from '../frontend/src/constants/approvalWorkflow.js';
const fixture=path.resolve('frontend/approval-inbox-acceptance.html');assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">
import React from'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import{MemoryRouter,useNavigate,useLocation}from'react-router-dom';import{RequestScopeBoundary}from'/src/context/RequestScopeContext.jsx';import theme from'/src/theme';import Dashboard from'/src/pages/App/MyApprovals.jsx';
function CachedApprovals(){
 window.navigateTest=useNavigate();
 const {pathname}=useLocation();
 return React.createElement(RequestScopeBoundary,{active:pathname==='/'},React.createElement(Dashboard));
}
function App(){const[orgId,setOrg]=React.useState(7);window.setOrg=setOrg;window.currentOrg=orgId;return React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(MemoryRouter,null,React.createElement(CachedApprovals)));}createRoot(document.getElementById('root')).render(React.createElement(App));
</script></body></html>`);
const port=43265,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/approval-inbox-acceptance.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi']){
  const page=await browser.newPage({viewport:{width:1600,height:1100}}),errors=[],queries=[],t=approvalWorkflowText[lang];let orderReads=0;
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});await page.clock.install({time:new Date('2026-10-30T12:00:00+07:00')});
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:"export const useAuth=()=>{const profile={entryType:'ORG',orgType:window.currentOrg===9?'BRAND':'MANUFACTURER',orgRole:window.currentOrg===9?'OPERATOR':'ADMIN',orgId:window.currentOrg};return {isAuthenticated:true,activeOrgId:window.currentOrg,activeOrgType:profile.orgType,activeProfile:profile,accessProfile:profile};};"}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext(null);export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:"const actions={navigateToPath:p=>window.destination=p,showNotification:()=>{},markTabChanged:()=>{},clearTabChanged:()=>{},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{}};export const useAppActions=()=>actions;export const useAppState=()=>({});"}));
  const headers={'Access-Control-Allow-Origin':'*'}, personal=personalWorkspaceText[lang],scopes=[];
  await page.route('**/work-time/catalog?*',r=>{scopes.push(new URL(r.request().url()));return r.fulfill({headers,json:{actor:{id:1,name:'Author',orgRole:'ADMIN'},employees:[{id:1,name:'Author'}],policy:{drafterRoles:['ADMIN'],approverIds:[]},canManage:true,canProxy:true}});});
  await page.route('**/work-time/requests?*',r=>{scopes.push(new URL(r.request().url()));return r.fulfill({headers,json:{rows:new URL(r.request().url()).searchParams.get('allPending')==='1'?[{id:'pending-leave',status:'PENDING',employee:{name:'Pending Employee'},drafter:{name:'Author'},kind:'ANNUAL',startDate:'2026-01-12',endDate:'2026-01-12',decisions:[],steps:[]}]:[],hasMore:false}});});
  await page.route('**/inventory-entry/approvals?*',r=>{scopes.push(new URL(r.request().url()));return r.fulfill({headers,json:[]});});
  await page.route('**/orders?*',r=>{orderReads++;return r.fulfill({headers,json:[{orderNumber:'ORDER',workflowStatus:'RECEIVED',productionAssignments:Array.from({length:30},(_,i)=>({id:i+1,style:'Style '+i,factory:'Factory',plannedQuantity:100,missingRecordProcesses:[{processCode:'P',targetQuantity:100}]}))}]});});
  for(const endpoint of ['assignment-board-view','org-memberships','customers'])await page.route(`**/${endpoint}?*`,r=>r.fulfill({headers,json:endpoint==='assignment-board-view'?{assignments:[]}:[]}));
  await page.route('**/bank-ledger/changes?*',r=>r.fulfill({headers,json:{rows:[],total:0}}));
  await page.route('**/expense-deletion-requests?*',r=>r.fulfill({headers,json:[]}));
  await page.route('**/approval-reviews?*',async r=>{
   const url=new URL(r.request().url()),params=Object.fromEntries(url.searchParams);queries.push(params);const pageSize=Number(params.pageSize),offset=Number(params.page)*pageSize,total=params.orgId==='8'?0:55;
   if(params.orgId==='9')return r.fulfill({headers,json:{total:1,rows:[{id:'shipping1',kind:'CHANGE_APPROVAL',menu:'SHIPPING',operation:'CREATE',status:'REQUESTED',requestDate:'2026-10-29',drafter:'Brand requester'}]}});
   const rows=Array.from({length:Math.min(pageSize,Math.max(0,total-offset))},(_,i)=>({id:offset+i+1,kind:'EXPENSE_REQUEST',menu:'EXPENSE',operation:'CREATE',managementNumber:'EXP-'+String(offset+i+1).padStart(6,'0'),requestDate:'2026-10-29',drafter:'Author',status:params.status==='ALL'?(i%2?'REJECTED':'APPROVED'):params.status==='APPROVED'?'APPROVED':'REQUESTED'}));return r.fulfill({headers,json:{rows,total}});
  });
  await page.route('**/approval-reviews/EXPENSE_REQUEST/*?*',r=>r.fulfill({headers,json:{menu:'EXPENSE',operation:'CREATE',version:1,canDecide:false,before:{document:{id:21,items:[],currencyTotals:[]},costs:[]},drafter:{name:'Author'},approvalLine:[]}}));
  await page.goto(`http://127.0.0.1:${port}/approval-inbox-acceptance.html?lang=${lang}`,{timeout:90000});
  const card=page.getByTestId('approval-dashboard');await card.locator('[data-dashboard-card]').first().waitFor({timeout:15000}).catch(async e=>{console.error((await page.locator('body').innerText()).slice(0,4000),queries);throw e;});
  assert.equal(queries[0].status,'UNAPPROVED');assert.equal(queries[0].pageSize,'10');assert.equal(await page.getByRole('tab').count(),4);assert.equal(await card.locator('[data-dashboard-card]').count(),10);
  await card.locator('[data-list-pagination]').getByRole('button').last().click();await page.waitForFunction(()=>document.querySelector('[data-dashboard-card]')?.textContent.includes('EXP-000011'));
  await card.locator('[data-dashboard-card-main] button').first().click();await page.getByRole('dialog').locator('#approval-review-title').waitFor();assert.equal(await page.evaluate(()=>window.destination),undefined);await page.getByRole('dialog').getByRole('button',{name:approvalReviewText[lang].close,exact:true}).click();
  await card.locator('#approval-overview-status').click();await page.getByRole('option',{name:t.overviewStatuses.APPROVED,exact:true}).click();await page.waitForFunction(()=>document.querySelector('[data-dashboard-card]')?.textContent.includes('EXP-000001'));assert.equal(queries.at(-1).status,'APPROVED');assert.equal(queries.at(-1).page,'0');
  await page.evaluate(()=>window.navigateTest('/other?requestId=unrelated'));
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  assert.equal(await page.getByRole('tab',{name:personal.financialApprovals,exact:true}).getAttribute('aria-selected'),'true');
  // Mount the leave panel before the router finishes returning to its parent tab.
  await Promise.all([page.waitForResponse(r=>r.url().includes('/work-time/requests?')),page.getByRole('tab',{name:personal.leaveApprovals,exact:true}).click()]);
  await page.evaluate(()=>window.navigateTest('/'));
  assert.equal(await page.getByRole('dialog').count(),0,'another tab must not open an unrelated leave request');
  assert.ok(scopes.filter(u=>u.pathname.startsWith('/work-time')).every(u=>u.searchParams.get('view')==='inbox'));
  await page.getByRole('combobox').first().click();
  await page.getByRole('option',{name:workTimeText[lang].APPROVED,exact:true}).click();
  const acrossDates=page.getByRole('checkbox',{name:/기간과 관계없이|across all dates|Xem tất cả/i});
  await acrossDates.check();
  await page.getByText('Pending Employee',{exact:true}).waitFor({timeout:15000});
  assert.equal(scopes.filter(u=>u.pathname.endsWith('/work-time/requests')).at(-1).searchParams.get('status'),'PENDING');
  await page.getByRole('tab',{name:personal.inventoryApprovals,exact:true}).click();await page.getByText(personal.empty,{exact:true}).waitFor();assert.equal(scopes.at(-1).searchParams.get('view'),'personal');
  await page.route('**/text-acronyms*',r=>r.fulfill({headers,json:{revision:1,entries:[]}}));
  const material=materialRegistrationText[lang],decisions=[];
  await page.route('**/material-items/registration-requests/material1/decision?*',r=>{
   const cors={...headers,'Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
   if(r.request().method()==='OPTIONS')return r.fulfill({headers:cors,status:204});
   decisions.push(r.request().postDataJSON());
   return r.fulfill({headers:cors,json:{id:'material1',status:'REJECTED'}});
  });
  await page.route('**/material-items/registration-requests?*',r=>{
   assert.equal(new URL(r.request().url()).searchParams.get('view'),'personal');
   return r.fulfill({headers,json:decisions.length?[]:[{id:'material1',revision:1,baseId:1,drafterName:'Requester',payload:{snapshot:{base:{code:'TEST-10'},owner:{name:'TEST-OWNER'},unit:{code:'KG'}}},steps:[{position:0,stage:{name:'Tester'}}],canDecide:true}]});
  });
  await page.getByRole('tab',{name:material.requests,exact:true}).click();
  await page.getByRole('button',{name:material.review,exact:true}).click();
  const review=page.getByRole('dialog');
  await review.getByText(/TEST-OWNER/).waitFor();
  assert.equal(await review.getByRole('button',{name:material.reject}).isDisabled(),true);
  await review.locator('textarea:visible').first().fill('Review Requested');
  await review.getByRole('button',{name:material.reject,exact:true}).click();
  await review.waitFor({state:'hidden',timeout:6000});
  await page.getByText(personal.empty,{exact:true}).waitFor();
  assert.deepEqual(decisions,[{revision:1,action:'REJECT',typeText:'',reason:'Review Requested'}]);
  await page.getByRole('tab',{name:personal.financialApprovals,exact:true}).click();await card.locator('[data-dashboard-card]').first().waitFor();
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await page.evaluate(()=>window.setOrg(8));await card.getByText(t.empty,{exact:true}).waitFor();assert.equal(await card.locator('[data-dashboard-card]').count(),0);
  await page.evaluate(()=>window.setOrg(9));
  await card.locator('[data-dashboard-card]').first().waitFor();
  assert.equal(await page.getByRole('tab').count(),1);
  assert.equal(await page.getByRole('tab',{name:personal.financialApprovals}).count(),0);
  assert.equal(queries.at(-1).orgId,'9');
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS: actual MyApprovals page, financial pagination/review/status, leave inbox and personal inventory scopes, tenant clearing and ko/en/vi mobile.');
}finally{await browser?.close();server.kill();unlinkSync(fixture);}
