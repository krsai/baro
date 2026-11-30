import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const file='frontend/local-ai-remarks-test.html',port=43587;
assert.ok(!existsSync(file));
writeFileSync(file,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import LocalAiSettings from '/src/components/LocalAiSettings';
const root=createRoot(document.getElementById('root'));window.renderCompany=id=>root.render(React.createElement(LocalAiSettings,{key:id,orgId:id,languageCode:'ko'}));window.renderCompany(7);
</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/local-ai-remarks-test.html`)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/src/utils/apiClient.js*',route=>route.fulfill({contentType:'application/javascript',body:`
export const API_BASE='https://api.example.test';export const buildQueryString=({orgId})=>'?orgId='+orgId;
const companies={};export async function requestJSON(path,options={}){const id=path.split('orgId=')[1];const state=companies[id]||={configured:false,counts:[]};
if(options.method==='POST'&&path.startsWith('/local-ai/connection')){state.configured=true;state.enabled=true;return{token:'a'.repeat(64)};}
if(path.startsWith('/local-ai/test')){state.lastSeenAt=new Date().toISOString();state.test={status:'READY',translations:{ko:'운송비 USD 100',en:'Freight USD 100',vi:'Cước USD 100'}};}
return {...state};}` }));
  await page.route('**/src/context/AppContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:'export const useAppActions=()=>({showNotification(){},removeNotification(){}});'}));
  await page.goto(`http://127.0.0.1:${port}/local-ai-remarks-test.html`);
  await page.getByRole('button',{name:'연결 키 발급 / 교체'}).click();
  const key=page.getByLabel('NAS 연결 키 (이 화면에서만 표시)');await key.waitFor();assert.equal(await key.getAttribute('type'),'password');
  assert.equal(await key.inputValue(),'a'.repeat(64));
  assert.match(await page.getByLabel('1',{exact:true}).inputValue(),/baro-ai-worker-7:\/config/);
  assert.match(await page.getByLabel('3',{exact:true}).inputValue(),/--network container:ollama/);
  assert.ok(!(await page.getByLabel('3',{exact:true}).inputValue()).includes('a'.repeat(64)));
  await page.getByRole('button',{name:'연결 번역 시험',exact:true}).click();
  await page.getByText('EN: Freight USD 100',{exact:true}).waitFor();
  await page.getByText('VI: Cước USD 100',{exact:true}).waitFor();
  await page.evaluate(()=>window.renderCompany(8));
  await page.getByText('미연결',{exact:true}).waitFor();assert.equal(await key.count(),0);
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Local AI setup, private key, round-trip result and company switch passed on desktop/mobile.');
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
