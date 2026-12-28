import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const html='frontend/work-period-test.html',port=43545;
assert.ok(!existsSync(html));
writeFileSync(html,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import theme from'/src/theme';import Work from'/src/pages/App/work/WorkDetail';
const factory={id:1,name:'HANOI',wagePerSecond:1},plan={id:10,dbId:10,styleId:1,styleRefId:1,styleCode:'STYLE',styleName:'STYLE',factoryId:1,assignmentQuantity:100,assignmentCtSnapshot:{quantity:100,pieceCtTotalSeconds:10,assignmentCtTotalSeconds:1000,processes:[{styleProcessId:20,processCode:'SEW',name:'Sewing',pieceCtSeconds:10}]}};
const log={id:50,factoryId:1,factoryName:'HANOI',workDate:'2026-12-22',coverageStartDate:'2026-12-22',coverageEndDate:'2026-12-22',records:[{id:60,workerId:7,workerName:'Worker A',styleId:1,styleCode:'STYLE',styleProcessId:20,processCode:'SEW',processName:'Sewing',quantity:12,assignmentPlanId:10}]};
const context={factory,workers:[{id:7,name:'Worker A'}],assignments:[plan]};window.fixtureContext=context;window.saved=[];
createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(MemoryRouter,null,React.createElement(Work,{initialLog:new URLSearchParams(location.search).has('new')?{...log,id:null,records:[]}:log,initialContext:context,onSave:async payload=>{window.saved.push(payload);return{id:50};}}))));</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/work-period-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const stub=(pattern,body)=>page.route(pattern,r=>r.fulfill({contentType:'application/javascript',body}));
  await stub('**/src/context/AuthContext.jsx*','export const useAuth=()=>({activeOrgId:1,activeFactoryId:1,activeOrgRole:"ADMIN"});');
  await stub('**/src/context/LanguageContext.jsx*','export const useLanguage=()=>({languageCode:"en"});');
  await stub('**/src/context/AppContext.jsx*','const actions={showNotification:()=>{},removeNotification:()=>{},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{},markTabChanged:()=>{},clearTabChanged:()=>{}};export const useAppActions=()=>actions;');
  await stub('**/src/utils/attributeApi.js*','export const fetchProcessAttributes=async()=>[];');
  await stub('**/src/pages/App/work/workLogStorage.js*','export const loadWorkLogContext=async()=>window.fixtureContext;');
  await page.route('**/factories?*',r=>r.fulfill({json:[{id:1,name:'HANOI',wagePerSecond:1}]}));
  await page.goto(`http://127.0.0.1:${port}/work-period-test.html${width===390?'?new=1':''}`);
  if(width===390){
    for(const [label,value] of [['Worker','Worker A'],['Style','STYLE'],['Process','SEW']]){
      const input=page.getByRole('textbox',{name:label,exact:true});await input.fill(value);await input.press('Enter');
    }
    await page.getByLabel(/Production.*pcs/i).first().fill('12');
  }
  assert.equal(await page.getByTestId('work-entry-start').count(),0);
  const note=page.getByTestId('work-note').locator('textarea').first();await note.fill('Keep Note');
  const save=page.getByRole('button',{name:'Save',exact:true});
  const restoreDate=async id=>{
    const day=page.getByTestId(id).getByRole('spinbutton').nth(2);
    await day.click();await day.press('Delete');
    assert.ok(await save.isDisabled(),'partial '+id+' should block saving');
    await day.fill('22');
    assert.ok(await save.isEnabled());
    assert.equal(await note.inputValue(),'Keep Note');
  };
  await restoreDate('work-entry-end');
  await save.click();await page.waitForFunction(()=>window.saved.length===1);
  assert.equal(await page.evaluate(()=>window.saved[0].entryMode),'daily');
  await page.getByRole('button',{name:/Enter a period/i}).click();
  await restoreDate('work-entry-start');
  for(const [id,label,day] of [['work-entry-start','Work Start Date','1'],['work-entry-end','Work End Date','23']]){
    await page.getByTestId(id).getByRole('button').click();const calendar=page.getByRole('dialog',{name:label,exact:true});
    await calendar.getByRole('gridcell',{name:day,exact:true}).click();
    if(await calendar.getByRole('button',{name:'OK',exact:true}).count())await calendar.getByRole('button',{name:'OK',exact:true}).click();
    await calendar.waitFor({state:'hidden'});
  }
  await save.click();await page.waitForFunction(()=>window.saved.length===2);
  const period=await page.evaluate(()=>window.saved[1]);assert.equal(period.coverageStartDate,'2026-12-01');assert.equal(period.coverageEndDate,'2026-12-23');assert.equal(period.entryMode,'period_summary');
  assert.equal(period.records[0].quantity,12);assert.equal(period.records[0].workerId,7);assert.equal(period.totalCtSeconds,120);
  assert.equal(await note.inputValue(),'Keep Note');
  await page.getByRole('button',{name:/Use end date only/i}).click();assert.equal(await page.getByTestId('work-entry-start').count(),0);
  await save.click();await page.waitForFunction(()=>window.saved.length===3);
  const daily=await page.evaluate(()=>window.saved[2]);assert.equal(daily.coverageStartDate,'2026-12-23');assert.equal(daily.coverageEndDate,'2026-12-23');assert.equal(daily.records[0].quantity,12);
  assert.deepEqual(errors,[]);await page.close();console.log('PASS daily default → explicit period → daily, preserving quantities and note',width);
 }
}finally{await browser?.close();server.kill();if(existsSync(html))unlinkSync(html);}
