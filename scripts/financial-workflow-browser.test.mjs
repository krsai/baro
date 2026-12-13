import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const html='frontend/financial-workflow-test.html',port=43579;
assert.ok(!existsSync(html));
writeFileSync(html,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import{appThemes}from'/src/theme';import List from'/src/pages/App/invoice/InvoiceList';
const p=new URLSearchParams(location.search);createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(ThemeProvider,{theme:appThemes[p.get('theme')]},React.createElement(CssBaseline),React.createElement(List,{orgId:7,languageCode:p.get('lang')}))));</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/financial-workflow-test.html`)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const touch of [false,true]){
  const page=await browser.newPage({viewport:{width:touch?390:1440,height:1000},hasTouch:touch}),errors=[],queries=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/src/context/AppContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:`const actions={showNotification(){},markTabChanged(){},clearTabChanged(){},setUnsavedChangesGuard(){},clearUnsavedChangesGuard(){},navigateToPath:path=>window.openedPath=path};export const useAppActions=()=>actions;`}));
  await page.route('**/src/context/LanguageContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  for(const module of ['InvoiceEditor','GeneralInvoiceEditor','InvoiceIssuedForm'])await page.route('**/src/pages/App/invoice/'+module+'.jsx*',route=>route.fulfill({contentType:'application/javascript',body:'export default function(){return null;}'}));
  await page.route('**/src/components/ChangeApprovalDialog.jsx*',route=>route.fulfill({contentType:'application/javascript',body:'export default function(){return null;}'}));
  await page.route('**/invoices/issued?*',route=>{queries.push(new URL(route.request().url()).searchParams);return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{rows:[{id:'native-draft-1',rowKind:'DRAFT',status:'DRAFT',origin:{type:'SHIPPING_DN',jobId:'real-job',chargeId:'real-charge',jobNumber:'JOB-001',billNumber:'BL-001'},issuedAt:'2026-12-13',buyerName:'Customer',documentKind:'GENERAL',descriptions:['Freight'],currencyCode:'USD',currencyTotals:[{currencyCode:'USD',total:'20'}],receivedAmount:null,familyBalanceAmount:null}],hasMore:false}});});
  await page.goto(`http://127.0.0.1:${port}/financial-workflow-test.html?lang=${lang}&theme=${theme}`,{waitUntil:'domcontentloaded',timeout:60000});
  const row=page.locator('[data-record-interaction="open"]');await row.waitFor().catch(async error=>{console.error(JSON.stringify({errors,queries:queries.map(q=>q.toString()),body:await page.locator('body').innerText()}));throw error;});assert.equal(queries.at(-1).get('includeDrafts'),'1');
  const origin=page.locator('[data-financial-origin="SHIPPING_DN"]');assert.match(await origin.innerText(),/JOB-001.*BL-001/);assert.equal(await origin.getAttribute('data-origin-job'),'real-job');
  await row.click();assert.equal(await page.evaluate(()=>window.openedPath),undefined);await row.focus();await row.press('Space');assert.equal(await page.evaluate(()=>window.openedPath),undefined);
  if(touch)await row.getByRole('button').first().tap();else await row.press('Enter');
  assert.equal(await page.evaluate(()=>window.openedPath),'/invoices/new?revision=native-draft-1');
  const t=await page.evaluate(async lang=>(await import('/src/constants/financialWorkflow.js')).financialWorkflowText[lang],lang);
  await page.getByRole('combobox',{name:new RegExp(t.origin,'i')}).click().catch(async error=>{console.error(JSON.stringify({lang,theme,touch,errors,body:await page.locator('body').innerText()}));throw error;});await page.getByRole('option',{name:new RegExp(t.GENERAL,'i')}).click();await page.waitForTimeout(350);assert.equal(queries.at(-1).get('origin'),'GENERAL');
  assert.deepEqual(errors,[]);console.log('PASS unified finance list',lang,theme,touch?'touch':'keyboard');await page.close();
 }
}finally{await browser?.close();server.kill();if(existsSync(html))unlinkSync(html);}
