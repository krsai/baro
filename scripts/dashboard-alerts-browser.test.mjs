import {accountingAlertText} from '../frontend/src/constants/accountingAlerts.js';
import {dialogTitle} from '../frontend/src/constants/dialogTitles.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {dashboardAlertText} from '../frontend/src/constants/dashboardAlerts.js';
import {dashboardRecipientText} from '../frontend/src/constants/dashboardRecipientSettings.js';
import {productionExcessText} from '../frontend/src/constants/productionExcess.js';
const file=path.resolve('frontend/dashboard-alerts-acceptance.html'),port=43383;
assert.ok(!existsSync(file));writeFileSync(file,`<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div data-workspace-viewport style="position:fixed;top:100px;bottom:40px;left:0;right:0;overflow:auto"><div id="root"></div></div><script type="module">import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import theme from'/src/theme';import Page from'/src/pages/App/WorkspaceDashboard.jsx';import {RequestScopeBoundary} from '/src/context/RequestScopeContext';function Tabs(){const [active,setActive]=React.useState(true);window.setActive=setActive;return React.createElement(RequestScopeBoundary,{active,scopeId:'review'},React.createElement(Page,{reviewInbox:location.search.includes("reviewInbox")}));}createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(Tabs))));</script></body></html>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${path.basename(file)}`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi']){
  const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[],t=dashboardAlertText[lang];page.setDefaultTimeout(20000);page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:"const p={entryType:'ORG',orgType:'MANUFACTURER',orgRole:'ADMIN',employeeId:1};const auth={activeOrgId:1,activeProfile:p,accessProfile:p,user:{id:'admin'},isAuthenticated:true};export const useAuth=()=>auth;"}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const a={confirmDiscardUnsavedChanges:()=>true,navigateToPath:p=>window.navigation=p,showNotification:(message,type,options)=>{if(type==="error"&&options?.action){window.failures=(window.failures||0)+1;window.retry=options.action.props.onClick;}},markTabChanged:()=>{},clearTabChanged:()=>{},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{}};export const useAppActions=()=>a;export const AppActionsScope=({children})=>children;'}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/pages/App/Order*',r=>r.fulfill({contentType:'application/javascript',body:'export default function Order(){return null;}'}));
  const json=(r,value)=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:value});
  await page.route('**/dashboard/widget-policy?*',r=>json(r,{revision:0,allowed:['notifications','suspected-errors','work-requests','approvals']}));
  await page.route('**/dashboard/alert-recipients?*',r=>json(r,{revision:0,handledRoles:['ADMIN','ACCOUNTANT']}));
  await page.route('**/inventory-entry/negative-stock?*',r=>json(r,{rows:[{variantId:'negative',balance:'-5.0000',received:'0',issued:'5.0000',attributes:{owner:{name:'OWNER'}},master:{nameEn:'Paper',baseSnapshot:{code:'MPP'},unit:{nameEn:'Each'}}}],total:1,page:0}));
  await page.route('**/dashboard/accounting-alerts?*',r=>{const kind=new URL(r.request().url()).searchParams.get('kinds');return json(r,kind==='PARTNER_INDUSTRY'?{rows:[{signature:'industry-1',kind,sourceKind:'LEDGER',date:'2026-12-22',code:'AC01',partyName:'PARTNER',path:'/bank-ledger/1'}],total:1,page:0}:{rows:[],total:0,page:0});});
  await page.route('**/orders?*',r=>json(r,[{orderId:'new-order',orderNumber:'NEW',hasAssignments:false,workflowStatus:'RECEIVED',productionAssignments:[]},{orderId:'assigned',orderNumber:'ASSIGNED',hasAssignments:true,workflowStatus:'PRODUCTION',productionAssignments:[{id:'plan-1',style:'STYLE',factory:'Factory',missingRecordProcesses:[{processCode:'P1',targetQuantity:10}]}]}]));
  await page.route('**/assignment-board-view?*',r=>json(r,{assignments:[]}));
  await page.route('**/org-memberships?*',r=>json(r,[]));await page.route('**/customers?*',r=>json(r,[]));
  const excess={reviewSignature:'a'.repeat(64),workOrderId:1,orderNumber:'EXCESS-ORDER',styleId:10,styleCode:'EXCESS-STYLE',styleProcessId:100,processCode:'P2',processName:'Sew',target:100,recorded:130,excess:30,excessPercent:30,lastDate:'2026-11-03',recordCount:3};
  await page.route('**/work-logs/production-excess?*',r=>json(r,{rows:[excess],total:1,unverified:0}));
  await page.route('**/work-logs/production-excess/*/*/*',r=>json(r,{group:excess,records:[],total:0,page:0,pageSize:20}));
  await page.route('**/approval-reviews?*',r=>json(r,{rows:[],total:0}));
  await page.route('**/dashboard/work-requests?*',r=>json(r,{rows:[],actorId:1,canCreate:true,hasMore:false}));
  await page.goto(`http://127.0.0.1:${port}/${path.basename(file)}`);
  const stock=page.locator('[data-dashboard-widget="negative-stock"]'),production=page.locator('[data-dashboard-widget="production-excess"]');
  await stock.locator('[data-dashboard-alert-kind="negative-stock"]').waitFor();
  await production.locator('[data-dashboard-alert-kind="production-excess"]').waitFor();
  await page.locator('[data-dashboard-widget="unassigned"]').getByRole('heading',{name:t.unassigned,exact:true}).waitFor();
  assert.equal(await page.locator('[data-dashboard-widget="suspected-errors"]').count(),0);
  await page.locator('[data-dashboard-widget="accounting-PARTNER_INDUSTRY"] [data-accounting-alert="PARTNER_INDUSTRY"]').waitFor();
  await page.waitForTimeout(500);
  for(const id of ['employees','sales-prices','accounting-DIRECTION'])assert.equal(await page.locator('[data-dashboard-widget="'+id+'"]').isVisible(),false,'empty category is hidden');
  await production.locator('[data-dashboard-alert-kind="production-excess"]').click();
  await page.getByRole('dialog').getByText(dialogTitle('productionDetails',lang),{exact:true}).waitFor();
  await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});
  const dashboardUrl=page.url();
  let confirmation;
  await page.route('**/text-acronyms*',r=>json(r,{revision:1,entries:[]}));
  await page.route('**/work-logs/production-excess/review?*',r=>{
   const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'*','Access-Control-Allow-Headers':'*'};
   if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
   confirmation=r.request().postDataJSON();
   return r.fulfill({headers,json:{decision:'NO_ISSUE'}});
  });
  let scopeReads=0,reads=0,failNext=false;
  await page.route('**/dashboard/accounting-alert-scope?*',r=>{scopeReads++;return json(r,{});});
  await page.route('**/orders?*',r=>{
   reads++;
   if(failNext){failNext=false;return r.fulfill({status:503,headers:{'Access-Control-Allow-Origin':'*'},json:{error:'READ_FAILED'}});}
   return json(r,[]);
  });
  await page.goto(dashboardUrl+'?reviewInbox');
  await page.getByTestId('dashboard-work-requests').waitFor();
  await page.locator('[data-review-category="production-excess"] [data-dashboard-alert-kind="production-excess"]').waitFor();
  assert.equal(scopeReads,0);assert.ok(reads>0);
  const switchTab=async active=>page.evaluate(async active=>{
   window.setActive(active);await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  },active);
  await switchTab(false);failNext=true;await switchTab(true);
  await page.waitForFunction(()=>window.failures===1);
  const failedReads=reads;
  const recovered=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/orders')&&r.ok());
  await page.evaluate(()=>window.retry());await recovered;
  assert.ok(reads>failedReads);
  await switchTab(false);await switchTab(true);
  assert.equal(await page.evaluate(()=>window.failures),1);assert.equal(scopeReads,0);
  const beforeReturn=reads;
  await page.evaluate(()=>{
   Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});
   document.dispatchEvent(new Event('visibilitychange'));
  });
  const returned=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/orders')&&r.ok());
  await page.evaluate(()=>{
   delete document.visibilityState;
   document.dispatchEvent(new Event('visibilitychange'));
  });
  await returned;assert.ok(reads>beforeReturn);
  assert.equal(await page.evaluate(()=>window.failures),1);assert.equal(scopeReads,0);
  await page.locator('#review-category').click();
  await page.getByRole('option',{name:t.excess,exact:true}).click();
  assert.equal(await page.getByTestId('dashboard-work-requests').isVisible(),false);
  await page.locator('[data-review-category="production-excess"] [data-dashboard-card-main] button').click();
  const reason=page.getByRole('dialog').getByRole('textbox');
  await reason.fill('Two Sleeves Checked');
  await page.getByRole('dialog').getByRole('button',{name:/이상 없음 확인|Confirm no issue|Xác nhận không có vấn đề/}).click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  assert.deepEqual(confirmation,{reason:'Two Sleeves Checked',signature:excess.reviewSignature,decision:'NO_ISSUE'});
  await page.goto(dashboardUrl);
  await page.route('**/work-logs/production-excess?*',r=>json(r,{rows:[],total:0,unverified:0}));
  await page.reload();await stock.locator('[data-dashboard-alert-kind="negative-stock"]').waitFor();
  await page.waitForTimeout(500);assert.equal(await production.isVisible(),false,'resolved category disappears');
  if(lang==='ko'){
   await page.evaluate(()=>localStorage.setItem('dashboard-widgets:v1:1:admin',JSON.stringify({version:2,items:[{id:'suspected-errors',width:'full',settings:{'negative-stock':false}},{id:'work-requests'}]})));
   await page.reload();const industry=page.locator('[data-dashboard-widget="accounting-PARTNER_INDUSTRY"]');await industry.locator('[data-accounting-alert]').waitFor();
   assert.equal(await stock.count(),0,'disabled legacy category stays disabled');
   assert.match(await industry.getAttribute('style')||await industry.evaluate(node=>getComputedStyle(node).gridColumn),/span 2/);
   await page.getByRole('button',{name:'\uC704\uC82F \uC120\uD0DD',exact:true}).click();
   const dialog=page.getByRole('dialog');await dialog.getByRole('checkbox',{name:accountingAlertText.ko.PARTNER_INDUSTRY,exact:true}).uncheck();await dialog.getByRole('button',{name:'\uC800\uC7A5',exact:true}).click();await dialog.waitFor({state:'hidden'});
   await page.reload();await page.getByTestId('dashboard-work-requests').waitFor();assert.equal(await industry.count(),0,'removed split widget stays removed after save');
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('dashboard-widgets:v1:1:admin')).items.some(item=>item.id==='suspected-errors')),false);
  }
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Dashboard split widgets ko/en/vi: independent categories, empty/resolved visibility, source dialog and mobile passed.');
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
