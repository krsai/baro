import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const file='frontend/local-ai-remarks-test.html',port=43587;
assert.ok(!existsSync(file));
writeFileSync(file,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import SystemLocalAi from '/src/pages/App/system/SystemLocalAi';
import RemarkTranslations from '/src/components/RemarkTranslations';
import SystemAiQueue from '/src/pages/App/system/SystemAiQueue';
import TranslatedRemarkField from '/src/components/TranslatedRemarkField';
const root=createRoot(document.getElementById('root'));root.render(React.createElement(SystemLocalAi));
window.renderQueue=()=>root.render(React.createElement(SystemAiQueue));
window.renderReason=text=>root.render(React.createElement(RemarkTranslations,{kind:'CHANGE_REQUEST',id:'change-1',sourceText:text,languageCode:'ko'}));
window.renderField=(languageCode='ko',disabled=false,id='draft-1')=>root.render(React.createElement(TranslatedRemarkField,{kind:'INVOICE_DRAFT',id,languageCode,disabled,label:'Remark',value:'Header remark',onChange:event=>{window.changedRemark=event.target.value;}}));
window.renderFinancial=texts=>root.render(React.createElement(RemarkTranslations,{kind:'INVOICE_DRAFT',id:'draft-1',sourceTexts:texts,languageCode:'ko'}));
</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/local-ai-remarks-test.html`)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{if(window.clipboardFails)throw new Error('Clipboard unavailable');window.testClipboard=value;}}}));
  await page.route('**/src/utils/apiClient.js*',route=>route.fulfill({contentType:'application/javascript',body:`
export const activateRequestScope=()=>{},deactivateRequestScope=()=>{};export const API_BASE='https://api.example.test';export const buildQueryString=({orgId})=>'?orgId='+orgId;
const state={configured:false,counts:[]};export async function requestJSON(path,options={}){
if(path.startsWith('/local-ai/queue?')){
 if(options.method&&options.method!=='GET')throw Error('unexpected write');
 const query=new URLSearchParams(path.split('?')[1]),status=query.get('status');
 window.queueReads=(window.queueReads||0)+1;
 const rows=[{id:'1',kind:'SrAnalysis',company:'Example Co',orgId:1,status:'PENDING'},
  {id:'2',kind:'PurchaseReview',company:'Second Co',orgId:2,status:'FAILED',errorCode:'REVIEW_FAILED'}];
 return {lastSeenAt:new Date().toISOString(),pageSize:25,PENDING:1,FAILED:1,PROCESSING:0,
  rows:rows.filter(r=>status==='ALL'||r.status===status).map(row=>({...row,createdAt:new Date().toISOString(),attempts:1}))};
}
if(path.startsWith('/local-ai/remarks/INVOICE_DRAFT/'))return{rows:[{status:'READY',sourceText:'Header remark',translations:{ko:'헤더 비고',en:'Header translation',vi:'Ghi chú đầu'}},{status:'READY',sourceText:'Row remark',translations:{ko:'행 비고',en:'Row translation',vi:'Ghi chú dòng'}}]};
if(path.startsWith('/local-ai/remarks/'))return{status:'READY',sourceText:'Sai Giao Dich',translations:{ko:'거래 오류',en:'Incorrect transaction',vi:'Sai Giao Dich'}};
if(path==='/local-ai/connection'&&(!options.method||options.method==='GET'))window.reads=(window.reads||0)+1;
if(options.method==='POST'&&path.startsWith('/local-ai/connection')){state.configured=true;state.enabled=true;return{token:'a'.repeat(64)};}
if(options.method==='DELETE')state.enabled=false;
if(path.startsWith('/local-ai/test')){state.lastSeenAt=new Date().toISOString();state.test={status:'READY',model:'qwen2.5:0.5b',elapsedSeconds:12.4,translations:{ko:'운송비 USD 100',en:'Freight USD 100',vi:'Cước USD 100'}};}
return {...state};}` }));
  await page.route('**/src/context/AppContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:'export const useAppActions=()=>({showNotification(message){(window.testNotices??=[]).push(message);},removeNotification(){}});'}));
  await page.route('**/src/context/LanguageContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:"export const useLanguage=()=>({languageCode:'ko'});"}));
  await page.route('**/src/context/AuthContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({activeOrgId:1});'}));
  await page.route('**/src/components/AppPageContainer.jsx*',route=>route.fulfill({contentType:'application/javascript',body:'export default function Page({children,titleActions}){return [titleActions,children];}'}));
  await page.goto(`http://127.0.0.1:${port}/local-ai-remarks-test.html`);
  await page.getByRole('button',{name:'상태 새로고침'}).click();
  assert.equal(await page.evaluate(()=>window.reads),2);
  await page.getByRole('button',{name:'연결 키 발급 / 교체'}).click();
  const key=page.getByLabel('NAS 연결 키 (이 화면에서만 표시)');await key.waitFor();assert.equal(await key.getAttribute('type'),'password');
  assert.equal(await key.inputValue(),'a'.repeat(64));
  await page.getByRole('button',{name:'연결 키 복사',exact:true}).click();
  await page.getByRole('button',{name:'복사 완료',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.testClipboard),'a'.repeat(64));
  assert.equal(await key.getAttribute('type'),'password');
  await page.getByRole('button',{name:'키 표시',exact:true}).click();assert.equal(await key.getAttribute('type'),'text');
  await page.getByRole('button',{name:'연결 키 발급 / 교체'}).click();
  assert.equal(await key.getAttribute('type'),'password');
  await page.evaluate(()=>{window.clipboardFails=true;});
  await page.getByRole('button',{name:'연결 키 복사',exact:true}).click();
  await page.waitForFunction(hint=>window.testNotices?.some(message=>String(message).includes(hint)),'복사하지 못했습니다. 키 표시를 누른 뒤 키를 직접 선택해 복사하세요.');
  assert.equal(await page.getByRole('button',{name:'복사 완료',exact:true}).count(),0);
  assert.match(await page.getByLabel('1',{exact:true}).inputValue(),/baro-ai-worker:\/config/);
  assert.match(await page.getByLabel('3',{exact:true}).inputValue(),/--network container:ollama/);
  assert.ok(!(await page.getByLabel('3',{exact:true}).inputValue()).includes('a'.repeat(64)));
  assert.match(await page.getByLabel('업데이트 2',{exact:true}).inputValue(),/--configure-model qwen2\.5:0\.5b/);
  assert.equal(await page.getByLabel('업데이트 3',{exact:true}).inputValue(),'sudo docker restart baro-ai-worker');
  await page.getByRole('button',{name:'연결 번역 시험',exact:true}).click();
  await page.getByText('EN: Freight USD 100',{exact:true}).waitFor();
  await page.getByText('VI: Cước USD 100',{exact:true}).waitFor();
  await page.getByText('qwen2.5:0.5b',{exact:true}).waitFor();
  await page.getByText('소요 시간 (대기 포함): 12s',{exact:true}).waitFor();
  assert.equal(await page.getByRole('combobox').count(),0);
  await page.getByRole('button',{name:'연결 중지',exact:true}).click();
  assert.equal(await key.count(),0);
  await page.evaluate(()=>window.renderReason('Sai Giao Dich'));
  await page.getByText('EN: Incorrect transaction',{exact:true}).waitFor();
  await page.getByText('신청 사유 번역',{exact:true}).waitFor();
  await page.evaluate(()=>window.renderReason('Changed reason'));
  await page.waitForTimeout(100);assert.equal(await page.getByText('EN: Incorrect transaction',{exact:true}).count(),0);
  await page.evaluate(()=>window.renderFinancial(['Header remark','Row remark']));
  await page.getByText('EN: Header translation',{exact:true}).waitFor();
  await page.getByText('VI: Ghi chú dòng',{exact:true}).waitFor();
  await page.evaluate(()=>window.renderFinancial(['Unsaved header','Row remark']));
  await page.getByText('EN: Row translation',{exact:true}).waitFor();
  assert.equal(await page.getByText('EN: Header translation',{exact:true}).count(),0);
  await page.evaluate(()=>window.renderField());
  const remark=page.getByLabel('Remark',{exact:true});
  await page.waitForFunction(()=>document.querySelector('input')?.value==='\uD5E4\uB354 \uBE44\uACE0');
  await remark.focus();assert.equal(await remark.inputValue(),'Header remark');
  assert.equal(await page.evaluate(()=>window.changedRemark),undefined);
  await remark.press('Tab');assert.equal(await remark.inputValue(),'\uD5E4\uB354 \uBE44\uACE0');
  await page.evaluate(()=>window.renderField('en',true));
  await page.waitForFunction(()=>document.querySelector('input')?.value==='Header translation');
  assert.equal(await remark.isDisabled(),true);
  assert.equal(await page.getByText('\uD5E4\uB354 \uBE44\uACE0',{exact:true}).count(),0);
  await page.evaluate(()=>window.renderField('vi',true));
  await page.waitForFunction(()=>document.querySelector('input')?.value==='Ghi ch\u00fa \u0111\u1ea7u');
  await page.evaluate(()=>window.renderField('ko',true,null));
  assert.equal(await remark.inputValue(),'Header remark');
  assert.equal(await page.evaluate(()=>window.changedRemark),undefined);
  await page.evaluate(()=>window.renderQueue());
  await page.getByText('운송의뢰 판독',{exact:true}).waitFor();
  assert.equal(await page.locator('tbody tr').count(),2);
  await page.getByRole('button',{name:'실패 1'}).click();
  await page.getByText('REVIEW_FAILED').waitFor();
  assert.equal(await page.locator('tbody tr').count(),1);
  await page.getByRole('button',{name:'처리 중 0'}).click();
  await page.locator('[data-table-status="empty"]').waitFor();
  await page.getByRole('button',{name:'새로고침',exact:true}).click();
  await page.waitForFunction(()=>window.queueReads===4);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Local AI setup, private key, round-trip result and read-only queue filters passed on desktop/mobile.');
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
