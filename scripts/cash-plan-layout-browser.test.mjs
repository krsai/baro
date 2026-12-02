import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';

const file=path.resolve('frontend/cash-plan-layout-test.html');assert.ok(!existsSync(file));
writeFileSync(file,`<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline,Box}from'@mui/material';import{appThemes}from'/src/theme';import Widget from'/src/components/CashPlanWidget';
const query=new URLSearchParams(location.search),lang=query.get('lang'),theme=query.get('theme');
const base={asOf:'2026-12-02',currencyTotals:[{currencyCode:'VND',currentBalance:'25735649'}],cashPlan:[]};
const scenarios={empty:[],undated:[{direction:'IN',currencyCode:'VND',amount:'289839186',date:null},{direction:'OUT',currencyCode:'VND',amount:'10000000',date:'2026-11-30'}],scheduled:[{direction:'OUT',currencyCode:'VND',amount:'30000000',date:'2026-12-10'},{direction:'IN',currencyCode:'VND',amount:'100000000',date:'2026-12-15'}],many:Array.from({length:20},(_,i)=>({direction:'IN',currencyCode:'VND',amount:'1000000',date:'2026-12-'+String(i+3).padStart(2,'0')})),missing:[{direction:'IN',currencyCode:'USD',amount:'100',date:'2026-12-15'}]};
function App(){const[scenario,setScenario]=React.useState(query.get('scenario')||'undated');window.setScenario=setScenario;return React.createElement(ThemeProvider,{theme:appThemes[theme]},React.createElement(CssBaseline),React.createElement(Box,{sx:{maxWidth:700,m:1.5}},React.createElement(Widget,{data:{...base,cashPlan:scenarios[scenario]},code:'VND',languageCode:lang}),React.createElement(Box,{'data-testid':'after-card'},'After card')))}createRoot(document.getElementById('root')).render(React.createElement(App));
</script></body></html>`);
const port=43337,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/cash-plan-layout-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const width of [1440,700,460,390]){
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[];page.setDefaultTimeout(6000);page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${port}/cash-plan-layout-test.html?lang=${lang}&theme=${theme}`);
  const panel=page.getByTestId('cash-plan-panel'),chart=panel.getByTestId('account-balance-chart'),svg=chart.locator('svg');await panel.waitFor();
  const verifyBounds=async(many=false)=>{
   const card=await panel.boundingBox();
   if(await svg.count()){const frame=await panel.getByTestId('cash-plan-chart-frame').boundingBox(),plot=await svg.boundingBox();assert.ok(plot.y>=frame.y&&plot.y+plot.height<=frame.y+frame.height+1,'chart stays within its allocated height');}
   assert.ok((await page.getByTestId('after-card').boundingBox()).y>=card.y+card.height-1);
   assert.equal(await panel.evaluate(el=>el.scrollWidth>el.clientWidth+1),false,'no clipped horizontal content');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   assert.ok(card.height<(many?560:width>460?360:460),'compact card even with all exceptions');
  };
  await page.getByTestId('cash-plan-exceptions').waitFor();await verifyBounds();
  assert.equal(await svg.count(),0,'no flat chart implies a forecast when no schedules are dated');
  assert.ok((await panel.getByTestId('cash-plan-risk').innerText()).includes('12-02'),'flat forecast minimum uses first date');
  const metrics=panel.locator('[data-plan-metric]'),a=await metrics.nth(0).boundingBox(),b=await metrics.nth(2).boundingBox();
  assert.equal(Math.abs(a.y-b.y)<2,width>484,'summary follows the card width, not the viewport');
  const excluded=await panel.getByTestId('cash-plan-exceptions').innerText();assert.match(excluded,/289,839,186/);assert.match(excluded,/10,000,000/);
  await page.evaluate(()=>window.setScenario('scheduled'));await page.getByTestId('cash-plan-schedule').waitFor();await svg.waitFor();
  assert.equal(await panel.getByTestId('balance-chart-tooltip').count(),0,'no permanent tooltip obscures the forecast');
  const table=page.getByTestId('cash-plan-schedule');assert.equal(await table.locator('tbody tr').count(),2);
  assert.match(await table.locator('tbody tr').first().innerText(),/12-10/);assert.match(await table.locator('tbody tr').first().innerText(),/-.*4,264,351/);
  const frame=await panel.getByTestId('cash-plan-chart-frame').boundingBox(),tableBox=await table.boundingBox();assert.ok(tableBox.y>=frame.y+frame.height-1,'schedule never overlaps chart labels');
  assert.equal(await panel.getByTestId('cash-plan-exceptions').count(),0,'zero exception rows are omitted');
  await page.waitForFunction(()=>{const svg=document.querySelector('[data-testid="account-balance-chart"] svg'),box=svg.getBoundingClientRect();return Math.abs(svg.viewBox.baseVal.width-box.width)<1&&Math.abs(svg.viewBox.baseVal.height-box.height)<1;});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const cursor=await svg.evaluate(el=>{const point=el.createSVGPoint(),line=el.querySelector('[data-balance-line]');const coordinates=line.points.getItem(26);point.x=coordinates.x;point.y=coordinates.y;const screen=point.matrixTransform(el.getScreenCTM());return{x:screen.x,y:screen.y};});
  await page.mouse.move(cursor.x,cursor.y);const tip=panel.getByTestId('balance-chart-tooltip');await tip.waitFor();assert.match(await tip.innerText(),/2026-12-15/);assert.match(await tip.innerText(),/100,000,000/);
  await svg.focus();await page.keyboard.press('ArrowLeft');assert.match(await tip.innerText(),/2026-12-14/);
  await page.mouse.move(0,0);await svg.blur();
  await page.evaluate(()=>window.setScenario('many'));await page.waitForFunction(()=>document.querySelectorAll('[data-testid="cash-plan-schedule"] tbody tr').length===20);
  assert.ok(await table.evaluate(el=>el.scrollHeight>el.clientHeight));await table.evaluate(el=>{el.scrollTop=el.scrollHeight;});assert.ok(await table.evaluate(el=>el.scrollTop>0));await verifyBounds(true);
  await page.evaluate(()=>window.setScenario('empty'));await page.getByTestId('cash-plan-empty').waitFor();assert.equal(await panel.getByTestId('cash-plan-exceptions').count(),0);
  await page.evaluate(()=>window.setScenario('missing'));await svg.waitFor({state:'detached'});assert.match(await panel.locator('[data-plan-metric="closing"]').innerText(),/—/);
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS cash plan compact layout: ko/en/vi, standard/compact, wide/narrow cards, no chart overlap, daily balances, scroll, unknown FX and pointer/keyboard details.');
}finally{await browser?.close();server.kill();unlinkSync(file);}
