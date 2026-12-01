import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {approvalBandText} from '../frontend/src/constants/approvalBands.js';
import {changeApprovalText} from '../frontend/src/constants/changeApprovals.js';
import {approvalSettingsText} from '../frontend/src/constants/approvalSettings.js';
const html='frontend/approval-registration-amounts.html';assert.ok(!existsSync(html));
writeFileSync(html,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import theme from'/src/theme';import Scope from'/src/components/WorkspaceDialogScope.jsx';import Settings from'/src/pages/App/ApprovalSettings.jsx';import{NavigationMenuContext}from'/src/context/MenuBlueprintContext';function App(){const viewport=React.useRef();const[navigation,setNavigation]=React.useState([{children:[{path:'/inventory/movements'},{path:'/inventory/materials'}]},{children:[{path:'/invoices'},{path:'/outsourcing-record'},{path:'/bank-ledger'}]},{path:'/work-time'}]);window.setApprovalNavigation=setNavigation;return React.createElement('div',{ref:viewport,style:{height:'100vh'}},React.createElement(Scope,{viewportRef:viewport},React.createElement(NavigationMenuContext.Provider,{value:navigation},React.createElement(Settings,{systemDefaults:false}))));}createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(App))));</script>`);
const port=43533,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/approval-registration-amounts.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});

 for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
 const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],writes=[],t=approvalBandText[lang],a=approvalSettingsText[lang];page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
 const mock=(p,body)=>page.route(p,r=>r.fulfill({contentType:'application/javascript',body}));
 await mock('**/src/context/AuthContext.jsx*',"export const useAuth=()=>({activeOrgId:7,isAuthenticated:true,accessProfile:{entryType:'ORG',orgType:'MANUFACTURER',orgRole:'ADMIN'}});");
 await mock('**/src/context/LanguageContext.jsx*',"export const useLanguage=()=>({languageCode:'"+lang+"'});");
 await mock('**/src/context/AppContext.jsx*',"const noop=()=>{};const actions={showNotification:noop,markTabChanged:noop,clearTabChanged:noop,setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop};export const useAppActions=()=>actions;");
 const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'},grades=[{id:10,code:'CL2',name:'Senior'}],stages=[{role:'ACCOUNTANT',gradeId:null,gradeMatch:'ANY'},{role:'ACCOUNTANT',gradeId:10,gradeMatch:'MINIMUM'}];
 let settings={revision:0,drafterScope:{role:'ALL',gradeId:null},registrationStages:stages};
 await page.route('**/text-acronyms',r=>r.fulfill({headers,json:{revision:1,entries:[]}}));
 await page.route('**/approval-action-settings?*',r=>{const isCreate=new URL(r.request().url()).searchParams.get('operation')==='CREATE';return r.fulfill({headers,json:{canEdit:true,grades,settings:isCreate?settings:{revision:0,rules:[],limits:{USD:{senior:'1000',lead:'5000'},KRW:{senior:'1000000',lead:'5000000'},VND:{senior:'20000000',lead:'100000000'}}}}});});
 await page.route('**/approval-action-settings/batch?*',r=>{const changes=r.request().postDataJSON().changes;writes.push(changes);settings={...changes[0].settings,revision:settings.revision+1};return r.fulfill({headers,json:{saved:[{menu:'BANK_LEDGER',operation:'CREATE',settings}]}});});
 await page.goto('http://127.0.0.1:'+port+'/approval-registration-amounts.html');await page.getByRole('combobox').first().click();await page.getByRole('option',{name:changeApprovalText[lang].BANK_LEDGER,exact:true}).click();
 const section=page.locator('[data-approval-operation="CREATE"]'),summaries=section.locator('[data-condition-summary]'),save=page.getByRole('button',{name:a.save,exact:true}),dialog=page.getByRole('dialog'),amount=currency=>dialog.getByRole('textbox',{name:t.amount+' '+currency,exact:true}),confirm=()=>dialog.getByRole('button',{name:t.apply,exact:true});await summaries.first().waitFor();assert.equal(await summaries.count(),1);
 // The formerly read-only No amount condition row must contain real inputs.
 await summaries.first().click();for(const currency of ['USD','KRW','VND'])assert.equal(await amount(currency).isEditable(),true);
 await amount('USD').fill('1000.25');await amount('KRW').fill('1000000');await amount('VND').fill('20000000');await confirm().click();assert.equal(await summaries.count(),2);assert.equal(writes.length,0);assert.equal(await save.isEnabled(),true);
 await save.click();await page.waitForResponse(r=>r.url().includes('approval-action-settings?')&&r.status()===200);assert.equal(writes.length,1);const first=structuredClone(settings);assert.equal(first.kind,'BANK_LEDGER');
 for(const [currency,max,min] of [['USD','1000.25','1000.26'],['KRW','1000000','1000001'],['VND','20000000','20000001']]){const rows=settings.rules.filter(r=>r.currency===currency);assert.equal(rows.length,2);assert.equal(rows[0].max,max);assert.equal(rows[1].min,min);assert.equal(rows[1].max,null);assert.deepEqual(rows[0].stages,stages);assert.deepEqual(rows[1].stages,stages);}
 // Add opens editable fields immediately; cancellation creates no blank rows.
 await section.getByRole('button',{name:t.addCondition,exact:true}).click();assert.equal(await amount('USD').isEditable(),true);assert.equal(await confirm().isDisabled(),true);await page.keyboard.press('Escape');assert.equal(await summaries.count(),2);assert.equal(writes.length,1);
 await section.getByRole('button',{name:t.addCondition,exact:true}).click();await amount('USD').fill('5000');await amount('KRW').fill('5000000');await amount('VND').fill('100000000');assert.equal(await confirm().isEnabled(),true);await confirm().click();assert.equal(await summaries.count(),3);
 await save.click();await page.waitForResponse(r=>r.url().includes('approval-action-settings?')&&r.status()===200);assert.equal(writes.length,2);assert.equal(settings.rules.length,9);assert.equal(settings.rules.find(r=>r.currency==='USD'&&r.max===null).min,'5000.01');
 // The open-ended last row can be split, but never below its existing minimum.
 await summaries.last().click();await amount('USD').fill('4000');assert.equal(await confirm().isDisabled(),true);await amount('USD').fill('6000');await confirm().click();assert.ok(await summaries.count()>=4);await save.click();await page.waitForResponse(r=>r.url().includes('approval-action-settings?')&&r.status()===200);assert.equal(settings.rules.filter(r=>r.currency==='USD').length,4);assert.equal(settings.rules.filter(r=>r.currency==='KRW').length,3);assert.deepEqual(first.rules.filter(r=>r.max!==null).sort((a,b)=>a.id.localeCompare(b.id)),settings.rules.filter(r=>['1000.25','1000000','20000000'].includes(r.max)).sort((a,b)=>a.id.localeCompare(b.id)));assert.deepEqual(errors,[]);await page.close();
 console.log('PASS editable registration amounts',lang,width);
 }
}finally{await browser?.close();server.kill();if(existsSync(html))unlinkSync(html);}
