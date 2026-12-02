import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {accountOverviewText} from '../frontend/src/constants/accountOverview.js';
import {balanceChartScale} from '../frontend/src/utils/balanceChartScale.mjs';
assert.deepEqual(balanceChartScale([16465275]).ticks,[0,5000000,10000000,15000000,20000000]);
for(const values of [[0],[-170,45],[.05,.4],[-20000000]]){
 const scale=balanceChartScale(values);assert.ok(scale.low<=Math.min(...values));assert.ok(scale.high>=Math.max(...values));assert.ok(scale.ticks.every(Number.isInteger));
}
const fixture=path.resolve('frontend/cash-plan-acceptance.html');assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">
import React from 'react';import{MemoryRouter}from'react-router-dom';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import theme from'/src/theme';import Report from'/src/pages/App/AccountOverview.jsx';createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(MemoryRouter,null,React.createElement(Report))));</script></body></html>`);
const port=43291,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/cash-plan-acceptance.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1920,1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000},acceptDownloads:true}),errors=[];page.setDefaultTimeout(9000);page.on('pageerror',e=>errors.push(e.message));const t=accountOverviewText[lang];
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const auth={activeOrgId:1};export const useAuth=()=>auth;'}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAppActions=()=>({navigateToPath:()=>{},markTabChanged:()=>{},clearTabChanged:()=>{},showNotification:message=>{window.toast=message;}});'}));
  await page.route('**/src/utils/apiClient.js*',r=>r.fulfill({contentType:'application/javascript',body:`export const buildQueryString=q=>'?'+new URLSearchParams(q);export const requestJSON=async url=>{window.calls=(window.calls||0)+1;if(url.includes('exchange-rates'))return {date:'2026-11-05',rates:{VND:1},stale:false};const account={id:'a',name:'Main account',currencyCode:'VND',yesterdayIn:'16465275',yesterdayOut:'0',beginningBalance:'0',totalIn:'16465275',totalOut:'0',change:'16465275',currentBalance:'16465275'};return {asOf:'2026-11-05',yesterday:'2026-11-04',monthStart:'2026-11-01',historyStart:'2026-10-07',accounts:Array.from({length:window.accountCount??6},(_,i)=>({...account,id:i?'a'+i:'a',name:i?'Bank '+i:account.name})),yesterdayAccounts:[{...account,beginningBalance:'123',totalIn:'40',totalOut:'10',change:'30',currentBalance:'153'}],yesterdayTotals:[],currencyTotals:[account],transactions:[{id:'tx',accountName:account.name,counterparty:'BARO',purpose:'Detail only',direction:'IN',currencyCode:'VND',amount:'16465275',settlementLines:[]}],cashflowGroups:[...Array.from({length:24},(_,i)=>({itemKey:'BASE:extra'+i,code:'X'+i,direction:i%2?'OUT':'IN',currencyCode:'VND',industries:[{id:100+i,nameEn:'Industry '+i,partnerRole:{id:100+i,nameEn:'Category '+i}}],entries:[{id:'extra'+i,direction:i%2?'OUT':'IN',accountId:'a',amount:'100',currencyCode:'VND'}]})),{itemKey:'BASE:1',code:'CUT',direction:'IN',currencyCode:'VND',industries:[{id:2,nameEn:'Cutting',partnerRole:{id:1,nameEn:'Outsourcing'}}],entries:[{id:'cash-1',direction:'IN',accountId:'a',amount:'16465275',accountName:account.name,currencyCode:'VND',date:'2026-11-04',code:'CUT',nameKo:'재단',nameEn:'Cutting cost',nameVi:'Chi phí cắt',purpose:'Original ledger remark'}]}],cashPlan:[{direction:'IN',currencyCode:'VND',amount:'200',date:'2026-11-20'},{direction:'OUT',currencyCode:'VND',amount:'100',date:'2026-11-10'}],outstandingTotals:[],receivables:[],payables:[],history:[{date:'2026-11-04',accounts:[{accountId:'a',balance:'16465275'}]},{date:'2026-11-05',accounts:[{accountId:'a',balance:'16465275'}]}]};};`}));
  await page.goto(`http://127.0.0.1:${port}/cash-plan-acceptance.html`);
  await page.getByTestId('all-account-balance').waitFor();

  const charts=page.getByTestId('cashflow-charts-panel');await page.getByTestId('cash-plan-panel').waitFor();
  const plan=page.getByTestId('cash-plan-panel');
  assert.equal(await page.locator('[data-section-header]').count(),4);
  assert.equal(await page.locator('[data-section-header] .MuiTypography-caption').count(),0,'four widgets have no subtitles');
  assert.equal(await plan.locator('table').count(),0,'cash plan contains no repeated schedule list');
  const verifyPanelHeights=async()=>{await page.waitForFunction(()=>{const host=document.querySelector('[data-testid="account-overview-layout"]'),status=document.querySelector('[data-testid="account-status-panel"]');return host?.style.getPropertyValue('--account-widget-height')&&Math.abs(document.querySelector('[data-testid="cash-plan-panel"]').getBoundingClientRect().height-status.getBoundingClientRect().height)<2;});const status=page.getByTestId('account-status-panel'),reference=await status.boundingBox(),table=await status.locator('table').boundingBox();assert.ok(Math.abs(reference.y+reference.height-table.y-table.height)<3,'account status ends at its real content');for(const panel of [charts,plan,page.getByTestId('balance-chart-panel')])assert.ok(Math.abs((await panel.boundingBox()).height-reference.height)<2,'every widget follows the account content height');};
  if(width>=1440)await verifyPanelHeights();
  assert.equal(await charts.getByRole('switch').count(),0);
  const before=await charts.boundingBox(),readsBefore=await page.evaluate(()=>window.calls);
  for(const kind of ['IN','OUT']){
   await page.mouse.move(0,0);await page.waitForTimeout(750);
   const source=charts.locator('[data-cashflow-slot="'+kind+'"]');
   await source.locator('[data-cashflow-chart]').hover();
   const list=charts.locator('[data-cashflow-list="'+kind+'"]');await list.waitFor();
   const expectedCount=kind==='IN'?13:12;
   assert.equal(await list.locator('tbody tr').count(),expectedCount);
   assert.equal(await source.locator('svg title').count(),0);
   for(const position of [{x:2,y:2},{x:100,y:100}]){
    const svg=source.locator('svg');const box=await svg.boundingBox();await svg.hover({position:{x:Math.min(position.x,box.width-2),y:Math.min(position.y,box.height-2)}});
    assert.equal(await list.locator('tbody tr').count(),expectedCount);
   }
   const other=charts.locator('[data-cashflow-slot="'+(kind==='IN'?'OUT':'IN')+'"]');
   const bounds=await list.boundingBox(),target=await other.boundingBox();assert.ok(Math.abs(bounds.x-target.x)<2&&Math.abs(bounds.width-target.width)<2);assert.equal(await other.locator('[inert]').count(),1);
   await list.hover();await page.waitForTimeout(750);assert.ok(await list.isVisible());
   await list.evaluate(el=>{el.scrollTop=el.scrollHeight;});await list.hover();await page.waitForTimeout(100);assert.ok(await list.evaluate(el=>el.scrollTop)>0);
   assert.ok(Math.abs((await charts.boundingBox()).height-before.height)<2);
   await list.evaluate(el=>{el.scrollTop=0;});await list.getByRole('button').first().click();const dialog=page.getByRole('dialog');await dialog.waitFor();await dialog.getByRole('button',{name:t.close,exact:true}).click();
  }
  await page.mouse.move(0,0);await page.waitForTimeout(750);
  const segment=charts.locator('[data-cashflow-chart="in"] [data-cashflow-item]').first();await segment.focus();
  const list=charts.locator('[data-cashflow-list="IN"]');await list.waitFor();await list.getByRole('button').first().focus();await page.keyboard.press('Escape');await list.waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>window.calls),readsBefore);
  if(width>=1440)for(const count of [0,2,9,6]){await page.evaluate(async count=>{window.accountCount=count;const {emitWorkspaceDataChanged}=await import('/src/utils/workspaceDataEvents.js');emitWorkspaceDataChanged({orgId:1,topics:['account-overview'],source:'layout-test'});},count);await page.waitForFunction(count=>document.querySelectorAll('[data-testid="account-status-panel"] tbody tr').length===count+4,count);await verifyPanelHeights();}
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS cash plan and integrated items in ko/en/vi, desktop/mobile');
}finally{await browser?.close();server.kill();unlinkSync(fixture);}
