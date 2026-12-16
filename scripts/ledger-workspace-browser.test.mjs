import {accountingOpeningText} from '../frontend/src/constants/accountingOpening.js';
import {ledgerBalanceText} from '../frontend/src/constants/ledgerBalance.js';
import {ACCOUNTING_CODE_TEXT} from '../frontend/src/constants/accountingCode.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {bankLedgerMessages} from '../frontend/src/constants/bankLedgerMessages.js';
import {ledgerWorkspaceText} from '../frontend/src/constants/ledgerWorkspace.js';
import {ledgerEntryText} from '../frontend/src/constants/ledgerEntry.js';
import {accountOverviewText} from '../frontend/src/constants/accountOverview.js';
import {ledgerEvidenceText} from '../frontend/src/constants/ledgerEvidence.js';
import {createRequire} from 'node:module';
const {accountHistoryPeriod}=createRequire(import.meta.url)('../backend/dist/services/accountOverview.js');
const fixture=path.resolve('frontend/ledger-workspace-acceptance.html');assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter,Routes,Route,useLocation,useNavigate}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import theme from'/src/theme';import Ledger from'/src/pages/App/BankLedger.jsx';import Entry from'/src/pages/App/BankLedgerEntry.jsx';import Overview from'/src/pages/App/AccountOverview.jsx';import {AppProvider,AppActionsScope} from'/src/context/AppContext.jsx';function App(){window.testNavigate=useNavigate();const location=useLocation();return location.pathname==='/account-overview'?React.createElement(Overview):location.pathname.startsWith('/bank-ledger/edit/')?React.createElement(Routes,null,React.createElement(Route,{path:'/bank-ledger/edit/:entryId',element:React.createElement(Entry)})):location.pathname==='/bank-ledger/new'?React.createElement(Entry):React.createElement(Ledger);}createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(MemoryRouter,{initialEntries:['/bank-ledger']},React.createElement(AppProvider,null,React.createElement(AppActionsScope,{navigateToPath:path=>window.testNavigate(path)},React.createElement(App))))));</script></body></html>`);
const port=43257,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/ledger-workspace-acceptance.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi']){
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],posts=[],balancePosts=[],queries=[],t=bankLedgerMessages[lang],w=ledgerWorkspaceText[lang],e=ledgerEvidenceText[lang],l=ledgerEntryText[lang],o=accountOverviewText[lang],b=ledgerBalanceText[lang];let blockOnce=true,failOnce=true,saved=false,edited=false,deleted=false;
  page.setDefaultTimeout(30000);page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useAuth=()=>({activeOrgId:1,activeOrgRole:window.testRole||'ACCOUNTANT',activeProfile:{orgName:'Company'}});`}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/text-acronyms*',r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'},json:{revision:1,entries:[]}}));
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  const accounts=[{id:'a',displayName:'USD cash',currencyCode:'USD',currentBalance:'100.00',totalIn:'120.00',totalOut:'20.00',openingDate:'0001-01-01'},{id:'b',bankName:'Bank',accountNumber:'001',currencyCode:'VND',currentBalance:'500',totalIn:'700',totalOut:'200',openingDate:'0001-01-01'}];
  let outstandingTotals=[{currencyCode:'USD',receivable:'123.45',payable:'67.89',customerCredit:'0'}],exchangeRatesUnavailable=false;
  await page.route('**/transaction-codes?**',r=>r.fulfill({headers,json:[{id:100,code:'GENE',nameEn:'General',isActive:true},{id:101,code:'FEEE',nameEn:'Fee',isActive:true}]}));
  await page.route('**/bank-ledger/**',r=>{
   const url=new URL(r.request().url());if(r.request().method()==='OPTIONS')return r.fulfill({headers,status:204});
   if(url.pathname==='/bank-ledger/opening')return r.fulfill({headers,json:{documents:[],parties:[],history:[],hasMore:false}});
   assert.equal(url.searchParams.get('orgId'),'1');
   if(url.pathname.endsWith('/balance-adjustments')){const body=r.request().postDataJSON();balancePosts.push(body);assert.equal(body.accounts[0].targetBalance,'-5.25');assert.equal(body.accounts[0].expectedBalance,'100.00');assert.equal(body.accounts[1].targetBalance,'0');assert.equal(body.reason,'Reconcile Balance');if(balancePosts.length===1)return r.fulfill({headers,status:409,json:{error:'LEDGER_BALANCE_CHANGED'}});if(balancePosts.length===2)return r.fulfill({headers,status:500,json:{error:'Unknown result'}});return r.fulfill({headers,json:{entryIds:['balance-adjustment']}});}
   if(url.pathname.endsWith('/exchange-rates')&&exchangeRatesUnavailable)return r.fulfill({headers,status:503,json:{error:'EXCHANGE_RATES_UNAVAILABLE'}});
   if(url.pathname.endsWith('/exchange-rates'))return r.fulfill({headers,json:{source:'Frankfurter',date:'2026-10-30',rates:{USD:'1',VND:'25000',KRW:'1250'},stale:false}});
   if(url.pathname.endsWith('/overview')){const period=accountHistoryPeriod('2026-10-30',Number(url.searchParams.get('months')||1));assert.equal(url.searchParams.has('days'),false);return r.fulfill({headers,json:{orgId:1,asOf:'2026-10-30',yesterday:'2026-10-29',monthStart:'2026-10-01',historyStart:new Date(Date.parse('2026-10-30')-(period.days-1)*86400000).toISOString().slice(0,10),accounts:accounts.map(a=>({...a,name:a.displayName||a.bankName,beginningBalance:'0',change:a.currentBalance,yesterdayIn:a.totalIn,yesterdayOut:a.totalOut})),currencyTotals:accounts.map(a=>({...a,beginningBalance:'0',change:a.currentBalance,yesterdayIn:a.totalIn,yesterdayOut:a.totalOut})),history:Array.from({length:period.days},(_,i)=>({date:new Date(Date.parse('2026-10-30')-(period.days-1-i)*86400000).toISOString().slice(0,10),accounts:accounts.map(a=>({accountId:a.id,balance:a.currentBalance})),currencyTotals:accounts.map(a=>({currencyCode:a.currencyCode,balance:a.currentBalance}))})),cashflowGroups:['IN','OUT'].flatMap(direction=>[1,2].map(id=>({itemKey:'BASE:'+id,code:'CODE'+id,nameEn:'Item '+id,direction,currencyCode:'USD',entries:[{id:direction+id,date:'2026-10-20',accountId:'a',accountName:'USD cash',currencyCode:'USD',direction,amount:String(id*10),code:'CODE'+id,counterparty:'Vendor',purpose:'Memo'}]}))),transactions:[],receivables:[],payables:[],outstandingTotals}});}
   if(url.pathname.endsWith('/accounts'))return r.fulfill({headers,json:{accounts}});
   if(url.pathname.endsWith('/evidence/search'))return r.fulfill({headers,json:{documents:url.searchParams.get('type')==='INVOICE'?[{id:'invoice',reference:url.searchParams.get('search')==='INV-2'?'INV-2':'INV-1',payee:'Buyer',amount:'1000',remaining:'1000'}]:[{id:1,version:2,reference:'EXP-000001',payee:'Vendor',amount:'100',remaining:'100',items:[{id:'cost1',description:'Approved item',remaining:'100'}]}]}});
   if(url.pathname.endsWith('/evidence/expenses'))return r.fulfill({headers,json:{items:[{id:'cost1',line:1,description:'Approved item',remaining:'100'}]}});
   if(url.pathname.endsWith('/entries/r1')){const method=r.request().method();if(method==='GET')return r.fulfill({headers,json:{accountId:'a',transactionDate:'2026-10-01',direction:'IN',amount:'100.00',purpose:'Receipt',accountingCodeId:100,accountingCode:{id:100,code:'GENE',nameEn:'General',isActive:true},evidenceType:'FILE',evidenceNumber:'hidden-scan.pdf',expenseItems:[],document:null,settlementLines:[],bankFee:'0.00'}});if(method==='PUT'){const body=r.request().postDataJSON();assert.equal(body.schemaVersion,2);assert.equal(body.rows.length,1);assert.equal(body.rows[0].amount,'105');assert.equal(body.rows[0].accountingCodeId,100);assert.equal(body.rows[0].remark,'Updated remark');edited=true;return r.fulfill({headers,json:{entryIds:['replacement']}});}if(method==='DELETE'){assert.equal(r.request().postDataJSON().reason,'Duplicate');deleted=true;return r.fulfill({headers,json:{id:'r1'}});}}
   if(url.pathname.endsWith('/entries/batch')){if(blockOnce){blockOnce=false;return r.fulfill({headers,status:400,json:{error:'LEDGER_ROW:5:LEDGER_EXPENSE_NOT_APPROVED'}});}posts.push(r.request().postDataJSON());if(failOnce){failOnce=false;return r.fulfill({headers,status:500,json:{error:'Unknown result'}});}saved=true;return r.fulfill({headers,status:201,json:{entryIds:['1','2','3','4']}});}
   if(url.pathname.endsWith('/entries')){queries.push(url.searchParams.get('accountId'));const rows=saved&&(!deleted||url.searchParams.get('includeVoided')==='1')?[{id:'r1',accountingCode:{code:'GENE',base:{nameEn:'General',nameKo:'General',nameVi:'General'}},accountId:'a',accountName:'USD cash',currencyCode:'USD',transactionDate:'2026-10-01',direction:'IN',amount:'100',balance:'100',purpose:'Receipt',...(deleted?{voidedAt:'2026-10-30',voidReason:'Duplicate'}:{}),evidenceNumber:'hidden-scan.pdf',createdBy:'actor@example.com',createdByName:'Actor name',settlementLines:[{id:'saved-fee',kind:'FEE',amount:'10',purpose:'Withheld fee',createdBy:'actor'}]}]:[];return r.fulfill({headers,json:{accounts,currencyTotals:accounts.map(a=>({...a})),rows,page:0,hasMore:false}});}
   throw Error('Unexpected ledger request');
  });
  await page.route('**/app-settings?*',r=>r.fulfill({headers,json:{}}));await page.route('**/approval-action-settings?*',r=>r.fulfill({headers,json:{grades:[],settings:{registrationStages:[]}}}));await page.route('**/bank-ledger/counterparties?*',r=>r.fulfill({headers,json:[]}));
  await page.goto(`http://127.0.0.1:${port}/ledger-workspace-acceptance.html`);
  for(const label of [ACCOUNTING_CODE_TEXT[lang].code,l.codeDescription])await page.getByRole('columnheader',{name:label,exact:true}).waitFor();
  for(const label of [l.remark,t.balance])assert.equal(await page.getByRole('columnheader',{name:label,exact:true}).count(),0);
  await page.evaluate(()=>window.testNavigate('/account-overview'));await page.getByTestId('account-balance-chart').waitFor();
  const topChart=await page.getByTestId('balance-chart-panel').boundingBox(),topStatus=await page.getByTestId('account-status-panel').boundingBox();assert.ok(topStatus.x>topChart.x+topChart.width-1);assert.ok(Math.abs(topStatus.y-topChart.y)<1);
  assert.equal(await page.getByTestId('all-account-balance-row').count(),1);assert.equal(await page.locator('[data-cashflow-chart]').count(),2);assert.equal(await page.getByTestId('account-status-panel').getByRole('button',{name:o.receivable,exact:true}).count(),1);assert.ok((await page.getByTestId('account-status-panel').innerText()).includes('$123.45'));
  assert.equal(await page.locator('[data-cashflow-list]').count(),0);
  const slice=page.locator('[data-cashflow-chart="in"] [data-cashflow-item="BASE:1"]');const sliceBox=await slice.boundingBox();await slice.hover({position:{x:sliceBox.width*.65,y:sliceBox.height*.2}});await page.locator('[data-cashflow-list="IN"]').waitFor();assert.equal(await page.locator('[data-cashflow-list="IN"] tbody tr').count(),2);assert.equal(await page.locator('[data-cashflow-chart="out"] [data-cashflow-item="BASE:2"]').getAttribute('opacity'),'1');assert.equal(await page.locator('[data-cashflow-list="IN"] .Mui-selected').count(),1,'the first preview is highlighted without a write');
  await slice.focus();await slice.press('Enter');await page.getByRole('dialog').waitFor();assert.equal(await page.getByRole('dialog').getByRole('table').count(),2);assert.equal(await page.getByRole('dialog').getByRole('row').count(),4);await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});
  assert.equal(await page.getByTestId('all-account-balance').textContent(),'₫2,500,500');
  assert.equal(await page.getByTestId('final-balance').textContent(),'₫3,889,500');
  assert.equal(await page.getByTestId('final-balance-row').getByRole('cell').first().textContent(),o.finalBalance);
  await page.getByTestId('account-status-panel').getByRole('button',{name:o.payable,exact:true}).click();
  const outstandingDialog=page.getByRole('dialog');
  assert.equal(await outstandingDialog.getByRole('tab',{name:o.payable,exact:true}).getAttribute('aria-selected'),'true');
  assert.equal(await outstandingDialog.getByText(o.basis,{exact:true}).count(),0);
  assert.equal(await outstandingDialog.getByRole('table').count(),1);
  await outstandingDialog.getByRole('tab',{name:o.receivable,exact:true}).click();
  assert.equal(await outstandingDialog.getByRole('tab',{name:o.receivable,exact:true}).getAttribute('aria-selected'),'true');
  await page.keyboard.press('Escape');
  await page.getByTestId('account-status-panel').getByRole('button',{name:o.receivable,exact:true}).click();
  assert.equal(await outstandingDialog.getByRole('tab',{name:o.receivable,exact:true}).getAttribute('aria-selected'),'true');
  await page.keyboard.press('Escape');
  const chartPeriod=page.locator('#overview-period');
  assert.equal(await page.locator('#overview-currency, #overview-account, [data-search-filters]').count(),0);
  const pb=await chartPeriod.boundingBox(),capture=await page.getByRole('button',{name:o.capture,exact:true}).boundingBox();assert.ok(pb.x+pb.width<=capture.x,'period precedes image save');
  for(const n of [3,6,12,1]){await page.getByRole('listbox').waitFor({state:'hidden'});await chartPeriod.click();await page.getByRole('option',{name:n+' '+o.monthUnit,exact:true}).click();await page.waitForFunction(n=>document.querySelector('[data-testid="account-balance-chart"] polyline')?.getAttribute('points').split(' ').length===n,accountHistoryPeriod('2026-10-30',n).days);}
  assert.ok(await page.getByTestId('account-balance-chart').locator('svg text').count()<=13);
  if(process.argv.includes('--overview-only')){
   for(const width of [768,390]){await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);const left=await page.getByTestId('balance-chart-panel').boundingBox(),right=await page.getByTestId('account-status-panel').boundingBox();assert.ok(right.y>=left.y+left.height-1);}
   const finalBalance=page.getByTestId('final-balance');
   const refresh=()=>page.evaluate(async()=>{const {emitWorkspaceDataChanged}=await import('/src/utils/workspaceDataEvents.js');emitWorkspaceDataChanged({orgId:1,topics:['account-overview'],source:'bank-ledger'});});
   outstandingTotals=[{currencyCode:'USD',receivable:'0',payable:'200.01',customerCredit:'3.01'}];
   await refresh();
   await finalBalance.filter({hasText:'-₫2,575,000'}).waitFor();
   outstandingTotals=[];
   await refresh();
   await finalBalance.filter({hasText:'₫2,500,500'}).waitFor();
   exchangeRatesUnavailable=true;
   await refresh();
   await finalBalance.filter({hasText:'—'}).waitFor();
   exchangeRatesUnavailable=false;
   await page.getByRole('alert').filter({hasText:o.fxUnavailable}).getByRole('button',{name:o.retry,exact:true}).click();
   await finalBalance.filter({hasText:'₫2,500,500'}).waitFor();
   assert.deepEqual(errors,[]);await page.close();continue;
  }
  assert.equal(await page.getByText('Company',{exact:true}).count(),0);assert.equal(await page.getByRole('dialog').count(),0);assert.equal(await page.locator('thead').first().locator('th').nth(1).evaluate(el=>getComputedStyle(el).textAlign),'right');await page.evaluate(()=>window.testNavigate('/bank-ledger'));await page.getByRole('button',{name:t.addEntry,exact:true}).waitFor();
  assert.equal(await page.getByText('Company',{exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:b.title,exact:true}).count(),0);
  // New entry, app-source linking and approved multi-row submissions are checked
  // by ledger-registration-browser; this suite retains list/history and balance UX.
  assert.equal(await page.getByRole('columnheader',{name:t.evidenceNumber,exact:true}).count(),0);assert.ok(queries.every(value=>value===null),'the list uses one all-account query');
  saved=true;await page.evaluate(()=>window.dispatchEvent(new CustomEvent('baro:workspace-data-changed',{detail:{orgId:1,topics:['bank-ledger']}})));const record=page.locator('[data-record-interaction="open"]').filter({hasText:'General'}).first();await record.waitFor();await record.click();assert.equal(await page.getByRole('button',{name:t.addEntry,exact:true}).count(),1,'single click only selects the record');assert.equal(posts.length,0);assert.equal(await page.getByText('hidden-scan.pdf',{exact:true}).count(),0);await record.press('Space');await record.press('Enter');await page.locator('[data-ledger-entry-row="0"]').waitFor();assert.equal(await page.getByRole('combobox',{name:l.evidenceKind,exact:true}).count(),0,'historic evidence does not restore the new direct-file controls');
  for(const width of [768,390]){await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);}
  await page.setViewportSize({width:1720,height:1000});await page.evaluate(()=>{window.testRole='ADMIN';window.testNavigate('/bank-ledger');});await page.getByRole('button',{name:b.title,exact:true}).click();
  const balanceDialog=page.getByRole('dialog'),usd=balanceDialog.getByLabel(b.actual+' USD cash',{exact:true}),vnd=balanceDialog.getByLabel(b.actual+' 001',{exact:true});
  assert.ok((await balanceDialog.boundingBox()).width<=1120,'account balances use the compact document width');
  await usd.fill('-5.25');await vnd.fill('1.5');await balanceDialog.getByLabel(b.reason,{exact:false}).fill('Reconcile balance');assert.equal(await balanceDialog.getByRole('button',{name:accountingOpeningText[lang].saveAccounts,exact:true}).isDisabled(),true);await vnd.fill('0');
  await page.keyboard.press('Escape');const discard=page.locator('[data-page-confirmation]');await discard.waitFor();await discard.locator('.MuiDialogActions-root button').first().click();await discard.waitFor({state:'hidden'});assert.equal(await usd.inputValue(),'-5.25','declining close preserves the draft');
  assert.ok((await balanceDialog.innerText()).includes('-$105.25'));assert.ok((await balanceDialog.innerText()).includes('-₫500'));
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);assert.equal(await balanceDialog.locator('.MuiTableContainer-root').evaluate(el=>el.scrollWidth>el.clientWidth),true);await page.setViewportSize({width:1720,height:1000});
  await balanceDialog.getByRole('button',{name:accountingOpeningText[lang].saveAccounts,exact:true}).click();await balanceDialog.getByRole('button',{name:b.reload,exact:true}).waitFor();await balanceDialog.getByRole('button',{name:b.reload,exact:true}).click();await page.locator('[data-page-confirmation]').locator('.MuiDialogActions-root button').last().click();await page.locator('[data-page-confirmation]').waitFor({state:'hidden'});await usd.waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('input')].some(input=>input.value==='')&&!document.querySelector('input[value="-5.25"]'));assert.equal(await usd.inputValue(),'');
  await usd.fill('-5.25');await vnd.fill('0');await balanceDialog.getByRole('button',{name:accountingOpeningText[lang].saveAccounts,exact:true}).click();await balanceDialog.getByRole('alert').filter({hasText:b.uncertain}).waitFor();assert.equal(await usd.isDisabled(),true);assert.equal(await balanceDialog.getByRole('button',{name:b.cancel,exact:true}).count(),0);await page.keyboard.press('Escape');assert.equal(await balanceDialog.isVisible(),true);
  await balanceDialog.getByRole('button',{name:b.retry,exact:true}).click();await page.waitForFunction(()=>!document.querySelector('input[value="-5.25"]'));await balanceDialog.locator('[data-dialog-close]').click();await balanceDialog.waitFor({state:'hidden'});assert.equal(balancePosts.length,3);assert.deepEqual(balancePosts[1],balancePosts[2]);assert.notEqual(balancePosts[0].clientKey,balancePosts[1].clientKey);
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log(process.argv.includes('--overview-only')?'Account overview ko/en/vi: side-by-side panels, totals/AR/AP, shared hover, detail keyboard, calendar months, FX and responsive layout passed.':'Ledger workspace ko/en/vi: all accounts, currency-separated overview, record selection/open, retained historic evidence, modal draft dismissal, balance conflict/unknown retry and responsive overflow passed.');
}finally{await browser?.close();server.kill();if(existsSync(fixture))unlinkSync(fixture);}
