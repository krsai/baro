import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {workTimeText} from '../frontend/src/constants/workTime.js';
import {orderShipmentText} from '../frontend/src/constants/orderShipments.js';
const require=createRequire(import.meta.url),{build}=require('../frontend/node_modules/esbuild');

// Bundle actual page owners and shared controls in memory. Mock only services,
// auth and unrelated editors; no demo files, screenshots or business writes.
const mocks={
 AuthContext:`import {getDefaultRoleAccessPolicy} from './src/utils/roleAccessPolicyCore.mjs';const policy=getDefaultRoleAccessPolicy();export const useAuth=()=>{const orgId=window.testOrg||1,profile={entryType:'ORG',orgId,orgType:'MANUFACTURER',orgRole:'ADMIN',accessPolicy:policy};return {user:{id:'admin',email:'admin@example.test'},isAuthenticated:true,activeProfile:profile,accessProfile:profile,activeOrgId:orgId,activeOrgType:'MANUFACTURER',activeOrgRole:'ADMIN',activeFactoryId:20,updateActiveProfile:()=>{}};};`,
 LanguageContext:`import React from 'react';export const LanguageContext=React.createContext({});export const useLanguage=()=>({languageCode:window.testLang||'en'});export const LanguageProvider=({children})=>children;`,
 AppContext:`const noop=()=>{},actions={showNotification:noop,removeNotification:noop,navigateToPath:noop,markTabChanged:noop,clearTabChanged:noop,setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop};export const useAppActions=()=>actions;export const useOptionalAppActions=()=>actions;export const useAppState=()=>({factories:[],roles:[]});export const AppProvider=({children})=>children;export const AppActionsScope=({children})=>children;`,
 RequestScopeContext:`export const useRequestScopeContext=()=>({active:true,scopeId:'/test'});export const RequestScopeBoundary=({children})=>children;`,
 MenuBlueprintContext:`export const useNavigationMenu=()=>window.testNavigation;export const useMenuBlueprint=()=>({});`,
 useUnsavedChanges:`export default ()=>{};`,useWorkspaceRefreshOnEvent:`export default ()=>{};`,
 AppNotice:`export default ()=>null;`,
 ApprovalParticipationSettings:`export default ()=>null;`,
 ApprovalRuleEditor:`export const approvalRuleText={en:{},ko:{},vi:{}};export default ()=>null;`,
 WorkTimeApprovalSettings:`export default ()=>null;`,
 apiClient:`export const API_BASE='http://fixture';export const getRequestContext=()=>({orgId:window.testOrg||1});export const buildQueryString=o=>'?'+new URLSearchParams(Object.entries(o).filter(([,value])=>value!==undefined));export async function requestJSON(url,options={}){
 const parsed=new URL(url,'http://fixture'),p=parsed.pathname;window.apiCalls.push({path:p,orgId:parsed.searchParams.get('orgId'),method:options.method||'GET'});if(options.method&&options.method!=='GET')throw Error('UNEXPECTED_BUSINESS_WRITE');
 if(p.includes('approval-action-settings'))return {settings:{revision:1,source:'SYSTEM',rules:[],drafterScope:{role:'ALL',gradeId:null},limits:{},drafterRoles:['ADMIN'],...(['INVENTORY','MATERIAL','WORK_TIME'].includes(parsed.searchParams.get('menu'))?{stages:[]}: {})},grades:[],employees:[],canEdit:false};
 if(p==='/work-time/catalog')return {today:'2026-12-05',actor:{id:1,orgRole:'ADMIN'},employees:[{id:1,name:'Admin',employeeNo:'A001',orgRole:'ADMIN'}],policy:{revision:1,drafterRoles:['ADMIN'],proxyRoles:[],approverIds:[]},canProxy:false};
 if(p==='/work-time/requests')return {rows:[],hasMore:false};if(p.endsWith('/balance'))return {remaining:12};
 if(p==='/employees')return [{id:1,orgMembershipId:1,name:'Active Person',email:'a@test',factoryId:20,orgRole:'OPERATOR',status:'ACTIVE'},{id:2,orgMembershipId:2,name:'Former Person',email:'b@test',factoryId:20,orgRole:'OPERATOR',status:'TERMINATED'}];
 if(p==='/org-memberships')return [{id:1,email:'a@test',role:'OPERATOR',status:'ACTIVE'},{id:2,email:'b@test',role:'OPERATOR',status:'TERMINATED'}];
 if(p==='/factories')return [{id:20,name:'Factory'}];if(p==='/attributes')return {roles:[],colors:[],categories:[],processes:[]};
 if(p==='/text-acronyms')return {revision:0,entries:[]};return [];
 }`,
};
const bundle=await build({stdin:{resolveDir:path.resolve('frontend'),loader:'jsx',contents:`
import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import{MemoryRouter}from'react-router-dom';import{createAppTheme}from'./src/theme';
import Approval from './src/pages/App/ApprovalSettings';import Employee from './src/pages/App/employee/EmployeeBoard';import Leave from './src/pages/App/WorkTimeRequests';import Shipping from './src/components/ShippingDocuments';import Shipments from './src/components/OrderShipmentSummary';import{orderShipmentText}from'./src/constants/orderShipments';
const q=new URLSearchParams(location.search);window.testLang=q.get('lang');window.apiCalls=[];window.testOrg=1;
window.testNavigation=[{children:[{path:'/inventory/movements'},{path:'/invoices'},{path:'/outsourcing-record'},{path:'/bank-ledger'},{path:'/work-time'},{path:'/inventory/materials'}]}];
const job={id:'job',version:1,bills:[{id:'master',kind:'MASTER',number:'M1',data:{}},{id:'house',kind:'HOUSE',number:'H1',data:{}}],documents:[],data:{},mode:'SEA'};
function App(){const[,render]=React.useState(0);window.reorderMenus=()=>{window.testNavigation[0].children.reverse();render(v=>v+1);};window.changeOrg=()=>{window.testOrg=2;render(v=>v+1);};const screen=q.get('screen');return <MemoryRouter initialEntries={['/test'+(q.get('requested')?'?menu='+q.get('requested'):'')]}><ThemeProvider theme={createAppTheme(q.get('theme'))}><CssBaseline/>{screen==='approval'?<Approval/>:screen==='employee'?<Employee/>:screen==='leave'?<Leave/>:screen==='shipping'?<Shipping job={job} orgId={1} languageCode={window.testLang}/>:<Shipments languageCode={window.testLang} text={orderShipmentText[window.testLang]} data={{order:{sizeSetCode:''},cells:[],totals:{remaining:0,ordered:0,shipped:0,excess:0}}}/>}</ThemeProvider></MemoryRouter>;}
createRoot(document.getElementById('root')).render(<App/>);`},bundle:true,write:false,format:'esm',define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'},plugins:[{name:'fixture-services',setup(builder){
 builder.onResolve({filter:/\/(AuthContext|LanguageContext|AppContext|RequestScopeContext|MenuBlueprintContext|apiClient|useUnsavedChanges|useWorkspaceRefreshOnEvent|AppNotice|ApprovalParticipationSettings|ApprovalRuleEditor|WorkTimeApprovalSettings)(\.jsx|\.js)?$/},args=>({path:path.basename(args.path).replace(/\.(jsx|js)$/,''),namespace:'fixture-services'}));
 builder.onLoad({filter:/.*/,namespace:'fixture-services'},args=>({loader:'jsx',resolveDir:path.resolve('frontend'),contents:mocks[args.path]}));
}}]});
const server=createServer((req,res)=>{if(req.url==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].text);return;}res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/bundle.js"></script>');});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
const openChoices=async(combo,touch)=>{if(touch)await combo.tap();else await combo.click();await combo.page().getByRole('listbox').waitFor();};
const firstSelected=async(combo,touch)=>{await openChoices(combo,touch);assert.equal(await combo.page().getByRole('option').first().getAttribute('aria-selected'),'true');await combo.page().keyboard.press('Escape');};
try{
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000},hasTouch:width===390}),errors=[];page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
  const go=async(screen,requested)=>{if(page.url().startsWith('http'))assert.equal(await page.evaluate(()=>window.apiCalls.some(call=>call.method!=='GET')),false);return page.goto(`http://127.0.0.1:${server.address().port}/?screen=${screen}&lang=${lang}&theme=${theme}${requested?'&requested='+requested:''}`,{waitUntil:'domcontentloaded'});};
  await go('approval');let combo=page.getByTestId('approval-settings-page').getByRole('combobox').first();await firstSelected(combo,width===390);
  await combo.press('ArrowDown');await page.getByRole('listbox').waitFor();await page.getByRole('option').nth(1).press('Enter');
  await page.evaluate(()=>window.reorderMenus());await openChoices(combo,false);assert.equal(await page.locator('[role="option"][data-value="INVOICE"]').getAttribute('aria-selected'),'true','user choice survives menu reorder');await combo.page().keyboard.press('Escape');
  await page.evaluate(()=>window.changeOrg());await firstSelected(combo,false);
  await go('approval','EXPENSE');
  combo=page.getByTestId('approval-settings-page').getByRole('combobox').first();await openChoices(combo,false);assert.equal(await page.locator('[role="option"][data-value="EXPENSE"]').getAttribute('aria-selected'),'true','explicit source link preserves its requested menu');await combo.page().keyboard.press('Escape');
  await go('employee');await firstSelected(page.getByRole('combobox').first(),width===390);
  await go('leave');await page.getByRole('button',{name:workTimeText[lang].new,exact:true}).click();const dialog=page.getByRole('dialog');await firstSelected(dialog.getByRole('combobox').first(),width===390);assert.equal(await dialog.getByText(workTimeText[lang].end,{exact:true}).count(),0,'initial half day uses a single date');
  await go('shipping');await firstSelected(page.getByRole('combobox').first(),width===390);
  await go('shipments');const buttons=page.locator('.MuiToggleButtonGroup-root button');assert.equal(await buttons.first().getAttribute('aria-pressed'),'true','whole-order view remains the explicit domain default and is displayed first');await buttons.nth(1).press('Enter');assert.equal(await buttons.nth(1).getAttribute('aria-pressed'),'true');
  assert.equal(await page.evaluate(()=>window.apiCalls.some(call=>call.method!=='GET')),false);assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS real page initial choices, explicit links, company reset, reordered menus, mouse/keyboard/touch in ko/en/vi standard/compact desktop/mobile; no business writes.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
