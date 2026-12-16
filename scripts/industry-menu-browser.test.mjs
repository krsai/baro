import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {subscriberAccessText} from '../frontend/src/constants/subscriberAccess.js';
import {accessPolicyLayoutText} from '../frontend/src/constants/accessPolicyLayout.js';
const canonicalPaths=[...new Set([...readFileSync('frontend/src/utils/companyMenuLayout.mjs','utf8').split('export function')[0].matchAll(/'(\/[^']+)'/g)].map(match=>match[1]))].filter(path=>!path.startsWith('/system-'));
const file='frontend/industry-menu-acceptance.html';assert.ok(!existsSync(file));
writeFileSync(file,`<html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import {createAppTheme} from'/src/theme';const theme=createAppTheme(new URLSearchParams(location.search).get('theme'));import Page from'/src/pages/App/system/AccessPolicyBoard';import{MenuBlueprintContext}from'/src/context/MenuBlueprintContext';
const menu=[{isParent:true,menuGroupKey:'INVENTORY',label:'Inventory',children:[{path:'/inventory/materials',label:'/inventory/materials'},{path:'/inventory/settings',label:'/inventory/settings'}]},{label:'Dashboard',path:'/dashboard'},{label:'Business',path:'/business'},{isParent:true,menuGroupKey:'LOGISTICS',label:'Logistics',children:[{label:'Shipping',path:'/shipping'}]},{isParent:true,menuGroupKey:'RECORDS',label:'Production',children:[{label:'Styles',path:'/style'}]},{label:'Expense',path:'/outsourcing-record'},{label:'Approvals',path:'/approval-settings'},{label:'Bank',path:'/bank-ledger'},{label:'Personal',path:'/personal-settings'},{label:'Feedback',path:'/employee-system/feedback'},{label:'Inbox',path:'/my-feedback'}];
const collect=nodes=>nodes.flatMap(n=>n.children?collect(n.children):[n.path]);for(const path of ${JSON.stringify(canonicalPaths)})if(!collect(menu).includes(path))menu.push({path,label:path,...(path==='/business-partner'?{accessChildren:['/customer','/outsourcing-partner','/material-supplier','/logistics-partner'].map(path=>({path,label:path}))}:{})});
createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(MemoryRouter,null,React.createElement(MenuBlueprintContext.Provider,{value:menu},React.createElement(Page)))));</script></body></html>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','43292','--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch('http://127.0.0.1:43292/industry-menu-acceptance.html')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const theme of ['standard','compact'])for(const language of ['ko','en','vi'])for(const width of [1440,390]){
  const t=subscriberAccessText[language],l=accessPolicyLayoutText[language],page=await browser.newPage({viewport:{width,height:1000},hasTouch:true}),errors=[];page.setDefaultTimeout(15000);page.setDefaultNavigationTimeout(60000);page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext(null);export const useLanguage=()=>({languageCode:'${language}'});`}));
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:"export const useAuth=()=>({activeProfile:{entryType:'SYSTEM',systemRole:'SYSTEM_ADMIN'}});"}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const a={showNotification:(message)=>{window.notice=message;},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{}};export const useAppActions=()=>a;'}));
  await page.route('**/src/utils/apiClient.js*',r=>r.fulfill({contentType:'application/javascript',body:`import {getDefaultRoleAccessPolicy,getPolicyFeatures} from '/src/utils/roleAccessPolicyCore.mjs';import {SERVICE_FEATURES} from '/src/utils/serviceCompany.mjs';export const activateRequestScope=()=>{};export const deactivateRequestScope=()=>{};
export const requestJSON=async(url,options={})=>{
 (window.called??=[]).push(url);window.menus??=JSON.parse(localStorage.getItem('menus')||'null')||{revision:0,industries:{9:['DASHBOARD','BUSINESS','STYLE']},subscribers:{MANUFACTURER:['DASHBOARD','BUSINESS','STYLE','BANK_LEDGER','OUTSOURCING_RECORD','APPROVAL_SETTINGS'],SERVICE:['DASHBOARD','BUSINESS','FREIGHT','BANK_LEDGER','OUTSOURCING_RECORD','APPROVAL_SETTINGS']},features:['DASHBOARD','BUSINESS','FREIGHT','STYLE','BANK_LEDGER','OUTSOURCING_RECORD','APPROVAL_SETTINGS','CUSTOMER'],required:['DASHBOARD','BUSINESS']};window.menus.features=getPolicyFeatures();if(window.menus.revision===0){window.menus.subscribers.MANUFACTURER=getPolicyFeatures().filter(key=>key!=='FREIGHT');window.menus.subscribers.SERVICE=SERVICE_FEATURES;}window.roles??=JSON.parse(localStorage.getItem('roles')||'null')||getDefaultRoleAccessPolicy();
 if(url.includes('navigation-order'))return {revision:0,order:{}};
 if(url.includes('industry-menu-policy')){if(options.method==='PUT'){window.lastMenus=JSON.parse(options.body);if(window.failMenus){const e=Error('conflict');e.status=409;throw e;}window.menus={...window.menus,...window.lastMenus,revision:window.menus.revision+1};localStorage.setItem('menus',JSON.stringify(window.menus));}return structuredClone(window.menus);}
 if(options.method==='PUT'){if(window.failRoles){const e=Error('conflict');e.status=409;throw e;}window.roleSaves=(window.roleSaves||0)+1;window.lastRoles=JSON.parse(options.body);window.roles=window.lastRoles.policy;localStorage.setItem('roles',JSON.stringify(window.roles));}return {policy:structuredClone(window.roles)};
};`}));
  await page.goto('http://127.0.0.1:43292/industry-menu-acceptance.html?theme='+theme);
  const row=path=>page.locator(`[data-menu-path="${path}"]`);
  const role=(path,index,type='MANUFACTURER')=>row(path).getByRole('checkbox').nth((type==='SERVICE'?4:0)+index);
  await row('/style').waitFor();await page.waitForFunction(()=>!document.querySelector('[data-menu-path="/style"] [data-menu-drag-handle]').disabled);
  assert.equal(await page.getByRole('tab').count(),0);assert.equal(await page.locator('[data-menu-availability]').count(),0);
  assert.equal(await page.getByRole('columnheader',{name:l.provided,exact:true}).count(),0,'menu-use columns are removed');
  assert.equal(await row('/bank-ledger').getByRole('checkbox').count(),8);assert.equal(await row('/style').locator('[data-menu-role^="SERVICE:"] input').count(),0);
  assert.equal(await page.evaluate(()=>window.called.some(path=>path.includes('industry-menu-policy'))),false,'retired configuration is never read');
  for(const [index,toggle] of (await row('/personal-settings').getByRole('checkbox').all()).entries()){assert.equal(await toggle.isChecked(),true);assert.equal(await toggle.isDisabled(),true);}
  assert.equal(await role('/employee-system/feedback',2).isChecked(),false);assert.equal(await role('/employee-system/feedback',2).isDisabled(),true);
  await role('/outsourcing-record',2).uncheck();await role('/approval-settings',2).uncheck();await role('/outsourcing-record',2).check();assert.equal(await role('/approval-settings',2).isChecked(),false);
  await role('/approval-settings',2).check();await role('/outsourcing-record',2).uncheck();assert.equal(await role('/style',0).isDisabled(),true);await role('/style',1).uncheck();await role('/style',2).uncheck();await role('/style',0).uncheck();assert.equal(await role('/bank-ledger',0,'SERVICE').isDisabled(),true);await role('/bank-ledger',2,'SERVICE').uncheck();await role('/bank-ledger',0,'SERVICE').uncheck();
  const save=page.getByRole('button',{name:new RegExp('^'+RegExp.escape(l.save)+'$','i')});await save.click();await page.waitForFunction(()=>Boolean(window.lastRoles));
  assert.equal(await page.evaluate(()=>window.lastRoles.policy.MANUFACTURER.ADMIN.includes('STYLE')),false);assert.equal(await page.evaluate(()=>window.lastRoles.policy.SERVICE.ADMIN.includes('BANK_LEDGER')),false);assert.equal(await page.evaluate(()=>window.lastRoles.policy.MANUFACTURER.ADMIN.includes('BANK_LEDGER')),true);
  assert.equal(await page.evaluate(()=>window.lastMenus),undefined,'role edits never create menu-use settings');
  await page.reload();await row('/style').waitFor();await page.waitForFunction(()=>!document.querySelector('[data-menu-path="/style"] [data-menu-drag-handle]').disabled);
  assert.equal(await role('/personal-settings',2).isChecked(),true);assert.equal(await role('/employee-system/feedback',2).isChecked(),false);
  assert.equal(await role('/style',0).isChecked(),false);assert.equal(await role('/outsourcing-record',2).isChecked(),false);assert.equal(await role('/approval-settings',2).isChecked(),true);
  await role('/style',0).tap();await page.evaluate(()=>window.failRoles=true);await save.click();await page.waitForFunction(message=>window.notice?.startsWith(message),l.partial);assert.equal(await role('/style',0).isChecked(),true,'failed save retains permission input');
  await page.evaluate(()=>window.failRoles=false);await save.click();await page.waitForFunction(()=>window.roles.MANUFACTURER.ADMIN.includes('STYLE'));
  assert.equal(await page.evaluate(()=>window.called.some(path=>path.includes('industry-menu-policy'))),false);
  assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await page.close();
 }

 console.log('PASS code-defined menus and role-only matrix: ko/en/vi, standard/compact, PC/mobile, touch, saved grants, retry and no retired menu-use calls.');
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
