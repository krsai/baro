import {changeApprovalText} from '../frontend/src/constants/changeApprovals.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {invoiceEditText} from '../frontend/src/constants/invoiceEdit.js';
import {invoiceUi} from '../frontend/src/constants/invoiceUi.js';
import {generalInvoiceText} from '../frontend/src/constants/generalInvoice.js';
import {combineInvoiceSources} from '../frontend/src/utils/invoiceDraft.mjs';
const file=path.resolve('frontend/invoice-detail-edit-test.html');assert.ok(!existsSync(file));
writeFileSync(file,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import theme from'/src/theme';import List from'/src/pages/App/invoice/InvoiceList.jsx';createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(List,{orgId:1,invoiceId:'i1',languageCode:new URLSearchParams(location.search).get('lang')}))));</script>`);
const port=43537,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});let browser;
const party=name=>({name,address:'Saved Address',taxId:'123',phone:'',email:'',country:'VN'});
const orderSource={orderId:'o1',orderNumber:'PO-1',sourceUpdatedAt:'2026-11-27T00:00:00.000Z',sellerOrgId:1,buyerOrgId:2,seller:party('Seller'),buyer:party('Buyer'),currencies:['USD'],styles:[{styleId:10,orderedQuantity:10,producedQuantity:10,ready:true,prices:[{pricingBasis:'MANUFACTURING_SERVICE_PRICE',currencyCode:'USD',entries:[{quantity:1,unitPrice:'2'}]}]}],lines:[{key:'item1:S',itemId:1,styleId:10,description:'Shirt',orderedQuantity:10,quantity:'10'}],sellerBankAccounts:[]};
try{
 for(let n=0;n<100;n++){try{if((await fetch(`http://127.0.0.1:${port}/${path.basename(file)}`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const kind of ['ORDER','GENERAL'])for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
  if(process.argv.includes('--smoke')&&(lang!=='ko'||width!==1440))continue;
  if(process.argv.includes('--general-only')&&kind!=='GENERAL')continue;
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],writes=[];let paid=false;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAppActions=()=>({showNotification:()=>{},markTabChanged:()=>{},clearTabChanged:()=>{},navigateToPath:()=>{},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{}});'}));
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({activeOrgId:1});'}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from'/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  const combined=combineInvoiceSources([orderSource]),fields={number:'INV-001',date:'2026-11-27',expectedCollectionDate:'2026-12-15',seller:party('Seller'),buyer:party('Buyer'),bankAccounts:[],bank:'',notes:'Original'};
  const orders=kind==='ORDER'?[{sourceOrderId:'o1',sourceOrderNumber:'PO-1',sourceUpdatedAt:orderSource.sourceUpdatedAt,billingPercentage:'100',basisAmount:'20',billedAmount:'20',netAmount:'20',priorReceivedAmount:'0',appliedDeductionAmount:'0',vatRate:'0',vatAmount:'0'}]:[];
  const lines=kind==='ORDER'?combined.lines.map(row=>({...row,lineKey:row.key,quantity:10,unitPrice:'2',amount:'20'})):[{lineKey:'general-line-1',transactionCodeId:3,description:'Service',unit:'Pcs',quantity:'1',unitPrice:'20',vatRate:'0',vatAmount:'0',subtotal:'20',amount:'20',currencyCode:'USD'}];
  const invoice={id:'i1',documentKind:kind,status:'ISSUED',invoiceNumber:'INV-001',buyerOrgId:2,currencyCode:'USD',pricingBasis:'MANUFACTURING_SERVICE_PRICE',orders,payments:[],editRevision:'revision-1',snapshot:{version:5,templateVersion:'BARO_INVOICE_V1',documentKind:kind,fields,orders,lines,currencyCode:'USD',subtotal:'20',total:'20',currencyTotals:kind==='GENERAL'?[{currencyCode:'USD',subtotal:'20',vatAmount:'0',total:'20'}]:undefined}};
  await page.route('**/text-acronyms',r=>r.fulfill({json:{revision:1,entries:[]},headers:{'Access-Control-Allow-Origin':'*'}}));
  const approvalHeaders={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  await page.route('**/app-settings?*',r=>r.fulfill({headers:approvalHeaders,json:{defaultVatRate:'0'}}));
  await page.route('**/approval-action-settings?*',r=>r.fulfill({headers:approvalHeaders,json:{grades:[]}}));
  await page.route('**/change-approval-preview?*',r=>r.fulfill({headers:approvalHeaders,json:{reissue:{number:invoice.invoiceNumber,before:{invoice},after:{invoice:{snapshot:{...invoice.snapshot,...(kind==='ORDER'?{lines:lines.map(line=>({...line,unitPrice:'3',amount:'30'})),total:'30'}:{}),reissueNumber:1,fields:{...fields,notes:'Corrected'}}}}},complete:true,policy:{autoApproved:kind==='ORDER'},stages:kind==='ORDER'?[]:[{key:'final',role:'ADMIN',employeeId:2,name:'Reviewer',required:true,candidates:[{id:2,name:'Reviewer'}]}],drafter:{id:1,name:'Admin'}}}));
  await page.route('**/change-approval-requests?*',r=>{
   if(r.request().method()==='OPTIONS')return r.fulfill({headers:approvalHeaders});
   const request=r.request().postDataJSON();assert.equal(request.menu,'INVOICE');assert.equal(request.operation,'UPDATE');assert.equal(request.sourceId,'i1');
   if(kind==='GENERAL')assert.equal(request.reason,'Correct Invoice Remark');
   writes.push(request.payload);invoice.snapshot.fields=request.payload.fields;invoice.editRevision='revision-2';
   return r.fulfill({headers:approvalHeaders,json:{id:'change-1',status:'APPROVED',result:{id:'i1'}}});
  });
  await page.route('**/invoices/**',r=>{const u=new URL(r.request().url()),headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
   if(r.request().method()==='OPTIONS')return r.fulfill({headers});
   if(u.pathname==='/invoices/issued/i1'){
    assert.equal(r.request().method(),'GET','issued invoices change through the common approval request');
    return r.fulfill({headers,json:{...invoice,editLockedReason:paid?'INVOICE_DELETE_PAYMENT_LINKED':null}});
   }
   if(u.pathname==='/invoices/order-source/o1')return r.fulfill({headers,json:orderSource});
   if(u.pathname==='/invoices/general-source')return r.fulfill({headers,json:{buyerOrgId:2,seller:fields.seller,buyer:fields.buyer,sellerBankAccounts:[],codes:[{id:3,code:'TSTE',nameEn:'Service',cashDirection:'IN',vatEnabled:false}],units:[]}});
   throw Error('Unexpected request '+r.request().method()+' '+u.pathname);
  });
  await page.goto(`http://127.0.0.1:${port}/${path.basename(file)}?lang=${lang}`);
  const save=page.getByRole('button',{name:invoiceEditText[lang].save,exact:true});await save.waitFor();assert.equal(await save.isDisabled(),true);
  const price=kind==='ORDER'?page.locator('[data-invoice-vat-treatment] + td input').first():page.getByLabel(generalInvoiceText[lang].price,{exact:true}).first();
  const initial=kind==='ORDER'?'2':'20';
  if(kind==='ORDER'){
   const notices=page.locator('[data-app-notice]');
   const count=await notices.count();
   await price.fill('3.');
   assert.equal(await notices.count(),count);
   assert.equal(await save.isDisabled(),true);
   assert.equal(await price.getAttribute('aria-invalid'),'false');
   await price.blur();
   assert.equal(await price.getAttribute('aria-invalid'),'true');
   assert.equal(await notices.count(),count);
  }
  await price.fill('3.8');assert.equal(await save.isEnabled(),true);
  await price.fill(initial+'.00');assert.equal(await save.isDisabled(),true);
  await price.fill('3');await price.fill(initial);assert.equal(await save.isDisabled(),true);
  const remark=page.locator('.invoice-remark textarea').first();await remark.fill('Corrected').catch(async failure=>{console.error(JSON.stringify({kind,lang,errors,body:await page.locator('body').innerText()}));throw failure;});
  const header=page.getByTestId('document-entry-header').first(),number=header.locator('[data-entry-field="number"] input');
  assert.equal(await number.inputValue(),'INV-001');assert.equal(await number.getAttribute('readonly'),'');
  const numberBox=await header.locator('[data-entry-field="number"] .MuiInputBase-root').boundingBox(),dateBox=await header.locator('[data-entry-field="date"] .MuiPickersInputBase-root').first().boundingBox();
  assert.ok(Math.abs(numberBox.height-dateBox.height)<=1,'number and date use the same control height');if(width>600)assert.ok(Math.abs(numberBox.y-dateBox.y)<=1,'number and date align in the header');
  if(kind==='ORDER')await page.locator('[data-invoice-vat-treatment] + td input').first().fill('3');
  await save.click();const approval=page.getByRole('dialog');await approval.getByText('INV-001 · REV.1').waitFor();
  if(kind==='ORDER'){
   assert.match(await approval.locator('[data-approval-field$=":unitPrice"]').first().innerText(),/\$2\.00[\s\S]*\$3\.00/);
   assert.match(await approval.locator('[data-approval-field="invoice-total"]').innerText(),/\$20\.00[\s\S]*\$30\.00/);
  }
  if(kind==='GENERAL'){
   assert.equal(await approval.locator('table').count(),0);
   await approval.locator('[data-testid="approval-changes"] button').click();
   assert.equal(await approval.locator('[data-approval-field$=":unitPrice"]').innerText(),'$20.00');
  }
  assert.match(await approval.locator('[data-approval-field="invoice-notes"]').innerText(),/Original[\s\S]*Corrected/);
  await approval.getByRole('button',{name:changeApprovalText[lang].cancel,exact:true}).click();
  assert.equal(writes.length,0);assert.equal(await remark.inputValue(),'Corrected');
  await save.click();await approval.getByText('INV-001 · REV.1').waitFor();
  if(kind==='ORDER')assert.equal(await approval.getByRole('textbox').count(),0);
  else await approval.getByRole('textbox',{name:changeApprovalText[lang].reason,exact:false}).fill('Correct Invoice Remark');
  assert.equal(writes.length,0);assert.equal(invoice.snapshot.fields.notes,'Original','opening the approval request preserves the issued source');
  await approval.getByRole('button',{name:kind==="ORDER"?invoiceEditText[lang].confirm:invoiceEditText[lang].request,exact:true}).click();await approval.waitFor({state:'hidden'});
  for(let n=0;n<100&&!writes.length;n++)await page.waitForTimeout(30);
  assert.equal(writes.length,1);if(kind==='ORDER')assert.equal(writes[0].lines[0].unitPriceOverride,'3');assert.equal(writes[0].fields.number,'INV-001');assert.equal(writes[0].editRevision,'revision-1');
  await page.locator('.invoice-summary').waitFor();
  assert.equal(await page.locator('table [data-invoice-order-controls]').count(),0);
  if(kind==='GENERAL'){
   const summary=page.locator('[data-document-entry-summary]'),notes=await summary.locator('[data-invoice-entry-notes]').boundingBox(),totals=await summary.locator('[data-document-entry-totals]').boundingBox();
   assert.ok(width>600?notes.x+notes.width<=totals.x+1:notes.y+notes.height<=totals.y+1,'shared summary keeps remarks beside totals on desktop and above them on mobile');
  }
  assert.equal(await remark.inputValue(),'Corrected');assert.equal(await page.getByTestId('invoice-payment-account').count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  paid=true;await page.reload();await page.getByText(invoiceEditText[lang].locked,{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:invoiceEditText[lang].save,exact:true}).count(),0);assert.deepEqual(errors,[]);
  await page.close();console.log('PASS invoice detail',kind,lang,width);
 }
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
