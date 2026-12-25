import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';

const file=path.resolve('frontend/invoice-entry-account-layout-test.html'),port=43583;
assert.ok(!existsSync(file));
writeFileSync(file,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter} from 'react-router-dom';import {ThemeProvider,CssBaseline} from '@mui/material';import {createAppTheme} from '/src/theme';import Summary from '/src/components/InvoiceFormSummary';
const p=new URLSearchParams(location.search);window.changes=[];
function Harness(){const [mode,setMode]=React.useState('accounts');window.setAccountMode=setMode;const fields=window.fixtures[mode];return React.createElement('main',{style:{padding:16,minWidth:0}},React.createElement(Summary,{entryLayout:mode!=='readonly',readOnly:mode==='readonly',languageCode:p.get('lang'),fields,currencyCode:'USD',currencyTotals:[{currencyCode:'USD',subtotal:'20',vatAmount:'2',amount:'22'}],onRemark:value=>window.changes.push({remark:value}),onBankChange:value=>window.changes.push(value)}));}
createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(ThemeProvider,{theme:createAppTheme(p.get('theme'))},React.createElement(CssBaseline),React.createElement(Harness))));</script>`);
const accounts=['USD','VND','KRW'].map((currencyCode,index)=>({id:'account-'+index,revision:'2026-12-03T00:00:00.000Z',snapshot:{currencyCode,bankAddress:index===1?'12 Main St, Hanoi':'',bankName:'LONG INTERNATIONAL COMMERCIAL BANK '+index+' '+'BRANCH NAME '.repeat(8),accountNumber:'0000123456789000000'+index,accountHolder:'BARO GARMENT COMPANY LIMITED '+index,swiftCode:'SWIFTVNVX'+index}}));
const fields={notes:'Original multiline remark\nKeep this draft',bankAccounts:accounts};
const fixtures={accounts:fields,legacy:{notes:fields.notes,bank:'Legacy bank instructions retain original spacing\n'+('Long Bank Account Information '.repeat(15))},empty:{notes:fields.notes,bank:''},readonly:fields};
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore',windowsHide:true});let browser;
try{
 console.log('Starting compact invoice account fixture on port',port);
 let ready=false;for(let i=0;i<30;i++){try{if((await fetch(`http://127.0.0.1:${port}/${path.basename(file)}`,{signal:AbortSignal.timeout(2000)})).ok){ready=true;break;}}catch{}await new Promise(resolve=>setTimeout(resolve,100));}assert.ok(ready,'compact invoice Vite fixture started');
 console.log('Compact account Vite fixture ready; launching browser');
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const width of [1440,390]){
  console.log('Checking compact entry accounts',lang,theme,width);
  const page=await browser.newPage({viewport:{width,height:1000},hasTouch:true}),errors=[],requests=[];
  page.setDefaultTimeout(15000);page.setDefaultNavigationTimeout(45000);
  page.on('pageerror',error=>{errors.push(error.message);console.error('Compact account page error:',error.message);});await page.addInitScript(fixtures=>window.fixtures=fixtures,fixtures);
  await page.route('**/src/context/LanguageContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/invoices/**',route=>{requests.push(route.request().method());return route.fulfill({json:[]});});
  await page.goto(`http://127.0.0.1:${port}/${path.basename(file)}?lang=${lang}&theme=${theme}`);
  console.log('Compact account fixture loaded',lang,theme,width);
  const summary=page.locator('[data-document-entry-summary]'),guide=page.locator('[data-invoice-bank-compact]');
  await guide.waitFor();const cards=guide.locator('[data-invoice-bank-card]');assert.equal(await cards.count(),3);
  for(const [index,account] of accounts.entries())assert.deepEqual(await cards.nth(index).locator('dd').allTextContents(),['currencyCode','bankName','accountNumber','accountHolder','swiftCode','bankAddress'].map(key=>account.snapshot[key]).filter(Boolean));
  const positions=await cards.evaluateAll(nodes=>nodes.map(node=>[...node.querySelectorAll('dd')].map(value=>{const r=value.getBoundingClientRect();return r.y+r.height/2;})));
  assert.ok(positions.every(row=>row.every(y=>Math.abs(y-row[0])<2)),'each account stays on one line');
  const scroll=guide.locator('[data-invoice-bank-scroll]');assert.equal(await scroll.evaluate(node=>node.scrollWidth>node.clientWidth),true,'long account details scroll within the guide');
  await scroll.evaluate(node=>{node.scrollLeft=node.scrollWidth;});assert.ok(await scroll.evaluate(node=>node.scrollLeft)>0);
  const remark=await summary.locator('textarea').first().boundingBox(),bank=await guide.boundingBox(),totals=await summary.locator('[data-document-entry-totals]').boundingBox();
  assert.ok(bank.y>=remark.y+remark.height);if(width===1440)assert.ok(bank.x+bank.width<=totals.x);else assert.ok(totals.y>=bank.y+bank.height);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  console.log('Compact three-account checks passed; checking legacy instructions');
  await page.evaluate(()=>window.setAccountMode('legacy'));await page.waitForFunction(()=>!document.querySelector('[data-invoice-bank-card]'));
  assert.deepEqual(await guide.locator('[data-invoice-bank-scroll] p').allTextContents(),fixtures.legacy.bank.split('\n'));
  assert.equal(await scroll.evaluate(node=>node.scrollWidth>node.clientWidth),true);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  console.log('Compact legacy instructions passed; checking empty and readonly');
  await page.evaluate(()=>window.setAccountMode('empty'));await scroll.waitFor({state:'detached'});assert.equal(await guide.locator('dl').count(),0,'empty guide has no placeholder field rows');
  await page.evaluate(()=>window.setAccountMode('readonly'));await guide.waitFor({state:'detached'});assert.equal(await page.getByTestId('invoice-payment-account').locator('[data-invoice-bank-card]').count(),3);assert.equal(await page.getByTestId('invoice-payment-account').locator('dt').count(),16,'only the account with an address has an extra label');
  assert.deepEqual(await page.evaluate(()=>window.changes),[],'rendering and switching views never changes draft fields');assert.deepEqual(await page.evaluate(()=>window.fixtures),fixtures);assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
  await page.close();console.log('PASS compact entry accounts, legacy instructions, empty and readonly',lang,theme,width);
 }
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
