import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const file='frontend/employee-annual-leave-test.html',port=43589;
assert.ok(!existsSync(file));
writeFileSync(file,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from'react';import{createRoot}from'react-dom/client';import Leave from'/src/components/EmployeeAnnualLeave';
const root=createRoot(document.getElementById('root'));window.showEmployee=(orgId,employeeId)=>root.render(React.createElement(Leave,{orgId,employeeId,languageCode:new URLSearchParams(location.search).get('lang')}));window.showEmployee(1,1);
</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/employee-annual-leave-test.html`)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[],methods=[];page.on('pageerror',error=>errors.push(error.message));
  let slow=false,release,failed=true;
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'};
  await page.route('**/employees/*/annual-leave?*',async route=>{
   methods.push(route.request().method());const id=Number(new URL(route.request().url()).pathname.split('/')[2]);
   if(id===1&&slow){await new Promise(resolve=>{release=resolve;});return route.fulfill({headers,json:{employeeId:1,year:2026,remaining:99}});}
   if(id===3&&failed)return route.fulfill({headers,status:503,json:{error:'Unavailable'}});
   return route.fulfill({headers,json:{employeeId:id,year:2026,remaining:id===1?13.5:id===20?3:0}});
  });
  await page.goto(`http://127.0.0.1:${port}/employee-annual-leave-test.html?lang=${lang}`);
  const card=page.getByTestId('employee-annual-leave');await card.getByText(/^13\.5 /).waitFor();
  assert.equal(await page.locator('input,textarea,select').count(),0);assert.equal(await page.getByRole('button').count(),0);
  slow=true;const oldRequest=page.waitForRequest(req=>req.url().includes('/employees/1/annual-leave'));
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('baro:workspace-data-changed',{detail:{orgId:1,topics:['work-time']}})));await oldRequest;
  await page.evaluate(()=>window.showEmployee(2,20));await card.getByText(/^3 /).waitFor();
  const oldResponse=page.waitForResponse(response=>response.url().includes('/employees/1/annual-leave'));release();await oldResponse;
  await card.getByText(/^3 /).waitFor();assert.equal(await card.getByText(/^99 /).count(),0);
  await page.evaluate(()=>window.showEmployee(2,3));await card.getByRole('button').waitFor();assert.equal(await card.getByText(/^0 /).count(),0);
  failed=false;await card.getByRole('button').click();await card.getByText(/^0 /).waitFor();
  assert.ok(methods.every(method=>method==='GET'));assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Employee annual leave: read-only balance, half days, company/employee switches, stale response isolation, failure and retry passed in ko/en/vi desktop/mobile.');
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
