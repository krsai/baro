import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const fixture='frontend/labor-customers-acceptance.html', port=43307;
assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<html><meta charset="utf-8"><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter} from 'react-router-dom';import {ThemeProvider} from '@mui/material';import {appThemes} from '/src/theme';import Board from '/src/pages/App/customer/CustomerPricingBoard.jsx';
createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme:appThemes.standard},React.createElement(MemoryRouter,null,React.createElement(Board))));
</script></html>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'pipe'});
let browser;
try {
 for(let i=0;i<200;i++){try{if((await fetch(`http://127.0.0.1:${port}/labor-customers-acceptance.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const language of ['ko','en','vi'])for(const mobile of [false,true]){
  const page=await browser.newPage({viewport:{width:mobile?390:1440,height:900},hasTouch:mobile}),errors=[],reads=[],writes=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({activeOrgId:1});'}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useLanguage=()=>({languageCode:'${language}'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const a={showNotification:()=>{},markTabChanged:()=>{},clearTabChanged:()=>{},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{}};export const useAppActions=()=>a;'}));
  await page.route('**/customers**',r=>{
   const req=r.request(),url=new URL(req.url()),headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
   if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
   if(req.method()!=='GET')writes.push(req.postDataJSON());else reads.push(url.pathname);
   const id=url.pathname.includes('/22/')?22:11;
   const json=url.pathname.endsWith('/customers')?[{id:11,code:'A',name:'Brand A',missingSalesPriceStyleCount:2},{id:22,code:'B',name:'Brand B'}]:url.pathname.endsWith('quantity-buckets')?{defaultVersion:{id:1,quantities:[1,10]},styles:[{id,name:`Style ${id}`,code:`S${id}`,source:'CUSTOMER_DEFAULT'}]}:url.pathname.endsWith('sales-currencies')?{defaultCurrencyCode:'USD',styleOverrides:[]}:{styles:[]};
   return r.fulfill({headers,json});
  });
  await page.goto(`http://127.0.0.1:${port}/labor-customers-acceptance.html`);
  const rows=page.locator('tr[data-record-interaction="open"]');await rows.first().waitFor();
  assert.equal(reads.some(x=>x.includes('/11/')),false,'list does not load an arbitrary customer');
  await rows.first().click();assert.equal(reads.some(x=>x.includes('/11/')),false,'single click selects only');
  if(mobile)await rows.first().locator('[data-record-action=open]').tap();else {await rows.first().focus();await page.keyboard.press('Enter');}
  await page.getByText('Style 11',{exact:true}).waitFor();
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('baro:workspace-data-changed',{detail:{orgId:1,topics:['orders']}})));
  await page.waitForTimeout(500);
  assert.equal(reads.filter(path=>path.endsWith('/11/quantity-buckets')).length,2);
  const back=page.getByRole('button',{name:language==='ko'?'고객 목록':language==='vi'?'Danh sách khách hàng':'Customers',exact:true});
  await back.click();await rows.first().waitFor();await rows.nth(1).locator('[data-record-action=open]').click();await page.getByText('Style 22',{exact:true}).waitFor();
  const price=page.locator('input[inputmode="decimal"]').first();await price.fill('4');await price.blur();await back.click();
  assert.equal(reads.filter(path=>path.endsWith('/22/quantity-buckets')).length,1,'a prior order refresh must not repeat when switching customers');
  assert.equal(await rows.count(),0,'dirty prices block returning to a different customer');assert.equal(await price.inputValue(),'4.00','all UI languages retain the shared decimal-point format');
  assert.equal(writes.length,0,'opening and switching customers never saves');assert.deepEqual(errors,[]);
  console.log(`${language}/${mobile?'touch':'keyboard'} customer list and unsaved protection passed`);await page.close();
 }
}finally{await browser?.close();server.kill();unlinkSync(fixture);}
