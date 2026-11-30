import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const file='frontend/work-log-ct-loading-test.html',port=43534;
assert.ok(!existsSync(file));
writeFileSync(file,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import theme from'/src/theme';import Work from'/src/pages/App/work/WorkDetail';
createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(MemoryRouter,null,React.createElement(Work,{onSave:async()=>({})}))));</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
const ctMessages=messages=>messages.filter(message=>/CT가 저장된|CT 미저장/.test(message));
try{
 for(let i=0;i<150;i++){try{if((await fetch(`http://127.0.0.1:${port}/work-log-ct-loading-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const width of [1440,390])for(const outcome of ['ct','empty','failed']){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  const stub=(pattern,body)=>page.route(pattern,route=>route.fulfill({contentType:'application/javascript',body}));
  await stub('**/src/context/AuthContext.jsx*','export const useAuth=()=>({activeOrgId:1,activeOrgRole:"ADMIN"});');
  await stub('**/src/context/LanguageContext.jsx*','export const useLanguage=()=>({languageCode:"ko"});');
  await stub('**/src/context/AppContext.jsx*',`window.notices=[];const actions={showNotification:message=>window.notices.push(String(message)),removeNotification:()=>{},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{},markTabChanged:()=>{},clearTabChanged:()=>{}};export const useAppActions=()=>actions;`);
  await stub('**/src/utils/attributeApi.js*','export const fetchProcessAttributes=async()=>[];');
  await stub('**/src/pages/App/work/workLogStorage.js*',`export const loadWorkLogContext=()=>new Promise((resolve,reject)=>{window.pendingContext={resolve,reject};});`);
  await page.route('**/factories?*',route=>route.fulfill({json:[{id:1,name:'HANOI',wagePerSecond:1}]}));
  await page.goto(`http://127.0.0.1:${port}/work-log-ct-loading-test.html`);
  await page.waitForFunction(()=>window.pendingContext);
  // Observe real notifications while the context response is deliberately held.
  await page.waitForTimeout(300);
  assert.deepEqual(ctMessages(await page.evaluate(()=>window.notices)),[],`${outcome}: pending context must not produce missing CT`);
  const save=page.getByRole('button',{name:/^(저장|Save|Lưu)$/,exact:true});assert.equal(await save.isDisabled(),true);
  await page.evaluate(outcome=>{
   if(outcome==='failed'){window.pendingContext.reject(Error('Offline fixture'));return;}
   window.pendingContext.resolve({factory:{id:1,name:'HANOI'},workers:[{id:1,name:'Worker A'}],assignments:outcome==='ct'?[{id:10,dbId:10,styleId:1,styleName:'Style A',factoryId:1,assignmentCtSnapshot:{quantity:100,assignmentCtTotalSeconds:1000,pieceCtTotalSeconds:10}}]:[]});
  },outcome);
  if(outcome==='failed'){
   await page.waitForFunction(()=>window.notices.length>0);
   assert.equal(await save.isDisabled(),true);
  }else await page.waitForFunction(()=>{const buttons=[...document.querySelectorAll('button')];return buttons.some(button=>/^(저장|Save|Lưu)$/.test(button.textContent)&&!button.disabled);});
  await page.waitForTimeout(150);
  const warnings=ctMessages(await page.evaluate(()=>window.notices));
  if(outcome==='empty')assert.equal(warnings.length,1,'successful empty context produces one genuine warning');else assert.deepEqual(warnings,[],`${outcome} is not a missing CT result`);
  assert.deepEqual(errors,[]);await page.close();console.log('PASS CT context state',width,outcome);
 }
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
