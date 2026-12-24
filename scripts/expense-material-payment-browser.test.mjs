import {EXPENSE_REQUEST_TEXT} from '../frontend/src/constants/expenseRequest.js';
import {materialRegistrationText} from '../frontend/src/constants/materialRegistration.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {materialItemText} from '../frontend/src/constants/materialItems.js';
import {materialVariantManagementText} from '../frontend/src/constants/materialVariantManagement.js';
import {expensePaymentChecksText} from '../frontend/src/constants/expensePaymentChecks.js';
import {ledgerEntryText} from '../frontend/src/constants/ledgerEntry.js';
import {ACCOUNTING_CODE_TEXT} from '../frontend/src/constants/accountingCode.js';
import {accountingCompactText} from '../frontend/src/constants/accountingCompact.js';
import {materialItemInformation} from '../frontend/src/constants/materialItemInformation.js';
const file='frontend/expense-material-payment-test.html',port=43562;
const paidOnly=process.argv.includes('--paid-correction-only');
assert.ok(!existsSync(file));
writeFileSync(file,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter,Routes,Route}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import theme from'/src/theme';import Picker from'/src/components/MaterialItemPicker';import Entry from'/src/pages/App/BankLedgerEntry';import Line from'/src/components/ExpenseRequestLine';import{newExpenseLine}from'/src/utils/expenseRequest.mjs';import{EXPENSE_REQUEST_TEXT}from'/src/constants/expenseRequest';import{Table,TableBody}from'@mui/material';import{useLanguage}from'/src/context/LanguageContext';
window.testReact=React;
function Material(){const{languageCode}=useLanguage();const[selected,setSelected]=React.useState(null);const[revision,setRevision]=React.useState(0);return React.createElement(React.Fragment,null,React.createElement('button',{onClick:()=>{setSelected(null);setRevision(n=>n+1);}},'Reset picker'),React.createElement(Picker,{key:revision,orgId:1,baseId:8,languageCode,selectVariants:true,autoOpen:!selected,value:selected?.id,snapshot:selected?.data,onChange:setSelected}),React.createElement('output',null,selected?.data.variantId||''));}
const noop=()=>{};const codes=[{id:1,code:'EQPV',vatEnabled:true,isActive:true,base:{entryMode:'GENERAL',requiredFields:[],materialSettings:{enabled:false},orderInput:'HIDDEN',styleInput:'HIDDEN',processInput:'HIDDEN'}},{id:2,baseId:8,code:'CTNV',vatEnabled:true,isActive:true,taxTreatment:{suffix:'V'},base:{id:8,code:'CTN',nameEn:'Carton Box',entryMode:'GENERAL',requiredFields:[],attributeInputs:{},materialSettings:{enabled:true},orderInput:'HIDDEN',styleInput:'HIDDEN',processInput:'HIDDEN'}}];
function Expense(){const{languageCode}=useLanguage();const[line,setLine]=React.useState(()=>({...newExpenseLine(),currency:'USD',...(location.search.includes('legacy')?{itemId:'legacy-cost',transactionCodeId:1,quantity:'1',unitPrice:'100',vatRate:'0',unitId:1,details:{evidenceFile:'proof.pdf'}}:{})}));window.expenseTestLine=line;window.expenseTestShowExtra=()=>{codes[1]={...codes[1],base:{...codes[1].base,requiredFields:['transportDate']}};setLine(value=>({...value}));};const change=React.useCallback((key,patch)=>setLine(value=>({...value,...patch})),[]);return React.createElement(React.Fragment,null,React.createElement(Table,null,React.createElement(TableBody,null,React.createElement(Line,{line,paidCorrectionOnly:location.search.includes('legacy'),index:0,codes,orders:[],units:[],settings:{defaultVatRate:8},orgId:1,labels:EXPENSE_REQUEST_TEXT[languageCode],languageCode,onChange:change,onStatus:noop,onRemove:noop,onAdd:noop}))),React.createElement('output',null,line.materialItemSnapshot?.variantId||''));}
const ledger=location.search.includes('ledger'),lineMode=location.search.includes('line');createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(MemoryRouter,{initialEntries:[ledger?'/bank-ledger/edit/source':'/test']},ledger?React.createElement(Routes,null,React.createElement(Route,{path:'/bank-ledger/edit/:entryId',element:React.createElement(Entry)})):React.createElement(lineMode?Expense:Material))));</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
const names=name=>({nameEn:name,nameKo:name,nameVi:name});
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/expense-material-payment-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],writes=[],t=materialItemText[lang],m=materialVariantManagementText[lang];page.setDefaultTimeout(12000);page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  // Isolate this fixture from Vite reloads caused by other workspace tasks.
    await page.routeWebSocket('ws://127.0.0.1:'+port+'/**',socket=>socket.close());
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:"const p={entryType:'ORG',orgType:'MANUFACTURER',orgRole:'ACCOUNTANT',employeeId:1};export const useAuth=()=>({isAuthenticated:true,activeOrgId:1,activeProfile:p,accessProfile:p});"}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'en'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const a={navigateToPath:()=>{},showNotification:()=>{},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{},markTabChanged:()=>{},clearTabChanged:()=>{}};export const useAppActions=()=>a;'}));
  await page.route('**/src/components/AppNotice.jsx*',r=>r.fulfill({contentType:'application/javascript',body:"export default function Notice({children,action}){return window.testReact.createElement('div',{role:'alert'},children,action);}"}));
  await page.route('**/src/components/PageDialogProvider.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const getDiscardChangesMessage=()=>"Discard changes?";export const usePageDialogs=()=>({confirm:async()=>true});'}));
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'},unit={id:1,...names('Each')};
  const option={id:'master',baseId:8,industryId:1,unitId:1,variantId:'variant-existing',variantRevision:1,data:{...names('Carton Box'),variantId:'variant-existing',variantRevision:1,itemOwnerOrgId:1,itemOwnerSnapshot:{id:1,name:'BARO'},itemAttributeSnapshot:{type:names('40x50x60')},unit}};
  let options=[option],fail=lang==='ko'&&width===1440;
  await page.route('**/material-items/**',r=>{const req=r.request(),url=new URL(req.url());if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});assert.equal(url.searchParams.get('orgId'),'1',url.pathname+url.search);
   if(url.pathname.endsWith('/catalogue'))return r.fulfill({headers,json:{codes:[{baseId:8,base:{id:8,code:'CTN',...names('Carton Box')},materialUnitId:1}],units:[unit]}});
   if(url.pathname.endsWith('/registration-preview'))return r.fulfill({headers,json:{policy:{revision:0},drafter:{id:1,name:'BARO',orgRole:'ADMIN'},complete:true,stages:[{key:'step1',employeeId:1,role:'ADMIN',gradeMatch:'ANY',candidates:[{id:1,name:'BARO',orgRole:'ADMIN'}]}]}});
   if(url.pathname.endsWith('/variants')&&req.method()==='GET')return r.fulfill({headers,json:[]});
   if(url.pathname.endsWith('/variant-options'))return r.fulfill({headers,json:{master:{id:'master',data:{unit}},fields:{type:'HIDDEN',color:'HIDDEN'},colors:[]}});
   if(url.pathname.endsWith('/variants')&&req.method()==='POST'){const body=req.postDataJSON();writes.push(body);assert.equal(body.ownerId,1);assert.equal(body.baseId,8);return r.fulfill({headers,json:{id:body.clientKey,pending:true}});}
   assert.equal(url.searchParams.get('variants'),'1');return r.fulfill({headers,status:fail?503:200,json:fail?{error:'TEMPORARY'}:options});
  });
  await page.route('**/code-item-options?*',r=>r.fulfill({headers,json:{owners:[{id:1,code:'BARO',name:'BARO'},{id:2,code:'TSAN',name:'THE SAN'}],types:[]}}));
  if(!paidOnly){
  await page.route('**/text-acronyms*',r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'},json:{revision:1,entries:[]}}));await page.goto(`http://127.0.0.1:${port}/expense-material-payment-test.html`);
  if(fail){await page.getByRole('alert').waitFor();fail=false;await page.getByRole('alert').getByRole('button').first().click();}
  await page.getByRole('dialog').getByRole('cell',{name:'40x50x60',exact:true}).waitFor();
  const info=materialItemInformation[lang];await page.getByRole('button',{name:new RegExp(info.title)}).click();
  const explanation=page.getByRole('dialog',{name:info.title,exact:true});await explanation.waitFor();for(const paragraph of info.paragraphs)await explanation.getByText(paragraph,{exact:true}).waitFor();
  assert.equal(writes.length,0,'opening ownership guidance does not save or select a material');await page.keyboard.press('Escape');await explanation.waitFor({state:'hidden'});assert.equal(await page.getByRole('dialog').count(),1,'closing guidance returns to the material list');
  await page.getByRole('dialog').getByRole('cell',{name:'40x50x60',exact:true}).dblclick();
  await page.locator('output').filter({hasText:'variant-existing'}).waitFor();
  options=[];await page.getByRole('button',{name:'Reset picker'}).click();
  await page.getByRole('dialog').getByRole('button',{name:t.add,exact:true}).click();
  const editor=page.locator('[data-material-item-form]');await editor.waitFor();
  const owner=editor.getByRole('textbox',{name:new RegExp(t.owner)});await page.waitForFunction(()=>document.querySelector('[data-material-item-form] input')?.value==='BARO');assert.equal(await owner.inputValue(),'BARO','expense registration defaults to the actual current company');assert.equal(writes.length,0,'default selection is not a save');
  await owner.fill('TSAN');await owner.press('Enter');assert.equal(await owner.inputValue(),'THE SAN','the customer company remains an explicit choice');
  await owner.fill('BARO');await owner.press('Enter');
  await editor.getByRole('button',{name:t.save,exact:true}).click();
  await editor.waitFor({state:'hidden'});assert.equal(await page.locator('output').textContent(),'');assert.equal(writes.length,1);assert.equal(await page.getByRole('dialog').count(),1,'registering a material does not apply it to the document');await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});options=[option];
  await page.goto(`http://127.0.0.1:${port}/expense-material-payment-test.html?line`);
  const codeField=page.locator('[data-testid="expense-line"]').getByRole('textbox',{name:ACCOUNTING_CODE_TEXT[lang].code,exact:true});await codeField.fill('CTNV');await codeField.press('Enter');
  await page.getByRole('dialog').getByRole('cell',{name:'40x50x60',exact:true}).waitFor();
  await page.getByRole('dialog').getByRole('cell',{name:'40x50x60',exact:true}).dblclick();await page.waitForFunction(()=>Boolean(document.querySelector('output')?.textContent));assert.equal(await page.getByRole('dialog').count(),0,'material selection returns directly to the expense table');
  const beforeDetails=await page.evaluate(()=>JSON.stringify(window.expenseTestLine));
  await page.getByTestId('expense-line').getByRole('button',{name:accountingCompactText[lang].itemDetails,exact:true}).click();
  await page.getByRole('dialog').getByRole('cell',{name:'40x50x60',exact:true}).waitFor();
  assert.equal(await page.getByRole('dialog').count(),1);assert.equal(await page.locator('[data-testid="expense-line-links"]').count(),0,'material-only details skip the intermediate dialog');
  await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>JSON.stringify(window.expenseTestLine)),beforeDetails,'cancel does not change the row');
  }
  fail=false;
  await page.goto(`http://127.0.0.1:${port}/expense-material-payment-test.html?line&legacy`);
  const paidCode=page.locator('[data-testid="expense-line"] input').first();await paidCode.fill('CTNV');await paidCode.press('Enter');await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>window.expenseTestLine.transactionCodeId),1);
  await page.reload();await paidCode.fill('CTNV');await paidCode.press('Enter');await page.getByRole('dialog').getByRole('cell',{name:'40x50x60',exact:true}).dblclick();await page.waitForFunction(()=>Boolean(document.querySelector('output')?.textContent));assert.deepEqual(await page.evaluate(()=>[window.expenseTestLine.quantity,window.expenseTestLine.unitPrice,window.expenseTestLine.vatRate]),['1','100','0']);
  const paidLabels=EXPENSE_REQUEST_TEXT[lang],paidLine=page.getByTestId('expense-line');
  await paidLine.getByLabel(paidLabels.quantity,{exact:false}).fill('2');
  await paidLine.getByLabel(paidLabels.price,{exact:false}).fill('50');
  await paidLine.getByLabel(paidLabels.vat,{exact:false}).fill('0');
  assert.deepEqual(await page.evaluate(()=>[window.expenseTestLine.quantity,window.expenseTestLine.unitPrice,window.expenseTestLine.vatRate]),['2','50','0']);
  assert.equal(await page.locator('[data-testid="expense-line-links"]').count(),0);
  assert.equal(await page.evaluate(()=>window.expenseTestLine.details.evidenceFile),'proof.pdf');
  await paidLine.getByRole('button',{name:accountingCompactText[lang].itemDetails,exact:true}).click();
  await page.getByRole('dialog').getByRole('cell',{name:'40x50x60',exact:true}).waitFor();assert.equal(await page.getByRole('dialog').count(),1);assert.equal(await page.locator('[data-testid="expense-line-links"]').count(),0);
  await page.getByRole('dialog').getByRole('cell',{name:'40x50x60',exact:true}).dblclick();await page.getByRole('dialog').waitFor({state:'hidden'});
  assert.deepEqual(await page.evaluate(()=>[window.expenseTestLine.quantity,window.expenseTestLine.unitPrice,window.expenseTestLine.vatRate,window.expenseTestLine.details.evidenceFile]),['2','50','0','proof.pdf'],'direct material selection preserves financial and evidence inputs');
  await page.evaluate(()=>window.expenseTestShowExtra());await paidLine.getByRole('button',{name:accountingCompactText[lang].itemDetails,exact:true}).click();
  await page.locator('[data-testid="expense-line-links"] [role=group] [role=spinbutton]').first().waitFor();assert.equal(await page.getByRole('dialog').count(),1,'actual additional details retain their editor');await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});
  if(paidOnly){assert.deepEqual(errors,[]);await page.close();console.log('PASS paid correction preserves evidence without opening evidence dialog',lang,width);continue;}
  const reply=(pattern,json)=>page.route(pattern,r=>r.fulfill({headers,json}));
  const code={id:2,code:'CTNV',taxTreatment:{suffix:'V'},base:{nameEn:'Cartons',entryMode:'GENERAL',cashDirection:'OUT'}};
  const source={id:'source',revision:'r',accountId:'account',transactionDate:'2026-11-20',direction:'OUT',amount:'100',purpose:'',accountingCodeId:2,evidenceType:'EXPENSE',evidenceNumber:'EXP-1',bankFees:[],expenseItems:[{itemId:'cost',amount:'100',subtotal:'92.59',vatRate:'8',vatAmount:'7.41',accountingCode:code}],settlementLines:[],document:{id:1,version:1,reference:'EXP-1',items:[{id:'cost',remaining:'108',amount:'108',vatRate:'8',accountingCode:code}]} };
  await reply('**/bank-ledger/accounts?*',{accounts:[{id:'account',currencyCode:'USD'}]});await reply('**/bank-ledger/entries/source?*',source);await reply('**/bank-ledger/counterparties?*',[]);await reply('**/transaction-codes?*',[code]);await reply('**/app-settings?*',{defaultVatRate:'8'});await reply('**/approval-action-settings?*',{grades:[],settings:{rules:[]},drafter:{id:1,name:'Admin'}});
  await page.goto(`http://127.0.0.1:${port}/expense-material-payment-test.html?ledger`);
  const check=expensePaymentChecksText[lang];await page.getByRole('alert').filter({hasText:check.vat}).waitFor();await page.getByRole('alert').filter({hasText:check.difference}).waitFor();
  const reason=page.getByRole('textbox',{name:new RegExp(check.reason.replace(/[()]/g,'\\$&'),'i')});assert.equal(await reason.getAttribute('required'),'');
  await page.locator('form').evaluate(form=>form.requestSubmit());await page.getByRole('alert').filter({hasText:check.difference}).first().waitFor();
  await reason.fill('VAT difference pending supplier confirmation');assert.equal(await reason.inputValue(),'VAT difference pending supplier confirmation');
  const vat=page.getByRole('textbox',{name:ledgerEntryText[lang].vatRate,exact:true});assert.equal(await vat.getAttribute('readonly'),'');
  assert.deepEqual(errors,[]);await page.close();console.log('PASS expense material registration and VAT/difference guidance',lang,width);
 }
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
