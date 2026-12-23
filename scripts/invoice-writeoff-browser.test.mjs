import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {invoiceWriteOffText} from '../frontend/src/constants/invoiceWriteOff.js';
import {ACCOUNTING_CODE_TEXT} from '../frontend/src/constants/accountingCode.js';
const fixture=path.resolve('frontend/invoice-writeoff-acceptance.html');assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import{LocalizationProvider}from'@mui/x-date-pickers';import{AdapterDayjs}from'@mui/x-date-pickers/AdapterDayjs';import{MemoryRouter}from'react-router-dom';import theme from'/src/theme';import Dialog from'/src/components/InvoiceWriteOffDialog.jsx';createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(LocalizationProvider,{dateAdapter:AdapterDayjs},React.createElement(MemoryRouter,{},React.createElement(Dialog,{orgId:1,languageCode:new URLSearchParams(location.search).get('lang')||'ko',onClose:()=>{},onChanged:()=>{}})))));</script></body></html>`);
const port=43317,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/invoice-writeoff-acceptance.html`)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:980}}),errors=[],requests=[];page.setDefaultTimeout(12000);page.on('pageerror',error=>errors.push(error.message));
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  const reply=(pattern,json)=>page.route(pattern,route=>route.fulfill({headers,json}));
  await page.route('**/src/context/AppContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:"export const useAppActions=()=>({showNotification:message=>{window.notices=[...(window.notices||[]),message]},navigateToPath:()=>{},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{}});"}));
  await page.route('**/src/context/AuthContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:"export const useAuth=()=>({activeOrgId:1,isAuthenticated:true});"}));
  await page.route('**/src/context/RequestScopeContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:"export const useRequestScopeContext=()=>({active:true,scopeId:'/bank-ledger'});"}));
  await reply('**/text-acronyms*',{revision:1,entries:[]});await reply('**/app-settings*',{});
  await reply('**/bank-ledger/accounts?*',{accounts:[{id:'usd',displayName:'USD Bank',currencyCode:'USD'},{id:'vnd',displayName:'VND Bank',currencyCode:'VND'}]});
  const translations={ko:'회수 불가',en:'Uncollectible',vi:'Không thể thu hồi'};
  await reply('**/local-ai/remarks/BANK_LEDGER/doc1?*',{status:'READY',sourceText:translations.ko,translations});
  await reply('**/bank-ledger/write-offs?*',{rows:[{id:'1',documentId:'doc1',reason:translations.ko,invoice:'INV-LOSS',currency:'USD',amount:'780'}],totals:[{currency:'USD',amount:'780'}]});
  await reply('**/bank-ledger/evidence/search?*',{documents:[{id:'invoice',selectionKey:'INVOICE:invoice:USD',reference:'INV-UNPAID',currencyCode:'USD',payee:'Buyer',amount:'100',remaining:'75',accountingCodeId:2,counterparty:{kind:'PARTNER',id:9,name:'Buyer'}}]});
  await reply('**/approval-action-settings?*',{grades:[],settings:{registrationStages:[]}});
  await page.route('**/change-approval-preview?*',route=>{if(route.request().method()==='OPTIONS')return route.fulfill({headers});return route.fulfill({headers,json:{complete:true,stages:[],policy:{noApprovalRequired:true,config:{registrationStages:[]},totals:[{currency:'USD',amount:'25'}]}}});});
  await page.route('**/change-approval-requests?*',route=>{if(route.request().method()==='OPTIONS')return route.fulfill({headers});requests.push(route.request().postDataJSON());return route.fulfill({headers,json:{id:'request',status:'APPLIED'}});});
  await page.goto(`http://127.0.0.1:${port}/invoice-writeoff-acceptance.html?lang=${lang}`);
  const t=invoiceWriteOffText[lang];
  await page.getByRole('button',{name:t.history,exact:true}).click();
  await page.getByText('INV-LOSS').waitFor();
  await page.getByText(translations[lang],{exact:true}).waitFor();
  await page.getByText(t.total,{exact:false}).waitFor();
  await page.getByRole('button',{name:t.title,exact:true}).click();
  await page.getByRole('button',{name:/INV-UNPAID/}).click();
  assert.equal(await page.locator('[data-dialog-record-list] [data-record-row][aria-selected="true"]').count(),1);
  assert.equal(await page.locator('[data-dialog-detail] [data-invoice-writeoff]').count(),1);
  const left=await page.locator('[data-list-detail-list]').boundingBox();
  const right=await page.locator('[data-list-detail-content]').boundingBox();
  assert.ok(page.viewportSize().width>900?left.x+left.width<=right.x:left.y+left.height<=right.y);
  const form=page.locator('[data-invoice-writeoff]');assert.equal(await form.getByLabel(t.loss,{exact:true}).inputValue(),'75');
  const fields=await form.locator('[data-writeoff-fields] > *').evaluateAll(nodes=>nodes.map(node=>{
   const {x,y,width,height}=node.getBoundingClientRect();
   return {x,end:x+width,center:y+height/2};
  }));
  assert.equal(fields.length,3);
  assert.ok(fields.every((field,i)=>Math.abs(field.center-fields[0].center)<2&&(!i||field.x>=fields[i-1].end)),JSON.stringify(fields));
  if(page.viewportSize().width>900)assert.ok(fields[2].end<=right.x+right.width);
  await form.getByLabel(t.loss,{exact:true}).fill('76');await form.getByLabel(t.reason,{exact:true}).fill('Customer insolvent');
  assert.equal(await form.getByRole('textbox',{name:new RegExp(ACCOUNTING_CODE_TEXT[lang].code)}).count(),0);
  await page.getByRole('button',{name:t.save,exact:true}).click();await page.waitForFunction(message=>(window.notices||[]).includes(message),t.invalid);assert.equal(requests.length,0);
  await form.getByLabel(t.loss,{exact:true}).fill('25');await page.getByRole('button',{name:t.save,exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('[data-invoice-writeoff]'));
  assert.equal(requests.length,1);const input=requests[0];assert.equal(input.menu,'BANK_LEDGER');assert.equal(input.operation,'CREATE');assert.equal(input.payload.rows[0].amount,'0');assert.equal(input.payload.rows[0].accountId,'usd');assert.equal(input.payload.rows[0].evidenceNumber,'INV-UNPAID');assert.equal(input.payload.rows[1].entryKind,'WRITEOFF');assert.equal(input.payload.rows[1].amount,'25');assert.equal(input.payload.rows[1].purpose,'Customer Insolvent');assert.equal(input.payload.rows[1].accountingCodeId,undefined);assert.deepEqual(errors,[]);
  console.log('PASS invoice write-off amount validation and approval',lang,width);await page.close();
 }
}finally{await browser?.close();server.kill();if(existsSync(fixture))unlinkSync(fixture);}
