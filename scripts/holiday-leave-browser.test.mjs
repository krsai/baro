import assert from 'node:assert/strict';
import {writeFileSync,unlinkSync,existsSync} from 'node:fs';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {chromium} from 'playwright-core';
const html='frontend/holiday-leave-test.html',jsx='frontend/holiday-leave-test.jsx';
writeFileSync(html,'<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/holiday-leave-test.jsx"></script>');
writeFileSync(jsx,`import {LanguageProvider,useLanguage} from '/src/context/LanguageContext.jsx';function Switch(){window.switchLanguage=useLanguage().setLanguageCode;return null;}import React from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter} from 'react-router-dom';import {ThemeProvider,CssBaseline} from '@mui/material';import theme from '/src/theme';import Page from '/src/pages/App/Holiday';createRoot(document.getElementById('root')).render(<MemoryRouter><ThemeProvider theme={theme}><CssBaseline/><LanguageProvider><Switch/><Page/></LanguageProvider></ThemeProvider></MemoryRouter>);`);
const port=43295,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${path.basename(html)}`)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi']){
  const page=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Ho_Chi_Minh'}),errors=[];page.setDefaultTimeout(10000);page.on('pageerror',error=>errors.push(error.message));
  const mock=(pattern,body)=>page.route(pattern,route=>route.fulfill({contentType:'application/javascript',body}));

  await mock('**/src/context/AuthContext.jsx*','export const useAuth=()=>({activeOrgId:1,activeOrgRole:"ADMIN"});');
  await mock('**/src/context/AppContext.jsx*','const actions={navigateToPath:(path)=>{window.navigation=path;},showNotification:(message)=>{window.notice=message;}};export const useAppActions=()=>actions;');
  await mock('**/src/hooks/useUnsavedChanges*','export default dirty=>{window.holidayDirty=dirty;};');
  await mock('**/src/utils/apiClient.js*',`export const buildQueryString=o=>'?' + new URLSearchParams(Object.entries(o).filter(([,v])=>v!==undefined));let holidays=JSON.parse(sessionStorage.getItem('holidayFixture')||'null')||Array.from({length:7},(_,i)=>({holidayDate:i===6?'2099-01-01':'2026-11-0'+(i+2),isPaid:i!==3}));const employees=[{id:1,name:'Worker',employeeNo:'W001'}];const balance=()=>({year:2026,granted:12,used:1,remaining:11,grants:[],leaves:[{id:'leave-1',leaveDate:'2026-11-04',kind:'ANNUAL',reason:'Vacation',counted:true}]});export async function requestJSON(url,options={}){if(url.startsWith('/holidays')){window.holidayRequests=(window.holidayRequests||0)+1;if(options.method==='PUT'){window.holidayPayload=JSON.parse(options.body);holidays=window.holidayPayload.holidayDetails;sessionStorage.setItem('holidayFixture',JSON.stringify(holidays));}return holidays;}if(url.startsWith('/employee-leaves'))return {employees,balance:url.includes('employeeId=1')?balance():null};if(url.includes('/leaves')||url.includes('/leave-grants')){window.leavePayload={url,...JSON.parse(options.body)};return balance();}throw Error(url);}`);
  await page.addInitScript(language=>localStorage.setItem('baro_language_override',language),lang);
  await page.clock.setFixedTime(new Date('2026-12-29T05:00:00Z'));
  await page.goto(`http://127.0.0.1:${port}/${path.basename(html)}?lang=${lang}`,{timeout:45000});
  const paid={ko:'유급 휴무',en:'Paid holiday',vi:'Nghỉ có lương'}[lang],unpaid={ko:'무급 휴무',en:'Unpaid holiday',vi:'Nghỉ không lương'}[lang],save={ko:'저장',en:'Save',vi:'Luu'}[lang];
  const holidays=page.locator('[data-holiday-list] .MuiChip-root');
  await holidays.first().waitFor();
  const arrows=page.locator('.MuiPickersArrowSwitcher-root button');
  await arrows.last().click();
  assert.equal(await holidays.count(),0);
  await arrows.first().click();
  await holidays.first().waitFor();
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:1000});
    const boxes=await holidays.evaluateAll(nodes=>nodes.map(node=>{
      const {left,top,width}=node.getBoundingClientRect();
      return {left,top,width,icon:node.querySelector('.MuiChip-deleteIcon').getBoundingClientRect().right};
    }));
    assert.equal(boxes.length,6);
    const columns=boxes.filter(box=>box.top===boxes[0].top).length;
    if(width===390)assert.equal(columns,1);
    else assert.ok(columns>1 && columns<6);
    for(const [i,box] of boxes.entries()){
      const first=boxes[i%columns];
      assert.ok(Math.abs(box.left-first.left)<1 && Math.abs(box.icon-first.icon)<1);
      assert.ok(box.left+box.width<=width+1);
    }
  }
  await page.setViewportSize({width:1440,height:1000});
  await page.getByText(new RegExp(paid+' ·')).first().click();await page.getByRole('combobox').click();await page.getByRole('option',{name:unpaid,exact:true}).click();
  const saveButton=page.getByRole('button',{name:save,exact:true});
  await holidays.nth(1).locator('.MuiChip-deleteIcon').click();
  await page.getByRole('gridcell',{name:'12',exact:true}).click();
  await page.getByRole('combobox').locator('xpath=../../..').locator('button').last().click();
  const before=await holidays.allTextContents();
  assert.ok(before.some(label=>label.includes('2026-11-12')));
  assert.ok(!before.some(label=>label.includes('2026-11-03')));
  const reads=await page.evaluate(()=>window.holidayRequests);
  for(const code of ['en','vi','ko',lang]){
    await page.evaluate(code=>window.switchLanguage(code),code);
    await page.waitForFunction(code=>document.documentElement.lang===code,code);
    assert.equal(await page.evaluate(()=>window.holidayRequests),reads,'language must not reload or save holidays');
    assert.match(await holidays.first().innerText(),new RegExp({ko:'무급 휴무',en:'Unpaid holiday',vi:'Nghỉ không lương'}[code]));
    assert.equal(await page.evaluate(()=>window.holidayDirty),true);
    assert.equal(await holidays.count(),6);
    assert.ok((await holidays.allTextContents()).every(label=>label.includes("2026-")));
    assert.equal(await page.locator('.MuiDateCalendar-root .Mui-selected').innerText(),'12');
  }
  assert.deepEqual(await holidays.allTextContents(),before);
  assert.equal(await saveButton.isEnabled(),true);
  assert.equal(await page.evaluate(()=>window.holidayPayload),undefined);
  await saveButton.click();await page.waitForFunction(()=>window.holidayPayload?.holidayDetails[0].isPaid===false);
  assert.equal(await page.evaluate(()=>window.holidayDirty),false);
  assert.deepEqual(await page.evaluate(()=>window.holidayPayload.holidayDetails.map(row=>row.holidayDate)),['2026-11-02','2026-11-04','2026-11-05','2026-11-06','2026-11-07','2026-11-12','2099-01-01']);
  await page.reload();await page.getByText(new RegExp(unpaid+' ·')).first().waitFor();assert.equal(await page.evaluate(()=>window.leavePayload),undefined);
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Holiday UI: ko/en/vi unsaved language switch, additions, deletions, pay status, explicit save/reload and mobile passed.');
}finally{await browser?.close();server.kill();for(const file of[html,jsx])if(existsSync(file))unlinkSync(file);}
