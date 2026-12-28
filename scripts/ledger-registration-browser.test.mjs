import {evidenceInputText} from '../frontend/src/constants/evidenceInput.js';
import {documentEvidenceText} from '../frontend/src/utils/documentEvidence.mjs';
import {accountingRemarkText} from '../frontend/src/constants/accountingRemark.js';
import {ledgerFlowText} from '../frontend/src/constants/ledgerFlow.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {bankLedgerMessages} from '../frontend/src/constants/bankLedgerMessages.js';
import {ledgerEvidenceText} from '../frontend/src/constants/ledgerEvidence.js';
import {ledgerWorkspaceText} from '../frontend/src/constants/ledgerWorkspace.js';
import {ledgerEntryText} from '../frontend/src/constants/ledgerEntry.js';
import {changeApprovalText} from '../frontend/src/constants/changeApprovals.js';
import {ACCOUNTING_CODE_TEXT} from '../frontend/src/constants/accountingCode.js';
import {EXPENSE_REQUEST_TEXT} from '../frontend/src/constants/expenseRequest.js';
import {getDefaultRoleAccessPolicy} from '../frontend/src/utils/roleAccessPolicyCore.mjs';
const fixture=path.resolve('frontend/ledger-registration-acceptance.html');assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import theme,{createAppTheme} from'/src/theme';import Ledger from'/src/pages/App/BankLedgerEntry.jsx';import Expense from'/src/pages/App/TransactionRequestEntry.jsx';import Partners from'/src/pages/App/TradePartners.jsx';createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme:createAppTheme(new URLSearchParams(location.search).get('theme'))},React.createElement(CssBaseline),React.createElement(MemoryRouter,{initialEntries:['/bank-ledger/new']},React.createElement(new URLSearchParams(location.search).has('partners')?Partners:new URLSearchParams(location.search).has('expense')?Expense:Ledger))));</script></body></html>`);
// Wait for the actual document row rather than the transient loading row.
// Row lookups confirm with Enter; document-first multiple lookups apply checked rows.
const selectEvidence=async(dialog,reference)=>{
 const option=dialog.getByRole('row').filter({hasText:reference});await option.waitFor();
 const mode=await dialog.evaluate(node=>node.closest('[data-selection-mode]')?.dataset.selectionMode);assert.ok(['single','multiple'].includes(mode));
 if(mode==='multiple'){await option.getByRole('checkbox').check();assert.equal(await option.getByRole('checkbox').isChecked(),true);await dialog.locator('.MuiDialogActions-root button').last().click();}
 else{await option.focus();await option.press('Enter');}
 await dialog.waitFor({state:'hidden'});
};
const port=43283,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/ledger-registration-acceptance.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of (process.argv.includes('--smoke')?['ko']:['ko','en','vi']))for(const themeName of (process.argv.includes('--source-picker-only')&&!process.argv.includes('--smoke')?['standard','compact']:['standard']))for(const width of (process.argv.includes('--smoke')?[1440]:[1440,430])){console.log('Ledger flow',lang,width);
  const page=await browser.newPage({viewport:{width,height:1000},hasTouch:width<1000}),errors=[],requests=[],direct=[];page.setDefaultTimeout(12000);page.setDefaultNavigationTimeout(120000);page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`const auth={isAuthenticated:true,activeOrgId:1,activeOrgRole:'ADMIN',activeProfile:{entryType:'ORG',orgType:'SERVICE',orgRole:'ADMIN'},accessProfile:{entryType:'ORG',orgType:'SERVICE',orgRole:'ADMIN',accessPolicy:${JSON.stringify(getDefaultRoleAccessPolicy())}}};export const useAuth=()=>auth;`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useAppActions=()=>({navigateToPath:()=>{},showNotification:()=>{},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{}});`}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/RequestScopeContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useRequestScopeContext=()=>({active:true,scopeId:'/bank-ledger/new'});`}));
  await page.route('**/src/context/ManagementPeriodContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useManagementPeriod=()=>({startDate:'2026-04-01',loading:false});`}));
  const roleName=value=>new RegExp('^'+RegExp.escape(value)+'$','i');
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'},stages=[{key:'step1',role:'ACCOUNTANT',employeeId:2,name:'Accountant',candidates:[{id:2,name:'Accountant'}]},{key:'step2',role:'ACCOUNTANT',employeeId:3,name:'Senior',candidates:[{id:3,name:'Senior'}]}];
  const reply=(pattern,json)=>page.route(pattern,r=>r.fulfill({headers,json}));
  await reply('**/text-acronyms',{revision:1,entries:[]});
  await reply('**/app-settings?*',{});
  await reply('**/bank-ledger/accounts?*',{accounts:[{id:'a',entityAccountId:'ma',displayName:'Bank A',currencyCode:'USD'},{id:'b',entityAccountId:'mb',displayName:'Bank B',currencyCode:'USD'},{id:'v',entityAccountId:'mv',displayName:'Bank VND',currencyCode:'VND'}]});
  await reply('**/bank-ledger/counterparties?*',[{kind:'PARTNER',id:11,name:'BARO',code:'BARO'},{kind:'ACCOUNT',id:'ma',name:'Bank A',currencyCode:'USD'},{kind:'ACCOUNT',id:'mb',name:'Bank B',currencyCode:'USD'},{kind:'ACCOUNT',id:'mv',name:'Bank VND',currencyCode:'VND'}]);
  await reply('**/bank-ledger/evidence/search?*',{documents:process.argv.includes('--remarks-only')?[{id:42,version:1,reference:'EXP-42',remark:'Chi phí vận chuyển / Shipping expense',amount:'10',remaining:'10',counterparty:{kind:'PARTNER',id:11,name:'BARO'},items:[{id:101,description:'Shipping',amount:'10',remaining:'10',accountingCode:{id:7,code:'GENE'}}]}]:[{id:'inv',reference:'INV-TEST',amount:'50',remaining:'50',counterparty:{kind:'PARTNER',id:11,name:'BARO'},items:[]}]});
  await reply('**/transaction-codes?*',[{id:9,code:'BNFE',nameEn:'Bank fee',isActive:true,vatEnabled:false,base:{entryMode:'GENERAL',cashDirection:'OUT'}},{id:7,code:'GENE',nameEn:'General',isActive:true,vatEnabled:false,base:{entryMode:'GENERAL',cashDirection:'BOTH'}},{id:8,code:'FXCE',nameEn:'Currency exchange',isActive:true,vatEnabled:false,base:{code:'FXC',entryMode:'GENERAL',cashDirection:'BOTH'}}]);
  await reply('**/approval-action-settings?*',{drafter:{id:1,name:'Drafter'},grades:[],settings:{registrationStages:[{role:'ACCOUNTANT',gradeMatch:'ANY'},{role:'ACCOUNTANT',gradeMatch:'MINIMUM',gradeId:2}]}});
  await page.route('**/change-approval-preview?*',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({headers});return r.fulfill({headers,json:{complete:true,stages,policy:{totals:[{currency:'USD',amount:'30'}]}}});});
  await page.route('**/change-approval-requests?*',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({headers});requests.push(r.request().postDataJSON());return r.fulfill({headers,json:{id:'pending'}});});
  await page.route('**/bank-ledger/entries/batch?*',r=>{direct.push(r.request().method());return r.fulfill({headers,status:409,json:{error:'CHANGE_APPROVAL_REQUIRED'}});});
  if(process.argv.includes('--expense-vat-only'))await reply('**/bank-ledger/evidence/search?*',{documents:[{id:22,version:3,selectionKey:'EXPENSE:22:VND',currencyCode:'VND',direction:'OUT',reference:'EXP-2026-000004',remark:'Electricity and water October',amount:'7050950',remaining:'7050950',counterparty:{kind:'PARTNER',id:11,name:'BARO'},items:[{id:'electricity',description:'Electricity',amount:'6775950',remaining:'6775950',vatRate:'8',accountingCode:{id:7,code:'ELEV'}},{id:'water',description:'Water',amount:'275000',remaining:'275000',vatRate:'0',accountingCode:{id:8,code:'WTRE'}}]}]});
  if(process.argv.includes('--expense-balance-only'))await reply('**/bank-ledger/evidence/search?*',{documents:[{id:22,version:3,selectionKey:'EXPENSE:22:VND',currencyCode:'VND',direction:'OUT',reference:'EXP-2026-000004',remark:'Two distinct equal-price costs',amount:'200',remaining:'200',counterparty:{kind:'PARTNER',id:11,name:'BARO'},items:[{id:'cic',description:'CIC cost',amount:'100',remaining:'100',vatRate:'0',accountingCode:{id:7,code:'GENE'}},{id:'thc',description:'THC cost',amount:'100',remaining:'100',vatRate:'0',accountingCode:{id:7,code:'GENE'}}]}]});
  if(!process.argv.includes('--partners-only')){
  await page.goto(`http://127.0.0.1:${port}/ledger-registration-acceptance.html?theme=${themeName}`);const t=bankLedgerMessages[lang],e=ledgerEvidenceText[lang],w=ledgerWorkspaceText[lang],l=ledgerEntryText[lang],c=changeApprovalText[lang];
  const submitApproval=async()=>{
   const dialog=page.getByRole('dialog');
   const submit=dialog.getByRole('button',{name:roleName(c.request)});
   await dialog.getByRole('textbox',{name:new RegExp(RegExp.escape(c.reason),'i')}).fill('Confirm bank transfer');
   await submit.click();
  };
  if(process.argv.includes('--no-evidence-only')){
   const row=page.locator('[data-ledger-entry-row="0"]');
   await row.getByRole('combobox',{name:roleName(l.evidenceKind)}).click();
   await page.getByRole('option',{name:roleName(l.NONE)}).click();
   assert.equal(await row.getByRole('button',{name:roleName(l.unlinked)}).count(),0);
   const info=row.getByRole('button',{name:new RegExp(l.NONE)});await info.click();
   const dialog=page.getByRole('dialog');await dialog.waitFor();
   const text=await dialog.innerText();assert.ok(text.includes('UTM'));assert.ok(text.includes(({ko:'은행 이자',en:'bank interest',vi:'lãi ngân hàng'})[lang]));
   await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
   assert.deepEqual(errors,[]);console.log('PASS no evidence option and information dialog',lang,width);await page.close();continue;
  }
  if(process.argv.includes('--expense-vat-only')||process.argv.includes('--expense-balance-only')){

   const row=page.locator('[data-ledger-entry-row="0"]');
    const u=evidenceInputText[lang];await page.getByTestId('document-entry-header').getByRole('button',{name:u.add,exact:true}).click();
    const menu=page.getByRole('menu',{name:u.title,exact:true});await menu.getByRole('menuitem',{name:u.appAction,exact:true}).click();
    await selectEvidence(page.locator('[data-lookup-dialog]'),'EXP-2026-000004');
   if(process.argv.includes('--expense-balance-only')){
    assert.equal(await page.locator('[data-ledger-entry-row]').count(),2);
    const first=page.locator('[data-ledger-entry-row]').first(),amount=first.getByRole('textbox',{name:roleName(t.amount)});
    const own=first.getByRole('textbox',{name:roleName(ledgerFlowText[lang].from)});await own.fill('Bank VND');await own.press('Enter');
    await amount.fill('101');await page.getByRole('button',{name:roleName(t.save)}).click();
    await page.getByText(w.inputIssues.allocationBalance,{exact:false}).first().waitFor();assert.equal(requests.length,0);assert.equal(await page.getByRole('dialog').count(),0);assert.equal(await amount.inputValue(),'101');
    await amount.fill('100');await page.getByRole('button',{name:roleName(t.save)}).click();
    const approval=page.getByRole('dialog');await submitApproval();await approval.waitFor({state:'hidden'});
    assert.equal(requests.length,1);assert.deepEqual(requests[0].payload.rows[0].expenseItems.map(item=>[item.itemId,item.amount]),[['cic','100'],['thc','100']]);assert.deepEqual(errors,[]);await page.close();console.log('PASS early expense balance rejection preserves inputs and equal-price distinct IDs',lang,width);continue;
   }
   const own=row.first().getByRole('textbox',{name:roleName(ledgerFlowText[lang].from)});await own.fill('Bank VND');await own.press('Enter');
   await row.first().getByRole('textbox',{name:roleName(l.vatRate)}).fill('10');
   const tax=row.first().getByRole('textbox',{name:roleName(l.vatAmount)});
   await tax.fill('616006');
   await page.getByRole('button',{name:roleName(t.save)}).click();
   await page.getByText(t.errors.LEDGER_INVALID_VAT,{exact:false}).first().waitFor();
   assert.equal(requests.length,0);
   await tax.fill('615997');
   assert.equal(await page.locator('[data-ledger-entry-row]').count(),2);assert.equal((await page.getByTestId('ledger-totals').innerText()).match(/7,050,950/g)?.length,2);
   await page.getByRole('button',{name:roleName(t.save)}).click();const approval=page.getByRole('dialog');await submitApproval();await approval.waitFor({state:'hidden'});
   assert.equal(requests.length,1);const payment=requests[0].payload.rows[0];assert.equal(payment.amount,'7050950');assert.equal(payment.expenseRequestId,22);assert.equal('subtotal' in payment,false);assert.equal('vatRate' in payment,false);assert.equal('vatAmount' in payment,false);
   assert.equal(payment.expenseItems[0].vatAmount,'615997');assert.deepEqual(payment.expenseItems.map(item=>[item.itemId,item.amount,item.vatRate]),[['electricity','6775950','10'],['water','275000','0']]);assert.deepEqual(errors,[]);console.log('PASS expense VAT cash total and approval payload',lang,width);await page.close();continue;
  }
  if(process.argv.includes('--remarks-only')){
   const hint=accountingRemarkText[lang],remark=page.getByRole('textbox',{name:new RegExp(RegExp.escape(l.documentRemark),'i')});await remark.waitFor();assert.equal(await remark.getAttribute('placeholder'),hint.hint);assert.equal(await remark.getAttribute('required'),'');
   const row=page.locator('[data-ledger-entry-row="0"]');const from=row.getByRole('textbox',{name:new RegExp(RegExp.escape(ledgerFlowText[lang].from),'i')});await from.fill('Bank A');await from.press('Enter');const to=row.getByRole('textbox',{name:new RegExp(RegExp.escape(ledgerFlowText[lang].to),'i')});await to.fill('BARO');await to.press('Enter');await row.getByRole('textbox',{name:roleName(t.amount)}).fill('10');
   await row.getByRole('combobox',{name:roleName(l.evidenceKind)}).click();await page.getByRole('option',{name:roleName(l.app)}).click();await remark.fill('Manual note');await row.getByRole('button',{name:roleName(l.unlinked)}).click();const proof=page.getByRole('dialog');await proof.getByRole('textbox',{name:roleName(l.search)}).fill('EXP-42');await selectEvidence(proof,'EXP-42');assert.equal(await remark.inputValue(),'Manual note\n\nChi phí vận chuyển / Shipping expense');
   await remark.fill('   ');await page.getByRole('button',{name:roleName(t.save)}).click();await page.waitForFunction(()=>document.querySelector('textarea[required]')?.getAttribute('aria-invalid')==='true');assert.equal(requests.length,0);
   await remark.fill('Chi phí vận chuyển / Shipping expense\nAdditional payment note');await page.getByRole('button',{name:roleName(t.save)}).click();await submitApproval();await page.getByRole('dialog').waitFor({state:'hidden'});assert.equal(requests.length,1);assert.equal(requests[0].payload.rows[0].expenseRequestId,42);assert.equal(requests[0].payload.rows[0].expenseItems[0].itemId,101);assert.equal(requests[0].payload.rows[0].remark,'Chi phí vận chuyển / Shipping expense\nAdditional payment note');assert.deepEqual(errors,[]);console.log('PASS linked expense remark, manual additions, required hint',lang,width);await page.close();continue;
  }
  const header=page.getByTestId('document-entry-header');assert.equal(await header.getByRole('textbox',{name:roleName(t.account)}).count(),0);
  if(width>=1000)assert.ok(await header.getByTestId('document-entry-approval').evaluate(element=>Math.abs(element.getBoundingClientRect().right-element.parentElement.getBoundingClientRect().right+parseFloat(getComputedStyle(element.parentElement).paddingRight))<=2),'Ledger approval stays at the right edge');assert.ok(await header.getByTestId('document-entry-fields').evaluate(element=>{const fields=[...element.firstElementChild.children].filter(field=>field.getBoundingClientRect().width>0);return fields[0].getBoundingClientRect().width<=157;}));await page.waitForFunction(()=>document.querySelectorAll('[data-testid="document-entry-header"] [data-approval-summary-title]').length===3);assert.ok(await header.locator('[data-approval-summary-title]').evaluateAll(elements=>elements.length===3&&elements.every(element=>getComputedStyle(element).textAlign==='center')));if(!process.argv.includes('--source-picker-only')){await page.getByRole('button',{name:roleName(w.add)}).click();assert.equal(await page.locator('[data-ledger-entry-row]').count(),2);}
  assert.equal(await page.locator('[data-ledger-entry-row]').getByRole('combobox',{name:roleName(t.account)}).count(),0);
  if(process.argv.includes('--source-picker-only')){
   const searches=[];
   await page.route('**/bank-ledger/evidence/search?*',r=>{
    const q=new URL(r.request().url()).searchParams;searches.push(Object.fromEntries(q));assert.equal(q.has('currencyCode'),false);
    return r.fulfill({headers,json:{documents:[{id:42,version:1,selectionKey:'EXPENSE:42:VND',currencyCode:'VND',direction:'OUT',reference:'EXP-TEST',remark:'Document remark',amount:'100',remaining:'100',counterparty:{kind:'PARTNER',id:11,name:'BARO'},items:[{id:'cost-101',description:'Handling',amount:'100',remaining:'100',vatRate:'0',accountingCode:{id:7,code:'GENE'}}]},{id:43,version:1,selectionKey:'EXPENSE:43:USD',currencyCode:'USD',direction:'OUT',reference:'EXP-USD',amount:'20',remaining:'20',counterparty:{kind:'PARTNER',id:11,name:'BARO'},items:[{id:'cost-102',description:'Other',amount:'20',remaining:'20',vatRate:'0',accountingCode:{id:7,code:'GENE'}}]}]}});
   });
   const u=evidenceInputText[lang],row=page.locator('[data-ledger-entry-row="0"]');
   const open=async()=>{await header.getByRole('button',{name:u.add,exact:true}).click();const choice=page.getByRole('menu',{name:u.title,exact:true});await choice.getByRole('menuitem',{name:u.appAction,exact:true}).click();await choice.waitFor({state:'hidden'});const lookup=page.locator('[data-lookup-dialog]');await lookup.getByRole('checkbox').first().waitFor();assert.equal(await lookup.getByRole('combobox').count(),0);assert.equal(await lookup.locator('[data-focus-next=group] button').count(),4);return lookup;};
   // Search works before any account, direction or party input; cancellation is inert.
   let lookup=await open();await lookup.getByRole('checkbox').first().check();await page.keyboard.press('Escape');await lookup.waitFor({state:'hidden'});assert.equal(await page.locator('[data-ledger-entry-row]').count(),1);assert.equal(await row.getByRole('textbox',{name:roleName(t.amount)}).inputValue(),'');
   lookup=await open();await lookup.getByRole('textbox').fill('EXP');await page.waitForTimeout(350);if(width<1000){await lookup.getByRole('checkbox').first().tap();await lookup.getByRole('checkbox').nth(1).tap();await lookup.locator('.MuiDialogActions-root button').last().tap();}else{await lookup.getByRole('checkbox').first().focus();await page.keyboard.press('Space');await lookup.getByRole('checkbox').nth(1).check();await lookup.locator('.MuiDialogActions-root button').last().focus();await page.keyboard.press('Enter');}await lookup.waitFor({state:'hidden'});
   assert.equal(await page.locator('[data-ledger-entry-row]').count(),2);assert.equal(await row.getByRole('button',{name:roleName(l.connected)}).getAttribute('title'),'EXP-TEST');assert.equal(Number((await row.getByRole('textbox',{name:roleName(t.amount)}).inputValue()).replaceAll(',','')),100);
   // Picking the matching account after the document retains the FK and cash amount.
   await row.getByRole('textbox',{name:ledgerFlowText[lang].from}).fill('Bank VND');await page.keyboard.press('Enter');assert.equal(await row.getByRole('button',{name:roleName(l.connected)}).getAttribute('title'),'EXP-TEST');assert.equal(Number((await row.getByRole('textbox',{name:roleName(t.amount)}).inputValue()).replaceAll(',','')),100);
   const second=page.locator('[data-ledger-entry-row="1"]');await second.getByRole('textbox',{name:ledgerFlowText[lang].from}).fill('Bank A');await page.keyboard.press('Enter');
   const remark=page.getByRole('textbox',{name:new RegExp(RegExp.escape(l.documentRemark),'i')});await remark.fill('Preserved Manual Note');
   // Selecting an already-linked source neither duplicates nor overwrites drafts.
   lookup=await open();await lookup.getByRole('checkbox').first().check();await lookup.locator('.MuiDialogActions-root button').last().click();await lookup.waitFor({state:'hidden'});assert.equal(await page.locator('[data-ledger-entry-row]').count(),2);assert.equal(await remark.inputValue(),'Preserved Manual Note');
   await page.getByRole('button',{name:roleName(t.save)}).click();const approval=page.getByRole('dialog');await submitApproval();await approval.waitFor({state:'hidden'});assert.equal(requests.length,1);const payments=requests[0].payload.rows;assert.deepEqual(payments.map(p=>[p.expenseRequestId,p.accountId,p.amount]),[[42,'v','100'],[43,'a','20']]);assert.ok(searches.some(q=>q.search==='EXP'));assert.deepEqual(errors,[]);console.log('PASS document-first evidence and matching-account preservation',lang,width);await page.close();continue;
  }
  const day=header.getByRole('spinbutton').nth(2),saveDate=page.getByRole('button',{name:roleName(t.save)});
  await day.click();await day.press('Delete');
  assert.ok(await saveDate.isDisabled(),'an incomplete ledger date must block saving');
  await day.fill('01');
  assert.ok(await saveDate.isEnabled(),'restoring the ledger date must enable saving');
  if(process.argv.includes('--header-only')){
   const proof=documentEvidenceText[lang];assert.equal(await header.getByRole('button',{name:proof.add,exact:true}).count(),0);assert.equal(await header.locator('input[type=file]').count(),1);assert.equal(await page.getByRole('textbox',{name:proof.path,exact:true}).count(),0);assert.equal(requests.length,0);assert.equal(direct.length,0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);assert.deepEqual(errors,[]);await page.close();continue;
  }
  await reply('**/bank-ledger/evidence/search?*',{documents:[1,2].map(id=>({id:'invoice-'+id,selectionKey:'INVOICE:invoice-'+id+':USD',currencyCode:'USD',direction:'IN',reference:'INV-TEST-'+id,amount:'50',remaining:'50',accountingCodeId:7,counterparty:{kind:'PARTNER',id:11,name:'BARO'},items:[]}))});
  await page.locator('[data-evidence-input-action]').press('ArrowDown');
  const appOption=page.getByRole('menuitem',{name:evidenceInputText[lang].appAction,exact:true});
  await appOption.waitFor();
  assert.ok(await appOption.evaluate(node=>node===document.activeElement),'the evidence menu must focus its first enabled option');
  await appOption.press('Enter');const proofs=page.getByRole('dialog');await proofs.getByRole('button',{name:l.INVOICE,exact:true}).click();for(const id of [1,2])await proofs.getByRole('row').filter({hasText:'INV-TEST-'+id}).getByRole('checkbox').check();await proofs.locator('.MuiDialogActions-root button').last().click();await proofs.waitFor({state:'hidden'});
  for(const [i,amount] of ['10','20'].entries()){
   const row=page.locator('[data-ledger-entry-row="'+i+'"]'),own=row.getByRole('textbox',{name:ledgerFlowText[lang].to});await own.fill(i?'Bank A':'Bank B');await own.press('Enter');await row.getByRole('textbox',{name:roleName(t.amount)}).fill(amount);assert.equal(await row.getByRole('combobox',{name:roleName(l.evidenceKind)}).count(),0,'direct file evidence controls stay absent');
  }
  await page.getByRole('textbox',{name:new RegExp(RegExp.escape(l.documentRemark),'i')}).fill('Received');await page.getByRole('button',{name:roleName(t.save)}).click();await submitApproval();await page.getByRole('dialog').waitFor({state:'hidden'});
  assert.equal(requests.length,1);assert.equal(requests[0].operation,'CREATE');assert.deepEqual(requests[0].payload.rows.map(r=>r.accountId),['b','a']);assert.equal(new Set(requests[0].payload.rows.map(r=>r.transactionDate)).size,1);assert.ok(requests[0].payload.rows.every(r=>r.transactionDate.endsWith('-01')));assert.equal(direct.length,0);
  await page.goto(`http://127.0.0.1:${port}/ledger-registration-acceptance.html`);
  console.log('Selecting internal endpoints');
  const anchorAccount=page.locator('[data-ledger-entry-row="0"]').getByRole('textbox',{name:new RegExp(RegExp.escape(ledgerFlowText[lang].from),'i')});await anchorAccount.fill('Bank A');await anchorAccount.press('Enter');
  const transferRow=page.locator('[data-ledger-entry-row="0"]');const destination=transferRow.getByRole('textbox',{name:new RegExp(RegExp.escape(ledgerFlowText[lang].to),'i')});await destination.fill('Bank B');await destination.press('Enter');
  const origin=transferRow.getByRole('textbox',{name:new RegExp(RegExp.escape(ledgerFlowText[lang].from),'i')});await page.waitForFunction(element=>element.value==='Bank A',await origin.elementHandle(),{timeout:12000});assert.equal(await origin.inputValue(),'Bank A');assert.equal(await destination.inputValue(),'Bank B');
  await page.getByRole('textbox',{name:new RegExp(RegExp.escape(l.documentRemark),'i')}).fill('Internal transfer');await transferRow.getByRole('textbox',{name:roleName(t.amount)}).fill('40.25');await transferRow.getByRole('textbox',{name:new RegExp(RegExp.escape(ACCOUNTING_CODE_TEXT[lang].code),'i')}).fill('GENE');await page.keyboard.press('Enter');
  await page.getByRole('button',{name:roleName(t.save)}).click();await submitApproval();await page.getByRole('dialog').waitFor({state:'hidden'});
  assert.equal(requests.length,2);const internal=requests[1].payload.rows;assert.equal(internal.length,1);assert.equal(internal[0].accountId,'a');assert.equal(internal[0].direction,'OUT');assert.equal(internal[0].counterparty.kind,'ACCOUNT');assert.equal(internal[0].counterparty.id,'mb');assert.equal(internal[0].amount,'40.25');assert.equal(direct.length,0);
  await page.goto(`http://127.0.0.1:${port}/ledger-registration-acceptance.html`);
  console.log('Selecting FX endpoints');
  const fxAnchor=page.locator('[data-ledger-entry-row="0"]').getByRole('textbox',{name:new RegExp(RegExp.escape(ledgerFlowText[lang].from),'i')});await fxAnchor.fill('Bank A');await fxAnchor.press('Enter');
  const fxRow=page.locator('[data-ledger-entry-row="0"]');await fxRow.getByRole('textbox',{name:new RegExp(RegExp.escape(ACCOUNTING_CODE_TEXT[lang].code),'i')}).fill('FXCE');await page.keyboard.press('Enter');const fxTo=fxRow.getByRole('textbox',{name:new RegExp(RegExp.escape(ledgerFlowText[lang].to),'i')});await fxTo.fill('Bank VND');await fxTo.press('Enter');assert.equal(await fxTo.inputValue(),'Bank VND');assert.equal(await page.getByRole('dialog').count(),0,'exchange code permits the cross-currency account without a leftover lookup');
  await page.getByRole('textbox',{name:new RegExp(RegExp.escape(l.documentRemark),'i')}).fill('Currency exchange');await fxRow.getByRole('textbox',{name:roleName(t.amount)}).fill('40');
  await page.getByRole('button',{name:roleName(t.save)}).click();assert.equal(requests.length,2,'FX requires both actual amounts');
  await fxRow.getByRole('textbox',{name:roleName(ledgerFlowText[lang].transferAmount+' VND')}).fill('1000000');await page.getByText('25000 VND',{exact:false}).waitFor();
  const fxHeight=(await fxRow.boundingBox()).height;
  assert.ok(fxHeight<=100,'two currencies use two compact control rows: '+fxHeight);
  assert.ok((await fxRow.getByRole('textbox',{name:roleName(l.codeDescription)}).boundingBox()).width>(await fxAnchor.boundingBox()).width,'description receives more space than endpoints');
  await fxRow.getByRole('combobox',{name:l.amountCurrency}).first().click();await page.getByRole('option',{name:roleName('VND')}).click();
  assert.equal(await fxRow.getByRole('textbox',{name:roleName(t.amount)}).inputValue(),'40');assert.equal(await fxRow.getByRole('textbox',{name:roleName(ledgerFlowText[lang].transferAmount+' VND')}).inputValue(),'1,000,000');
  const inlineFee=fxRow.locator('[data-ledger-inline-fee]');await inlineFee.waitFor();await inlineFee.getByRole('textbox').fill('10');
  assert.equal(await page.getByRole('dialog').count(),0,'fee is edited inline without another party or document dialog');
  assert.equal(await inlineFee.count(),1,'one linked fee per source');
  assert.equal(await fxRow.getByRole('combobox',{name:l.feeCurrency}).count(),0,'fee inherits source account currency');
  assert.equal(await page.getByTestId('ledger-totals').locator('[data-currency="USD"]').count(),1);assert.equal(await page.getByTestId('ledger-totals').locator('[data-currency="VND"]').count(),1);
  await page.getByRole('button',{name:roleName(t.save)}).click();await submitApproval();await page.getByRole('dialog').waitFor({state:'hidden'});
  assert.equal(requests.length,3);const fx=requests[2].payload.rows;assert.equal(fx.length,2);assert.equal(fx[1].entryKind,'BANK');assert.equal(fx[1].accountId,'a');assert.equal(fx[1].amount,'10');assert.equal(fx[1].feeForClientKey,fx[0].clientKey);assert.equal(fx[1].direction,'OUT');assert.equal(fx[1].evidenceNumber,'');assert.equal(fx[1].evidenceType,'BANK_FEE');assert.equal(fx[1].accountingCodeId,9);assert.equal(fx[1].counterparty,undefined);assert.equal(fx[1].parentClientKey,undefined);assert.equal(fx[0].accountingCodeId,8);assert.equal(fx[0].amount,'40.00');assert.equal(fx[0].transferAmount,'1000000');assert.equal(fx[0].counterparty.id,'mv');
  await reply('**/expense-payees?*',[{id:11,name:'BARO',code:'BARO',isActive:true,type:'BRAND',serviceTypes:[]}]);await reply('**/app-settings?*',{});await reply('**/expense-units?*',[]);await reply('**/orders?*',[]);await reply('**/expense-approval-settings?*',{drafter:{id:1,name:'Drafter',orgRole:'ADMIN'},settings:{},candidates:[]});
  await page.goto(`http://127.0.0.1:${port}/ledger-registration-acceptance.html?expense=1`);
  if(width>=1000)assert.ok(await page.getByTestId('document-entry-approval').evaluate(element=>Math.abs(element.getBoundingClientRect().right-element.parentElement.getBoundingClientRect().right+16)<=2),'Expense approval stays at the right edge');
  const date=page.getByTestId('document-entry-header').getByLabel(EXPENSE_REQUEST_TEXT[lang].date,{exact:true});await date.waitFor();assert.equal(await date.getAttribute('readonly'),'');assert.equal(await date.inputValue(),new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}));
  }
  if(!process.argv.includes('--ledger-only')){
  const official={id:12,nameKo:'Garment',nameEn:'Garment',nameVi:'Garment',partnerRoleId:2,partnerRole:{id:2,nameKo:'Manufacturing',nameEn:'Manufacturing',nameVi:'Manufacturing'}};
  await reply('**/partner-directory?*',{roles:[],rows:[{kind:'BUSINESS',entity:{id:11,name:'BARO',code:'OLD',type:'LOGISTICS_PROVIDER',isActive:true,country:'VN',createdAt:'2026-11-04'},linkedCompany:{code:'BARO'},classification:{revision:1,roleIds:[1],industryIds:[13],industries:[{id:13,nameEn:'Legacy transport'}]},officialClassification:{revision:2,roleIds:[2],industryIds:[12],industries:[official]}}]});
  await page.goto(`http://127.0.0.1:${port}/ledger-registration-acceptance.html?partners=1`);await page.getByText('Manufacturing > Garment',{exact:false}).waitFor();assert.equal(await page.getByText('Legacy transport',{exact:false}).count(),0);
  }
  assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.close();
 }
 console.log(process.argv.includes('--source-picker-only')?'PASS: document-first evidence search, cancel, multiple sources, account selection and original FK save payload.':process.argv.includes('--expense-vat-only')?'PASS: linked expense preserves cash total, item VAT and approval payload; ko/en/vi desktop/mobile.':process.argv.includes('--remarks-only')?'PASS: expense FK remark copy, manual additions, mandatory remark and ko/en/vi desktop/mobile hints.':'PASS: From/To parties, IBT and FXC single-line approvals, both currency amounts/rate/totals, shared date; ko/en/vi desktop/mobile.');
}finally{await browser?.close();server.kill();unlinkSync(fixture);}
