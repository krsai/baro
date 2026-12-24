import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {approvalBandText} from '../frontend/src/constants/approvalBands.js';
import {approvalSettingsText} from '../frontend/src/constants/approvalSettings.js';
import {workTimeText} from '../frontend/src/constants/workTime.js';
import {approvalDefaultsText} from '../frontend/src/constants/approvalDefaults.js';
const require=createRequire(import.meta.url),{build}=require('../frontend/node_modules/esbuild');
const mocks={
 AuthContext:`export const useAuth=()=>({activeOrgId:1,isAuthenticated:true,accessProfile:{entryType:'ORG',orgId:1,orgType:'MANUFACTURER',orgRole:'ADMIN'},activeProfile:{entryType:'ORG',orgId:1,orgType:'MANUFACTURER',orgRole:'ADMIN'}});`,
 LanguageContext:`export const useLanguage=()=>({languageCode:new URLSearchParams(location.search).get('lang')});`,
 AppContext:`const n=()=>{},actions={showNotification:(...args)=>window.notices.push(args),removeNotification:n,markTabChanged:n,clearTabChanged:n,setUnsavedChangesGuard:n,clearUnsavedChangesGuard:n,navigateToPath:n};export const useAppActions=()=>actions;export const useOptionalAppActions=()=>actions;`,
 MenuBlueprintContext:`export const useNavigationMenu=()=>[];`,
 useUnsavedChanges:`export default ()=>{};`,useWorkspaceRefreshOnEvent:`export default ()=>{};`,ApprovalParticipationSettings:`export default ()=>null;`,
 AppNotice:`import React from 'react';export default function Notice({children}){return <div role="alert">{children}</div>;}`,
 apiClient:`export const API_BASE='http://fixture';export const getRequestContext=()=>({orgId:1});export const buildQueryString=o=>'?'+new URLSearchParams(o);export async function requestJSON(url,options={}){
 const q=new URLSearchParams(location.search),mode=q.get('mode'),menu=q.get('menu'),p=new URL(url,'http://fixture');
 if(options.method==='PUT'){
  const body=JSON.parse(options.body);window.writes.push(body);if(q.get('conflict')==='1'&&window.writes.length===1)throw Error('WORK_TIME_POLICY_CHANGED');
  const saved=body.changes.map(row=>{const settings={...row.settings,revision:row.settings.revision+1};window.policies[row.menu+':'+row.operation]={...settings,...(mode==='SHARED'?{synchronized:true}:{})};return {menu:row.menu,operation:row.operation,settings};});return {saved};
 }
 if(p.pathname.includes('approval-action-settings')){
  const operation=p.searchParams.get('operation'),selected=p.searchParams.get('menu'),key=selected+':'+operation;
  if(!window.policies[key]){
   const base={revision:1,source:mode==='LOCAL'?'LOCAL':'SYSTEM',...(mode==='SHARED'?{synchronized:true}:{})};
   window.policies[key]=['INVENTORY','MATERIAL','WORK_TIME','SHIPPING'].includes(selected)?{...base,drafterRoles:['ADMIN','OPERATOR','ACCOUNTANT'],...(selected==='WORK_TIME'?{proxyRoles:['ADMIN','OPERATOR','ACCOUNTANT','WORKER'],...(mode==='LOCAL'?{approverIds:[3]}:{stages:[{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]})}:{stages:[{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]})}:{...base,kind:'EXPENSE',drafterScope:{role:'ALL',gradeId:null},limits:{USD:{senior:'1000',lead:'5000'},KRW:{senior:'1000000',lead:'5000000'},VND:{senior:'20000000',lead:'100000000'}},rules:['USD','KRW','VND'].map(currency=>({id:currency,name:currency,drafterRole:'ALL',drafterGradeId:null,currency,min:'0',max:null,stages:[{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]}))};
  }
  return {canEdit:true,settings:window.policies[key],grades:[{id:10,name:'Senior',nameKo:'선임',nameEn:'Senior',nameVi:'Cấp cao'},{id:11,name:'Lead',nameKo:'수석',nameEn:'Lead',nameVi:'Trưởng nhóm'}],managers:[{id:3,name:'Manager',employeeNo:'M1',orgRole:'ADMIN'}]};
 }
 return [];
 }`,
};
const bundle=await build({stdin:{resolveDir:path.resolve('frontend'),loader:'jsx',contents:`
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import{createAppTheme}from'./src/theme';import Settings from './src/pages/App/ApprovalSettings';
const q=new URLSearchParams(location.search);window.writes=[];window.notices=[];window.policies={};createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={['/approval-settings?menu='+q.get('menu')]}><ThemeProvider theme={createAppTheme(q.get('theme'))}><CssBaseline/><Settings systemDefaults={q.get('mode')==='SYSTEM'}/></ThemeProvider></MemoryRouter>);`},bundle:true,write:false,format:'esm',define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'},plugins:[{name:'services',setup(builder){
 builder.onResolve({filter:/\/(AuthContext|LanguageContext|AppContext|MenuBlueprintContext|apiClient|useUnsavedChanges|useWorkspaceRefreshOnEvent|ApprovalParticipationSettings|AppNotice)(\.jsx|\.js)?$/},args=>({path:path.basename(args.path).replace(/\.(jsx|js)$/,''),namespace:'services'}));
 builder.onLoad({filter:/.*/,namespace:'services'},args=>({loader:'jsx',resolveDir:path.resolve('frontend'),contents:mocks[args.path]}));
}}]});
const server=createServer((req,res)=>{if(req.url==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].text);return;}res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/bundle.js"></script>');});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
try{
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 const variants=[];
 for(const menu of ['INVOICE','INVENTORY','MATERIAL','WORK_TIME','SHIPPING']){
  if(process.argv.includes('--material-only')&&menu!=='MATERIAL')continue;
  if(process.argv.includes('--shipping-only')&&menu!=='SHIPPING')continue;
  if(process.argv.includes('--invoice-only')&&menu!=='INVOICE')continue;
  if(process.argv.includes('--work-time-only')&&menu!=='WORK_TIME')continue;
  for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const width of [1440,390])variants.push({menu,lang,theme,width,mode:'LOCAL'});
  for(const mode of ['SHARED','SYSTEM'])for(const width of [1440,390])variants.push({menu,lang:'ko',theme:'compact',width,mode});
 }
 for(const {menu,lang,theme,width,mode} of variants){
  console.log('CHECK drafter scope',menu,mode,lang,theme,width);
  const page=await browser.newPage({viewport:{width,height:1000},hasTouch:width===390}),errors=[],t=approvalBandText[lang],labels=approvalSettingsText[lang];page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
  const conflict=menu==='WORK_TIME'&&mode==='LOCAL'&&lang==='ko'&&theme==='standard'&&width===1440;
  await page.goto(`http://127.0.0.1:${server.address().port}/?menu=${menu}&lang=${lang}&theme=${theme}&mode=${mode}&conflict=${conflict?1:0}`,{waitUntil:'domcontentloaded'});
  const fields=page.locator('[data-approval-drafter-fields]').first();await fields.waitFor();
  assert.equal(await fields.getByRole('combobox').count(),2,'every subject uses the same two-field drafter component');
  const save=page.getByRole('button',{name:labels.save,exact:true});assert.equal(await save.isDisabled(),true,'opening or reading legacy settings never makes an implicit policy change');
  if(menu==='WORK_TIME')assert.equal(await fields.getByRole('combobox',{name:t.drafterGrade,exact:true}).getAttribute('aria-disabled'),'true','an unrepresentable legacy role combination is preserved until an explicit role choice');
  const role=fields.getByRole('combobox',{name:t.drafterRole,exact:true});if(width===390)await role.tap();else await role.click();
  assert.notEqual(await page.getByRole('listbox').getAttribute('aria-multiselectable'),'true');
  await page.locator('[role="option"][data-value="ACCOUNTANT"]').press('Enter');
  const grade=fields.getByRole('combobox',{name:t.drafterGrade,exact:true});await grade.click();await page.locator('[role="option"][data-value="MINIMUM:10"]').press('Enter');
  await save.click();
  if(conflict){await page.getByRole('alert').waitFor();assert.equal(await grade.locator('..').locator('input').inputValue(),'MINIMUM:10');await save.click();}
  await page.waitForFunction(()=>window.writes.length>0&&[...document.querySelectorAll('button')].some(button=>button.disabled&&button.textContent));
  const changes=await page.evaluate(()=>window.writes.at(-1).changes);assert.equal(changes.length,1);assert.equal(changes[0].menu,menu);
  if(menu==='INVOICE'||menu==='SHIPPING')assert.equal(changes[0].operation,'CREATE');
  assert.deepEqual(changes[0].settings.drafterScope,{role:'ACCOUNTANT',gradeId:10,gradeMatch:'MINIMUM'});
  if(menu!=='INVOICE')assert.deepEqual(changes[0].settings.drafterRoles,['ADMIN','ACCOUNTANT']);
  if(menu==='WORK_TIME')assert.deepEqual(changes[0].settings.proxyRoles,['ADMIN','OPERATOR','ACCOUNTANT','WORKER'],'drafter edits never change proxy authorization');
  if(menu==='WORK_TIME'&&mode==='LOCAL'&&lang==='ko'&&theme==='standard'&&width===1440){
   const create=page.locator('[data-approval-operation="CREATE"]');
   await create.getByText(workTimeText.ko.proxyAll,{exact:true}).waitFor();
   await create.getByRole('button',{name:workTimeText.ko.remove,exact:true}).click();
   assert.equal(await save.isEnabled(),true,'explicit empty leave approval lines can be saved');
   assert.equal(await create.getByRole('button',{name:workTimeText.ko.remove,exact:true}).count(),0);
  }
  if(menu==='INVOICE'){
   const scopes=page.locator('[data-approval-drafter-fields]');assert.equal(await scopes.count(),3,'registration, edit and deletion policies are independently editable');
   const editRole=scopes.nth(1).getByRole('combobox',{name:t.drafterRole,exact:true});await editRole.click();await page.locator('[role="option"][data-value="ADMIN"]').press('Enter');
   const editGrade=scopes.nth(1).getByRole('combobox',{name:t.drafterGrade,exact:true});await editGrade.click();await page.locator('[role="option"][data-value="MINIMUM:11"]').press('Enter');
   await save.click();await page.waitForFunction(()=>window.writes.length===2&&[...document.querySelectorAll('button')].some(button=>button.disabled&&button.textContent));
   const update=await page.evaluate(()=>window.writes[1].changes);assert.equal(update.length,1);assert.equal(update[0].operation,'UPDATE');assert.deepEqual(update[0].settings.drafterScope,{role:'ADMIN',gradeId:11,gradeMatch:'MINIMUM'});
   assert.equal(await scopes.nth(2).getByRole('combobox',{name:t.drafterRole,exact:true}).locator('..').locator('input').inputValue(),'ALL','editing registration/update never changes deletion policy');
  }
  if(menu==='MATERIAL'){
   assert.equal(await page.locator('[data-testid="approval-save-reason"]').count(),0);
   await page.getByRole('combobox').first().click();await page.getByRole('option',{name:workTimeText[lang].title,exact:true}).click();
   await page.locator('[data-approval-drafter-fields]').first().waitFor();
   await page.getByRole('combobox').first().click();await page.getByRole('option',{name:approvalDefaultsText[lang].material,exact:true}).click();
   const stage=page.locator('[data-inventory-stage="0"]');await stage.waitFor();
   await stage.getByRole('button',{name:t.remove,exact:true}).click();
   assert.equal(await save.isEnabled(),true,'an empty material approval line can be saved');
   await save.click();await page.waitForFunction(()=>window.writes.length===2);
   assert.deepEqual(await page.evaluate(()=>window.writes[1].changes[0].settings.stages),[]);
   await page.getByRole('button',{name:workTimeText[lang].add,exact:true}).click();
   await stage.getByRole('combobox').first().click();await page.locator('[role="option"][data-value="ADMIN"]').press('Enter');
   await stage.getByRole('combobox').nth(1).click();await page.locator('[role="option"][data-value="10"]').press('Enter');
   assert.equal(await save.isEnabled(),true,'a valid edit after save and menu switches enables saving');
   await save.click();await page.waitForFunction(()=>window.writes.length===3);
   assert.equal((await page.evaluate(()=>window.writes[2].changes[0].settings.stages)).at(-1).role,'ADMIN');
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS shared financial/inventory/material/leave drafter role + grade UI, explicit save/reload, legacy preservation, revision conflict drafts, local/shared/SYSTEM, ko/en/vi standard/compact desktop/mobile keyboard/touch.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
