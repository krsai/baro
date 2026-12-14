import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {changeApprovalText} from '../frontend/src/constants/changeApprovals.js';
const file='frontend/notice-reasons-test.html',port=43622;
writeFileSync(file,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline,Button}from'@mui/material';import{appThemes}from'/src/theme';import{AppProvider,useAppActions}from'/src/context/AppContext';import{setCurrentLanguageCode}from'/src/utils/appLanguage';import{LanguageProvider}from'/src/context/LanguageContext';import ChangeApprovalDialog from'/src/components/ChangeApprovalDialog.jsx';import{explainUserNotice}from'/src/utils/userNotice';
const languageCode=new URLSearchParams(location.search).get('lang');setCurrentLanguageCode(languageCode);
function App(){const ref=React.useRef(),{showNotification}=useAppActions();return React.createElement(React.Fragment,null,React.createElement(Button,{onClick:()=>ref.current.prepare({menu:'SHIPPING',operation:'DELETE',sourceKind:'shipping',sourceId:'job1',version:1,reason:'Keep this reason'})},'Delete transport'),React.createElement(Button,{onClick:()=>showNotification(explainUserNotice(new TypeError('Failed to fetch'),({ko:'저장하지 못했습니다.',en:'Could not save.',vi:'Không thể lưu.'})[languageCode],languageCode),'error')},'Network'),React.createElement(ChangeApprovalDialog,{ref,orgId:7,languageCode}));}
createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme:appThemes[new URLSearchParams(location.search).get('theme')]},React.createElement(CssBaseline),React.createElement(LanguageProvider,null,React.createElement(AppProvider,null,React.createElement(App)))));
</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/notice-reasons-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],writes=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  await page.route('**/text-acronyms**',r=>r.fulfill({headers,json:{revision:0,entries:[]}}));
  await page.route('**/approval-action-settings?**',r=>r.fulfill({headers,json:{grades:[],settings:{}}}));
  await page.route('**/change-approval-preview?**',r=>r.request().method()==='OPTIONS'?r.fulfill({headers,status:204}):r.fulfill({headers,status:409,json:{error:'SHIPPING_DELETE_BLOCKED',shippingDeletionIssue:{version:1,reasons:[{kind:'BL',count:2},{kind:'PROGRESS_HISTORY'}]}}}));
  await page.route('**/change-approval-requests?**',r=>{writes.push(r.request().method());return r.fulfill({headers,json:{}});});
  await page.goto(`http://127.0.0.1:${port}/notice-reasons-test.html?lang=${lang}&theme=${width===390?'compact':'standard'}`);
  await page.getByRole('button',{name:'Delete transport',exact:true}).click();
  const toast=page.getByRole('alert');await toast.waitFor();const message=await toast.innerText();
  assert.ok(message.includes('BL'));assert.ok(message.includes('(2)'));assert.ok(message.includes(({ko:'진행 또는 작업 단계',en:'progress or task',vi:'tiến độ hoặc'})[lang]));
  const dialog=page.getByRole('dialog');assert.equal(await dialog.getByRole('textbox').inputValue(),'Keep this reason');
  assert.equal(await dialog.getByRole('button',{name:changeApprovalText[lang].request,exact:true}).isDisabled(),true);
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
  const bounds=await toast.boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1,'reason fits the viewport');
  await page.close();
 }
 console.log('Detailed transport deletion reasons, preserved input and blocked submission in ko/en/vi desktop/mobile: PASS');
}finally{await browser?.close();server.kill();unlinkSync(file);}
