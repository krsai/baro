import {invoiceEditText} from '../frontend/src/constants/invoiceEdit.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {changeApprovalText} from '../frontend/src/constants/changeApprovals.js';
const executablePath=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium'].find(existsSync);
const fixture=path.resolve('frontend/change-approvals-acceptance.html');assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<!doctype html><html><head><meta charset="UTF-8"></head><body><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import {ThemeProvider} from '@mui/material';import theme from '/src/theme';import {AppProvider} from '/src/context/AppContext';import {LanguageProvider} from '/src/context/LanguageContext';import Request from '/src/components/ChangeApprovalDialog.jsx';import Party from '/src/components/LedgerCounterpartyField.jsx';
const lang=new URLSearchParams(location.search).get('lang');function App(){const [currentLanguage,setLanguage]=React.useState(lang);window.setTestLanguage=setLanguage;const dialog=React.useRef(),[party,setParty]=React.useState(null);return React.createElement(ThemeProvider,{theme},React.createElement('button',{onClick:()=>dialog.current.prepare({menu:new URLSearchParams(location.search).get('menu')||'BANK_LEDGER',operation:new URLSearchParams(location.search).get('operation')||'DELETE',selectionOnly:new URLSearchParams(location.search).get('selectionOnly')==='true',sourceKind:'ledger',sourceId:'entry',payload:{},reason:window.seedReason||''})},'Open request'),React.createElement(Party,{row:{entryKind:'BANK',evidenceType:'FILE',counterparty:party},options:[{kind:'PARTNER',id:3,name:'Vendor'}],onChange:setParty,languageCode:currentLanguage}),React.createElement(Request,{ref:dialog,orgId:7,onLedgerPreviewError:e=>{window.previewFailure=e.status;},languageCode:currentLanguage}));}createRoot(document.getElementById('root')).render(React.createElement(LanguageProvider,null,React.createElement(AppProvider,null,React.createElement(App))));</script></body></html>`);
const port=43229,vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/change-approvals-acceptance.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath,headless:true});
 for(const lang of ['ko','en','vi'])for(const menu of (process.argv.includes('--drafter-only-all')?['SHIPPING','BANK_LEDGER','INVOICE','EXPENSE']:['BANK_LEDGER']))for(const operation of (process.argv.includes('--drafter-only-all')?['CREATE','UPDATE','DELETE']:process.argv.includes('--ledger-create')?['CREATE']:process.argv.includes('--automatic-only')?['DELETE','UPDATE']:['CREATE','DELETE','UPDATE']))for(const width of [1440,430]){
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[],posts=[];let noApprovalPreview=process.argv.includes('--drafter-only-all'),failSubmission=false,failPreview=false,autoPreview=process.argv.includes('--automatic-only'),pendingPreview;page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  await page.route('**/text-acronyms',r=>r.fulfill({headers,json:{revision:1,entries:[]}}));
  await page.route('**/approval-action-settings?*',r=>r.fulfill({headers,json:{grades:[{id:2,name:'Senior'}]}}));
  await page.route('**/change-approval-preview?*',r=>{if(noApprovalPreview)return r.fulfill({headers,json:{reissue:menu==='INVOICE'&&operation==='UPDATE'?{number:'INV-1',before:{invoice:{snapshot:{fields:{notes:'Before'}}}},after:{invoice:{snapshot:{fields:{notes:'After'}}}}}:undefined,complete:true,policy:{noApprovalRequired:true},stages:[]}});if(autoPreview){const grade={id:4,name:'Chief',nameKo:'Chief',nameEn:'Chief',nameVi:'Chief'},drafter={id:20,name:'Self admin',orgRole:'ADMIN',gradeId:4,grade};return r.fulfill({headers,json:{complete:true,drafter,policy:{autoApproved:true},stages:[{key:'final-self',role:'ADMIN',gradeId:4,employeeId:20,candidates:[drafter]}]}});}if(failPreview&&r.request().method()==='POST'){pendingPreview=r;return;}return r.fulfill({headers,json:{complete:true,policy:{totals:[{currency:'USD',amount:'100'}]},stages:[{key:'senior',role:'ACCOUNTANT',gradeId:2,employeeId:10,candidates:[{id:10,name:'Senior accountant',gradeId:2}]}]}});});
  await page.route('**/change-approval-requests**',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({headers});if(r.request().method()==='POST'){posts.push({url:r.request().url(),body:r.request().postDataJSON()});if(failSubmission){failSubmission=false;return r.fulfill({headers,status:503,json:{error:'TEMPORARY_FAILURE'}});}return r.fulfill({headers,json:{id:'saved'}});}return r.fulfill({headers,status:405,json:{error:'Unexpected method'}});});
  await page.goto(`http://127.0.0.1:${port}/change-approvals-acceptance.html?lang=${lang}&operation=${operation}&menu=${menu}`);const t=changeApprovalText[lang];
  await page.getByRole('textbox').focus();await page.keyboard.press('F2');await page.getByRole('dialog').getByRole('cell',{name:'Vendor',exact:true}).dblclick();
  await page.getByRole('button',{name:'Open request'}).click();const dialog=page.getByRole('dialog');
  const waitPosts=async count=>{for(let i=0;i<200&&posts.length<count;i++)await page.waitForTimeout(20);assert.equal(posts.length,count);await dialog.waitFor({state:'hidden'});};
  if(operation==='CREATE'&&!noApprovalPreview&&!autoPreview){
   const field=dialog.getByRole('textbox',{name:t.reason,exact:false});
   await field.waitFor();
   assert.equal(await dialog.getByRole('button',{name:t.request,exact:true}).isDisabled(),true);
   await field.fill('Payment');
   await dialog.getByRole('button',{name:t.request,exact:true}).click();
   await waitPosts(1);
   assert.equal(posts[0].body.reason,'Payment');
   assert.equal(posts[0].body.selection.seniorEmployeeId,10);
   failPreview=true;
   await page.getByRole('button',{name:'Open request'}).click();
   for(let i=0;i<100&&!pendingPreview;i++)await page.waitForTimeout(20);
   await pendingPreview.fulfill({headers,status:400,json:{error:'INVALID_MATERIAL_ITEM'}});
   await page.waitForFunction(()=>window.previewFailure===400);
   assert.equal(await dialog.count(),0);
   assert.equal(posts.length,1);
   assert.deepEqual(errors,[]);
   await page.close();continue;
  }
  if(process.argv.includes('--drafter-only-all')||process.argv.includes('--automatic-only')){
   const confirmReissue=async()=>{if(menu==='INVOICE'&&operation==='UPDATE')await dialog.getByRole('button',{name:invoiceEditText[lang].confirm,exact:true}).click();};
   await confirmReissue();await waitPosts(1);assert.equal(posts[0].body.reason,'');assert.equal(posts[0].body.menu,menu);assert.equal(posts[0].body.operation,operation);
   if(process.argv.includes('--automatic-only'))assert.equal(posts[0].body.selection['final-selfEmployeeId'],20);
   await page.getByRole('button',{name:'Open request'}).click();await confirmReissue();await waitPosts(2);
   failSubmission=true;await page.getByRole('button',{name:'Open request'}).click();await confirmReissue();await dialog.getByRole('alert').waitFor();const savedAttempt=posts.at(-1).body;
   await dialog.getByRole('button',{name:t.retry,exact:true}).click();await waitPosts(4);assert.deepEqual(posts.at(-1).body,savedAttempt);
   assert.deepEqual(errors,[]);console.log('PASS direct submission and same-request retry',menu,operation,lang,width);await page.close();continue;
  }
  const reason=dialog.getByRole('textbox',{name:t.reason,exact:false});await reason.waitFor();assert.equal(await reason.getAttribute('required'),'');
  await dialog.locator('[data-approval-flow-card="senior"]').waitFor();assert.equal(await dialog.getByRole('button',{name:t.request,exact:true}).isDisabled(),true);assert.equal(posts.length,0);
  await reason.fill(' \t ');assert.equal(await dialog.getByRole('button',{name:t.request,exact:true}).isDisabled(),true);assert.equal(posts.length,0);
  await reason.fill('  Duplicate receipt  ');await dialog.getByRole('button',{name:t.request,exact:true}).click();await dialog.waitFor({state:'hidden'});
  assert.equal(posts[0].body.selection.seniorEmployeeId,10);assert.equal(posts[0].body.reason,'Duplicate Receipt');assert.equal(posts[0].body.operation,operation);
  failPreview=true;await page.evaluate(()=>{window.seedReason='Keep This Reason';});await page.getByRole('button',{name:'Open request'}).click();
  for(let attempt=0;attempt<100&&!pendingPreview;attempt++)await page.waitForTimeout(20);assert.ok(pendingPreview);
  await page.evaluate(()=>window.setTestLanguage('en'));
  await pendingPreview.fulfill({headers,status:400,json:{error:'TEST_PREVIEW_FAILED'}});
  await page.getByRole('alert').getByText(new RegExp(changeApprovalText.en.lineFailed,'i')).waitFor();
  for(const next of ['vi','ko','en']){await page.evaluate(language=>window.setTestLanguage(language),next);await page.getByRole('alert').getByText(new RegExp(changeApprovalText[next].lineFailed,'i')).waitFor();assert.equal(await dialog.getByRole('textbox',{name:changeApprovalText[next].reason,exact:false}).inputValue(),'Keep This Reason');assert.equal(await dialog.getByRole('button',{name:changeApprovalText[next].request,exact:true}).isDisabled(),true);}
  assert.equal(await dialog.getByTestId('approval-dialog-flow').count(),0,'failed preview must not show an empty drafter or invented approvers');

  failPreview=false;await page.getByRole('alert').getByRole('button',{name:changeApprovalText.en.reloadLine,exact:true}).click();
  await dialog.locator('[data-approval-flow-card="senior"]').waitFor();assert.equal(await dialog.locator('[data-approval-flow-card]').count(),2);assert.equal(await page.getByRole('alert').count(),0);
  assert.equal(await dialog.getByRole('textbox',{name:changeApprovalText.en.reason,exact:false}).inputValue(),'Keep This Reason');assert.equal(await dialog.getByRole('button',{name:changeApprovalText.en.request,exact:true}).isEnabled(),true);
  assert.equal(posts.length,1,'loading the approval line never submits the request');
  await page.goto(`http://127.0.0.1:${port}/change-approvals-acceptance.html?lang=${lang}&operation=${operation}&selectionOnly=true`);
  await page.getByRole('button',{name:'Open request'}).click();await dialog.locator('[data-approval-flow-card="senior"]').waitFor();assert.equal(await dialog.getByRole('textbox',{name:t.reason,exact:false}).count(),0);await dialog.getByRole('button',{name:t.request,exact:true}).click();await dialog.waitFor({state:'hidden'});assert.equal(posts.length,1,'choosing an approval line is not a submission');
  failPreview=true;pendingPreview=null;await page.getByRole('button',{name:'Open request'}).click();
  for(let attempt=0;attempt<100&&!pendingPreview;attempt++)await page.waitForTimeout(20);assert.ok(pendingPreview);
  await pendingPreview.fulfill({headers,status:409,json:{error:'INVOICE_DELETE_PAYMENT_LINKED'}});
  await page.getByRole('alert').getByText(new RegExp(t.INVOICE_DELETE_PAYMENT_LINKED,'i')).waitFor();
  assert.equal(await page.getByRole('alert').getByText(new RegExp(t.lineFailed,'i')).count(),0);
  assert.equal(await page.getByRole('alert').getByRole('button',{name:t.reloadLine,exact:true}).count(),0);
  assert.equal(await dialog.getByRole('button',{name:t.request,exact:true}).isDisabled(),true);
  await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});failPreview=false;
  await page.goto(`http://127.0.0.1:${port}/change-approvals-acceptance.html?lang=${lang}&operation=${operation}`);
  autoPreview=true;const beforeSelf=posts.length;await page.getByRole('button',{name:'Open request'}).click();await waitPosts(beforeSelf+1);assert.equal(posts.at(-1).body.selection['final-selfEmployeeId'],20);await page.evaluate(()=>{window.seedReason='';});
  autoPreview=false;
  await page.goto(`http://127.0.0.1:${port}/change-approvals-acceptance.html?lang=${lang}&menu=INVOICE&operation=CREATE`);
  const before=posts.length;
  await page.getByRole('button',{name:'Open request'}).click();
  await dialog.getByRole('textbox',{name:t.reason,exact:false}).fill('Invoice');
  await dialog.getByRole('button',{name:t.request,exact:true}).click();
  await waitPosts(before+1);
  assert.equal(posts.at(-1).body.reason,'Invoice');
  assert.equal(posts.at(-1).body.selection.seniorEmployeeId,10);
  noApprovalPreview=true;await page.getByRole('button',{name:'Open request'}).click();
  for(let i=0;i<100&&posts.length===before+1;i++)await page.waitForTimeout(20);
  assert.equal(posts.length,before+2);
  assert.equal(posts.at(-1).body.menu,'INVOICE');assert.equal(posts.at(-1).body.operation,'CREATE');
  assert.equal(await dialog.count(),0,'no-approval invoice registration does not open an approval dialog');
  failSubmission=true;await page.getByRole('button',{name:'Open request'}).click();
  await dialog.getByRole('alert').waitFor();const retryBody=posts.at(-1).body;
  await dialog.getByRole('button',{name:t.retry,exact:true}).click();await dialog.waitFor({state:'hidden'});
  assert.deepEqual(posts.at(-1).body,retryBody,'unknown results retry the same request');
  assert.equal(posts.length,before+4,'automatic submission runs once per explicit registration');
  assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.close();
 }
 console.log('PASS: final drafter name/grade, edit/deletion reasons, trimmed submission and toast error/language preservation in ko/en/vi desktop/mobile.');
}finally{await browser?.close();vite.kill();unlinkSync(fixture);}
