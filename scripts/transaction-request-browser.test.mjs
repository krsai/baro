import {expenseHeaderActions} from '../frontend/src/constants/expenseHeaderActions.js';
import {evidenceInputText} from '../frontend/src/constants/evidenceInput.js';
import {accountingCompactText} from '../frontend/src/constants/accountingCompact.js';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, writeFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { EXPENSE_LOOKUP_TEXT } from '../frontend/src/constants/expenseLookup.js';
import { EXPENSE_REQUEST_TEXT } from '../frontend/src/constants/expenseRequest.js';
const executablePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium'].find(existsSync);
if(!executablePath)throw Error('Chrome required');
const fixture=path.resolve('frontend/transaction-request-acceptance.html');
if(existsSync(fixture))throw Error('Fixture already exists');
writeFileSync(fixture,`<!doctype html><html><head><meta charset="UTF-8"></head><body><div id="root"></div><script type="module">import React from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter} from 'react-router-dom';import {ThemeProvider,CssBaseline} from '@mui/material';import theme from '/src/theme';import Entry from '/src/pages/App/TransactionRequestEntry.jsx';import Costs from '/src/pages/App/PartnerTransactionCosts.jsx';createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,{initialEntries:['/outsourcing-record/new${process.argv.includes('--shipping-source-only')?'?shippingChargeId=charge-source-ap':''}']},React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(location.search?Costs:Entry,location.search?{onOpenRequest:(kind,id)=>document.documentElement.dataset.destination=kind+':'+id}:null))));</script></body></html>`);
const port=43185,vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});
let browser;
try {
  for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/transaction-request-acceptance.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
  browser=await chromium.launch({executablePath,headless:true});
  for(const lang of ['ko','en','vi'])for(const kind of ['LOGISTICS','PROCESS']) {
    if(process.argv.includes('--list-only')||process.argv.includes('--shipping-source-only')&&kind!=='LOGISTICS')continue;
    const page=await browser.newPage({viewport:{width:1920,height:1080}}),errors=[];let payload;const attempts=[];
    page.setDefaultTimeout(15000);console.log('Checking',lang,kind);
    page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
    await page.route('**/src/context/AuthContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:"const profile={entryType:'ORG',orgType:'MANUFACTURER',orgRole:'ADMIN',employeeId:1};export const useAuth=()=>({isAuthenticated:true,activeOrgId:1,activeOrgRole:'ADMIN',activeProfile:profile,accessProfile:profile});"}));
    await page.route('**/src/context/LanguageContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
    await page.route('**/src/context/AppContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:'export const useAppActions=()=>({navigateToPath:()=>document.documentElement.dataset.saved="true",showNotification:()=>{},markTabChanged:()=>{},clearTabChanged:()=>{},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{}});'}));
    const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
    await page.route('**/src/context/ManagementPeriodContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:"export const useManagementPeriod=()=>({startDate:'2026-01-01',loading:false});"}));
    await page.route('**/expense-payees?*',r=>r.fulfill({headers,json:[{id:11,name:kind==='PROCESS'?'QQ':'Trucking Partner',isActive:true,partnerExpenseTypeId:1,serviceTypes:[]}]}));
    await page.route('**/entities/11/bank-accounts?*',r=>r.fulfill({headers,json:{accounts:[{id:'payee-account',currencyCode:'VND',bankName:'Bank',accountNumber:'123',accountHolder:'Vendor'}]}}));
    await page.route('**/expense-units?*',r=>r.fulfill({headers,json:[{id:1,code:'pcs',nameEn:'Piece',nameKo:'Piece',nameVi:'Piece',isActive:true}]}));
    await page.route('**/expense-approval-settings?*',r=>r.fulfill({headers,json:{settings:{rules:[]},employees:[],grades:[],drafter:{id:1,name:'Admin',orgRole:'ADMIN'}}}));
    await page.route('**/expense-approval-preview?*',r=>r.request().method()==='OPTIONS'?r.fulfill({headers,status:204}):r.fulfill({headers,json:{complete:true,policy:{revision:0,autoApproved:true},drafter:{id:1,name:'Admin'},stages:[]}}));
    await page.route('**/evidence-attachments/status?*',r=>r.fulfill({headers,json:{configured:true,maxBytes:5242880}}));
    await page.route('**/evidence-attachments?*',r=>r.request().method()==='OPTIONS'?r.fulfill({headers,status:204}):r.fulfill({headers,json:{path:'/nas-evidence/12345678-1234-1234-1234-123456789012/test.pdf',reference:''}}));
    await page.route('**/text-acronyms*',r=>r.fulfill({headers,json:{revision:1,entries:[]}}));
    const service={id:4,entryMode:kind,orderInput:kind==='PROCESS'?'REQUIRED':'OPTIONAL',styleInput:kind==='PROCESS'?'REQUIRED':'HIDDEN',processInput:kind==='PROCESS'?'REQUIRED':'HIDDEN',requiredFields:[],isActive:true};
    await page.route('**/business-partners?*',route=>route.fulfill({headers,json:[{id:11,name:kind==='PROCESS'?'QQ':'Trucking Partner',isActive:true,partnerExpenseTypeId:1,serviceTypes:[]}]}));
    await page.route('**/transaction-codes?*',route=>route.fulfill({headers,json:[{id:7,code:kind==='PROCESS'?'BTH':'TRKV',nameKo:'서비스',nameEn:'Service',nameVi:'Dịch vụ',serviceTypeId:4,base:{...service,expenseTypeId:2,expenseType:{id:2,nameKo:"Logistics",nameEn:"Logistics",nameVi:"Logistics"}},serviceType:service,vatEnabled:kind!=='PROCESS'}]}));
    await page.route('**/app-settings?*',route=>route.fulfill({headers,json:{defaultVatRate:'8'}}));
    await page.route('**/orders?*',route=>route.fulfill({headers,json:[{id:'PUBLIC',dbId:30,ownerOrgId:1,orderNumber:'L18-1'}]}));
    await page.route('**/transaction-request-options?*',route=>route.fulfill({headers,json:{styles:[{id:40,name:'Shirt',code:'S40',styleProcesses:[{id:50,processName:'Buttonhole',processCode:'BH'}]}],plans:[{id:60,styleId:40,factoryName:'Factory A',processIds:[50]},{id:61,styleId:40,factoryName:'Factory B',processIds:[50]}]}}));
    await page.route('**/expense-requests?*',route=>{if(route.request().method()==='OPTIONS')return route.fulfill({headers,status:204});payload=route.request().postDataJSON();attempts.push(payload);if(attempts.length===1&&kind==='LOGISTICS')return route.fulfill({headers,status:503,json:{error:'unavailable'}});return route.fulfill({headers,json:{id:1}});});
    if(process.argv.includes('--shipping-source-only')){await page.route('**/expense-payees?*',route=>route.fulfill({headers,json:[{id:11,name:'Trucking Partner',isActive:true}]}));await page.route('**/expense-units?*',route=>route.fulfill({headers,json:[]}));}
    if(process.argv.includes('--shipping-source-only'))await page.route('**/shipping-requests/charge-sources/*',route=>route.fulfill({headers,json:{id:'charge-source-ap',version:2,jobId:'job2',jobNumber:'JOB-000002',direction:'PURCHASE',partyId:11,description:'Imported Trucking',currencyCode:'USD',quantity:null,unitPrice:null,amount:'85',items:[{description:'Imported Trucking',currencyCode:'USD',quantity:'2',unitPrice:'42.5'},{description:'Local Handling',currencyCode:'VND',quantity:'3',unitPrice:'10000'}]}}));
    await page.goto(`http://127.0.0.1:${port}/transaction-request-acceptance.html`);
    if(process.argv.includes('--shipping-source-only')){const code=page.getByRole('textbox',{name:EXPENSE_REQUEST_TEXT[lang].code,exact:false}).first();await code.fill('TRK');await code.press('Enter');await page.waitForFunction(()=>Array.from(document.querySelectorAll('input')).some(node=>Number(node.value)===42.5)).catch(async error=>{console.error(await page.locator('body').innerText());throw error;});assert.ok((await page.locator('body').innerText()).includes('Imported Trucking')||await page.locator('textarea').evaluateAll(nodes=>nodes.some(node=>node.value==='Imported Trucking')));assert.equal(await page.locator('input[value="2"]').count(),1);assert.equal(await page.locator('input[value=USD]').count(),1);assert.equal(await page.locator('input[value=VND]').count(),1);assert.equal(attempts.length,0);assert.deepEqual(errors,[]);console.log('PASS job AP prefill in native expense request editor',lang);await page.close();continue;}
    const l=EXPENSE_REQUEST_TEXT[lang],labels={partner:l.payee,code:l.code,price:l.price,qty:l.quantity,order:l.order,style:l.style,process:l.process,assignment:l.assignment,submit:await page.evaluate(async language=>(await import('/src/constants/uiMessages.js')).getUiMessage('common.save','Save',language),lang)};
    const headerSave=page.getByRole('button',{name:labels.submit,exact:true});
    await headerSave.waitFor();
    assert.equal(await headerSave.count(),1);
    const headerPosition=await headerSave.boundingBox();
    assert.ok(headerPosition.y<120,'Save belongs in the common top header');
    assert.equal(await page.locator('.cc-entry').count(),0,'Entry uses the shared page layout');
    assert.equal(await page.getByTestId('expense-line').first().getByRole('button',{name:l.remove,exact:true}).isDisabled(),true);
    await page.locator('textarea[required]').fill('Factory expenses');
    await page.locator('[data-entry-field="schedule"]').getByRole('button').click();await page.getByRole('gridcell',{name:'20',exact:true}).click();
    const fieldSizes=await page.locator('.MuiOutlinedInput-root:not(.MuiInputBase-multiline), .MuiPickersOutlinedInput-root').evaluateAll(els=>els.map(el=>({height:el.getBoundingClientRect().height,font:getComputedStyle(el).fontSize})));
    assert.ok(fieldSizes.length>=8);
    assert.ok(fieldSizes.every(size=>size.height===36&&size.font==='13px'),JSON.stringify(fieldSizes));
    const outlineSizes=await page.locator('.MuiOutlinedInput-root:not(.MuiInputBase-multiline) fieldset, .MuiPickersOutlinedInput-root fieldset').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().height));
    assert.ok(Math.max(...outlineSizes)-Math.min(...outlineSizes)<=1,'Visible field borders share the same height: '+JSON.stringify(outlineSizes));
    assert.equal(await page.getByRole('columnheader',{name:l.useDate,exact:true}).count(),0);
    await page.getByRole('textbox',{name:labels.code,exact:false}).fill(kind==='PROCESS'?'BTH':'TRKV');
    await page.getByRole('textbox',{name:labels.code,exact:false}).press('Enter');
    const payee=page.getByTestId('expense-payee-button').locator('input');await payee.fill(kind==='PROCESS'?'QQ':'Trucking Partner');await payee.press('Enter');await page.waitForFunction(name=>document.querySelector('[data-testid="expense-payee-name"] input')?.value===name,kind==='PROCESS'?'QQ':'Trucking Partner');
    await page.waitForFunction(value=>document.querySelector('[data-testid="expense-line"] input')?.value===value,kind==='PROCESS'?'BTH':'TRKV');
    assert.equal(await page.getByLabel('VAT (%)',{exact:true}).isDisabled(),kind==='PROCESS');
    assert.equal(await page.getByLabel('VAT (%)',{exact:true}).inputValue(),kind==='PROCESS'?'0':'8');
    const priceInput=page.getByLabel(labels.price,{exact:false});
    await priceInput.fill('5000');assert.equal(await priceInput.inputValue(),'5,000');
    await priceInput.fill('5000.2500');assert.equal(await priceInput.inputValue(),'5,000.2500');
    await priceInput.evaluate(el=>el.setSelectionRange(1,1));await page.keyboard.insertText('9');
    assert.equal(await priceInput.inputValue(),'59,000.2500');
    await priceInput.fill('100000');await page.getByLabel(labels.qty,{exact:false}).fill('2');
    assert.equal(await page.getByLabel(labels.price,{exact:false}).inputValue(),'100,000');
    assert.equal(await page.getByText(l.hint,{exact:true}).count(),0);
    if(kind==='LOGISTICS'){await page.getByRole('button',{name:({ko:'\uD56D\uBAA9 \uCD94\uAC00',en:'Add fields',vi:'Th\u00EAm tr\u01B0\u1EDDng'})[lang],exact:true}).click();await page.getByRole('menuitem',{name:labels.order,exact:true}).click();}else await page.getByRole('button',{name:accountingCompactText[lang].itemDetails,exact:true}).click();
    const orderField=page.getByTestId('expense-line-links').getByRole('textbox',{name:labels.order,exact:false}).last();await orderField.fill('L18-1');await orderField.press('Enter');
    if(kind==='PROCESS') {
      const styleField=page.getByTestId('expense-line-links').getByRole('textbox',{name:labels.style,exact:false}).last();await styleField.fill('Shirt');await styleField.press('Enter');
      const processField=page.getByRole('textbox',{name:labels.process,exact:false});await processField.fill('BH');await processField.press('Enter');
      assert.equal(await page.getByRole('textbox',{name:labels.assignment,exact:false}).getAttribute('required'),'');
      const assignment=page.getByRole('textbox',{name:labels.assignment,exact:false});await assignment.fill('Factory B #61');await assignment.press('Enter');
    }
    await page.getByRole('dialog').getByRole('button',{name:accountingCompactText[lang].close,exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});assert.equal(await page.getByRole('dialog').count(),0);
    if(kind==='LOGISTICS') {
      await page.getByRole('button',{name:l.add,exact:true}).last().click();
      const second=page.getByTestId('expense-line').nth(1);
      const firstDelete=page.getByTestId('expense-line').first().getByRole('button',{name:l.remove,exact:true}),secondDelete=second.getByRole('button',{name:l.remove,exact:true});
      assert.equal(await firstDelete.isDisabled(),true);assert.equal(await secondDelete.isEnabled(),true);
      assert.equal(await secondDelete.evaluate(el=>getComputedStyle(el).color),'rgb(196, 50, 50)');
      assert.notEqual(await firstDelete.evaluate(el=>getComputedStyle(el).color),await secondDelete.evaluate(el=>getComputedStyle(el).color));
      await second.getByRole('textbox',{name:labels.code,exact:false}).fill('TRKV');await second.getByRole('textbox',{name:labels.code,exact:false}).press('Tab');
      await second.getByLabel(labels.price,{exact:false}).fill('50000');await second.getByLabel(labels.qty,{exact:false}).fill('1');
      await page.getByRole('button',{name:l.add,exact:true}).last().click();await page.getByTestId('expense-line').nth(2).getByRole('button',{name:l.remove,exact:true}).click();
      assert.equal(await page.getByTestId('expense-line').count(),2);
      assert.match(await page.getByTestId('expense-totals').textContent(),/270/);
      const first=page.getByTestId('expense-line').nth(0);
      assert.equal(await first.getByLabel(l.description,{exact:false}).getAttribute('readonly'),'');
      assert.equal(await second.getByLabel(l.description,{exact:false}).getAttribute('readonly'),'');
      assert.ok((await first.getByRole('textbox',{name:labels.code,exact:false}).boundingBox()).width<=128);
      const secondHandle=second.getByRole('button',{name:l.reorder+' 2',exact:true});
      await secondHandle.focus();await page.keyboard.press('Space');await page.keyboard.press('ArrowUp');await page.keyboard.press('Space');
      await page.waitForFunction(()=>document.querySelector('[data-testid="expense-line"] input')!=null);
      assert.equal(await page.getByTestId('expense-line').first().getByLabel(labels.price,{exact:false}).inputValue(),'50,000');
      if(lang==='ko') {
        const source=await page.getByTestId('expense-line').first().getByRole('button',{name:l.reorder+' 1',exact:true}).boundingBox();
        const target=await page.locator('tbody[data-rfd-draggable-id]').nth(1).boundingBox();
        await page.mouse.move(source.x+source.width/2,source.y+source.height/2);await page.mouse.down();
        await page.mouse.move(source.x+source.width/2,source.y+source.height/2+10,{steps:5});
        await page.mouse.move(source.x+source.width/2,target.y+target.height-10,{steps:20});
        await page.mouse.up();
        await page.waitForFunction(()=>Array.from(document.querySelectorAll('[data-testid="expense-line"]')).at(0).querySelector('input[inputmode="decimal"]')?.value==='2');
        const restore=page.getByTestId('expense-line').nth(1).getByRole('button',{name:l.reorder+' 2',exact:true});
        await restore.focus();await page.keyboard.press('Space');await page.keyboard.press('ArrowUp');await page.keyboard.press('Space');
      }
      assert.match(await page.getByTestId('expense-totals').textContent(),/270/);
    }
    if(kind==='LOGISTICS') {
      const mixed=page.getByTestId('expense-line').first();
      await mixed.getByRole('combobox',{name:l.currency,exact:false}).click();await page.getByRole('option',{name:'USD',exact:true}).click();
      await mixed.getByLabel(labels.price,{exact:false}).fill('1.25');
      const totalText=await page.getByTestId('expense-totals').innerText();assert.match(totalText,/USD/);assert.match(totalText,/VND/);assert.match(totalText,/1[.,]35/);
    }
    const evidence=evidenceInputText[lang];await page.locator('[data-evidence-input-action]').click();const chooserPromise=page.waitForEvent('filechooser');await page.getByRole('menuitem',{name:evidence.nasAction,exact:true}).click();await (await chooserPromise).setFiles({name:'test.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 test proof')});await page.getByRole('dialog',{name:evidence.add,exact:true}).getByRole('button',{name:evidence.confirm,exact:true}).click();
    console.log('Submitting',lang,kind);await page.getByRole('button',{name:labels.submit,exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:expenseHeaderActions[lang].confirmSave,exact:true}).click().catch(async error=>{console.error(await page.locator('body').innerText());throw error;});if(kind==='LOGISTICS'){await page.getByRole('button',{name:l.retry,exact:true}).click();assert.deepEqual(attempts[0],attempts[1]);}await page.waitForFunction(()=>document.documentElement.dataset.saved==='true');
    assert.equal(payload.items.length,kind==='LOGISTICS'?2:1);assert.equal(payload.partnerOrgId,11);assert.equal(payload.automaticRequestDate,true);
    if(kind==='LOGISTICS'){assert.deepEqual(payload.items.map(row=>row.unitPrice),['1.25','100000']);assert.ok(payload.items.every(row=>row.transactionCodeId===7));assert.deepEqual(payload.items.map(row=>row.currency),['USD','VND']);}assert.ok(!('currency' in payload));
    payload=payload.items[kind==='LOGISTICS'?1:0];
    assert.ok(!('transactionDate' in payload));assert.equal(payload.transactionCodeId,7);assert.equal(payload.workOrderId,30);assert.equal(payload.unitPrice,'100000');assert.equal(payload.quantity,'2');
    assert.equal(payload.styleProcessId,kind==='PROCESS'?50:null);assert.equal(payload.assignmentPlanId,kind==='PROCESS'?61:null);
    assert.equal(payload.vatRate,kind==='PROCESS'?'0':'8');assert.ok(!('coverageStartDate'in payload));assert.ok(!('createdByEmployeeId'in payload));assert.deepEqual(errors,[]);
    await page.close();
  }
  if(!process.argv.includes('--shipping-source-only')){
  const list=await browser.newPage({viewport:{width:1440,height:1000}}),listErrors=[];
  list.on('pageerror',error=>listErrors.push(error.message));
  await list.route('**/src/context/AuthContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({activeOrgId:1});'}));
  await list.route('**/src/context/LanguageContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:"import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext(null);export const useLanguage=()=>({languageCode:'ko'});"}));
  await list.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const a={showNotification:()=>{},navigateToPath:()=>{},markTabChanged:()=>{},clearTabChanged:()=>{},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{}};export const useAppActions=()=>a;export const useOptionalAppActions=()=>a;export const useAppState=()=>({});'}));
  const date=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}),headers={'Access-Control-Allow-Origin':'*'};
  const items=[{id:'one',transactionDate:date,description:'Transport',quantity:'2',unitPrice:'100000',subtotal:'200000',vatRate:'10',vatAmount:'20000',amount:'220000',transactionCode:{code:'TRKV'}},{id:'two',transactionDate:date,description:'Packing',quantity:'1',unitPrice:'50000',subtotal:'50000',vatRate:'10',vatAmount:'5000',amount:'55000',transactionCode:{code:'TRKV'}}];
  await list.route('**/expense-requests?*',route=>route.fulfill({headers,json:[{id:1,title:'Factory expenses',requestDate:date,partner:{name:'Trucking Partner'},createdByEmployee:{name:'Applicant'},currency:'VND',subtotal:'250000',vatAmount:'25000',amount:'275000',items}]}));
  await list.route('**/outsourcing-requests?*',route=>route.fulfill({headers,json:[...items.map(item=>({...item,expenseRequestId:1,currency:'VND'})),{id:'old',transactionDate:date,description:'Legacy cost',currency:'VND',amount:'100'}]}));
  await list.route('**/src/context/ManagementPeriodContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:'export const useManagementPeriod=()=>({startDate:null,loading:false});'}));
  await list.route('**/expense-approval-settings?*',route=>route.fulfill({headers,json:{canDraft:true}}));
  await list.route('**/shipping-financial-documents/expenses?*',route=>route.fulfill({headers,json:[]}));
  await list.goto('http://127.0.0.1:'+port+'/transaction-request-acceptance.html?list');
  await list.locator('[data-expense-request="1"]').locator('td').nth(2).dblclick();
  assert.equal(await list.evaluate(()=>document.documentElement.dataset.destination),'request:1');
  await list.locator('[data-expense-row="old"]').waitFor();
  assert.deepEqual(listErrors,[]);await list.close();
  console.log('Expense document UI passed: ko/en/vi, multiple rows, add/remove, totals, same-body retry, code defaults and process FK payloads.');
  }
} finally {if(browser)await browser.close();vite.kill();unlinkSync(fixture);}
