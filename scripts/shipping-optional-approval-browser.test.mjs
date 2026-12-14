import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {approvalSettingsText} from '../frontend/src/constants/approvalSettings.js';
import {approvalBandText} from '../frontend/src/constants/approvalBands.js';
import {changeApprovalText} from '../frontend/src/constants/changeApprovals.js';
const fixture='frontend/shipping-optional-approval-test.html',port=43507;
assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import theme from'/src/theme';import Page from'/src/pages/App/ApprovalSettings.jsx';createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,{initialEntries:['/approval-settings?menu=SHIPPING']},React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(Page,{systemDefaults:new URLSearchParams(location.search).has('system')}))));</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/shipping-optional-approval-test.html`)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const system of [false,true])for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],writes=[];
  page.on('pageerror',error=>errors.push(error.message));
  const mock=(pattern,body)=>page.route(pattern,route=>route.fulfill({contentType:'application/javascript',body}));
  await mock('**/src/context/AuthContext.jsx*',"export const useAuth=()=>({activeOrgId:1,isAuthenticated:true,accessProfile:{entryType:'ORG',orgType:'SERVICE',orgRole:'ADMIN'}});");
  await mock('**/src/context/LanguageContext.jsx*',`export const useLanguage=()=>({languageCode:'${lang}'});`);
  await mock('**/src/context/AppContext.jsx*',"const noop=()=>{};export const useAppActions=()=>({showNotification:noop,setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop});");
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  const json=(route,value)=>route.fulfill({headers,json:value});
  const settingsByOperation=Object.fromEntries(['CREATE','UPDATE','DELETE'].map(operation=>[operation,{revision:1,synchronized:true,drafterRoles:['ADMIN','ACCOUNTANT'],drafterScope:{role:'ACCOUNTANT',gradeId:10,gradeMatch:'MINIMUM'},stages:[{role:'ADMIN',gradeId:null,gradeMatch:'ANY'}]}]));
  await page.route('**/text-acronyms*',route=>json(route,{revision:0,entries:[]}));
  const endpoint=system?'system-approval-action-settings':'approval-action-settings';
  await page.route(`**/${endpoint}?*`,route=>json(route,{canEdit:true,settings:settingsByOperation[new URL(route.request().url()).searchParams.get('operation')],grades:[{id:10,name:'Senior',nameKo:'Senior',nameEn:'Senior',nameVi:'Senior'}],managers:[]}));
  await page.route(`**/${endpoint}/batch?*`,route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({headers});
   const body=route.request().postDataJSON();writes.push(body);
   return json(route,{saved:body.changes.map(change=>{const settings={...change.settings,revision:settingsByOperation[change.operation].revision+1,synchronized:true};settingsByOperation[change.operation]=settings;return {...change,settings};})});
  });
  await page.goto(`http://127.0.0.1:${port}/shipping-optional-approval-test.html?${system?'system=1':''}`);
  const editor=page.locator('[data-approval-operation="DELETE"]').getByTestId('work-time-approval-settings'),save=page.getByRole('button',{name:approvalSettingsText[lang].save,exact:true});
  await editor.locator('[data-inventory-stage]').waitFor();
  for(const operation of ['CREATE','UPDATE','DELETE'])assert.equal(await page.locator(`[data-approval-operation="${operation}"]`).count(),1);
  await editor.locator('[data-inventory-stage]').getByRole('button',{name:approvalBandText[lang].remove,exact:true}).click();
  assert.equal(await save.isEnabled(),true,'removing final approver allows saving an empty line');
  const notice=editor.locator('[data-approval-no-line]'),drafter=editor.locator('[data-approval-drafter-fields]');
  assert.equal(await notice.textContent(),changeApprovalText[lang].shippingAdminRequired);
  const position=await notice.evaluate(node=>{const fields=node.parentElement.querySelector('[data-approval-drafter-fields]');return Boolean(fields.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING);});
  assert.equal(position,true,'shared approval notice follows drafter');
  if(width===1440){const n=await notice.boundingBox(),d=await drafter.boundingBox();assert.ok(n.x>d.x+d.width);}
  await Promise.all([page.waitForResponse(response=>response.url().includes(`/${endpoint}/batch?`)&&response.request().method()!=='OPTIONS'),save.click()]);
  assert.equal(writes.length,1);assert.deepEqual(writes[0].changes[0].settings.stages,[]);
  assert.deepEqual(writes[0].changes[0].settings.drafterScope,{role:'ACCOUNTANT',gradeId:10,gradeMatch:'MINIMUM'});
  await page.reload();await notice.waitFor();assert.equal(await editor.locator('[data-inventory-stage]').count(),0);
  for(const operation of ['CREATE','UPDATE'])assert.equal(await page.locator(`[data-approval-operation="${operation}"] [data-inventory-stage]`).count(),1,'each action keeps its own saved line');
  assert.equal(await save.isDisabled(),true);assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS company/SYSTEM empty shipping line save/reload, drafter minimum grade preserved, label right of drafter; ko/en/vi desktop/mobile');
}finally{await browser?.close();server.kill();unlinkSync(fixture);}
