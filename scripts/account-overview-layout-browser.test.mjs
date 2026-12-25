import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {bankLedgerMessages} from '../frontend/src/constants/bankLedgerMessages.js';
import {accountOverviewText} from '../frontend/src/constants/accountOverview.js';
import {balanceChartScale} from '../frontend/src/utils/balanceChartScale.mjs';
assert.deepEqual(balanceChartScale([16465275]).ticks,[0,5000000,10000000,15000000,20000000]);
for(const values of [[0],[-170,45],[.05,.4],[-20000000]]){
 const scale=balanceChartScale(values);assert.ok(scale.low<=Math.min(...values));assert.ok(scale.high>=Math.max(...values));assert.ok(scale.ticks.every(Number.isInteger));
}
const fixture=path.resolve('frontend/account-overview-layout-acceptance.html');assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">
import React from 'react';import{MemoryRouter}from'react-router-dom';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import theme from'/src/theme';import Report from'/src/pages/App/AccountOverview.jsx';createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(MemoryRouter,null,React.createElement(Report))));</script></body></html>`);
// Keep unrelated workspace edits from reloading a page during its assertions.
const port=43289,server=spawn(process.execPath,['--input-type=module','-e',`import {createServer} from 'vite';const server=await createServer({server:{host:'127.0.0.1',port:${port},strictPort:true,hmr:false}});await server.listen();`],{cwd:path.resolve('frontend'),stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/account-overview-layout-acceptance.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1920,1440,390]){
  if(process.argv.includes('--cashflow-detail-only'))console.log('CHECK cashflow hover boundaries',lang,width);
  const page=await browser.newPage({viewport:{width,height:1000},acceptDownloads:true}),errors=[];page.setDefaultTimeout(9000);page.on('pageerror',e=>errors.push(e.message));const t=accountOverviewText[lang];
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`const auth={activeOrgId:1,isAuthenticated:true,accessProfile:{entryType:'ORG',orgType:'MANUFACTURER',orgRole:location.search?'OPERATOR':'ADMIN',...(location.search?{accessPolicy:{__schemaVersion:22,MANUFACTURER:{OPERATOR:['ACCOUNT_OVERVIEW']}}}:{})}};export const useAuth=()=>auth;`}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAppActions=()=>({navigateToPath:()=>{},markTabChanged:()=>{},clearTabChanged:()=>{},showNotification:message=>{window.toast=message;}});'}));
  await page.route('**/src/utils/apiClient.js*',r=>r.fulfill({contentType:'application/javascript',body:`export const buildQueryString=q=>'?'+new URLSearchParams(q);export const requestJSON=async url=>{window.calls=(window.calls||0)+1;if(url.includes('/entries')){window.ledgerQuery=url;const page=new URL(url,'http://localhost').searchParams.get('page');return {rows:page==='0'?[{id:'ledger-test',transactionDate:'2026-11-04',direction:'IN',accountName:'Main account',currentCounterpartyName:'Test payer',amount:'125',currencyCode:'VND',createdByName:'Test accountant',accountingCode:{code:'TEST',nameEn:'Test payment',nameKo:'??? ??',nameVi:'Thu th?',base:{cashDirection:'BOTH'}},settlementLines:[]}]:[],hasMore:page==='0'};}if(url.includes('exchange-rates'))return {source:'Frankfurter',sourceUrl:'https://frankfurter.dev/',date:'2026-11-05',rates:window.missingFx?{VND:1}:{USD:1,VND:25000,KRW:1250},stale:Boolean(window.cachedFx)};const account={id:'a',name:'Main account',currencyCode:'VND',yesterdayIn:'16465275',yesterdayOut:'0',beginningBalance:'0',totalIn:'16465275',totalOut:'0',change:'16465275',currentBalance:'16465275'};return {asOf:'2026-11-05',yesterday:'2026-11-04',monthStart:'2026-11-01',historyStart:'2026-10-07',accounts:Array.from({length:6},(_,i)=>({...account,id:i?'a'+i:'a',name:i?'Bank '+i:account.name})),yesterdayAccounts:[{...account,beginningBalance:'123',totalIn:'40',totalOut:'10',change:'30',currentBalance:'153'}],yesterdayTotals:[],currencyTotals:[account],transactions:[{id:'tx',accountName:account.name,counterparty:'BARO',purpose:'Detail only',direction:'IN',currencyCode:'VND',amount:'16465275',settlementLines:[]}],cashflowGroups:[...Array.from({length:24},(_,i)=>({itemKey:'BASE:extra'+i,code:'X'+i,direction:i%2?'OUT':'IN',currencyCode:'VND',industries:[{id:100+i,nameEn:'Industry '+i,partnerRole:{id:100+i,nameEn:'Category '+i}}],entries:[{id:'extra'+i,direction:i%2?'OUT':'IN',accountId:'a',amount:'100',currencyCode:'VND'}]})),{itemKey:'BASE:1',code:'CUT',direction:'IN',currencyCode:'VND',industries:[{id:98,nameKo:'자금',nameEn:'Funds',nameVi:'Vốn',partnerRole:{id:6,nameKo:'재무',nameEn:'Finance',nameVi:'Tài chính'}},{id:119,nameKo:'은행',nameEn:'Banking',nameVi:'Ngân hàng',partnerRole:{id:13,nameKo:'금융기관',nameEn:'Financial Institution',nameVi:'Tổ chức tài chính'}}],entries:[{id:'cash-1',direction:'IN',accountId:'a',amount:'16465275',accountName:account.name,currencyCode:'VND',date:'2026-11-04',code:'CUT',nameKo:'재단',nameEn:'Cutting cost',nameVi:'Chi phí cắt',purpose:'Original ledger remark'}]}],outstandingTotals:${process.argv.includes('--outstanding-vnd-only')?JSON.stringify([{currencyCode:'USD',receivable:'10',payable:'2',customerCredit:'1'},{currencyCode:'KRW',receivable:'1000',payable:'500',customerCredit:'0'},{currencyCode:'VND',receivable:'500',payable:'100',customerCredit:'0'}]):'[]'},receivables:[],payables:[],payableRows:[{key:'ap',party:'Supplier',currencyCode:'VND',debt:'100',matched:'0',balance:'100',lines:['Carton Box','Delivery','Carton Box','Carton Box']}],receivableRows:[{key:'ar',source:'OPENING',party:'Original USD party',currencyCode:'USD',date:'2026-11-01',debt:'10',matched:'0',balance:'10',reason:'Original balance'}],history:[{date:'2026-11-04',accounts:[{accountId:'a',balance:'16465275'}]},{date:'2026-11-05',accounts:[{accountId:'a',balance:'16465275'}]}]};};`}));
  await page.goto(`http://127.0.0.1:${port}/account-overview-layout-acceptance.html`);
  if(process.argv.includes('--outstanding-vnd-only')){
   const panel=page.getByTestId('account-status-panel');
   const info=page.getByTestId('exchange-rate-info');await info.getByRole('link',{name:'Frankfurter'}).waitFor();assert.match(await info.innerText(),/2026-11-05/);assert.match(await info.innerText(),/1 USD = 25,000 VND/);assert.match(await info.innerText(),/1 KRW.*20\.0000 VND/);
   for(const [kind,value] of [['receivable','270500'],['payable','60100'],['customerCredit','25000']]){
    const cells=panel.getByTestId(kind+'-balance-row').locator('td');
    await cells.nth(2).getByText(new RegExp(Number(value).toLocaleString('en-US'))).waitFor();
    assert.equal(await cells.nth(1).innerText(),'VND');
    assert.equal(await panel.getByTestId(kind+'-balance-row').count(),1);
   }
   await panel.getByRole('button',{name:t.receivable,exact:true}).click();
   const detail=page.getByRole('dialog');await detail.getByText('Original USD party',{exact:true}).waitFor();
   await detail.getByText('USD',{exact:true}).first().waitFor();await detail.getByText('$10.00',{exact:true}).first().waitFor();
   await detail.getByRole('tab',{name:t.payable,exact:true}).click();
   await detail.getByText('Supplier',{exact:true}).click();
   const descriptions=detail.locator('[data-outstanding-lines]');
   await descriptions.getByText('Delivery',{exact:true}).waitFor();
   assert.deepEqual(await descriptions.locator(':scope > *').allTextContents(),['Carton Box'+{ko:'3건',en:'3 lines',vi:'3 dòng'}[lang],'Delivery']);
   await detail.getByRole('button',{name:t.close,exact:true}).click();
   await page.addInitScript(()=>window.cachedFx=true);await page.reload();await page.getByTestId('exchange-rate-info').getByText(new RegExp(t.fxStale)).waitFor();
   await page.addInitScript(()=>window.missingFx=true);await page.reload();
   for(const kind of ['receivable','payable','customerCredit']){
    const cells=page.getByTestId(kind+'-balance-row').locator('td');await cells.nth(2).getByText('\u2014',{exact:true}).waitFor();assert.equal(await cells.nth(1).innerText(),'VND');
   }
   assert.deepEqual(errors,[]);await page.close();continue;
  }
  if(process.argv.includes('--account-ledger-only')){
  await page.goto(`http://127.0.0.1:${port}/account-overview-layout-acceptance.html?restricted`);
  const panel=page.getByTestId('account-status-panel');
  await panel.getByText('Main account',{exact:true}).waitFor();
  assert.equal(await panel.getByRole('button',{name:'Main account',exact:true}).count(),0);
  assert.equal(await page.evaluate(()=>window.ledgerQuery),undefined);
  await page.goto(`http://127.0.0.1:${port}/account-overview-layout-acceptance.html`);
  await page.getByTestId('account-status-panel').getByRole('button',{name:'Main account',exact:true}).click();
  const ledgerDialog=page.getByRole('dialog');await ledgerDialog.getByRole('heading').filter({hasText:'Main account'}).waitFor();
  await page.waitForFunction(()=>window.ledgerQuery);
  const ledgerQuery=new URL(await page.evaluate(()=>window.ledgerQuery),'http://localhost').searchParams;
  assert.equal(ledgerQuery.get('accountId'),'a');assert.equal(ledgerQuery.get('orgId'),'1');
  assert.equal(ledgerQuery.get('start'),'2026-10-07');assert.equal(ledgerQuery.get('end'),'2026-11-05');
  await ledgerDialog.getByText('Test payer',{exact:true}).waitFor();
  assert.equal(await ledgerDialog.locator('[data-ledger-amount=IN]').count(),1);
  assert.equal(await ledgerDialog.locator('[data-ledger-amount=OUT]').count(),1);
  await ledgerDialog.getByRole('button',{name:bankLedgerMessages[lang].next,exact:true}).click();
  await page.waitForFunction(()=>new URL(window.ledgerQuery,'http://localhost').searchParams.get('page')==='1');
  await ledgerDialog.locator('[data-table-status=empty]').waitFor();
  await page.keyboard.press('Escape');await ledgerDialog.waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);await page.close();continue;
  }
  await page.getByTestId('all-account-balance').waitFor();
  const reads=await page.evaluate(()=>window.calls);
  await page.evaluate(async()=>{const {emitWorkspaceDataChanged}=await import('/src/utils/workspaceDataEvents.js');emitWorkspaceDataChanged({orgId:1,topics:['account-overview'],source:'server-change'});});
  await page.waitForFunction(before=>window.calls>before,reads);
  assert.equal(await page.locator('#overview-currency, #overview-account, [data-search-filters]').count(),0);
  const periodBox=await page.locator('#overview-period').boundingBox(),captureBox=await page.getByRole('button',{name:t.capture,exact:true}).boundingBox();assert.ok(periodBox.x+periodBox.width<=captureBox.x);assert.ok(Math.abs(periodBox.y-captureBox.y)<10);

  for(const months of [3,6,12,1]){const before=await page.evaluate(()=>window.calls);await page.locator('#overview-period').click();await page.getByRole('option',{name:months+' '+t.monthUnit,exact:true}).click();await page.waitForFunction(before=>window.calls>before,before);await page.waitForFunction(()=>document.querySelector('[aria-busy]')?.getAttribute('aria-busy')==='false');assert.ok((await page.locator('#overview-period').textContent()).includes(String(months)));}
  assert.equal(await page.getByRole('button',{name:t.reload,exact:true}).count(),0);
  assert.equal(await page.getByText('Detail only',{exact:true}).count(),0);
  const balancePanel=page.getByTestId('balance-chart-panel'),statusPanel=page.getByTestId('account-status-panel');
  if(width>=1440){const left=await balancePanel.boundingBox(),right=await statusPanel.boundingBox();assert.ok(Math.abs(left.y-right.y)<1);assert.ok(Math.abs(left.height-right.height)<2);const plot=await balancePanel.locator('svg').boundingBox();assert.ok(plot.height>350,'chart fills the table height');assert.ok(Math.abs(plot.y+plot.height-(left.y+left.height-17))<3);const headers=await Promise.all([balancePanel.locator('[data-section-header]').boundingBox(),statusPanel.locator('[data-section-header]').boundingBox()]);assert.ok(Math.abs(headers[0].height-headers[1].height)<1);}
  const rowHeights=await statusPanel.locator('tr').evaluateAll(rows=>rows.map(row=>row.getBoundingClientRect().height));assert.ok(Math.max(...rowHeights)-Math.min(...rowHeights)<2,'account and AR/AP rows have uniform height '+JSON.stringify(rowHeights));assert.equal(await statusPanel.getByRole('link',{name:'Frankfurter'}).count(),0);
  await statusPanel.getByRole('button',{name:t.details,exact:true}).click();const yesterdayDialog=page.getByRole('dialog',{name:t.balances,exact:true});await yesterdayDialog.waitFor();await yesterdayDialog.getByText('2026-11-04',{exact:true}).waitFor();const amounts=await yesterdayDialog.locator('tbody tr').first().locator('td').allTextContents();assert.match(amounts[2],/123/);assert.match(amounts[5],/30/);assert.match(amounts[6],/153/);await yesterdayDialog.getByRole('button',{name:t.close,exact:true}).click();await yesterdayDialog.waitFor({state:'hidden'});
  const charts=page.getByTestId('cashflow-charts-panel');await page.getByTestId('cash-plan-panel').waitFor();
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
   const hoveredSegment=source.locator('[data-cashflow-item]').first();
   const itemKey=await hoveredSegment.getAttribute('data-cashflow-item');
   await hoveredSegment.dispatchEvent('pointerover',{pointerType:'mouse'});
   const assertEmphasis=async()=>{
    await page.waitForFunction(({kind,itemKey})=>{
     const rows=[...document.querySelectorAll('[data-cashflow-list="'+kind+'"] [data-cashflow-row]')];
     return rows.length>1&&rows.every(row=>Number(getComputedStyle(row).opacity)===(row.dataset.cashflowRow===itemKey?1:.3));
    },{kind,itemKey});
    assert.equal(await hoveredSegment.getAttribute('opacity'),'1');
    assert.equal(await source.locator('[data-cashflow-item]').nth(1).getAttribute('opacity'),'0.3');
   };
   await assertEmphasis();
   await hoveredSegment.focus();await assertEmphasis();
   await hoveredSegment.evaluate(el=>el.blur());
   await hoveredSegment.dispatchEvent('pointerout',{pointerType:'mouse'});
   await source.locator('svg').hover({position:{x:2,y:2}});
   await page.waitForFunction(kind=>[...document.querySelectorAll('[data-cashflow-list="'+kind+'"] [data-cashflow-row]')].every(row=>Number(getComputedStyle(row).opacity)===1),kind);
   const other=charts.locator('[data-cashflow-slot="'+(kind==='IN'?'OUT':'IN')+'"]');
   const bounds=await list.boundingBox(),target=await other.boundingBox();assert.ok(Math.abs(bounds.x-target.x)<2&&Math.abs(bounds.width-target.width)<2);assert.equal(await other.locator('[inert]').count(),1);
   await list.hover();await page.waitForTimeout(750);assert.ok(await list.isVisible());
   await list.evaluate(el=>{el.scrollTop=el.scrollHeight;});await list.hover();await page.waitForTimeout(100);assert.ok(await list.evaluate(el=>el.scrollTop)>0);
   assert.ok(Math.abs((await charts.boundingBox()).height-before.height)<2);
   const region=charts.locator('[data-cashflow-hover-region]');
   await region.scrollIntoViewIfNeeded();
   const leftSlot=await charts.locator('[data-cashflow-slot="IN"]').boundingBox(),rightSlot=await charts.locator('[data-cashflow-slot="OUT"]').boundingBox();
   await page.mouse.move((leftSlot.x+leftSlot.width+rightSlot.x)/2,Math.max(leftSlot.y,rightSlot.y)+20);
   await page.waitForTimeout(750);assert.ok(await list.isVisible(),'crossing the gap between the chart and list keeps the preview open');
   for(const edge of ['left','right','top','bottom']){
    await source.locator('[data-cashflow-chart]').hover();await list.waitFor();
    const box=await region.boundingBox();
    await page.mouse.move(edge==='left'?box.x-1:edge==='right'?box.x+box.width+1:box.x+box.width/2,edge==='top'?box.y-1:edge==='bottom'?box.y+box.height+1:box.y+box.height/2);
    await list.waitFor({state:'hidden',timeout:400});
    assert.equal(await charts.locator('[data-cashflow-list]').count(),0,'leaving the '+edge+' boundary dismisses the preview immediately');
    assert.ok((await source.locator('[data-cashflow-item]').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('opacity')))).every(value=>value==='1'),'leaving clears segment emphasis');
   }
   await source.locator('[data-cashflow-chart]').hover();await list.waitFor();
   await list.evaluate(el=>{el.scrollTop=0;});await list.getByRole('button').first().click();const dialog=page.getByRole('dialog');await dialog.waitFor();await dialog.getByRole('button',{name:t.close,exact:true}).click();await dialog.waitFor({state:'hidden'});await page.keyboard.press('Escape');
  }
  await page.getByRole('button',{name:t.capture,exact:true}).focus();await page.mouse.move(0,0);await page.waitForTimeout(750);
  await charts.locator('[data-cashflow-chart="in"]').hover();
  const financeName={ko:'재무 · 금융기관',en:'Finance · Financial Institution',vi:'Tài chính · Tổ chức tài chính'}[lang];
  await charts.locator('[data-cashflow-list="IN"]').getByRole('button',{name:financeName,exact:true}).click();
  const financeDialog=page.getByRole('dialog');await financeDialog.getByRole('heading',{name:t.in+' · '+financeName,exact:true}).waitFor();
  await financeDialog.getByText({ko:'자금 · 은행',en:'Funds · Banking',vi:'Vốn · Ngân hàng'}[lang],{exact:true}).waitFor();
  assert.equal(await financeDialog.locator('table').first().locator('tbody tr').count(),1,'multiple classifications do not duplicate the amount');
  const summary=financeDialog.locator('[data-cashflow-detail-summary]');
  assert.match(await summary.innerText(),/16,465,275/);
  assert.match(await summary.innerText(),/16,466,475/);
  assert.match(await summary.innerText(),/100(?:\.0)?%/);
  assert.equal(await financeDialog.locator('[data-cashflow-industry-detail] thead th').count(),3);
  assert.match(await financeDialog.locator('[data-cashflow-industry-detail] tfoot').innerText(),/16,465,275/);
  assert.match(await financeDialog.locator('[data-cashflow-entry-detail] tbody tr').first().innerText(),/100(?:\.0)?%/);
  assert.match(await financeDialog.locator('[data-cashflow-entry-detail] tfoot').innerText(),/VND[\s\S]*16,465,275/);
  assert.equal(await financeDialog.locator('[data-cashflow-entry-detail] thead th').count(),8);
  await financeDialog.getByRole('button',{name:t.close,exact:true}).click();
  await page.mouse.move(0,0);await page.waitForTimeout(750);
  const segment=charts.locator('[data-cashflow-chart="in"] [data-cashflow-item]').first();await segment.focus();
  const list=charts.locator('[data-cashflow-list="IN"]');await list.waitFor();await list.getByRole('button').first().focus();await page.keyboard.press('Escape');await list.waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>window.calls),readsBefore);
  if(lang==='ko'&&width===1440&&!process.argv.includes('--cashflow-detail-only')){const download=page.waitForEvent('download');await page.getByRole('button',{name:t.capture,exact:true}).click();const saved=await download;assert.equal(saved.suggestedFilename(),'account-overview-2026-11-05.png');assert.equal(await saved.failure(),null);}
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log(process.argv.includes('--outstanding-vnd-only')?'PASS: ko/en/vi desktop/mobile VND receivables, payables and customer credit totals; native-currency details and missing FX state.':process.argv.includes('--account-ledger-only')?'PASS: account ledger dialog, selected account/company/period, empty state and dismissal in ko/en/vi desktop/mobile.':'PASS: ko/en/vi desktop/mobile overview, cashflow card height, category breakdown, details and image download.');
}finally{await browser?.close();server.kill();unlinkSync(fixture);}
