import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const file='frontend/all-approval-translations-test.html',port=43589;
assert.ok(!existsSync(file));
writeFileSync(file,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import ApprovalTranslations from '/src/components/ApprovalTranslations';
window.orgId=1;const root=createRoot(document.getElementById('root'));
window.renderApproval=(kind,languageCode='ko',reason='Original reason')=>root.render(React.createElement(React.Fragment,null,React.createElement('p',{'data-testid':'saved-original'},reason),React.createElement(ApprovalTranslations,{kind,id:'test',languageCode,sourceVersion:{reason}})));
window.renderReason=(languageCode='ko',reason='Original reason')=>root.render(React.createElement(ApprovalTranslations,{kind:'EXPENSE_REQUEST',id:'test',languageCode,sourceVersion:{reason},renderReason:text=>React.createElement('p',{'data-testid':'selected-reason'},text)}));
window.renderApproval('WORK_TIME');</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/all-approval-translations-test.html`)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/src/context/AuthContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({activeOrgId:window.orgId});'}));
  await page.route('**/src/utils/apiClient.js*',route=>route.fulfill({contentType:'application/javascript',body:`
export const buildQueryString=({orgId})=>'?orgId='+orgId;
export async function requestJSON(path){window.translationReads=(window.translationReads||0)+1;if(path.includes('orgId=2')){const e=new Error('Forbidden');e.status=403;throw e;}if(window.translationMode==='REQUEST_ERROR')throw new Error('Translation lookup unavailable');return{rows:[{status:window.translationMode||'READY',sourceText:'Original reason',translations:{ko:'한국어 번역',en:'English translation',vi:'Bản dịch tiếng Việt'}},{status:'READY',sourceText:'Other revision',translations:{ko:'OLD',en:'OLD',vi:'OLD'}}]};}` }));
  await page.goto(`http://127.0.0.1:${port}/all-approval-translations-test.html`);
  for(const languageCode of ['ko','en','vi'])for(const kind of ['EXPENSE_REQUEST','CHANGE_APPROVAL','EXPENSE_DELETION','WORK_TIME','INVENTORY','MATERIAL']){
   await page.evaluate(({kind,languageCode})=>window.renderApproval(kind,languageCode),{kind,languageCode});
   await page.getByText('EN: English translation',{exact:true}).waitFor();
   await page.getByText('VI: Bản dịch tiếng Việt',{exact:true}).waitFor();
   assert.equal(await page.getByText('EN: OLD',{exact:true}).count(),0);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  }
  // Translation waits/failures affect only the translation panel. The saved
  // original remains visible, and a later poll displays completion by itself.
  await page.clock.install();
  await page.evaluate(()=>{window.translationMode='PENDING';window.renderApproval('WORK_TIME');});
  await page.getByText('번역 대기 / 처리 중',{exact:true}).waitFor();
  assert.equal(await page.getByTestId('saved-original').textContent(),'Original reason');
  const reads=await page.evaluate(()=>{window.translationMode='PROCESSING';Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});return window.translationReads;});
  await page.clock.fastForward(15000);
  assert.equal(await page.evaluate(()=>window.translationReads),reads);
  await page.evaluate(()=>{delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'));});
  await page.waitForFunction(n=>window.translationReads===n+1,reads);
  await page.clock.fastForward(10001);
  assert.equal(await page.getByTestId('saved-original').textContent(),'Original reason');
  await page.evaluate(()=>{window.translationMode='READY';});
  await page.clock.fastForward(10001);
  await page.getByText('EN: English translation',{exact:true}).waitFor();
  await page.evaluate(()=>{window.translationMode='FAILED';window.renderApproval('MATERIAL');});
  await page.getByText('번역 실패',{exact:true}).waitFor();
  assert.equal(await page.getByTestId('saved-original').textContent(),'Original reason');
  await page.evaluate(()=>{window.translationMode='REQUEST_ERROR';window.renderApproval('INVENTORY');});
  await page.getByText('번역을 불러오지 못했습니다.',{exact:true}).waitFor();
  assert.equal(await page.getByTestId('saved-original').textContent(),'Original reason');
  await page.evaluate(()=>{window.translationMode='READY';});
  await page.clock.resume();
  await page.evaluate(()=>window.renderApproval('WORK_TIME','ko','Changed reason'));
  await page.waitForTimeout(100);assert.equal(await page.locator('.approval-translations').count(),0);
  await page.evaluate(()=>{window.orgId=2;window.renderApproval('WORK_TIME');});
  await page.waitForTimeout(100);assert.equal(await page.locator('.approval-translations').count(),0);
  await page.evaluate(()=>{window.orgId=1;window.translationMode='READY';});
  for(const [lang,text] of [['ko','한국어 번역'],['en','English translation'],['vi','Bản dịch tiếng Việt']]){
   await page.evaluate(lang=>window.renderReason(lang),lang);
   await page.getByTestId('selected-reason').filter({hasText:text}).waitFor();
   assert.equal(await page.locator('.approval-translations').count(),0);
   assert.equal(await page.locator('p').count(),1);
  }
  await page.evaluate(()=>window.renderReason('ko','Changed reason'));
  assert.equal(await page.getByTestId('selected-reason').textContent(),'Changed reason');
  await page.evaluate(()=>{window.orgId=2;window.renderReason();});
  assert.equal(await page.getByTestId('selected-reason').textContent(),'Original reason');
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('All six approval families: KO/EN/VI desktop/mobile translations, stale-source filtering and company switch isolation passed.');
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
