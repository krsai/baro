import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync,writeFileSync,unlinkSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
const fixture=path.resolve('frontend/invoice-workflow-acceptance.html');assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<!doctype html><html><head><meta charset="UTF-8"></head><body><div id="root"></div><script type="module">
import {buildFactoryMonthCapacityBoardRows} from '/src/pages/App/assign/utils/factoryMonthCapacity.js';import React from 'react';import{createRoot}from'react-dom/client';import{DndContext}from'@dnd-kit/core';import Board from '/src/pages/App/assign/components/FactoryMonthCapacityBoard.jsx';import SearchPanel from '/src/components/SearchPanel.jsx';import {AssignmentStatusFilter} from '/src/components/CompletionFilter.jsx';import {LanguageContext} from '/src/context/LanguageContext.jsx';
const base={factoryId:'1',orderNo:'PO-1',quantity:100,isCompleted:true,queueStatus:'completed'};
const closed={...base,id:'closed',label:'ARCHIVED-STYLE',isManagementClosed:true};
const diagnostics=buildFactoryMonthCapacityBoardRows({factoryScopes:[{id:'1',name:'FACTORY'}],assignments:[],planningMonthKeys:['2026-10'],visibleMonthKeys:['2026-10'],holidaySet:new Set(),todayDateKey:'2026-10-01',backendRows:[{factoryId:1,monthKey:'2026-10',progressUnknownAssignmentCount:2,progressUnknownAssignments:[{id:'outside',orderNo:'PO-OUTSIDE',label:'OUTSIDE-STYLE',progressUnknownReason:'INVALID_PROCESS',isProgressUnknown:true},{id:'unknown',orderNo:'PO-CHECK',label:'CHECK-STYLE',progressUnknownReason:'MISSING_ST',isProgressUnknown:true}]}]})[0];
const open={...base,id:'open',label:'UNBILLED-STYLE',isManagementClosed:false};
function App(){const[searchTerm,setSearchTerm]=React.useState('UNBILLED');window.clearTestSearch=()=>setSearchTerm('');const[assignmentStatus,setAssignmentStatus]=React.useState('incomplete');const row={factoryId:'1',factoryName:'FACTORY',headcount:1,months:[],progressUnknownAssignmentCount:2,progressUnknownAssignments:diagnostics.progressUnknownAssignments,queuedAssignments:[{...base,id:'active',label:'ACTIVE-EXCLUDED',isCompleted:false,isManagementClosed:true,queueStatus:'queued'},{id:'unknown',label:'S-CODE',orderNo:'PO-CHECK',isProgressUnknown:true,quantity:100}],reviewRequiredAssignments:[],zeroQuantityOverflowAssignments:[],completedAssignments:[closed,open]};return React.createElement(DndContext,null,React.createElement(SearchPanel,{filters:React.createElement(AssignmentStatusFilter,{value:assignmentStatus,onChange:setAssignmentStatus})}),React.createElement(Board,{rows:[row],monthKeys:['2026-10'],assignmentStatus,searchTerm,languageCode:window.testLang}));}
createRoot(document.getElementById('root')).render(React.createElement(LanguageContext.Provider,{value:{languageCode:window.testLang}},React.createElement(App)));</script></body></html>`);
const port=43229,vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch('http://127.0.0.1:'+port+'/invoice-workflow-acceptance.html')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi']){
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});await page.addInitScript(lang=>{window.testLang=lang;},lang);
  page.setDefaultTimeout(6000);await page.goto('http://127.0.0.1:'+port+'/invoice-workflow-acceptance.html');await page.getByText('FACTORY',{exact:true}).waitFor(); await page.locator('details').getByText('PO-CHECK / CHECK-STYLE',{exact:true}).waitFor();
  await page.locator('details').getByText('PO-OUTSIDE / OUTSIDE-STYLE',{exact:true}).waitFor();
  const details=page.locator('details');
  assert.equal(await details.getByText('S-CODE',{exact:false}).count(),0);
  await details.getByText({ko:'공정별 내역이 비어',en:'no process breakdown',vi:'thiếu chi tiết từng công đoạn'}[lang]).waitFor();
  await details.getByText({ko:'스타일 공정의 연결',en:'Process links',vi:'liên kết công đoạn'}[lang]).waitFor();
  assert.equal(await page.locator('details').getByRole('button').count(),1);
  await page.locator('details').getByRole('button').click();
  const target=page.locator('[data-assignment-review-id="unknown"]');await target.waitFor();await page.waitForFunction(()=>document.activeElement?.getAttribute('data-assignment-review-id')==='unknown');
  assert.equal(await target.locator('.MuiChip-colorWarning').count(),1);await page.evaluate(()=>window.clearTestSearch());
  const filter=page.locator('[data-search-panel]').getByRole('combobox');
  await page.getByText('ACTIVE-EXCLUDED',{exact:true}).waitFor();
  for (const [step,include] of [false,true,true,false].entries()) {
    for (const style of ['ARCHIVED-STYLE','UNBILLED-STYLE']) {
      assert.equal(await page.getByText(style,{exact:true}).count(),Number(include));
    }
    assert.equal(await page.getByText('ACTIVE-EXCLUDED',{exact:true}).count(),Number(step!==2));
    if(step===3) break;
    await filter.click();
    await page.getByRole('option').nth((step+1)%3).click();
  }
  for(const width of [768,390]){await page.setViewportSize({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);}
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Invoice workflow browser passed ko/en/vi: production completion toggle independent of invoice status and responsive layouts.');
}finally{await browser?.close();vite.kill();unlinkSync(fixture);}
