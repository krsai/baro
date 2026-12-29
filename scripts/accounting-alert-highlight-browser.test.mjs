import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
const require=createRequire(import.meta.url),{build}=require('../frontend/node_modules/esbuild');
const bundle=await build({stdin:{resolveDir:path.resolve('frontend'),loader:'jsx',contents:`
import React from 'react';import {createRoot} from 'react-dom/client';import {ThemeProvider,CssBaseline,Box} from '@mui/material';import {createAppTheme} from './src/theme';import Source from './src/components/AccountingAlertSource';
const query=new URLSearchParams(location.search),code={id:7,code:'SAME',nameEn:'Same code'},account={id:1,currencyCode:'USD',bankName:'Bank'};
const first={allocationId:'allocation-a',itemId:'cost-a',line:1,accountingCode:code,subtotal:'40',vatRate:'0',vatAmount:'0',amount:'40'},second={...first,allocationId:'allocation-b',itemId:'cost-b',line:2,subtotal:'60',amount:'60'};
const base={id:'bank',transactionDate:'2026-11-26',managementNumber:'BNK-SAVED',accountId:1,account,counterparty:{kind:'PARTNER',id:9,name:'Party'},direction:'OUT',amount:'100',purpose:'',accountingCode:code,expenseItems:[],bankFeeLinks:[],settlementLines:[]};
const expense={...base,evidenceType:'EXPENSE',expenseItems:[first,second],document:{id:2,reference:'EXP-SAVED',items:[{id:'cost-a',accountingCode:code,vatRate:'0'},{id:'cost-b',accountingCode:code,vatRate:'0'}]}};
const alert=(id,path='/bank-ledger/edit/bank',sourceKind='LEDGER')=>({sourceId:id,sourceKind,path,code:'SAME'});
window.cases={
 expanded:{row:alert('allocation-b'),source:expense,expected:[1]},
 repeated:{row:alert('allocation-b'),source:{...expense,expenseItems:[first,{...second,itemId:'cost-a'}]},expected:[1]},
 collapsed:{row:alert('allocation-b'),source:{...expense,expenseItems:[second]},expected:[0]},
 document:{row:alert('allocation-b'),source:{...base,documentRows:[{...expense,id:'bank-a',expenseItems:[first]},{...expense,id:'bank-b',expenseItems:[second]}]},expected:[1]},
 fee:{row:alert('fee','/bank-ledger/edit/fee'),source:{...base,bankFeeLinks:[{fee:{...base,id:'fee',amount:'5',accountingCode:{id:8,code:'BNFE'}}}]},expected:[0]},
 settlement:{row:alert('settlement','/bank-ledger/edit/bank','SETTLEMENT'),source:{...base,evidenceType:'INVOICE',settlementLines:[{id:'settlement',kind:'WRITEOFF',amount:'5',accountingCode:code}]},expected:[1]},
 missing:{row:alert('missing'),source:expense,expected:[]},
 bank:{row:alert('bank'),source:base,expected:[0]},
 expense:{row:alert('cost-b','/outsourcing-record/edit/request/2','EXPENSE'),source:{document:{id:2,requestDate:'2026-11-26',currencyTotals:[]},costs:[{id:'cost-a',transactionCode:code,currency:'USD',quantity:'1',unitPrice:'40',subtotal:'40',vatAmount:'0',amount:'40'},{id:'cost-b',transactionCode:code,currency:'USD',quantity:'1',unitPrice:'60',subtotal:'60',vatAmount:'0',amount:'60'}]},expected:[1]}
};
window.cases.writeOff={...window.cases.settlement,row:alert('bank'),expected:[0]};
window.cases.expenseGroup={...window.cases.expense,row:{...window.cases.expense.row,findings:[{sourceId:'cost-a'},{sourceId:'cost-b'}]},expected:[0,1]};
window.reads=[];window.pick=name=>{};
function Demo(){const [name,setName]=React.useState('expanded');window.pick=name=>setName(name);window.fixture=window.cases[name];return <ThemeProvider theme={createAppTheme(query.get('theme'))}><CssBaseline/><Box sx={{p:2}}><Source key={name} row={window.fixture.row} orgId={2} languageCode={query.get('lang')}/></Box></ThemeProvider>;}createRoot(document.getElementById('root')).render(<Demo/>);`},bundle:true,write:false,format:'esm',define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'},plugins:[{name:'fixture-api',setup(builder){
 builder.onResolve({filter:/\/context\/AppContext$/},()=>({path:'context',namespace:'fixture-context'}));
 builder.onLoad({filter:/.*/,namespace:'fixture-context'},()=>({loader:'js',contents:`export const useAppActions=()=>({navigateToPath:path=>{window.destination=path;}});`}));
 builder.onResolve({filter:/\/apiClient(?:\.js)?$/},()=>({path:'api',namespace:'fixture'}));
 builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({loader:'js',contents:`export const setRequestContext=()=>{};export const activateRequestScope=()=>{};export const deactivateRequestScope=()=>{};export const API_BASE='http://fixture';export const getRequestContext=()=>({orgId:2});export const buildQueryString=value=>'?'+new URLSearchParams(value);export async function requestJSON(url,options={}){if(options.method&&options.method!=='GET')throw Error('Review must never write');window.reads.push(url);if(url.startsWith('/bank-ledger/evidence/linked'))return {documents:[{kind:'EXPENSE',id:2,number:'EXP-SAVED',status:'APPROVED',sourcePath:'/outsourcing-record/edit/request/2',files:[]}]};if(url.startsWith('/bank-ledger/entries/')||url.startsWith('/expense-request-editor/'))return structuredClone(window.fixture.source);return {};}`}));
}}],logLevel:'silent'});
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/bundle.js'?'text/javascript':'text/html; charset=utf-8');res.end(req.url==='/bundle.js'?bundle.outputFiles[0].contents:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/bundle.js"></script>');});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
try{
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000},hasTouch:width===390}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/?'+new URLSearchParams({lang,theme}));
  const before=await page.evaluate(()=>JSON.stringify(window.cases));
  for(const name of (process.argv.includes('--expense-only')?['expense','expenseGroup']:['expanded','repeated','collapsed','document','fee','settlement','writeOff','missing','bank','expense','expenseGroup'])){
   await page.evaluate(name=>window.pick(name),name);
   await page.waitForFunction(name=>window.fixture===window.cases[name]&&document.querySelector(name.startsWith('expense')?'[data-approval-expense-source]':'[data-approval-ledger-source]'),name);
   const actual=await page.locator('[data-ledger-entry-row],[data-expense-source-line]').evaluateAll(rows=>rows.flatMap((row,index)=>row.dataset.reviewHighlight?[index]:[]));
   const expected=await page.evaluate(name=>window.cases[name].expected,name);assert.deepEqual(actual,expected,JSON.stringify({lang,theme,width,name}));
   if(name==='writeOff'){
    const loss=page.locator('[data-entry-kind="WRITEOFF"]');
    const colors=await loss.evaluate(row=>[getComputedStyle(row).backgroundColor,getComputedStyle(row.lastElementChild).backgroundColor]);
    assert.equal(colors[0],colors[1]);assert.notEqual(colors[0],'rgba(0, 0, 0, 0)');
    assert.equal(await loss.evaluate(row=>row.previousElementSibling.dataset.entryKind),'BANK');
   }
   if(name==='expanded'){
    await page.locator('[data-evidence-input-action]').click();
    const card=page.locator('[data-linked-expense-document]');await card.waitFor();
    assert.match(await card.textContent(),/EXP-SAVED/,'linked expense is visible even without attachments');
    assert.ok((await page.evaluate(()=>window.reads)).some(url=>url.startsWith('/bank-ledger/evidence/linked')));
    await page.keyboard.press('Escape');await card.waitFor({state:'hidden'});
   }
   for(const row of await page.locator('[data-review-highlight]').all()){
    const colors=await row.evaluate(node=>[...new Set([...node.cells].map(cell=>getComputedStyle(cell).backgroundColor))]);assert.deepEqual(colors,['rgb(253, 236, 236)']);
   }
  }
  assert.equal(await page.evaluate(()=>JSON.stringify(window.cases)),before,'review does not rewrite source or allocations');assert.deepEqual(errors,[]);await page.close();
 }
 console.log(process.argv.includes('--expense-only')?'PASS expense single/group highlights: all target rows; ko/en/vi, both themes, desktop/touch.':'PASS exact review highlighting: expanded/single expense allocations, same-code rows, document entries, fee redirects, settlement lines, missing IDs and expense originals; ko/en/vi, both themes, desktop/touch.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
