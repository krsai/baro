import assert from 'node:assert/strict';
import {writeFileSync,existsSync,unlinkSync} from 'node:fs';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {accountOverviewText} from '../frontend/src/constants/accountOverview.js';
const fixture=path.resolve('frontend/invoice-receivables-test.html');
assert.ok(!existsSync(fixture));
writeFileSync(fixture,'<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">import React from "react";import{MemoryRouter}from"react-router-dom";import{createRoot}from"react-dom/client";import{ThemeProvider,CssBaseline}from"@mui/material";import theme from"/src/theme";import Report from"/src/pages/App/AccountOverview.jsx";createRoot(document.getElementById("root")).render(React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(MemoryRouter,null,React.createElement(Report))));</script></body></html>');
const port=43319,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});
let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/invoice-receivables-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 const data={asOf:'2026-12-02',historyStart:'2026-11-03',accounts:[],currencyTotals:[],cashflowGroups:[],history:[],transactions:[],receivables:[],payables:[],outstandingTotals:[{currencyCode:'USD',receivable:'11175.60',payable:'0',customerCredit:'0'}],receivableRows:[
  {key:'invoice',source:'INVOICE',number:'BARO-INV-2611002',date:'2026-11-27T04:37:57Z',party:'URIDEUL',partyKey:'org-1',documentId:'inv-1',dueDate:'2026-12-01',entries:[{entryId:'bank-1',date:'2026-11-28',cash:'75',writeOff:'25'}],currencyCode:'USD',debt:'880',matched:'100',balance:'780'},
  {key:'opening',source:'OPENING',number:null,date:'2026-12-01',party:'URIDEUL',partyKey:'org-1',reason:'26AW1 opening balance',currencyCode:'USD',debt:'10395.60',matched:'0',balance:'10395.60'},
 ]};
 for(const languageCode of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],t=accountOverviewText[languageCode];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({activeOrgId:1});'}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useLanguage=()=>({languageCode:${JSON.stringify(languageCode)}});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAppActions=()=>({navigateToPath:path=>window.opened=path,markTabChanged:()=>{},clearTabChanged:()=>{},showNotification:()=>{}});'}));
  await page.route('**/src/utils/apiClient.js*',r=>r.fulfill({contentType:'application/javascript',body:`export const buildQueryString=q=>'?'+new URLSearchParams(q);export const requestJSON=async url=>url.includes('exchange-rates')?{rates:{VND:1,USD:0.00004},stale:false}:${JSON.stringify(data)};`}));
  await page.route('**/src/utils/accessControl.js*',r=>r.fulfill({contentType:'application/javascript',body:'export const canAccessPath=()=>true;'}));
  await page.goto(`http://127.0.0.1:${port}/invoice-receivables-test.html`);
  await page.getByRole('button',{name:t.receivable,exact:true}).click();
  const panel=page.getByRole('tabpanel'),rows=panel.locator('[data-outstanding-document]');
  assert.equal(await panel.locator('[data-outstanding-group]').count(),1);
  assert.equal(await rows.count(),0);
  assert.ok((await panel.locator('[data-outstanding-total]').innerText()).includes('$11,175.60'));
  await panel.locator('input[type=search]').fill('unknown');
  assert.equal(await panel.locator('[data-outstanding-group]').count(),0);
  await panel.locator('input[type=search]').fill('urid');
  await panel.getByText('URIDEUL',{exact:true}).click();
  assert.equal(await rows.count(),2);
  assert.equal(await panel.locator('table table').count(),0);
  const toggle=panel.getByRole('button',{name:'URIDEUL',exact:true});
  assert.equal(await toggle.getAttribute('aria-expanded'),'true');
  assert.ok(await rows.first().evaluate(row=>{
   const parent=row.previousElementSibling;
   return [...row.cells].slice(-4).every((cell,i)=>Math.abs(cell.getBoundingClientRect().right-[...parent.cells].slice(-4)[i].getBoundingClientRect().right)<1);
  }));
  await toggle.press('Enter');
  assert.equal(await rows.count(),0);
  await toggle.press('Space');
  assert.equal(await rows.count(),2);
  const invoice=rows.filter({hasText:'BARO-INV-2611002'}),opening=rows.filter({hasText:'26AW1 opening balance'});
  assert.ok((await invoice.innerText()).includes(t.invoiceSource));
  assert.equal(await invoice.getByText('$780.00',{exact:true}).count(),1);
  assert.equal(await invoice.getByText('2026-12-01',{exact:true}).count(),1);
  assert.ok((await opening.innerText()).includes(t.openingSource));
  assert.equal(await opening.getByText('$10,395.60',{exact:true}).count(),2);
  assert.equal(await panel.getByText('THE SAN',{exact:true}).count(),0);
  assert.ok(await rows.evaluateAll(rows=>rows.every(row=>[...row.cells].slice(4).every(cell=>getComputedStyle(cell).textAlign==='right'))));
  await invoice.getByRole('button',{name:'$75.00'}).click();
  await panel.getByRole('button',{name:'2026-11-28'}).click();
  assert.equal(await page.evaluate(()=>window.opened),'/bank-ledger/edit/bank-1');
  await page.getByRole('button',{name:t.receivable,exact:true}).click();
  await panel.getByText('URIDEUL',{exact:true}).click();
  await panel.getByRole('button',{name:'BARO-INV-2611002'}).click();
  assert.equal(await page.evaluate(()=>window.opened),'/invoices/inv-1');
  assert.deepEqual(errors,[]);
  await page.close();
 }
 console.log('Receivables show invoice and opening balances separately in Korean, English and Vietnamese on desktop and mobile.');
}finally{await browser?.close();server.kill();if(existsSync(fixture))unlinkSync(fixture);}
