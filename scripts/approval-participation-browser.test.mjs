import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {approvalParticipationText} from '../frontend/src/constants/approvalParticipation.js';
const html='frontend/approval-participation-test.html',jsx='frontend/approval-participation-test.jsx',port=43531;
for(const file of [html,jsx])assert.ok(!existsSync(file));
writeFileSync(html,'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/approval-participation-test.jsx"></script>');
writeFileSync(jsx,`import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import theme from'/src/theme';import Settings from'/src/pages/App/ApprovalSettings';createRoot(document.getElementById('root')).render(<ThemeProvider theme={theme}><CssBaseline/><MemoryRouter><Settings/></MemoryRouter></ThemeProvider>);`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/approval-participation-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],writes=[],payrollWrites=[],t=approvalParticipationText[lang];page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
  const mock=(pattern,body)=>page.route(pattern,r=>r.fulfill({contentType:'application/javascript',body}));
  await mock('**/src/context/AuthContext.jsx*',"export const useAuth=()=>({activeOrgId:7,isAuthenticated:true,accessProfile:{entryType:'ORG',orgType:'MANUFACTURER',orgRole:'ADMIN'}});");
  await mock('**/src/context/LanguageContext.jsx*',`export const useLanguage=()=>({languageCode:'${lang}'});`);
  await mock('**/src/context/AppContext.jsx*',"const noop=()=>{};const a={showNotification:noop,markTabChanged:noop,clearTabChanged:noop,setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop};export const useAppActions=()=>a;");
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  await page.route('**/text-acronyms',r=>r.fulfill({headers,json:{revision:1,entries:[]}}));
  await page.route('**/approval-action-settings?*',r=>r.fulfill({headers,json:{canEdit:true,grades:[{id:10,code:'CL2',name:'Senior'}],settings:{revision:0,rules:[],drafterScope:{role:'ALL',gradeId:null},limits:{USD:{senior:'1000',lead:'5000'},KRW:{senior:'1000000',lead:'5000000'},VND:{senior:'20000000',lead:'100000000'}}}}}));
  let state={month:'2026-12',employees:[{id:1,name:'Uyen',employeeNo:'E001',status:'ACTIVE',orgRole:'ADMIN',excluded:false,revision:0,payrollExcluded:true},{id:2,name:'Manager',employeeNo:'E002',status:'ACTIVE',orgRole:'ADMIN',excluded:false,revision:0,payrollExcluded:false}]};
  await page.route('**/approval-participation?*',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({headers});if(r.request().method()==='PUT'){const body=r.request().postDataJSON();writes.push(body);if(writes.length===1)return r.fulfill({headers,status:500,json:{error:'TEMPORARY_FAILURE'}});for(const change of body.changes)state.employees=state.employees.map(row=>row.id===change.id?{...row,excluded:change.excluded,revision:row.revision+1}:row);}return r.fulfill({headers,json:state});});
  await page.route('**/payroll/settings?*',r=>{if(r.request().method()==='PUT')payrollWrites.push(r.request().postDataJSON());return r.fulfill({headers,json:{month:'2026-12',defaultVersionStartMonth:'2026-12',revision:'initial',employees:state.employees.map(row=>({...row,alwaysFullAttendance:false,payrollManagementVersions:[]}))}});});
  await page.goto(`http://127.0.0.1:${port}/approval-participation-test.html`);
  const button=page.locator('.app-page-header').getByRole('button',{name:t.title,exact:true});await button.waitFor();await page.waitForFunction(()=>!document.querySelector('button[aria-haspopup="dialog"]').disabled);await button.click();
  const dialog=page.getByRole('dialog'),exclude=dialog.getByRole('checkbox',{name:t.exclude+' Uyen',exact:true}),save=()=>dialog.getByRole('button',{name:t.save,exact:true});await exclude.waitFor();assert.equal(await save().isDisabled(),true);await exclude.check();assert.equal(await dialog.getByRole('tab',{name:t.payroll,exact:true}).isDisabled(),true);await save().click();await dialog.getByRole('button',{name:t.retry,exact:true}).waitFor();assert.equal(await exclude.isChecked(),true);await dialog.getByRole('button',{name:t.retry,exact:true}).click();await dialog.getByRole('button',{name:t.retry,exact:true}).waitFor({state:'hidden'});assert.equal(await exclude.isChecked(),true);await save().click();await page.waitForFunction(()=>document.querySelector('[role="dialog"] input[type=checkbox]')?.checked);assert.equal(writes.length,2);assert.deepEqual(writes[1],{changes:[{id:1,revision:0,excluded:true}]});assert.equal(payrollWrites.length,0);
  await dialog.getByRole('button',{name:t.close,exact:true}).click();await dialog.waitFor({state:'hidden'});await button.click();await exclude.waitFor();assert.equal(await exclude.isChecked(),true);await dialog.getByRole('tab',{name:t.payroll,exact:true}).click();await dialog.getByText('Uyen',{exact:true}).waitFor();assert.equal(payrollWrites.length,0);assert.deepEqual(errors,[]);await page.close();console.log('PASS approval exclusion settings',lang,width);
 }
}finally{await browser?.close();server.kill();for(const file of [html,jsx])if(existsSync(file))unlinkSync(file);}
