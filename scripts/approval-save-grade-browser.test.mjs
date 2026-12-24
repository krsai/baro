import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {approvalSettingsText} from '../frontend/src/constants/approvalSettings.js';
const html='frontend/approval-save-grade-acceptance.html';assert.ok(!existsSync(html));
writeFileSync(html,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import theme from'/src/theme';import Scope from'/src/components/WorkspaceDialogScope.jsx';import Settings from'/src/pages/App/ApprovalSettings.jsx';import{NavigationMenuContext}from'/src/context/MenuBlueprintContext';function App(){const viewport=React.useRef();const[navigation,setNavigation]=React.useState([{children:[{path:'/inventory/movements'},{path:'/inventory/materials'}]},{children:[{path:'/invoices'},{path:'/outsourcing-record'},{path:'/bank-ledger'}]},{path:'/work-time'}]);window.setApprovalNavigation=setNavigation;return React.createElement('div',{ref:viewport,style:{height:'100vh'}},React.createElement(Scope,{viewportRef:viewport},React.createElement(NavigationMenuContext.Provider,{value:navigation},React.createElement(Settings,{systemDefaults:new URLSearchParams(location.search).get('system')==='1'}))));}createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(App))));</script>`);
const port=43229,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/approval-save-grade-acceptance.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});

 const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],reads=[],writes=[];page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
 const mock=(p,body)=>page.route(p,r=>r.fulfill({contentType:'application/javascript',body}));
 await mock('**/src/context/AuthContext.jsx*',"export const useAuth=()=>({activeOrgId:7,isAuthenticated:true,accessProfile:{entryType:'ORG',orgType:'MANUFACTURER',orgRole:'ADMIN'}});");
 await mock('**/src/context/LanguageContext.jsx*',"export const useLanguage=()=>({languageCode:'en'});");
 await mock('**/src/context/AppContext.jsx*',"const noop=()=>{};const actions={showNotification:noop,markTabChanged:noop,clearTabChanged:noop,setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop};export const useAppActions=()=>actions;");
 const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'},grades=[{id:1,code:'CL1',name:'Junior'},{id:10,code:'CL2',name:'Senior'},{id:20,code:'CL3',name:'Lead'},{id:30,code:'CL4',name:'Head'}];
 const limits={USD:{senior:'1000',lead:'5000'},KRW:{senior:'1000000',lead:'5000000'},VND:{senior:'20000000',lead:'100000000'}};
 const make=()=>({synchronized:true,revision:0,drafterScope:{role:'ACCOUNTANT',gradeId:null},limits,rules:['USD','KRW','VND'].flatMap(currency=>[0,1,2].map(index=>({id:currency+'-'+index,name:currency+' '+index,drafterRole:'ACCOUNTANT',drafterGradeId:null,currency,min:index===0?'0':String(Number(limits[currency][index===1?'senior':'lead'])+(currency==='USD'?.01:1)),max:index===2?null:limits[currency][index===0?'senior':'lead'],stages:[...(index?[{role:'ACCOUNTANT',gradeId:index===1?10:20,gradeMatch:'MINIMUM'}]:[]),{role:'ADMIN',gradeId:index===0?null:index===1?10:20,gradeMatch:index===0?'ANY':'MINIMUM'}]})))});
 const stored=new Map(['CREATE','UPDATE','DELETE'].map(operation=>[operation,make()]));
 await page.route('**/text-acronyms',r=>r.fulfill({headers,json:{revision:1,entries:[]}}));
 await page.route('**/approval-action-settings?*',r=>{const operation=new URL(r.request().url()).searchParams.get('operation');reads.push(operation);return r.fulfill({headers,json:{canEdit:true,grades,settings:stored.get(operation)}});});
 await page.route('**/approval-action-settings/batch?*',r=>{const changes=r.request().postDataJSON().changes;writes.push(changes);for(const change of changes)stored.set(change.operation,{...change.settings,synchronized:true,revision:change.settings.revision+1});return r.fulfill({headers,json:{saved:changes.map(change=>({...change,settings:stored.get(change.operation)}))}});});
 await page.goto('http://127.0.0.1:'+port+'/approval-save-grade-acceptance.html');
 const section=page.locator('[data-approval-operation="UPDATE"]'),band=section.locator('[data-approval-band="2"]'),save=page.getByRole('button',{name:approvalSettingsText.en.save,exact:true});await page.getByRole('combobox').first().click();await page.locator('[role=option][data-value=INVOICE]').click();await band.waitFor();
 const assertOptions=async expected=>{await page.getByRole('combobox').first().click();assert.deepEqual(await page.getByRole('option').evaluateAll(nodes=>nodes.map(n=>n.dataset.value)),expected);await page.keyboard.press('Escape');};
 await assertOptions(['INVENTORY','MATERIAL','INVOICE','EXPENSE','BANK_LEDGER','WORK_TIME','SHIPPING']);
 const choose=async name=>{await band.locator('[data-stage-final="true"]').getByRole('combobox').nth(1).click();await page.getByRole('option',{name,exact:true}).click();};
 assert.equal(await save.isEnabled(),false);assert.equal(await save.isVisible(),true);
 for(const name of ['Head','Lead','Senior','Lead','Junior','Lead']){await choose(name);assert.equal(await save.isEnabled(),name!=='Lead','saved Lead grade must clear dirty; every other grade must enable Save');assert.ok((await band.locator('[data-stage-final=true]').innerText()).includes(name));}
 await choose('Head');await page.evaluate(()=>window.setApprovalNavigation([{path:'/work-time'},{children:[{path:'/bank-ledger'},{path:'/outsourcing-record'},{path:'/invoices'}]},{children:[{path:'/inventory/materials'},{path:'/inventory/movements'}]}]));await assertOptions(['WORK_TIME','BANK_LEDGER','EXPENSE','INVOICE','MATERIAL','INVENTORY','SHIPPING']);assert.ok((await band.locator('[data-stage-final=\"true\"]').innerText()).includes('Head'));const readCount=reads.length;
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('baro:workspace-data-changed',{detail:{orgId:7,source:'other-session',topics:['approval-settings']}})));
 await page.waitForTimeout(300);assert.equal(reads.length,readCount,'refresh must not overwrite an edited grade');assert.equal(await save.isEnabled(),true);
 await save.click();await page.waitForFunction(()=>document.querySelector('[data-approval-operation="UPDATE"] [data-approval-band="2"] [data-stage-final="true"]')?.textContent.includes('Head'));await page.waitForTimeout(300);assert.equal(writes.length,1);assert.equal(await save.isEnabled(),false);
 assert.deepEqual(errors,[]);console.log('Stable saved/edited grade toggling and dirty refresh protection passed.');
}finally{await browser?.close();server.kill();if(existsSync(html))unlinkSync(html);}
