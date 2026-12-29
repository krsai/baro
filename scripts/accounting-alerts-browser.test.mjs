import {accountingReviewText} from '../frontend/src/constants/accountingReview.js';
import assert from 'node:assert/strict';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright-core';
import {accountingAlertText,accountingAlertTitle} from '../frontend/src/constants/accountingAlerts.js';
const uncodedOnly=process.argv.includes('--uncoded-only');
const checkReviewBackground=async row=>{
 for(const end of [false,true]){
  const state=await row.evaluate((node,end)=>{
   const scroller=node.closest('table').parentElement;scroller.scrollLeft=end?scroller.scrollWidth:0;
   return {colors:[...node.cells].map(cell=>getComputedStyle(cell).backgroundColor),outline:getComputedStyle(node).outlineStyle,sticky:getComputedStyle(node.lastElementChild).position};
  },end);
  assert.deepEqual([...new Set(state.colors)],['rgb(253, 236, 236)'],'the pale red review fill includes the sticky last cell at either scroll edge');
  assert.equal(state.outline,'none');assert.equal(state.sticky,'sticky');
 }
 await row.evaluate(node=>{node.closest('table').parentElement.scrollLeft=0;});
};

const html='frontend/accounting-alerts-test.html',jsx='frontend/accounting-alerts-test.jsx',port=43474;
assert.ok(!existsSync(html)&&!existsSync(jsx));
writeFileSync(html,'<html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/accounting-alerts-test.jsx"></script></html>');
writeFileSync(jsx,`import React from'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import theme from'/src/theme';import {MemoryRouter}from'react-router-dom';import {AppProvider}from'/src/context/AppContext';import Alerts from'/src/components/AccountingAlerts';import ReviewState from'/src/components/DashboardReviewState';function Demo(){const[org,setOrg]=React.useState(2),[settings,setSettings]=React.useState({});window.switchOrg=setOrg;window.changeSettings=setSettings;return <ThemeProvider theme={theme}><CssBaseline/><MemoryRouter><AppProvider><ReviewState key={org} scope={"accounting-test-"+org} languageCode={new URLSearchParams(location.search).get('lang')}><Alerts alertKinds={new URLSearchParams(location.search).has('uncoded')?'UNCODED_LEDGER':undefined} key={org} orgId={org} settings={settings} languageCode={new URLSearchParams(location.search).get('lang')} showEmpty onNavigate={path=>window.destination=path}/></ReviewState></AppProvider></MemoryRouter></ThemeProvider>;}createRoot(document.getElementById('root')).render(<Demo/>);`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch('http://127.0.0.1:'+port+'/accounting-alerts-test.html')).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1440,430]){
  const page=await browser.newPage({viewport:{width,height:900}}),text=accountingAlertText[lang],reviewText=accountingReviewText[lang],errors=[],reads=[],acks=[];let failLoad=true,failAck=true,networkAck=false,releaseAck=null,failSource=true;
  page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:"export const useAuth=()=>{const profile={entryType:'ORG',orgType:'MANUFACTURER',orgRole:'ADMIN',orgId:2};return {isAuthenticated:true,activeOrgId:2,activeProfile:profile,accessProfile:profile};};"}));
  await page.route('**/src/utils/textAcronymLoader*',r=>r.fulfill({contentType:'application/javascript',body:'export const loadTextAcronyms=async()=>[];'}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:"import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({});export const useLanguage=()=>({languageCode:'"+lang+"'});"}));
  await page.route(/\/(bank-ledger\/(accounts|entries\/1|counterparties)|transaction-codes)\?/,r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},status:500,json:{error:'TEST_SOURCE_LOAD'}}));
  await page.route(/\/(bank-ledger\/entries\/1|expense-request-editor\/request\/2)\?/,r=>{
   const headers={'Access-Control-Allow-Origin':'*'};
   if(failSource)return r.fulfill({headers,status:500,json:{error:'TEST_SOURCE_LOAD'}});
   const expense=r.request().url().includes('expense-request-editor');
   if(expense)assert.equal(new URL(r.request().url()).searchParams.get('view'),'source');
   return r.fulfill({headers,json:expense?{document:{id:2,managementNumber:'EXP-SAVED',requestDate:'2026-11-11',partner:{name:'Saved payee'},remark:'Saved expense remark',evidenceFiles:[{path:'/nas-evidence/11111111-1111-4111-8111-111111111111/saved.pdf'}]},costs:[{id:'saved-cost',currency:'USD',description:'Saved cost',quantity:'1234.5678',unitPrice:'10000',subtotal:'100',vatAmount:'0',amount:'100'}]}:{id:'1',transactionDate:'2026-11-11',purpose:'Saved ledger remark',managementNumber:'BNK-SAVED',accountId:1,account:{id:1,currencyCode:'USD',bankName:'Saved bank'},counterparty:{kind:'PARTNER',id:9,name:'Saved payee'},amount:'100',direction:'OUT',accountingCode:{id:1,code:'INCE'},settlementLines:[],bankFeeLinks:[],expenseItems:[]}});
  });
  await page.route(/\/local-ai\/remarks\/(BANK_ENTRY\/1|EXPENSE\/2)\?/,r=>{
   assert.equal(new URL(r.request().url()).searchParams.get('orgId'),'2');
   const sourceText=r.request().url().includes('/EXPENSE/')?'Saved expense remark':'Saved ledger remark';
   return r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{status:'READY',sourceText,translations:{ko:'\uc800\uc7a5\ub41c \ube44\uace0 \ubc88\uc5ed',en:'Saved remark translation',vi:'B\u1ea3n d\u1ecbch ghi ch\u00fa \u0111\u00e3 l\u01b0u'}}});
  });
  const values={2:[{signature:'a'.repeat(64),kind:'DIRECTION',sourceKind:'LEDGER',sourceId:'1',date:'2026-11-11',path:'/bank-ledger/edit/1',code:'INCE',partyName:'Scoped partner',expectedDirection:'IN',actualDirection:'OUT'},{signature:'b'.repeat(64),kind:'PARTNER_INDUSTRY',sourceKind:'EXPENSE',sourceId:'saved-cost',date:'2026-11-11',path:'/outsourcing-record/edit/request/2',code:'CODE',partyName:'Scoped partner'}],3:[]};
  await page.route('**/dashboard/accounting-alerts/reviews?*',r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{reviews:[{signature:'reviewed',actorId:7,actorName:'Reviewer Name',reviewedAt:'2026-12-14T02:00:00.000Z',kind:'PARTNER_INDUSTRY',code:'DPDE',finding:{partyName:'Recorded review partner'}}]}}));
  await page.route(/\/dashboard\/accounting-alerts(?:\/acknowledge)?\?/,async r=>{const request=r.request(),url=new URL(request.url()),org=Number(url.searchParams.get('orgId')),headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};assert.ok([2,3].includes(org));if(request.method()==='OPTIONS')return r.fulfill({headers,status:204});
   if(request.method()==='POST'){const body=request.postDataJSON();assert.deepEqual(Object.keys(body),['signature','decision']);assert.equal(body.decision,'NO_ISSUE');acks.push(body.signature);if(networkAck){networkAck=false;await new Promise(resolve=>{releaseAck=resolve;});return r.fulfill({headers,status:503,json:{error:'TEST_ACK_NETWORK'}});}if(failAck){failAck=false;return r.fulfill({headers,status:409,json:{error:'ACCOUNTING_ALERT_CHANGED'}});}values[org]=values[org].filter(row=>row.signature!==body.signature);return r.fulfill({headers,json:{acknowledged:true}});}
   reads.push(Object.fromEntries(url.searchParams));if(failLoad){failLoad=false;return r.fulfill({headers,status:500,json:{error:'TEST_LOAD'}});}const rows=values[org].filter(row=>url.searchParams.get('kinds').split(',').includes(row.kind));return r.fulfill({headers,json:{rows,total:rows.length,page:0}});
  });
  if(uncodedOnly)values[2]=[{signature:'c'.repeat(64),kind:'UNCODED_LEDGER',sourceKind:'LEDGER',sourceId:'1',date:'2026-11-11',path:'/bank-ledger/edit/1',code:'',partyName:'Scoped partner',actualDirection:'OUT',amount:'100',currencyCode:'USD',description:'Original uncoded payment'}];
  await page.goto('http://127.0.0.1:'+port+'/accounting-alerts-test.html?lang='+lang+(uncodedOnly?'&uncoded=1':''));await page.getByRole('alert').waitFor();assert.equal(await page.getByText(text.empty,{exact:true}).count(),0);await page.getByRole('button',{name:text.retry,exact:true}).click();
  if(uncodedOnly){
   const original={...values[2][0]},row=page.locator('[data-accounting-alert="UNCODED_LEDGER"]');
   await row.waitFor();assert.ok(reads.every(read=>read.kinds==='UNCODED_LEDGER'));assert.ok((await row.innerText()).includes('$100.00'));
   values[2]=[];await page.evaluate(async()=>{const{emitWorkspaceDataChanged}=await import('/src/utils/workspaceDataEvents.js');emitWorkspaceDataChanged({orgId:2,topics:['bank-ledger']});});await page.getByText(text.empty,{exact:true}).waitFor();
   values[2]=[{...original,signature:'d'.repeat(64)}];await page.evaluate(async()=>{const{emitWorkspaceDataChanged}=await import('/src/utils/workspaceDataEvents.js');emitWorkspaceDataChanged({orgId:2,topics:['accounting-alerts']});});await row.waitFor();
   failSource=false;await row.getByRole('button',{name:reviewText.review,exact:true}).click();const review=page.getByRole('dialog');await review.locator('[data-dashboard-facts]').getByText('$100.00',{exact:true}).waitFor();
   assert.deepEqual((await review.locator('[data-dashboard-facts] dt').allTextContents()).slice(-3),[text.actual,text.amount,text.description]);
   const title=await review.locator('#accounting-alert-review-title span').first().innerText();
   assert.equal(await review.getByText(title.trim(),{exact:true}).count(),1);
   failAck=false;await review.getByRole('button',{name:reviewText.noIssue,exact:true}).click();await review.waitFor({state:'hidden'});await page.getByText(text.empty,{exact:true}).waitFor();
   assert.deepEqual(acks,['d'.repeat(64)]);assert.deepEqual(errors,[]);await page.close();console.log('PASS uncoded alert, repair refresh and personal acknowledgement',lang,width);continue;
  }
  const direction=page.locator('[data-accounting-alert="DIRECTION"]'),industry=page.locator('[data-accounting-alert="PARTNER_INDUSTRY"]');await direction.waitFor();await industry.waitFor();await direction.getByText(accountingAlertTitle(values[2][0],lang),{exact:true}).waitFor();await industry.getByText(accountingAlertTitle(values[2][1],lang),{exact:true}).waitFor();const referenceReload=page.waitForResponse(r=>r.request().method()==='GET'&&r.url().includes('/dashboard/accounting-alerts'));await page.evaluate(async()=>{const {emitWorkspaceDataChanged}=await import('/src/utils/workspaceDataEvents.js');emitWorkspaceDataChanged({orgId:2,topics:['accounting-codes']});});await referenceReload;values[2][1].pendingOperation='UPDATE';
  const refreshPending=async()=>{const response=page.waitForResponse(r=>r.request().method()==='GET'&&r.url().includes('/dashboard/accounting-alerts'));await page.evaluate(async()=>{const {emitWorkspaceDataChanged}=await import('/src/utils/workspaceDataEvents.js');emitWorkspaceDataChanged({orgId:2,topics:['change-approvals']});});await response;};
  await refreshPending();await page.waitForFunction(()=>document.querySelector('[data-accounting-alert="PARTNER_INDUSTRY"] button:last-child')?.disabled);assert.equal(await industry.getByRole('button').count(),1);assert.equal(await page.getByRole('dialog').count(),0);
  values[2][1].pendingOperation=null;await refreshPending();await page.waitForFunction(()=>!document.querySelector('[data-accounting-alert="PARTNER_INDUSTRY"] button:last-child')?.disabled);
  if(process.argv.includes('--review-notes-only')){
   failSource=false;
   await industry.getByRole('button',{name:reviewText.review,exact:true}).click();
   const dialog=page.getByRole('dialog').filter({has:page.locator('#accounting-alert-review-title')}),notes=dialog.locator('[data-document-entry-summary] [data-accounting-review-record]');
   await notes.getByText(/Recorded review partner/).waitFor();await notes.getByText(/Reviewer Name.*2026/).waitFor();
   const content=await notes.innerText();assert.ok(content.includes(text.PARTNER_INDUSTRY));assert.ok(content.includes(reviewText.note));
   const reviewedAt=await page.evaluate(language=>new Date('2026-12-14T02:00:00.000Z').toLocaleString(language==='ko'?'ko-KR':language==='vi'?'vi-VN':'en-GB',{timeZone:'Asia/Ho_Chi_Minh'}),lang);
   assert.ok(content.includes(reviewedAt),'review date uses the browser locale and Vietnam time');
   assert.equal(await notes.locator('input,textarea,button').count(),0);assert.equal(acks.length,0);assert.deepEqual(errors,[]);await page.close();console.log('PASS remark review finding, reviewer and Vietnam time',lang,width);continue;
  }
  await direction.getByRole('button').first().click();await page.getByRole('dialog').waitFor();await page.getByRole('alert').waitFor();assert.equal(await page.evaluate(()=>window.destination),undefined);await page.locator('.MuiSnackbar-root .MuiIconButton-root').click();await page.getByRole('dialog').locator('[data-approval-source]').click();assert.equal(await page.evaluate(()=>window.destination),'/bank-ledger/edit/1');await page.getByRole('dialog').waitFor({state:'hidden'});failSource=false;
  // Opening, reading, navigation and dismissing never acknowledge the item.
  await direction.getByRole('button',{name:reviewText.review,exact:true}).click();
  let review=page.getByRole('dialog').filter({has:page.locator('#accounting-alert-review-title')});await review.waitFor();
  await review.locator('[data-approval-ledger-source]').waitFor();assert.equal(await review.locator('[data-ledger-entry-row][data-review-highlight]').count(),1);await checkReviewBackground(review.locator('[data-ledger-entry-row][data-review-highlight]'));assert.notEqual(await review.locator('[data-approval-full-source]').getAttribute('open'),null);assert.equal(await review.locator('input:not([readonly]):not([disabled]),textarea:not([readonly]):not([disabled])').count(),0);await review.getByText('INCE',{exact:true}).first().waitFor();assert.equal(await review.getByText(text.personalNote,{exact:true}).count(),0);assert.equal(acks.length,0);
  await page.waitForFunction(expected=>Array.from(document.querySelectorAll('[role=dialog] textarea')).some(node=>node.value===expected),{ko:'\uc800\uc7a5\ub41c \ube44\uace0 \ubc88\uc5ed',en:'Saved remark translation',vi:'B\u1ea3n d\u1ecbch ghi ch\u00fa \u0111\u00e3 l\u01b0u'}[lang]);
  if(width===1440)assert.equal(await review.locator('[data-dashboard-facts]').evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').length),3);
  const readsWhileReviewing=reads.length;await page.evaluate(async()=>{const {emitWorkspaceDataChanged}=await import('/src/utils/workspaceDataEvents.js');emitWorkspaceDataChanged({orgId:2,topics:['accounting-alerts']});});await page.waitForTimeout(100);assert.equal(reads.length,readsWhileReviewing,'open review pauses refresh');
  await review.getByRole('button',{name:reviewText.edit,exact:true}).click();await review.waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>window.destination),'/bank-ledger/edit/1');assert.equal(acks.length,0);await direction.waitFor();
  await direction.getByRole('button',{name:reviewText.review,exact:true}).click();review=page.getByRole('dialog').filter({has:page.locator('#accounting-alert-review-title')});await review.getByRole('button',{name:reviewText.noIssue,exact:true}).click();
  await page.getByText(text.stale,{exact:true}).waitFor();assert.equal(await review.getByRole('button',{name:reviewText.noIssue,exact:true}).isDisabled(),true);assert.equal(acks.length,1);await direction.waitFor();
  const refreshed=page.waitForResponse(response=>response.request().method()==='GET'&&response.url().includes('/dashboard/accounting-alerts'));
  await page.getByRole('button',{name:text.refreshAlert,exact:true}).click();await refreshed;await review.waitFor({state:'hidden'});
  await direction.getByRole('button',{name:reviewText.review,exact:true}).click();review=page.getByRole('dialog').filter({has:page.locator('#accounting-alert-review-title')});await review.getByRole('button',{name:reviewText.noIssue,exact:true}).click();await review.waitFor({state:'hidden'});await direction.waitFor({state:'hidden'});assert.equal(acks.length,2);
  // A pending save blocks closing and a failed save preserves both the card and review.
  await industry.getByRole('button',{name:reviewText.review,exact:true}).click();review=page.getByRole('dialog').filter({has:page.locator('#accounting-alert-review-title')});await review.locator('[data-approval-expense-source]').waitFor();await review.getByText('Saved cost',{exact:true}).first().waitFor();await review.locator('[data-document-entry-summary] [data-accounting-review-notes]').getByText(/Reviewer Name/).waitFor();const highlighted=review.locator('[data-expense-source-line="saved-cost"][data-review-highlight]');await highlighted.waitFor();await checkReviewBackground(highlighted);assert.equal(await highlighted.locator('td').nth(4).locator('input').inputValue(),'1,234.5678');assert.equal(await highlighted.locator('td').nth(6).locator('input').inputValue(),'10,000');assert.equal(await highlighted.locator('td').nth(6).locator('input').evaluate(node=>getComputedStyle(node).textAlign),'right');await review.locator('[data-evidence-input-action]').click();const evidence=page.locator('[data-evidence-popover]');await evidence.getByText('saved.pdf',{exact:true}).waitFor();assert.equal(await evidence.locator('[data-testid="DownloadOutlinedIcon"]').count(),1);assert.equal(await evidence.locator('input[type=file]').count(),0);await page.keyboard.press('Escape');assert.equal(await review.locator('input:not([readonly]):not([disabled]),textarea:not([readonly]):not([disabled])').count(),0);assert.equal(await review.locator('.MuiDialogActions-root button').count(),2);await page.waitForFunction(expected=>Array.from(document.querySelectorAll('[role=dialog] textarea')).some(node=>node.value===expected),{ko:'\uc800\uc7a5\ub41c \ube44\uace0 \ubc88\uc5ed',en:'Saved remark translation',vi:'B\u1ea3n d\u1ecbch ghi ch\u00fa \u0111\u00e3 l\u01b0u'}[lang]);networkAck=true;
  await review.getByRole('button',{name:reviewText.noIssue,exact:true}).click();await page.waitForFunction(()=>document.querySelector('[role=dialog] button:last-child')?.disabled);await page.keyboard.press('Escape');assert.equal(await review.isVisible(),true);assert.equal(acks.length,3);releaseAck();
  await page.getByRole('alert').filter({hasText:text.failed}).waitFor();await industry.waitFor();assert.equal(await review.getByRole('button',{name:reviewText.noIssue,exact:true}).isEnabled(),true);
  await review.getByRole('button',{name:reviewText.noIssue,exact:true}).click();await review.waitFor({state:'hidden'});await page.getByText(text.empty,{exact:true}).waitFor();assert.equal(acks.length,4);
  values[2]=[{signature:'c'.repeat(64),kind:'PARTNER_HANDLED_ITEM',sourceKind:'EXPENSE',sourceId:'3',date:'2026-11-11',code:'CODE',partyName:'Handled partner'},{signature:'d'.repeat(64),kind:'PARTNER_INDUSTRY',sourceKind:'LEDGER',sourceId:'4',date:'2026-11-11',code:'CODE',partyName:'Industry partner'}];
  await refreshPending();const handled=page.locator('[data-accounting-alert="PARTNER_HANDLED_ITEM"]');await handled.getByText(accountingAlertTitle(values[2][0],lang),{exact:true}).waitFor();
  await page.evaluate(()=>window.changeSettings({'accounting-handled':false}));await handled.waitFor();
  const changedKinds=page.waitForResponse(r=>new URL(r.url()).searchParams.get('kinds')==='RETIRED_EMPLOYEE,DIRECTION,PARTNER_HANDLED_ITEM,PARTNER_HANDLED_SETTINGS');await page.evaluate(()=>window.changeSettings({'accounting-partner':false,'accounting-handled':false}));await changedKinds;await handled.waitFor();await industry.waitFor({state:'hidden'});
  const partnerKinds='PARTNER_INDUSTRY,PARTNER_HANDLED_ITEM,PARTNER_HANDLED_SETTINGS';const filtered=page.waitForResponse(response=>new URL(response.url()).searchParams.get('kinds')===partnerKinds);await page.evaluate(()=>window.changeSettings({'accounting-direction':false,'accounting-retired':false}));await filtered;assert.equal(reads.at(-1).kinds,partnerKinds);
  const switched=page.waitForResponse(response=>new URL(response.url()).searchParams.get('orgId')==='3');await page.evaluate(()=>window.switchOrg(3));await switched;await page.getByText(text.empty,{exact:true}).waitFor();assert.equal(await page.getByText('Scoped partner',{exact:false}).count(),0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS accounting alerts: ko/en/vi desktop/mobile, both kinds, failed load retry, stale acknowledgement retry, navigation, settings and isolated company switches.');
}finally{await browser?.close();server.kill();for(const file of [html,jsx])if(existsSync(file))unlinkSync(file);}
