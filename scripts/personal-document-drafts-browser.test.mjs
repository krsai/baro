import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const fixture='frontend/personal-drafts-test.html',port=43569;
assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import {ThemeProvider,CssBaseline} from '@mui/material';import {createAppTheme} from '/src/theme';import Drafts from '/src/components/PersonalDocumentDrafts';
window.React=React;const params=new URLSearchParams(location.search);let stored=null;window.calls=[];window.restores=0;window.fail=false;
window.draftApi=async(path,options={})=>{window.calls.push({path,...options});if(options.method==='PUT'){const body=JSON.parse(options.body);if(stored?.mutationId!==body.mutationId)stored={...body,id:path.split('/').pop().split('?')[0],revision:(stored?.revision||0)+1,updatedAt:new Date().toISOString()};if(window.fail){window.fail=false;throw Error('network');}return stored;}if(options.method==='DELETE'){stored=null;if(window.failDelete){window.failDelete=false;throw Error('network');}return {revision:2};}return path.split('?')[0].split('/').length===3?{rows:stored?[stored]:[]}:stored;};
function App(){const [company,setCompany]=React.useState(1);window.switchCompany=setCompany;return React.createElement(Drafts,{key:company,orgId:company,kind:'EXPENSE',languageCode:params.get('lang'),value:{remark:'unfinished',pendingFile:new File(['original bytes'],'test.txt',{type:'text/plain'})},onRestore:async value=>{window.restores++;window.restored={remark:value.remark,fileName:value.pendingFile.name,bytes:await value.pendingFile.text()};}});}
createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme:createAppTheme(params.get('theme'))},React.createElement(CssBaseline),React.createElement(App)));
</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
const labels={ko:['임시 저장','내 임시 저장','삭제','닫기','재시도'],en:['Save draft','My drafts','Delete','Close','Retry'],vi:['Lưu nháp','Bản nháp của tôi','Xóa','Đóng','Thử lại']};
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/personal-drafts-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const theme of ['standard','compact'])for(const lang of ['ko','en','vi']){
  const page=await browser.newPage({viewport:{width:lang==='vi'?390:1440,height:1000},hasTouch:lang==='vi'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/utils/apiClient*',r=>r.fulfill({contentType:'application/javascript',body:'export const requestJSON=(...args)=>window.draftApi(...args);export const buildQueryString=o=>"?"+new URLSearchParams(o);'}));
  await page.route('**/src/hooks/useUnsavedChanges*',r=>r.fulfill({contentType:'application/javascript',body:'export default ()=>{};'}));
  await page.route('**/src/components/PageDialogProvider*',r=>r.fulfill({contentType:'application/javascript',body:'export default ({children})=>children;export const usePageDialogs=()=>({confirm:async()=>true});'}));
  await page.route('**/src/components/AppNotice*',r=>r.fulfill({contentType:'application/javascript',body:'export default ({children})=>window.React.createElement("div",{role:"alert"},children);'}));
  await page.goto(`http://127.0.0.1:${port}/personal-drafts-test.html?lang=${lang}&theme=${theme}`);
  const [save,list,remove,close,retry]=labels[lang];
  await page.getByRole('button',{name:save,exact:true}).waitFor().catch(async e=>{throw Error(JSON.stringify({errors,body:await page.locator('body').innerText(),cause:e.message}));});await page.evaluate(()=>window.fail=true);await page.getByRole('button',{name:save,exact:true}).click();await page.getByRole('button',{name:retry,exact:true}).click();await page.getByRole('button',{name:save,exact:true}).waitFor();
  const puts=await page.evaluate(()=>window.calls.filter(x=>x.method==='PUT'));assert.equal(puts.length,2);assert.equal(puts[0].body,puts[1].body);
  await page.getByRole('button',{name:list,exact:true}).click();let row=page.locator('[data-record-interaction="open"]');await row.waitFor({timeout:5000}).catch(async e=>{throw Error(JSON.stringify({errors,body:await page.locator('body').innerText(),calls:await page.evaluate(()=>window.calls),cause:e.message}));});await row.click({position:{x:2,y:2}});assert.equal(await page.evaluate(()=>window.restores),0);await row.press(' ');assert.equal(await page.evaluate(()=>window.restores),0);await row.press('Enter');await page.waitForFunction(()=>window.restored?.bytes==='original bytes');assert.equal(await page.evaluate(()=>window.restored.fileName),'test.txt');
  await page.getByRole('button',{name:list,exact:true}).click();row=page.locator('[data-record-interaction="open"]');await row.locator('[data-record-action="open"]').dblclick();await page.waitForFunction(()=>window.restores===2);
  await page.getByRole('button',{name:list,exact:true}).click();row=page.locator('[data-record-interaction="open"]');if(lang==='vi')await row.locator('[data-record-action="open"]').tap();else await row.dblclick({position:{x:2,y:2}});await page.waitForFunction(()=>window.restores===3);
  await page.getByRole('button',{name:list,exact:true}).click();await page.evaluate(()=>window.failDelete=true);await page.getByRole('button',{name:remove,exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:retry,exact:true}).click();const deletes=await page.evaluate(()=>window.calls.filter(x=>x.method==='DELETE'));assert.equal(deletes.length,2);assert.equal(deletes[0].body,deletes[1].body);await page.waitForFunction(()=>document.querySelectorAll('[data-record-interaction="open"]').length===0);assert.equal(await page.evaluate(()=>window.restores),3);await page.getByRole('button',{name:close,exact:true}).click();assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS private drafts: both themes, KO/EN/VI, mouse/keyboard/touch, exact retry and file restoration');
}finally{await browser?.close();server.kill();unlinkSync(fixture);}
