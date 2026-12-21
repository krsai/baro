import {changeApprovalText} from '../frontend/src/constants/changeApprovals.js';
import {evidenceInputText} from '../frontend/src/constants/evidenceInput.js';
import {accountingDirectionText} from '../frontend/src/constants/accountingDirection.js';
import {invoicePaymentAccountText} from '../frontend/src/constants/invoicePaymentAccount.js';
import {materialItemText} from '../frontend/src/constants/materialItems.js';
import {invoicePartyText} from '../frontend/src/constants/invoiceParty.js';
import {EXPENSE_LOOKUP_TEXT} from '../frontend/src/constants/expenseLookup.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFileSync,writeFileSync,unlinkSync,existsSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {generalInvoiceText} from '../frontend/src/constants/generalInvoice.js';
import {invoiceMessages} from '../frontend/src/constants/invoiceMessages.js';
import {invoiceUi,invoiceSubmissionUi} from '../frontend/src/constants/invoiceUi.js';
import {ACCOUNTING_CODE_TEXT} from '../frontend/src/constants/accountingCode.js';
import {INVOICE_BANK_TEXT} from '../frontend/src/constants/invoiceBankConfirmation.js';
import {calculateGeneralInvoiceDraft} from '../frontend/src/utils/generalInvoice.mjs';
const roleName=value=>new RegExp('^'+RegExp.escape(String(value))+'$','i');
const fixtureName=process.argv.includes('--service')?'general-invoice-service-test':'general-invoice-test';
const html=`frontend/${fixtureName}.html`,jsx=`frontend/${fixtureName}.jsx`;
writeFileSync(html,`<meta charset="utf-8"><div id="root"></div><script type="module" src="/${fixtureName}.jsx"></script>`);
// JSX uses a normal Vite entry so the real workspace and all shared inputs run.
writeFileSync(jsx,`import React from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter} from 'react-router-dom';import {ThemeProvider,CssBaseline} from '@mui/material';import {createAppTheme} from '/src/theme';const theme=createAppTheme(new URLSearchParams(location.search).get('theme'));import Workspace from '/src/pages/App/invoice/InvoiceWorkspace';createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={['/invoices/new${process.argv.includes('--shipping-resume-only')?'?revision=draft-shipping':process.argv.includes('--shipping-source-only')?'?shippingChargeId=charge-source-ar':''}']}><ThemeProvider theme={theme}><CssBaseline/><Workspace view="editor"/></ThemeProvider></MemoryRouter>);`);
if(process.argv.includes('--tabs-only')){
 const layout=readFileSync('frontend/src/layouts/MainLayout.jsx','utf8');
 const start=layout.indexOf('const isKeepAliveCandidatePath ='),end=layout.indexOf('\n};',start)+3;
 const policy=layout.slice(start,end);
 writeFileSync(jsx,`import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter,Routes,Route,useNavigate,useLocation}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import theme from'/src/theme';import Workspace from'/src/pages/App/invoice/InvoiceWorkspace';
 const toPathname=path=>path.split('?')[0],EMPTY_WORKSPACE_PATH='/empty';${policy}
 function Shell(){const location=useLocation(),navigate=useNavigate(),[open,setOpen]=React.useState(true);window.invoiceNav=(path,options)=>{if(options?.closeTabId==='/invoices/new')setOpen(false);else if(path==='/invoices/new')setOpen(true);navigate(path);};const visible=location.pathname==='/invoices/new';return <>{(open&&(isKeepAliveCandidatePath('/invoices/new')||visible))&&<section style={{display:visible?'block':'none'}}><Routes location="/invoices/new"><Route path="/invoices/new" element={<Workspace view="editor"/>}/></Routes></section>}{!visible&&<div>Other page</div>}</>;}
 createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={['/invoices/new']}><ThemeProvider theme={theme}><CssBaseline/><Shell/></ThemeProvider></MemoryRouter>);`);
}
const port=process.argv.includes('--service')?43497:43293,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${path.basename(html)}`)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const [lang,width,failure,appearance] of [...['ko','en','vi'].flatMap(lang=>[1440,390].flatMap(width=>(process.argv.includes('--layout-only')?['standard','compact']:['standard']).map(theme=>[lang,width,'none',theme]))),['en',1440,'save','standard'],['en',1440,'issue','standard']]){
  if(process.argv.includes('--retry-only')&&failure==='none')continue;
  if((process.argv.includes('--customer-only')||process.argv.includes('--layout-only')||process.argv.includes('--codes-only')||process.argv.includes('--selection-only')||process.argv.includes('--tabs-only')||process.argv.includes('--currencies-only')||process.argv.includes('--focus-only')||process.argv.includes('--names-only'))&&failure!=='none')continue;
  if(process.argv.includes('--service')&&lang!=='en')continue;
  if(process.argv.includes('--shipping-source-only')&&failure!=='none')continue;
  const page=await browser.newPage({viewport:{width,height:1000},hasTouch:true}),errors=[],saves=[],issues=[],sourceReads=[];page.setDefaultNavigationTimeout(90000);let failed=false;
  console.log('Checking general invoice',lang,width,failure,appearance,process.argv.includes('--material-only')?'material':'standard');
  await page.addInitScript(language=>localStorage.setItem('baro_language_override',language),lang);
  page.on('pageerror',error=>{errors.push(error.message);if(process.argv.includes('--focus-only'))console.error('Page error:',error.message);});page.on('dialog',dialog=>dialog.accept());
  await page.route('**/src/context/AuthContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:`export const useAuth=()=>({activeOrgId:1,activeProfile:{orgType:'${process.argv.includes('--service')?'SERVICE':'MANUFACTURER'}'}});`}));
  await page.route('**/src/context/LanguageContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/AppContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:'const actions={navigateToPath:(path,options)=>{window.issued=true;window.invoiceNav?.(path,options);},showNotification:message=>(window.testNotices??=[]).push(String(message)),setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{}};export const useAppActions=()=>actions;'}));
  await page.route('**/src/components/PageDialogProvider.jsx*',route=>route.fulfill({contentType:'application/javascript',body:'export const getDiscardChangesMessage=()=>"Discard changes?";export const usePageDialogs=()=>({confirm:async()=>true,prompt:async()=>"Correction"});'}));
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  await page.route('**/text-acronyms',route=>route.fulfill({headers,json:{revision:1,entries:[]}}));
  await page.route('**/approval-action-settings?*',route=>route.fulfill({headers,json:{grades:[]}}));
  await page.route('**/change-approval-preview?*',route=>route.fulfill({headers,json:{complete:true,policy:{autoApproved:true},stages:[],drafter:{id:1,name:'Admin'}}}));
  await page.route('**/change-approval-requests?*',route=>{issues.push(route.request().postDataJSON());if(failure==='issue'&&!failed){failed=true;return route.abort('failed');}return route.fulfill({headers,json:{id:'approval',status:'APPROVED',result:{id:'issued'}}});});
  await page.route('**/invoices/**',route=>{
   const req=route.request(),url=new URL(req.url());if(req.method()==='OPTIONS')return route.fulfill({headers,status:204});
   if(url.pathname.endsWith('/payment-accounts'))return route.fulfill({headers,json:[{id:'default-bank',bankName:'Default Bank',accountNumber:'DEFAULT-001',accountHolder:'BARO',currency:{code:'VND'}},{id:'selected-bank',bankName:'Selected Bank',accountNumber:'CHOSEN-002',accountHolder:'BARO',swiftCode:'ASCBVNVX',updatedAt:'2026-11-25T00:00:00.000Z',currency:{code:'USD'}}]});
   if(url.pathname.endsWith('/customers'))return route.fulfill({headers,json:{rows:[{id:2,code:'CUST-001',searchText:'BARO CUST-001',name:process.argv.includes('--customer-only')?'THE SAN':'Customer',businessNumber:'TAX-123',contactName:'Ms. Contact',contactPhone:'0123456789',email:'Public@example.test',address:'Public address'}]}});
   if(url.pathname.endsWith('/general-source')){sourceReads.push(url.pathname);return route.fulfill({headers,json:{buyerOrgId:2,sellerOrgId:1,buyer:{code:'INTERNAL-BUYER',name:'Customer'},seller:{code:'INTERNAL-SELLER',name:'BARO'},sellerBankAccounts:[{id:'bank',isDefault:true,bankName:'Own Bank',accountNumber:'VND-001',accountHolder:'BARO',currency:{code:'VND'}}],codes:[{id:6,code:'TISE',nameKo:'Tax Exempt',nameEn:'Tax Exempt',nameVi:'Tax Exempt',cashDirection:'IN',vatEnabled:false,base:{code:'TIS',nameKo:'\uBC29\uC2B5\uC9C0',nameEn:'Tissue Paper',nameVi:'Gi\u1ea5y L\u00f3t'}},{id:7,code:'TISV',nameKo:'Taxable',nameEn:'Taxable',nameVi:'Taxable',cashDirection:'IN',vatEnabled:true,base:{code:'TIS',nameKo:'\uBC29\uC2B5\uC9C0',nameEn:'Tissue Paper',nameVi:'Gi\u1ea5y L\u00f3t'}},{id:1,code:'GENV',nameEn:'General sales',nameKo:'일반 매출',nameVi:'Doanh thu khác',cashDirection:'IN',vatEnabled:true},{id:2,code:'PBGV',nameEn:'Poly Bag',nameKo:'폴리백',nameVi:'Túi poly',cashDirection:'OUT',vatEnabled:true,...(process.argv.includes('--material-only')?{baseId:20,base:{materialSettings:{enabled:true}}}:{})},{id:4,code:'PBGZ',nameEn:'Poly Bag',nameKo:'\uD3F4\uB9AC\uBC31',nameVi:'Tui poly',cashDirection:'OUT',vatEnabled:false},{id:5,code:'PBGE',nameEn:'Poly Bag',nameKo:'\uD3F4\uB9AC\uBC31',nameVi:'Tui poly',cashDirection:'OUT',vatEnabled:false},{id:3,code:'TRKV',nameEn:'Inland transport',nameKo:'내륙운송료',nameVi:'Vận tải nội địa',cashDirection:'OUT',vatEnabled:true}],units:[{id:9,nameEn:'Pcs',nameKo:'\uAC1C',nameVi:'C\u00e1i',isActive:true}],currencies:['VND','USD','KRW']}});}
   if(req.method()==='GET'&&url.pathname.endsWith('/orders'))return route.fulfill({headers,json:{rows:[],hasMore:false}});
   if(req.method()==='POST'&&url.pathname.endsWith('/issue')){issues.push(req.postDataJSON());if(failure==='issue'&&!failed){failed=true;return route.abort('failed');}return route.fulfill({headers,json:{id:'issued'}});}
   if(req.method()==='POST'&&url.pathname.endsWith('/drafts')){const body=req.postDataJSON();saves.push(body);assert.equal(body.documentKind,'GENERAL');assert.deepEqual(body.orders,[]);assert.equal(body.basis,null);if(!process.argv.includes('--currencies-only'))assert.equal(calculateGeneralInvoiceDraft(body.lines,body.currency).amount,'1375000');else {assert.equal(calculateGeneralInvoiceDraft(body.lines,body.currency).currencyTotals.length,2);assert.deepEqual(body.lines.map(row=>row.currencyCode),['USD','VND']);}if(failure==='save'&&!failed){failed=true;return route.abort('failed');}return route.fulfill({headers,json:{id:'draft',revision:1,clientKey:body.clientKey}});}
   throw new Error('Unexpected invoice request: '+req.method()+' '+url.pathname);
  });
  await page.route('**/material-items/catalogue?*',route=>route.fulfill({headers,json:{codes:[{baseId:20,base:{id:20,code:'PBG',nameEn:'Poly Bag Material',nameKo:'Poly Bag Material',nameVi:'Poly Bag Material'}}],units:[]}}));
  await page.route('**/material-items/registration-preview?*',route=>route.fulfill({headers,json:{complete:true,policy:{revision:0},stages:[]}}));
  await page.route('**/material-items/options?*',route=>route.fulfill({headers,json:[{id:'material-master',baseId:20,unitId:9,variantId:'material-variant',variantRevision:2,data:{nameEn:'Poly Bag Material',nameKo:'Poly Bag Material',nameVi:'Poly Bag Material',details:{length:30,width:40,height:0.08},unit:{id:9,nameEn:'Pcs',nameKo:'\uAC1C',nameVi:'C\u00e1i'},variantId:'material-variant',variantRevision:2}}]}));
  if(process.argv.includes('--shipping-resume-only'))await page.route('**/invoices/drafts/draft-shipping?*',route=>route.fulfill({headers,json:{id:'draft-shipping',revision:4,clientKey:'draft-client-key',buyerOrgId:2,content:{documentKind:'GENERAL',shippingChargeId:'charge-source-ar',shippingChargeVersion:3,currency:'KRW',fields:{date:'2026-12-06',expectedCollectionDate:'2026-12-15',seller:{name:'Edited Seller'},buyer:{name:'Customer'},notes:'Edited remark'},lines:[{key:'edited-line',transactionCodeId:6,description:'Edited Freight',quantity:'7',unitPrice:'99',vatRate:'0',currencyCode:'KRW',unit:''}]}}}));
  if(process.argv.includes('--shipping-source-only'))await page.route('**/shipping-requests/charge-sources/*',route=>route.fulfill({json:{id:'charge-source-ar',version:3,jobId:'job2',jobNumber:'JOB-000002',direction:'SALES',partyId:2,settlementNumber:'ST-000042',billNumber:'HBL-42',remark:'Settlement remark',description:'Imported Freight',currencyCode:'USD',quantity:null,unitPrice:null,amount:'85',items:[{transactionCodeId:11,code:'INVE',description:'Imported Freight',currencyCode:'USD',quantity:'2',unitPrice:'42.5'},{description:'Local Handling',currencyCode:'VND',quantity:'3',unitPrice:'10000'}]}}));
  await page.goto(`http://127.0.0.1:${port}/${path.basename(html)}?theme=${appearance}`);
  if(process.argv.includes('--shipping-source-only')){const resume=process.argv.includes('--shipping-resume-only');await page.locator('input[value="'+(resume?'Edited Freight':'Imported Freight')+'"]').waitFor();assert.ok(await page.locator('input').evaluateAll((nodes,price)=>nodes.some(node=>Number(node.value)===price),resume?99:42.5));assert.equal(await page.locator('input[value='+(resume?'KRW':'USD')+']').count(),1);if(!resume)assert.equal(await page.locator('input[value=VND]').count(),1);assert.equal(await page.locator('[data-invoice-form-header=editing]').count(),1);await page.locator('[data-invoice-party-toggle]').click();const parties=page.locator('[data-invoice-form-header] input[name=companyName]');await parties.first().waitFor();assert.equal(await parties.count(),2);const a=await parties.nth(0).boundingBox(),b=await parties.nth(1).boundingBox();if(width===1440){assert.ok(Math.abs(a.y-b.y)<2);assert.ok(b.x>a.x+a.width);}else assert.ok(b.y>a.y);assert.match(await page.locator('[data-shipping-invoice-reference]').innerText(),/ST-000042.*HBL-42/);assert.match(await page.locator('.invoice-remark textarea').first().inputValue(),resume?/Edited/i:/Settlement/i);if(resume)assert.equal(await parties.nth(0).inputValue(),'Edited Seller');assert.equal(saves.length,0);assert.equal(sourceReads.length,1);assert.deepEqual(errors,[]);console.log('PASS settlement invoice parties, reference and draft preservation',lang,width,appearance,resume);await page.close();continue;}
  const t=generalInvoiceText[lang],u=invoiceUi[lang];
  assert.equal(await page.getByRole('combobox',{name:roleName(t.type)}).count(),0,'List entry has no order/general type selector');
  const customer=page.getByRole('textbox',{name:roleName(invoicePartyText[lang].target)});
  if(process.argv.includes('--layout-only')){
   const expected=appearance==='compact'?'rgb(184, 198, 211)':'rgb(223, 229, 237)';
   const header=page.getByTestId('document-entry-header');
   await header.waitFor();
   for(const field of ['date','schedule']){
    const outline=header.locator('[data-entry-field="'+field+'"] fieldset').first();
    assert.equal(await outline.evaluate(el=>getComputedStyle(el).borderTopColor),expected,field+' outline follows the active theme');
   }
   const disabledOutline=page.getByTestId('general-invoice-line').first().locator('.MuiOutlinedInput-root.Mui-disabled fieldset').first();
   assert.equal(await disabledOutline.evaluate(el=>getComputedStyle(el).borderTopColor),expected,'disabled text and picker borders match');
  }
  const initialRow=page.getByTestId('general-invoice-line').first();await initialRow.waitFor().catch(async e=>{throw Error(e.message+' ERRORS '+errors.join('; ')+' BODY '+await page.locator('body').innerText());});assert.equal(await page.locator('[data-document-entry-summary]').count(),1,'a new invoice shows its complete form before recipient selection');assert.equal(await initialRow.getByRole('textbox',{name:roleName(t.price)}).isDisabled(),true);assert.equal(sourceReads.length,0);assert.equal(saves.length,0);assert.equal(issues.length,0);
  if(process.argv.includes('--customer-only')){
   await customer.fill('THE');await customer.press('Enter');const partial=page.getByRole('dialog');await partial.waitFor();assert.equal(await partial.getByText('THE SAN',{exact:true}).count(),1);assert.equal(await page.getByTestId('general-invoice-line').count(),1);await page.keyboard.press('Escape');await partial.waitFor({state:'hidden'});await customer.fill('');
   await customer.press('F2');const dialog=page.getByRole('dialog'),lookup=EXPENSE_LOOKUP_TEXT[lang];await dialog.getByText('CUST-001',{exact:true}).click();const details=dialog.getByTestId('payee-details');await details.getByText('0123456789',{exact:true}).waitFor();assert.equal(await details.getByText('TAX-123',{exact:true}).count(),1);assert.equal(await details.getByTestId('payee-accounts').count(),0);
   await dialog.getByRole('textbox',{name:lookup.keyword,exact:true}).fill('BARO');await dialog.locator('tbody tr').first().dblclick();await dialog.waitFor({state:'hidden'});
   await page.getByTestId('general-invoice-line').waitFor();assert.equal(await customer.inputValue(),'CUST-001');
   for(const query of ['BARO','CUST-001']){await customer.fill(query);await customer.press('Enter');assert.equal(await page.getByRole('dialog').count(),0);}assert.deepEqual(errors,[]);await page.close();continue;
  }
  await customer.fill('Customer');await customer.press('Enter');
  const row=page.getByTestId('general-invoice-line').first();await row.waitFor();
  assert.equal(await page.locator('[data-invoice-form-header] input[name="number"]').count(),0,'automatic invoice number is not an input');
  const columnLabels=await page.locator('[data-invoice-entry-grid] thead th').allTextContents();assert.deepEqual(columnLabels.slice(0,11),['#',t.code,t.description,t.currency,t.quantity,t.unit,t.price,t.vat,t.subtotal,t.tax,t.total]);
  if(process.argv.includes('--layout-only')||process.argv.includes('--codes-only')){
   const header=page.getByTestId('document-entry-header');
   assert.deepEqual(await header.locator('[data-entry-field]').evaluateAll(nodes=>nodes.map(n=>n.dataset.entryField)),['date','number','payee','schedule']);assert.ok((await header.locator('[data-document-party-name]').boundingBox()).width<=216);
   assert.equal(await page.locator('.invoice-sheet').count(),0,'Entry uses the active app theme');
   const summary=page.locator('[data-document-entry-summary]');assert.equal(await summary.count(),1);assert.equal(await summary.locator('[data-document-entry-totals] input').count(),0,'computed totals use text');
   assert.equal(await page.locator('[data-document-items]').getByText(/^(항목|Items|Hạng Mục)\s*[·:]\s*\d+$/).count(),0,'item tables have no count banner');
   const remark=await summary.locator('textarea').first().boundingBox(),totalsBox=await summary.locator('[data-document-entry-totals]').boundingBox(),account=summary.locator('[data-invoice-bank-compact]'),accountBox=await account.boundingBox();
   assert.equal(await account.count(),1);assert.equal(await account.locator('[data-invoice-bank-card]').count(),0,'empty account guide does not render placeholder rows');
   assert.ok(accountBox.y>=remark.y+remark.height,'account guide follows REMARK');
   if(width===1440){assert.ok(remark.x+remark.width<=totalsBox.x);assert.ok(accountBox.x+accountBox.width<=totalsBox.x);assert.ok(Math.abs(remark.y-totalsBox.y)<20);}else {assert.ok(totalsBox.y>=accountBox.y+accountBox.height);assert.ok(accountBox.x>=0&&accountBox.x+accountBox.width<=width);}

   assert.equal(await header.locator('.compact-date-picker').count(),2);
   await header.locator('[data-entry-field="schedule"]').getByRole('button').click();const calendar=page.getByRole('dialog');await calendar.getByRole('gridcell',{name:'15',exact:true}).click();if(await calendar.isVisible())await calendar.getByRole('button').last().click();await calendar.waitFor({state:'hidden'});
   assert.equal(await page.getByRole('button',{name:roleName(t.partyDetails)}).count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'Only the item table scrolls horizontally');
  }
  if(process.argv.includes('--layout-only')){
   const summary=page.locator('[data-invoice-party-summary]'),toggle=page.locator('[data-invoice-party-toggle]');assert.ok((await summary.boundingBox()).height<70);assert.equal(await page.locator('[data-invoice-party-fields] input').count(),0);assert.equal(await toggle.getAttribute('aria-expanded'),'false');
   const reads=sourceReads.length;await toggle.click();const partyFields=page.locator('[data-invoice-party-fields]');await partyFields.getByRole('textbox').first().waitFor();assert.equal(await partyFields.locator('input[name=companyName]').count(),2);await toggle.click();await partyFields.waitFor({state:'hidden'});assert.equal(sourceReads.length,reads);assert.equal(saves.length,0);assert.equal(issues.length,0);
  }
  if(process.argv.includes('--compact-only')){assert.deepEqual(errors,[]);assert.equal(saves.length,0);assert.equal(issues.length,0);console.log('PASS compact invoice entry, disclosure, data preservation and internal scrolling',lang,width,appearance);await page.close();continue;}
  const code=row.getByRole('textbox',{name:roleName(ACCOUNTING_CODE_TEXT[lang].code)});
  if(process.argv.includes('--names-only')){
   for(const query of ['tissue','TISSUE','방습','giay lot','Giấy Lót','Tissue Paper']){
    await code.fill(query);await code.press('Enter');const dialog=page.getByRole('dialog');await dialog.waitFor();
    assert.equal(await dialog.getByRole('cell',{name:'TISE',exact:true}).count(),1);assert.equal(await dialog.getByRole('cell',{name:'TISV',exact:true}).count(),1);
    await dialog.getByRole('row').filter({has:page.getByRole('cell',{name:'TISE',exact:true})}).dblclick();await dialog.waitFor({state:'hidden'});assert.equal(await code.inputValue(),'TISE');
    assert.equal(await row.getByRole('textbox',{name:roleName(t.description)}).inputValue(),({ko:'방습지',en:'Tissue Paper',vi:'Giấy Lót'})[lang]);
   }
   await code.fill('TISV');await code.press('Enter');assert.equal(await code.inputValue(),'TISV');assert.equal(await page.getByRole('dialog').count(),0);
   assert.equal(saves.length,0);assert.equal(sourceReads.length,1);assert.deepEqual(errors,[]);await page.close();continue;
  }
  if(process.argv.includes('--codes-only')){
   for(const [query,expected]of [['POL','PBGV'],['TRK','TRKV'],['폴리백','PBGV']]){await code.fill(query);await code.press('Enter');const dialog=page.getByRole('dialog');await dialog.waitFor();const candidate=dialog.getByRole('row').filter({has:page.getByRole('cell',{name:expected,exact:true})});await candidate.dblclick();await dialog.waitFor({state:'hidden'});assert.equal(await code.inputValue(),expected);}
  }else if(process.argv.includes('--material-only')){
   if(process.argv.includes('--focus-only')){
    await code.fill('PBG');await code.press('Enter');const codeDialog=page.getByRole('dialog').filter({has:page.getByRole('cell',{name:'PBGV',exact:true})});await codeDialog.waitFor();await codeDialog.getByRole('row').filter({has:page.getByRole('cell',{name:'PBGV',exact:true})}).dblclick();await codeDialog.waitFor({state:'hidden'});
   }else{await code.fill('PBGV');await code.press('Enter');}
   const materialDialog=page.getByRole('dialog');await materialDialog.waitFor();
   await materialDialog.getByRole('row').filter({hasText:'30 \u00d7 40 \u00d7 0.08'}).getByRole('button',{name:materialItemText[lang].select,exact:true}).click();await materialDialog.waitFor({state:'hidden'});
   if(process.argv.includes('--focus-only'))await row.getByRole('textbox',{name:roleName(t.description)}).and(page.locator(':focus')).waitFor({timeout:3000});
   assert.equal(await row.getByRole('textbox',{name:roleName(t.description)}).inputValue(),'Poly Bag Material / 30 × 40 × 0.08 mm');
   const materialButton=row.getByRole('button',{name:materialItemText[lang].select,exact:true});
   assert.equal(await materialButton.innerText(),'','Material selection uses an icon without repeating the description');
   const positions=await row.locator('.MuiInputBase-root').evaluateAll(nodes=>nodes.map(node=>Math.round(node.getBoundingClientRect().y)));
   assert.equal(new Set(positions).size,1,'Material selection keeps item inputs in one aligned row');
   await materialButton.click();await materialDialog.waitFor();await page.keyboard.press('Escape');await materialDialog.waitFor({state:'hidden'});
   assert.equal(await row.getByRole('textbox',{name:roleName(t.description)}).inputValue(),'Poly Bag Material / 30 × 40 × 0.08 mm');
   assert.equal(await row.getByRole('textbox',{name:roleName(t.unit)}).inputValue(),({ko:'\uAC1C',en:'Pcs',vi:'C\u00e1i'})[lang]);
   if(process.argv.includes('--focus-only')){
    const description=row.getByRole('textbox',{name:roleName(t.description)}),qty=row.getByRole('textbox',{name:roleName(t.quantity)}),currency=row.getByRole('combobox',{name:roleName(t.currency)}),price=row.getByRole('textbox',{name:roleName(t.price)}),vat=row.getByRole('textbox',{name:roleName(t.vat)}),add=row.getByRole('button',{name:roleName(t.add)});
    const focused=control=>control.and(page.locator(':focus')).waitFor({timeout:3000});
    await description.dispatchEvent('keydown',{key:'Enter',code:'Enter',isComposing:true,bubbles:true});await focused(description);
    await focused(description);await description.press('Tab');await focused(qty);await qty.press('Shift+Tab');await focused(description);await description.press('Enter');await focused(qty);
    await qty.press('Enter');await focused(currency);await currency.press('Shift+Tab');await focused(qty);
    await description.focus();await description.press('F2');await materialDialog.waitFor();await materialDialog.getByRole('row').filter({hasText:'30 \u00d7 40 \u00d7 0.08'}).getByRole('button',{name:materialItemText[lang].select,exact:true}).click();await materialDialog.waitFor({state:'hidden'});await focused(qty);
    await qty.press('Tab');await focused(currency);await currency.press('Enter');await page.getByRole('option',{name:'USD',exact:true}).click();await focused(price);
    await price.press('Shift+Tab');await focused(currency);await currency.press('Enter');await page.getByRole('option',{name:'VND',exact:true}).click();await focused(price);
    await price.press('Enter');await focused(vat);await vat.press('Enter');await focused(add);await add.press('Enter');
    const second=page.getByTestId('general-invoice-line').nth(1);await focused(second.getByRole('textbox',{name:roleName(ACCOUNTING_CODE_TEXT[lang].code)}));assert.match(await second.getByRole('combobox',{name:roleName(t.currency)}).textContent(),/VND/);
    await second.getByRole('textbox',{name:roleName(t.quantity)}).focus();await page.keyboard.press('Enter');const unit=second.getByRole('combobox',{name:roleName(t.unit)});await focused(unit);await unit.press('Enter');await page.locator('[role="option"][data-value="9"]').click();await focused(second.getByRole('combobox',{name:roleName(t.currency)}));
    const secondPrice=second.getByRole('textbox',{name:roleName(t.price)});await secondPrice.focus();await secondPrice.press('Enter');const secondAdd=second.getByRole('button',{name:roleName(t.add)});await focused(secondAdd);await secondAdd.press('Shift+Tab');await focused(secondPrice);
    await second.getByRole('button',{name:roleName(t.remove)}).click();await focused(code);await code.press('Enter');await focused(description);assert.equal(await page.getByRole('dialog').count(),0);
    await description.fill('Manual material note');await description.press('F2');await materialDialog.waitFor();await page.keyboard.press('Escape');await materialDialog.waitFor({state:'hidden'});await focused(description);assert.equal(await description.inputValue(),'Manual Material Note');assert.equal(saves.length,0);
   }
  }else{await code.fill('GENV');await code.press('Enter');assert.match(await row.getByRole('textbox',{name:roleName(t.description)}).inputValue(),roleName(({ko:'\uC77C\uBC18 \uB9E4\uCD9C',en:'General sales',vi:'Doanh thu kh\u00e1c'})[lang]));}
  const quantity=row.getByRole('textbox',{name:roleName(t.quantity)});await quantity.click();await page.waitForFunction(()=>{const input=document.activeElement;return input?.value==='1'&&input.selectionStart===0&&input.selectionEnd===1;});await page.keyboard.type('2');assert.equal(await quantity.inputValue(),'2');
  await row.getByRole('textbox',{name:roleName(t.description)}).fill('Polybag agency purchase');
  if(process.argv.includes('--currencies-only')){await row.getByRole('combobox',{name:roleName(t.currency)}).click();await page.getByRole('option',{name:'USD',exact:true}).click();}
  if(!process.argv.includes('--material-only')){await row.getByRole('combobox',{name:roleName(t.unit)}).focus();await row.getByRole('combobox',{name:roleName(t.unit)}).press('ArrowDown');await page.locator('[role="option"][data-value="9"]').click();}await row.getByRole('textbox',{name:roleName(t.quantity)}).fill('1000');await row.getByRole('textbox',{name:roleName(t.price)}).fill('1250');await row.getByRole('textbox',{name:roleName(t.vat)}).fill('10');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'Only the item table may scroll horizontally');
  if(process.argv.includes('--tabs-only')){
   for(const path of ['/inventory/materials','/invoices']){
    await page.evaluate(path=>window.invoiceNav(path),path);await page.getByText('Other page',{exact:true}).waitFor();
    await page.evaluate(()=>window.invoiceNav('/invoices/new'));await row.waitFor();
    assert.equal(await row.getByRole('textbox',{name:roleName(t.description)}).inputValue(),'Polybag Agency Purchase');
    assert.equal((await row.getByRole('textbox',{name:roleName(t.quantity)}).inputValue()).replaceAll(',',''),'1000');
    assert.equal(await customer.inputValue(),'CUST-001');assert.equal(await code.inputValue(),process.argv.includes('--material-only')?'PBGV':'GENV');
    assert.equal(sourceReads.length,1);assert.equal(saves.length,0);
   }
  }
  if(process.argv.includes('--currencies-only')){
   await row.getByRole('button',{name:roleName(t.add)}).click();const second=page.getByTestId('general-invoice-line').nth(1);assert.match(await second.getByRole('combobox',{name:roleName(t.currency)}).textContent(),/USD/);
   await second.getByRole('combobox',{name:roleName(t.currency)}).click();await page.getByRole('option',{name:'VND',exact:true}).click();
   await second.getByRole('button',{name:roleName(t.add)}).click();const third=page.getByTestId('general-invoice-line').nth(2);assert.match(await third.getByRole('combobox',{name:roleName(t.currency)}).textContent(),/VND/);await third.getByRole('button',{name:roleName(t.remove)}).click();
   const secondCode=second.getByRole('textbox',{name:roleName(ACCOUNTING_CODE_TEXT[lang].code)});await secondCode.fill('GENV');await secondCode.press('Enter');await second.getByRole('textbox',{name:roleName(t.price)}).fill('2000');await second.getByRole('combobox',{name:roleName(t.unit)}).click();await page.locator('[role="option"][data-value="9"]').click();
   assert.equal(await page.getByTestId('document-entry-header').count(),1);assert.equal(await page.locator('[data-invoice-entry-metadata]').count(),0);
   if(lang==='ko'&&width===1440)if(process.argv.includes('--screenshots'))await page.screenshot({path:'logs/invoice-currencies-preview.png',fullPage:true});
  }
  assert.equal(await page.evaluate(message=>(window.testNotices||[]).includes(message),accountingDirectionText[lang].mismatch),false,'Customer invoice must not warn about supplier cash direction');
  const paymentText=invoicePaymentAccountText[lang],accountGuide=page.getByTestId('invoice-payment-account');await page.getByRole('button',{name:roleName(paymentText.select)}).click();const bankDialog=page.getByRole('dialog');await bankDialog.waitFor();await bankDialog.getByRole('row').filter({hasText:'CHOSEN-002'}).getByRole('checkbox').check();await bankDialog.getByRole('button',{name:roleName(paymentText.apply)}).click();await bankDialog.waitFor({state:'hidden'});
  assert.equal(await accountGuide.getAttribute('data-invoice-bank-compact'),'true');assert.equal(await accountGuide.locator('[data-invoice-bank-card]').count(),1);
  for(const value of ['Selected Bank','CHOSEN-002','BARO','USD','ASCBVNVX'])assert.ok((await accountGuide.innerText()).includes(value));
  const changeAccount=accountGuide.getByRole('button',{name:roleName(paymentText.change)});assert.ok((await changeAccount.getAttribute('class')).includes('MuiButton-text'));
  if(process.argv.includes('--layout-only')){const before=await accountGuide.innerText();await changeAccount.focus();await changeAccount.press('Enter');await bankDialog.waitFor();await bankDialog.getByRole('row').filter({hasText:'CHOSEN-002'}).getByRole('checkbox').uncheck();await page.keyboard.press('Escape');await bankDialog.waitFor({state:'hidden'});assert.equal(await accountGuide.innerText(),before,'cancel keeps selected account guide');assert.equal(saves.length,0);assert.equal(issues.length,0);}
  if(!process.argv.includes('--layout-only')&&!process.argv.includes('--codes-only')){await page.getByTestId('document-entry-header').locator('[data-entry-field="schedule"]').getByRole('button').click();const calendar=page.getByRole('dialog');await calendar.getByRole('gridcell',{name:'15',exact:true}).click();if(await calendar.isVisible())await calendar.getByRole('button').last().click();await calendar.waitFor({state:'hidden'});}
  assert.equal(await page.getByRole('checkbox',{name:roleName(t.review)}).count(),0);const issue=page.getByRole('button',{name:roleName(u.issue)});await issue.click();

  if(failure==='save'){await page.waitForFunction(message=>window.testNotices?.includes(message),t.uncertain);assert.equal(await row.getByRole('textbox',{name:roleName(t.description)}).isDisabled(),true);await issue.click();}
  const approval=page.getByRole('dialog'),approvalText=changeApprovalText[lang];await approval.getByRole('button',{name:approvalText.request,exact:true}).click();if(failure==='issue')await approval.getByRole('button',{name:approvalText.retry,exact:true}).click();
  await page.waitForFunction(()=>window.issued===true).catch(async error=>{console.error({lang,width,failure,saves:saves.length,issues:issues.length,errors,alerts:await page.getByRole('alert').allTextContents(),dialogs:await page.getByRole('dialog').allTextContents(),issuePresent:await issue.count()});throw error;});
  assert.equal(await page.evaluate(message=>(window.testNotices||[]).includes(message),invoiceSubmissionUi[lang].issued),true,'successful invoice issuance reports issuance');
  if(process.argv.includes('--layout-only'))assert.match(saves[0].fields.expectedCollectionDate,/^\d{4}-\d{2}-15$/);
  assert.equal(sourceReads.length,1);assert.equal(saves[0].fields.bankAccountId,'selected-bank');assert.match(saves[0].fields.bank,/CHOSEN-002/);assert.doesNotMatch(saves[0].fields.bank,/DEFAULT-001/);assert.equal(saves[0].fields.bankAccountSnapshot.swiftCode,'ASCBVNVX');assert.deepEqual(errors,[]);
  if(process.argv.includes('--tabs-only')){
   await page.getByText('Other page',{exact:true}).waitFor();await page.evaluate(()=>window.invoiceNav('/invoices/new'));
   await page.getByTestId('invoice-party-picker').waitFor();assert.equal(await page.getByTestId('general-invoice-line').count(),0,'Issuance closes the cached form');
  }
  if(process.argv.includes('--codes-only'))assert.equal(saves[0].lines[0].transactionCodeId,2,'OUT-direction polybag code retains its actual company FK through issuance');
  assert.equal(saves[0].lines[0].unitId,9);if(process.argv.includes('--material-only')){assert.equal(saves[0].lines[0].materialItemId,'material-master');assert.equal(saves[0].lines[0].materialVariantId,'material-variant');assert.equal(saves[0].lines[0].materialVariantRevision,2);}
  if(failure==='save')assert.deepEqual(saves[0],saves[1]);if(failure==='issue'){assert.equal(saves.length,1);assert.deepEqual(issues[0],issues[1]);}
  if(lang==='ko'&&width===1440&&failure==='none'){
   if(process.argv.includes('--screenshots'))await page.screenshot({path:'logs/general-invoice-entry-preview.png',fullPage:true});
   const content=saves[0],calculation=calculateGeneralInvoiceDraft(content.lines,content.currency);
   const invoice={status:'ISSUED',invoiceNumber:'INV-TEST',snapshot:{version:4,templateVersion:'BARO_INVOICE_V1',documentKind:'GENERAL',fields:{...content.fields,number:'INV-TEST'},orders:[],currencyCode:content.currency,currencyTotals:calculation.currencyTotals.map(total=>({...total,total:total.amount})),subtotal:calculation.subtotal,vatAmount:calculation.vatAmount,total:calculation.amount,lines:calculation.lines.map(row=>({...row,lineKey:row.key}))}};
   const pdf=await page.evaluate(async invoice=>{const {buildIssuedInvoicePdfBlob}=await import('/src/utils/issuedInvoicePdf.js');const blob=await buildIssuedInvoicePdfBlob(invoice,'ko');const bytes=new Uint8Array(await blob.arrayBuffer());return {type:blob.type,size:blob.size,header:String.fromCharCode(...bytes.slice(0,5))};},invoice);
   assert.equal(pdf.type,'application/pdf');assert.equal(pdf.header,'%PDF-');assert.ok(pdf.size>1000);
  }
  await page.close();
 }
 console.log(process.argv.includes('--compact-only')?'PASS compact general invoice entry and company disclosure; ko/en/vi desktop/mobile in standard/compact themes.':process.argv.includes('--names-only')?'PASS: registered base ko/en/vi names, tissue substring/case, Vietnamese accents, explicit tax variants and exact code selection; ko/en/vi desktop/mobile.':process.argv.includes('--focus-only')?'PASS: invoice material dialog focus, F2/cancel, Tab/Shift+Tab/Enter, IME, readonly/disabled skipping and added/deleted row focus; ko/en/vi desktop/mobile.':process.argv.includes('--currencies-only')?'PASS: row currencies, inheritance, mixed totals, header number/date, issue and PDF; ko/en/vi desktop/mobile.':process.argv.includes('--tabs-only')?'PASS: invoice draft survives material/list page round trips without extra reads or saves; issued form closes and reopens empty; ko/en/vi desktop/mobile.':process.argv.includes('--selection-only')?'PASS: material name/specification, reselect/cancel, unit/FK and issuance; ko/en/vi desktop/mobile.':process.argv.includes('--codes-only')?'PASS: three-row company details without internal codes, POL/Poly Bag/Korean and transport code selection, scoped FK through VAT/issue/PDF; '+(process.argv.includes('--service')?'SERVICE en desktop/mobile':'MANUFACTURER ko/en/vi desktop/mobile'):process.argv.includes('--layout-only')?'PASS: general-only entry, date/party/number/collection order, active themes, party details, separate code/subtotal columns, date payload, issuance and PDF; ko/en/vi standard/compact desktop/mobile.':process.argv.includes('--customer-only')?'PASS: invoice customer code column, code search/selection and original buyer ID; ko/en/vi desktop/mobile.':'General invoice workspace: ko/en/vi desktop/mobile, customer without orders, codes/items/VAT, bank confirmation, issue and uncertain save/issue retries passed.');
}finally{await browser?.close();server.kill();for(const file of [html,jsx])if(existsSync(file))unlinkSync(file);}
