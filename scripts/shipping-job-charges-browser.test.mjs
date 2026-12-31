import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const purchase=process.argv.includes('--purchase-review');
const fixture=purchase?'purchase-review-test.html':'shipping-job-charges-test.html';
const html='frontend/'+fixture,port=purchase?43586:43567;
assert.ok(!existsSync(html));
writeFileSync(html,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="page-save"></div><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import{appThemes}from'/src/theme';import Page from'/src/components/ShippingJobCharges';import Inbox from'/src/components/DashboardWidgets';import'/src/styles/form.css';
const p=new URLSearchParams(location.search);createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(ThemeProvider,{theme:appThemes[p.get('theme')]},React.createElement(CssBaseline),React.createElement(p.has('inbox')?Inbox:Page,{initialPurchaseId:p.get('purchaseReviewId'),reviewInbox:true,reviewTitle:'업무 검토',companyId:7,userId:99,widgets:[],open:true,saveActionsTarget:p.has('topSave')?document.getElementById('page-save'):undefined,orgId:7,job:{id:'job-000002',number:'JOB-000002',status:'DRAFT',data:{cbm:p.get('override')?'0.3':'12.3456',weightKg:p.get('override')?'200':'23456',chargeableWeightKg:'900.5'}},languageCode:p.get('lang'),onClose:()=>{window.closedCharges=true;}}))));</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${fixture}`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of (purchase?['ko']:process.env.SETTLEMENT_LANG?[process.env.SETTLEMENT_LANG]:['ko','en','vi']))for(const width of (process.env.SETTLEMENT_WIDTH?[Number(process.env.SETTLEMENT_WIDTH)]:process.argv.includes('--mobile-only')?[390]:[1440,390]))for(const theme of (process.env.SETTLEMENT_THEME?[process.env.SETTLEMENT_THEME]:['standard','compact'])){
  const page=await browser.newPage({viewport:{width,height:1000},hasTouch:width===390}),errors=[],writes=[],rows=[];let first=true,firstIssue=true,firstDelete=true;const deleteWrites=[];const issueWrites=[];
  page.setDefaultTimeout(12000);page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});page.on('dialog',dialog=>dialog.accept());
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useAuth=()=>({activeOrgId:7,activeProfile:{entryType:'ORG',orgType:'SERVICE',orgRole:'ADMIN',employeeId:99},isAuthenticated:true,accessProfile:{entryType:'ORG',orgType:'SERVICE',orgRole:'ADMIN'}});`}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`const actions={showNotification(){},navigateToPath:path=>window.openedPath=path,markTabChanged(){},clearTabChanged(){},setUnsavedChangesGuard(){},clearUnsavedChangesGuard(){}};export const useAppActions=()=>actions;`}));
  await page.route('**/transaction-codes?**',route=>route.fulfill({json:[{id:71,code:'FRTE',nameEn:'Freight',base:{nameEn:'Freight',cashDirection:'BOTH'}},{id:72,code:'HDLE',nameEn:'Handling',base:{nameEn:'Handling',cashDirection:'BOTH'}}]}));
  await page.route('**/app-settings?**',route=>route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{defaultVatRate:'8'}}));
  await page.route('**/local-ai/remarks/**',route=>{const id=new URL(route.request().url()).pathname.split('/').at(-1),row=rows.find(row=>row.id===id),sourceText=row?.issued?.snapshot?.remark??row?.remark;return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{rows:sourceText?[{status:'READY',sourceText,translations:{ko:'정산 비고 번역',en:'Settlement remark translation',vi:'Bản dịch ghi chú quyết toán'}}]:[]}});});
  await page.route('**/expense-approval-settings?**',route=>route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{drafter:{id:1,name:'Drafter'},settings:{rules:[]},candidates:[]}}));
  await page.route('**/evidence-attachments/status?**',route=>route.fulfill({json:{configured:purchase}}));
  if(purchase){
   const path='/nas-evidence/11111111-1111-1111-1111-111111111111/invoice.pdf';
   const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
   await page.route('**/evidence-attachments?**',route=>route.fulfill({headers,json:{path,reference:''}}));
   await page.route('**/evidence-attachments/*/content?**',route=>route.fulfill({headers,json:{contentBase64:'YWJj',contentType:'application/pdf',fileName:'invoice.pdf'}}));
  }
  let readings=0,reading;
  await page.route('**/text-acronyms*',route=>route.fulfill({json:{revision:0,entries:[]}}));
  await page.route('**/shipping-requests/**',async route=>{const req=route.request(),headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};if(req.method()==='OPTIONS')return route.fulfill({headers});
   if(req.url().includes('/purchase-history/')){
    const {purchaseReview:a,entryLines}=writes[0];
    const item={description:'Unlisted fee',currencyCode:'USD',priceCurrency:'USD',quantity:'1',quantityUnit:'EA',unitPrice:'3',net:'3',vatRate:'0'};
    const result={lines:[item,entryLines[0]],payments:a.payments};
    return route.fulfill({headers,json:[{id:a.id,result,decision:{...a,first:result,lines:entryLines,excluded:[{id:a.excludedIds[0],item}]}}]});
   }
   if(req.url().includes('/purchase-reviews')){
    if(req.url().includes('/purchase-reviews/inbox'))return route.fulfill({headers,json:[{id:reading.id,jobId:'job-000002',jobNumber:'JOB-000002',status:'READY',filename:'invoice.pdf',checks:1,chargeId:reading.chargeId,attachmentId:reading.attachmentId,targetBillId:reading.targetBillId,file:{path:'/nas-evidence/'+reading.attachmentId+'/invoice.pdf',reference:''}}]});
    if(req.method()==='POST'){reading=req.postDataJSON();readings++;return route.fulfill({headers,json:{status:'PENDING'}});}
    const unitPrice=readings===1?'10':'11';
    return route.fulfill({headers,json:{id:'reading-'+readings,status:'READY',context:{start:'MAIN_CARRIAGE',end:'MAIN_CARRIAGE',partners:{pickup:[11]}},result:{codeSuggestions:[{status:'MISSING',source:'AI',options:[],transactionCodeId:null},{status:'AUTO',partyId:11,source:'VERIFIED',options:['FRT'],transactionCodeId:71,reason:'Partner feedback'}],supplier:'Partner A',bill:'MBL-001',number:'AP-77',chargeDate:'2026-11-29',remark:'',lines:[{description:'Unlisted fee',quantity:'1',quantityUnit:'EA',currencyCode:'USD',priceCurrency:'USD',unitPrice:'3',vatRate:'0',stage:'pickup',net:'3',vat:'0',vatCurrency:'USD',evidence:'Fee USD 3'},{description:'Freight',quantity:'2',quantityUnit:'KG',currencyCode:'USD',priceCurrency:'USD',unitPrice,vatRate:'0',stage:'pickup',net:String(2*unitPrice),vat:'0',vatCurrency:'USD',evidence:'Freight USD'}],payments:[{currencyCode:'USD',total:String(2*unitPrice)}]}}});
   }
   if(req.url().includes('/charge-sources/')){const row=rows.find(row=>req.url().includes(row.id));return route.fulfill({headers,json:{...row,jobId:'job-000002',jobNumber:'JOB-000002'}});}
   if(req.url().includes('/settlements/')){const row=rows.find(row=>req.url().includes(row.id));if(req.method()==='POST'){const body=req.postDataJSON();issueWrites.push(body);if(firstIssue){firstIssue=false;return route.fulfill({headers,status:503,json:{error:'UNCONFIRMED'}});}row.issuedAt='2026-12-06T12:00:00.000Z';row.issued={chargeId:row.id,issuedAt:row.issuedAt,snapshot:{version:1,number:'ST-'+row.settlementNumber.padStart(6,'0'),direction:row.direction,chargeDate:row.chargeDate,jobNumber:'JOB-000002',company:{name:'Forwarder'},party:{name:row.partyId===11?'Partner A':'Partner B'},bill:{number:'HBL-001'},remark:row.remark,items:structuredClone(row.entryLines),currencyCode:row.currencyCode}};}return route.fulfill({headers,json:row.issued});}
   if(req.method()==='DELETE'){const body=req.postDataJSON();deleteWrites.push({url:req.url(),body});if(firstDelete){firstDelete=false;return route.fulfill({headers,status:503,json:{error:'UNCONFIRMED'}});}const index=rows.findIndex(row=>req.url().includes(row.id));rows.splice(index,1);return route.fulfill({headers,json:{deleted:true}});}
   if(req.method()==='POST'){const body=req.postDataJSON();writes.push(body);assert.equal(body.billId,null);if(first){first=false;return route.fulfill({headers,status:503,json:{error:'UNCONFIRMED'}});}const saved={...body,version:1,settlementNumber:String(rows.length+1)};rows.push(saved);return route.fulfill({headers,json:{id:body.id,version:1,settlementNumber:saved.settlementNumber}});}
   return route.fulfill({headers,json:{customerId:11,salesParties:[{id:'sr:shipper',role:'shipper',name:'Ocean Shipper'},{id:'sr:other',role:'notify',billId:'house-0001',name:'Other BL'}],purchasePartnerIds:process.argv.includes('--partners-only')?[11]:[11,12],units:[{code:'CBM',nameEn:'Cubic meter'},{code:'R.TON',nameEn:'Revenue Ton'},{code:'CWT',nameEn:'Chargeable Weight (kg)'},{code:'mm',nameEn:'Millimeter'}],rows,bills:[{id:'master-0001',kind:'MASTER',number:'MBL-001'},{id:'house-0001',kind:'HOUSE',number:'HBL-001'}],parties:[{id:11,code:'PARTY-A',name:'Partner A'},{id:12,code:'PARTY-B',name:'Partner B'}],currencies:[{code:'USD'},{code:'VND'}]}});
  });
  await page.goto(`http://127.0.0.1:${port}/${fixture}?lang=${lang}&theme=${theme}&override=${process.argv.includes('--unit-override-only')?'1':''}${(purchase||process.argv.includes('--top-save-only'))?'&topSave=1':''}`,{waitUntil:'domcontentloaded',timeout:30000});
  const t=await page.evaluate(async lang=>(await import('/src/components/ShippingJobCharges.jsx')).shippingJobChargeText[lang],lang),dialog=page.locator('[data-document-entry-workspace]');
  assert.ok(t.ar);assert.ok(t.ap);assert.doesNotMatch(await dialog.innerText(),/Debit Note|Credit Note/);assert.doesNotMatch(await dialog.innerText(),/AR\/AP/);
  const workflow=await page.evaluate(async lang=>(await import('/src/constants/shippingNames.js')).shippingSettlementText[lang],lang);
  const financial=await page.evaluate(async lang=>(await import('/src/constants/shippingFinancial.js')).shippingFinancialText[lang],lang);
  const pickStatement=async number=>{const picker=dialog.locator('[data-settlement-picker]').getByRole('combobox');await picker.focus();await picker.press('Enter');await page.getByRole('option',{name:new RegExp(number)}).click().catch(async error=>{console.error(JSON.stringify({number,rows,body:await page.locator('body').innerText()}));throw error;});};
 const selectCode=async(editor,index=0,code='FRTE')=>{const input=editor.locator('[data-settlement-code]').nth(index).getByRole('textbox');await input.fill(code);await input.press('Tab');};
 const finishIssue=async()=>{const modal=page.getByRole('dialog');await modal.waitFor();await modal.getByRole('button',{name:financial.cancel,exact:true}).click();await modal.waitFor({state:'hidden'});};
 const registerNew=async()=>{await dialog.locator('[data-settlement-picker]').getByRole('combobox').click();await page.getByRole('option',{name:workflow.registerNew,exact:true}).click();};
 const selectBL=async text=>{await dialog.locator('[data-settlement-bill]').getByRole('combobox').click();await page.getByRole('option',{name:text,exact:true}).click();};
 const addEntry={ko:'등록 건 추가',en:'Add Entry',vi:'Thêm Hồ Sơ'}[lang];
  await dialog.locator('[data-shipping-job-charge-editor]').waitFor();assert.equal(await dialog.getByRole('button',{name:addEntry,exact:true}).count(),0);
  assert.equal(await dialog.locator('[data-document-entry-summary]').evaluate(node=>[...node.children].filter(child=>child.tagName!=='STYLE').length),2,'remark/translations and totals retain two summary columns');
  await dialog.locator('[data-shipping-job-charge-editor]').waitFor();assert.equal(writes.length,0,'opening the input form creates no saved charges');assert.equal(await dialog.locator('[data-shipping-invoice-action]').isDisabled(),true,'incomplete input cannot be issued');assert.equal(await dialog.locator('[data-document-entry-summary]').count(),1);assert.equal(await dialog.locator('[data-shipping-charge-line]').count(),1);assert.equal(await dialog.locator('[data-save-settlement]').count(),0,'standalone save is removed');assert.equal(await dialog.locator('[data-settlement-controls] > .MuiStack-root > button').count(),2,'only issue and delete remain');assert.equal(await dialog.getByRole('tab').count(),2);assert.equal(await dialog.locator('[data-charge-draft]').count(),0);
  if(purchase){
   await dialog.getByRole('tab',{name:t.ap}).click();
   await dialog.locator('[data-evidence-input-action]').click();
   const picker=page.waitForEvent('filechooser');
   await page.locator('[data-evidence-popover] [role=menuitem]').first().click();
   await (await picker).setFiles({name:'invoice.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4')});
   await page.keyboard.press('Escape');
   await page.getByRole('button',{name:'입력표에 적용'}).waitFor();
   assert.equal(readings,1);
   const chargesUrl=page.url();
   await page.route('**/dashboard/widget-policy?**',r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{allowed:[],roles:{}}}));
   await page.goto(chargesUrl+'&inbox=1');
   await page.getByRole('button',{name:/JOB-000002.*코드 확인/}).click();
   assert.equal(await page.evaluate(()=>window.openedPath),'/shipping/job-000002?stage=charges&purchaseReviewId='+reading.id);
   await page.goto(chargesUrl+'&purchaseReviewId='+reading.id);
   await page.getByRole('button',{name:'입력표에 적용'}).click();
   assert.equal(readings,1,'resume does not enqueue another analysis');
   assert.equal(writes.length,0);
   await page.getByText(/업무 범위 외/).first().waitFor();
   await page.getByRole('button',{name:'이번 저장에서 제외'}).click();
   assert.equal(Number(await page.getByLabel('최종 지급액 USD').inputValue()),20);
   await page.getByText(/파트너 검증 이력/).first().waitFor();
   await page.getByRole('button',{name:'코드 확인',exact:true}).click();
   await page.getByText(/사용자 확인/).first().waitFor();
   const price=dialog.locator('[name=unitPrice]');
   assert.equal(await price.inputValue(),'10');
   await price.fill('12');
   await page.getByRole('button',{name:'재판독',exact:true}).click();
   await page.getByRole('button',{name:'재판독 결과 · 11'}).waitFor();
   assert.equal(await price.inputValue(),'12');
   await page.getByRole('button',{name:'재판독 결과 · 11'}).click();
   await page.getByLabel('최종 지급액 USD').fill('22');
   const check=page.getByRole('checkbox',{name:/원본·BL/});
   await check.check();
   await price.fill('13');
   assert.equal(await check.isChecked(),false);
   await page.getByLabel('최종 지급액 USD').fill('26');
   await check.check();
   const save=page.locator('#page-save [data-save-settlement]');
   await save.click();await page.locator('#page-save').getByRole('button',{name:t.retry,exact:true}).click();
   await page.getByRole('button',{name:'검토 이력'}).waitFor();
   assert.equal(writes.length,2);assert.deepEqual(writes[0],writes[1]);
   assert.equal(writes[0].entryLines.length,1);
   assert.equal(writes[0].entryLines[0].description,'Freight');
   assert.equal(writes[0].purchaseReview.id,'reading-2');
   assert.equal(writes[0].purchaseReview.appliedId,'reading-1');
   assert.equal(writes[0].purchaseReview.choices[writes[0].entryLines[0].id].transactionCodeId,'manual');
   assert.equal(writes[0].entryLines[0].unitPrice,'13');
   assert.deepEqual(writes[0].purchaseReview.excludedIds,[writes[0].purchaseReview.previousIds[0]]);
   await page.getByRole('button',{name:'검토 이력'}).click();
   await page.getByRole('button',{name:/입력표에 추가.*Unlisted fee/}).click();
   await dialog.locator('[name=unitPrice-1]').waitFor({timeout:5000});
   assert.equal(await dialog.locator('[name=unitPrice-1]').inputValue(),'3');
   assert.equal(await save.isDisabled(),true);
   assert.deepEqual(errors,[]);console.log('PASS AI purchase review',lang,width,theme);await page.close();continue;
  }
  if(process.argv.includes('--top-save-only')){
   const save=page.locator('#page-save [data-save-settlement]'),editor=dialog.locator('[data-shipping-job-charge-editor]');
   assert.equal(await save.count(),1);assert.equal(await save.isDisabled(),true);
   await selectCode(editor);const party=editor.getByRole('textbox',{name:t.party,exact:true});await party.fill('PARTY-A');await party.press('Tab');
   await editor.locator('[name=description]').fill('Top Page Save');await editor.locator('[name=unitPrice]').fill('25');
   await save.click();await page.locator('#page-save').getByRole('button',{name:t.retry,exact:true}).waitFor();
   assert.equal(await editor.locator('[name=description]').isDisabled(),true);assert.equal(await dialog.locator('[data-shipping-invoice-action]').count(),1);
   await save.click();await page.waitForFunction(()=>document.querySelector('#page-save [data-save-settlement]')?.disabled);
   assert.equal(writes.length,2);assert.deepEqual(writes[0],writes[1]);assert.equal(await page.getByRole('dialog').count(),0,'saving never opens issuance');
   assert.equal(await dialog.locator('[data-save-settlement]').count(),0);assert.equal(await editor.locator('[name=description]').inputValue(),'Top Page Save');
   assert.deepEqual(errors,[]);console.log('PASS page header settlement save, retry and body issue/delete',lang,width,theme);await page.close();continue;
  }
  if(process.argv.includes('--sales-parties-only')){
   const editor=dialog.locator('[data-shipping-job-charge-editor]');
   const party=editor.getByRole('textbox',{name:t.party,exact:true});
   await party.fill('');await party.press('Enter');
   const lookup=page.getByRole('dialog');await lookup.waitFor({timeout:5000});
   await lookup.getByText('Partner A',{exact:true}).waitFor({timeout:5000});
   assert.equal(await lookup.getByText('Partner B',{exact:true}).count(),0);
   assert.equal(await lookup.getByText('Other BL',{exact:true}).count(),0);
   await lookup.getByText('Ocean Shipper',{exact:true}).dblclick();
   await lookup.waitFor({state:'hidden',timeout:5000});
   assert.equal(await editor.locator('[data-document-party-name] input').inputValue(),'Ocean Shipper');
   await party.fill('PARTY-B');await party.press('Tab');
   assert.equal(await editor.locator('[data-document-party-name] input').inputValue(),'Partner B');
   assert.equal(writes.length,0);assert.deepEqual(errors,[]);
   console.log('PASS sales parties',lang,width,theme);await page.close();continue;
  }
  if(process.argv.includes('--partners-only')){
   await dialog.getByRole('tab',{name:t.ap,exact:true}).click();const editor=dialog.locator('[data-shipping-job-charge-editor]'),party=editor.getByRole('textbox',{name:t.party,exact:true});
   await party.fill('PARTY-B');await party.press('Enter');const lookup=page.getByRole('dialog');await lookup.waitFor();assert.equal(await lookup.getByText('Partner B',{exact:true}).count(),0);await page.keyboard.press('Escape');
   await party.fill('PARTY-A');await party.press('Tab');assert.ok((await editor.locator('[data-document-party-name] input').inputValue()).includes('Partner A'));assert.equal(writes.length,0);
   await dialog.getByRole('tab',{name:t.ar,exact:true}).click();const sales=dialog.locator('[data-shipping-job-charge-editor]').getByRole('textbox',{name:t.party,exact:true});await sales.fill('PARTY-B');await sales.press('Tab');assert.ok((await editor.locator('[data-document-party-name] input').inputValue()).includes('Partner B'));assert.equal(writes.length,0);assert.deepEqual(errors,[]);
   console.log('PASS purchase assigned partner only, sales customer unaffected',lang,width,theme);await page.close();continue;
  }
  if(process.argv.includes('--unit-override-only')){
   const editor=dialog.locator('[data-shipping-job-charge-editor]');await selectCode(editor);
   const party=editor.getByRole('textbox',{name:t.party,exact:true});await party.fill('PARTY-A');await party.press('Tab');
   const unit=editor.locator('[data-shipping-charge-line]').first().locator('td').nth(5).getByRole('combobox'),quantity=editor.locator('[name=quantity]'),price=editor.locator('[name=unitPrice]');
   await unit.fill('R.TON');await page.getByRole('option',{name:'R.TON',exact:true}).click();assert.equal(await quantity.inputValue(),'0.3');assert.equal(await quantity.isEditable(),true);
   await quantity.fill('1');await price.fill('12.5');await editor.locator('[name=description]').fill('Minimum one revenue ton');
   await unit.focus();await unit.press('ArrowDown');await page.getByRole('option',{name:'R.TON',exact:true}).click();assert.equal(await quantity.inputValue(),'1','reselecting the same unit retains the manual minimum');
   await price.fill('25');assert.equal(await quantity.inputValue(),'1');assert.match(await editor.locator('[data-shipping-charge-total]').innerText(),/25/);
   await dialog.locator('[data-shipping-invoice-action]').click();await dialog.getByRole('button',{name:t.retry,exact:true}).click();await finishIssue();
   assert.deepEqual(writes[0],writes[1]);assert.equal(writes[1].entryLines[0].quantity,'1');assert.equal(writes[1].entryLines[0].quantityUnit,'R.TON');assert.equal(writes[1].amount,'25.0000');
   await page.reload({waitUntil:'domcontentloaded'});await pickStatement('ST-000001');assert.equal(await editor.locator('[name=quantity]').inputValue(),'1','reloading does not recalculate a saved override');
   assert.deepEqual(errors,[]);console.log('PASS automatic R.TON 0.3, manual minimum 1, same-unit selection, price edit, retry and reload',lang,width,theme);await page.close();continue;
  }
  for(const [direction,tab] of [['SALES',t.ar],['PURCHASE',t.ap]]){
   await dialog.getByRole('tab',{name:tab,exact:true}).click();
   const editor=dialog.locator('[data-shipping-job-charge-editor]');await editor.waitFor();assert.ok((await editor.locator('[data-document-party-name]').boundingBox()).width<=216);assert.equal(await editor.getByRole('textbox',{name:t.target,exact:true}).count(),0,'shipment is already in the title');
   const header=editor.locator('[data-testid="document-entry-fields"]');
   assert.deepEqual(await header.locator('[data-entry-field]').evaluateAll(nodes=>nodes.map(node=>node.dataset.entryField)),['date','payee']);
   const dimensions=await header.locator('[data-entry-field]').evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};}));
   assert.ok(dimensions[0].width<=144);assert.ok(dimensions[1].width<=328);
   if(width===1440){assert.ok(dimensions.every(r=>Math.abs(r.y-dimensions[0].y)<2),'all header fields align on one row');assert.ok(dimensions.every(r=>Math.abs(r.height-dimensions[0].height)<2),'all header fields have one height');}
   assert.ok(await dialog.locator('[data-settlement-bill]').innerText(),'BL context is visible');
   assert.equal(await editor.locator('[data-document-items]').getByText(/^(항목|Items|Hạng Mục)\s*[·:]\s*\d+$/).count(),0,'item tables have no count banner');
   const target=dialog.locator('[data-settlement-bill]').getByRole('combobox');await target.focus();await target.press('Enter');await page.getByRole('option',{name:direction==='SALES'?'Master \u00b7 MBL-001':'House \u00b7 HBL-001',exact:true}).click();
   await selectCode(editor);
   const unit=editor.locator('[data-shipping-charge-line]').first().locator('td').nth(5).getByRole('combobox');
   await unit.fill('CBM');assert.equal(await editor.locator('[name=quantity]').inputValue(),'12.3456');await page.getByRole('option',{name:'CBM',exact:true}).click();assert.equal(await unit.inputValue(),'CBM');
   await unit.fill('RTON');assert.equal(await unit.inputValue(),'R.TON');await page.getByRole('option',{name:'R.TON',exact:true}).click();assert.equal(await editor.locator('[name=quantity]').inputValue(),'23.456');
   await unit.fill('CWT');await page.getByRole('option',{name:'CWT',exact:true}).click();assert.equal(await editor.locator('[name=quantity]').inputValue(),'900.5');
   await unit.fill('mm');await unit.press('ArrowDown');await page.getByRole('option',{name:'mm',exact:true}).click();assert.equal(await unit.inputValue(),'mm');
   assert.equal(await editor.locator('[name=unitPrice]').evaluate(node=>getComputedStyle(node).textAlign),'right');
   assert.match(await editor.locator('[name=unitPrice]').evaluate(node=>node.closest('.MuiInputBase-root').textContent),/\$/);

   const party=editor.getByRole('textbox',{name:t.party,exact:true});await party.fill('PARTY-A');await party.press('Tab');
   await editor.locator('[name=description]').fill(direction==='SALES'?'Ocean Freight':'Trucking');await editor.locator('[name=quantity]').fill('2');await editor.locator('[name=unitPrice]').fill('12.5');assert.match(await editor.locator('[data-shipping-charge-total]').innerText(),/25/);assert.equal(await editor.locator('[data-document-entry-summary]').count(),1);assert.equal(await editor.locator('[data-document-entry-totals] input').count(),0,'computed totals use text');await editor.locator('[data-settlement-remark] textarea').first().fill('Settlement remark');
   const amountCell=editor.locator('[data-shipping-charge-line]').first().locator('td').nth(8);
   assert.match(await amountCell.innerText(),/\$.*25/);
   const moneyCenters=await editor.locator('[data-shipping-charge-line]').first().evaluate(row=>{const price=row.querySelector('[name=unitPrice]').getBoundingClientRect(),amount=row.cells[8].querySelector('p').getBoundingClientRect();return [price.y+price.height/2,amount.y+amount.height/2];});assert.ok(Math.abs(moneyCenters[0]-moneyCenters[1])<2,'amount aligns vertically with the price input '+JSON.stringify(moneyCenters));
   await editor.locator('[data-shipping-charge-line] [data-table-action="add"]').click();
   await selectCode(editor,1,'HDLE');
   await editor.locator('[name=description-1]').fill('Handling');await editor.locator('[name=unitPrice-1]').fill('5');
   assert.equal(await editor.locator('[data-shipping-charge-line]').count(),2);assert.equal(await editor.locator('[data-document-evidence-actions]').count(),direction==='PURCHASE'?1:0,JSON.stringify({direction,tabs:await dialog.getByRole('tab').evaluateAll(nodes=>nodes.map(node=>[node.textContent,node.getAttribute('aria-selected')])),writes}));assert.equal(await editor.locator('[data-shipping-charge-line] [data-document-evidence]').count(),0);
   const grid=editor.locator('[data-shipping-charge-grid]');await grid.waitFor();
   const positions=await grid.locator('[data-shipping-charge-line]').evaluateAll(nodes=>nodes.map(node=>{const cells=[...node.querySelectorAll('input:not([aria-hidden="true"])')].map(input=>input.getBoundingClientRect()).filter(rect=>rect.height>0);return {y:node.getBoundingClientRect().y,centers:cells.map(r=>r.y+r.height/2)};}));
   assert.ok(positions[1].y>positions[0].y);assert.ok(positions.every(row=>row.centers.every(y=>Math.abs(y-row.centers[0])<2)),'each entry uses one horizontal table row');
   if(width===1440)assert.ok((await grid.boundingBox()).width>900,'entry grid uses the full dialog width');
   await editor.locator('[data-line-currency]').nth(1).getByRole('combobox').click();await page.getByRole('option',{name:'VND',exact:true}).click();
   const totals=await editor.locator('[data-shipping-charge-total]').innerText();assert.match(totals,/USD/);assert.match(totals,/VND/);assert.match(totals,/25/);assert.match(totals,/5/);assert.doesNotMatch(totals,/30/);
   assert.equal(await editor.locator('[data-entry-field="currency"]').count(),0,'currency belongs to each line');
   if(lang==='ko'&&direction==='SALES'){
    const footer=editor.locator('[data-document-entry-summary]'),before=await footer.boundingBox();
    for(let i=0;i<16;i++)await editor.locator('[data-shipping-charge-line] [data-table-action="add"]').last().click();
    const scroll=await grid.evaluate(node=>{node.scrollTop=node.scrollHeight;return {top:node.scrollTop,height:node.clientHeight,total:node.scrollHeight};});
    assert.ok(scroll.height>0&&scroll.total>scroll.height&&scroll.top>0,JSON.stringify({scroll,boxes:await grid.evaluate(node=>{const boxes=[];for(let x=node;x&&boxes.length<9;x=x.parentElement){const r=x.getBoundingClientRect(),s=getComputedStyle(x);boxes.push({tag:x.tagName,cls:x.className,y:r.y,height:r.height,overflow:s.overflow,flex:s.flex,minHeight:s.minHeight});}return boxes;})}));
    const after=await footer.boundingBox();assert.ok(after.y>before.y+100,'summary follows the table as rows grow');
    assert.ok(Math.abs(after.y-(await grid.boundingBox()).y-(await grid.boundingBox()).height)<5,'summary immediately follows the scrollable table');
    for(let i=0;i<16;i++)await editor.locator('[data-shipping-charge-line] [data-table-action="delete"]').last().click();
   }
   await dialog.locator('[data-shipping-invoice-action]').click();
   if(direction==='SALES'){await dialog.getByRole('button',{name:t.retry,exact:true}).waitFor();assert.equal(await dialog.getByRole('button',{name:t.close,exact:true}).isDisabled(),true);await dialog.getByRole('button',{name:t.retry,exact:true}).click();}
   await finishIssue().catch(async error=>{console.error(JSON.stringify({writes,body:await page.locator('body').innerText()}));throw error;});
   await page.waitForFunction(value=>document.querySelector('[name=description]')?.value===value,direction==='SALES'?'Ocean Freight':'Trucking');
   const selectedNumber=direction==='SALES'?'ST-000001':'ST-000002';await pickStatement(selectedNumber);
   await registerNew();assert.equal(await editor.locator('[name=description]').inputValue(),'');assert.equal(await dialog.locator('[data-shipping-invoice-action]').isDisabled(),true);
   await pickStatement(selectedNumber);
   await dialog.locator('[data-shipping-invoice-action]').click();const issueDialog=page.getByRole('dialog');await issueDialog.waitFor();assert.equal(await issueDialog.locator('input').count()>=1,true);assert.equal(await page.evaluate(()=>window.openedPath),undefined,'issuance stays on the transport document');await issueDialog.getByRole('button',{name:financial.cancel,exact:true}).click();
  }
  await registerNew();
  const newEditor=dialog.locator('[data-shipping-job-charge-editor]');await dialog.locator('[data-settlement-bill]').getByRole('combobox').click();await page.getByRole('option',{name:'House \u00b7 HBL-001',exact:true}).click();await selectCode(newEditor);const secondParty=newEditor.getByRole('textbox',{name:t.party,exact:true});await secondParty.fill('PARTY-B');await secondParty.press('Tab');
  await newEditor.locator('[name=description]').fill('Overseas Partner');await newEditor.locator('[name=unitPrice]').fill('7');await dialog.locator('[data-shipping-invoice-action]').click();await finishIssue();assert.equal(await newEditor.locator('[name=description]').inputValue(),'Overseas Partner');
  assert.equal(writes[0].targetBillId,'master-0001');assert.equal(writes[2].targetBillId,'house-0001');assert.equal(writes[3].targetBillId,'house-0001');assert.equal(writes[3].partyId,12);assert.notEqual(writes[2].id,writes[3].id);assert.equal(rows.filter(row=>row.direction==='PURCHASE').length,2);assert.ok(rows.some(row=>row.partyId===11));assert.ok(rows.some(row=>row.partyId===12));
  assert.equal(writes[0].partyId,11);assert.equal(writes[2].partyId,11);
  assert.deepEqual(writes[0],writes[1]);assert.deepEqual(writes[2].entryLines.map(row=>row.currencyCode),['USD','VND']);assert.equal(writes[2].direction,'PURCHASE');assert.equal(writes[2].entryLines.length,2);assert.equal(writes[2].amount,'25.0000');assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await dialog.getByRole('tab',{name:t.ar,exact:true}).click();await registerNew();
  const saleEditor=dialog.locator('[data-shipping-job-charge-editor]');await selectCode(saleEditor);const saleParty=saleEditor.getByRole('textbox',{name:t.party,exact:true});await saleParty.fill('PARTY-B');await saleParty.press('Tab');
  await saleEditor.locator('[name=description]').fill('Customer B Freight');await saleEditor.locator('[name=unitPrice]').fill('9');await dialog.locator('[data-shipping-invoice-action]').click();await finishIssue();
  assert.equal(rows.filter(row=>row.direction==='SALES').length,2);assert.equal(rows.filter(row=>row.direction==='PURCHASE').length,2);
  await page.reload({waitUntil:'domcontentloaded'});
  for(const [tab,number,description,partyCode] of [[t.ar,'ST-000001','Ocean Freight','PARTY-A'],[t.ar,'ST-000004','Customer B Freight','PARTY-B'],[t.ap,'ST-000002','Trucking','PARTY-A'],[t.ap,'ST-000003','Overseas Partner','PARTY-B']]){
   await dialog.getByRole('tab',{name:tab,exact:true}).click();await selectBL(number==='ST-000001'?'Master \u00b7 MBL-001':'House \u00b7 HBL-001');await pickStatement(number);
   const editor=dialog.locator('[data-shipping-job-charge-editor]');assert.equal(await editor.locator('[name=description]').inputValue(),description);assert.ok(await editor.locator('[data-settlement-code]').first().getByRole('textbox').inputValue());if(number==='ST-000001'){const remark=editor.locator('[data-settlement-remark] textarea').first();await remark.focus();assert.equal(await remark.inputValue(),rows.find(row=>row.settlementNumber==='1').remark,'editing uses the saved source rather than its translation');await remark.blur();}assert.equal(await editor.getByRole('textbox',{name:t.party,exact:true}).inputValue(),partyCode);
  }
  assert.ok((await dialog.boundingBox()).height>=360,'document page keeps an available input workspace');
  const historical=rows.find(row=>row.settlementNumber==='3');historical.issuedAt='2026-12-06T12:00:00.000Z';historical.issued={chargeId:historical.id,issuedAt:historical.issuedAt,snapshot:{version:1,number:'ST-000003',direction:historical.direction,chargeDate:historical.chargeDate,jobNumber:'JOB-000002',company:{name:'Forwarder'},party:{name:'Partner B'},bill:{number:'HBL-001'},remark:historical.remark,items:structuredClone(historical.entryLines),currencyCode:historical.currencyCode}};
  await page.reload({waitUntil:'domcontentloaded'});await dialog.getByRole('tab',{name:t.ap,exact:true}).click();await selectBL('House \u00b7 HBL-001');await pickStatement('ST-000003');await dialog.locator('[data-settlement-statement]').waitFor();assert.equal(await dialog.locator('[data-delete-settlement]').isDisabled(),true);
  const popupPromise=page.waitForEvent('popup');await dialog.getByRole('button',{name:/PDF/}).click();const printed=await popupPromise;await printed.waitForLoadState('domcontentloaded');assert.match(await printed.locator('body').innerText(),/ST-000003/);assert.match(await printed.locator('body').innerText(),/Partner B/);await printed.close();
  await dialog.getByRole('tab',{name:t.ar,exact:true}).click();await pickStatement('ST-000004');assert.equal(await dialog.locator('[data-issue-settlement]').count(),0,'sales uses the invoice action');
  await page.reload({waitUntil:'domcontentloaded'});await selectBL('House \u00b7 HBL-001');await pickStatement('ST-000004');await dialog.locator('[data-shipping-job-charge-editor]').waitFor();assert.equal(issueWrites.length,0);
  if(lang==='ko'&&width===1440&&theme==='standard'){
   const row=rows.find(row=>row.direction==='SALES'&&row.settlementNumber==='4'),beforeWrites=writes.length;
   row.invoiceDraftId='linked-invoice-draft';await page.reload({waitUntil:'domcontentloaded'});await selectBL('House \u00b7 HBL-001');await pickStatement('ST-000004');
   await page.waitForFunction(()=>{const button=document.querySelector('[data-shipping-invoice-action]');return button&&!button.disabled&&button.textContent.includes('\uc774\uc5b4\uc11c');});assert.match(await dialog.locator('[data-shipping-invoice-action]').innerText(),/\uc774\uc5b4\uc11c/);await dialog.locator('[data-shipping-invoice-action]').click();await page.getByRole('dialog').waitFor();await page.getByRole('dialog').getByRole('button',{name:financial.cancel,exact:true}).click();assert.equal(await dialog.locator('[data-delete-settlement]').isDisabled(),true);
   row.invoiceId='linked-issued-invoice';await page.reload({waitUntil:'domcontentloaded'});await selectBL('House \u00b7 HBL-001');await pickStatement('ST-000004');
   await page.waitForFunction(()=>{const button=document.querySelector('[data-shipping-invoice-action]');return button&&!button.disabled&&button.textContent.includes('\ubcf4\uae30');});assert.match(await dialog.locator('[data-shipping-invoice-action]').innerText(),/\ubcf4\uae30/);await dialog.locator('[data-shipping-invoice-action]').click();await page.waitForFunction(()=>window.openedPath==='/invoices/linked-issued-invoice');assert.equal(writes.length,beforeWrites);
  }
  await dialog.getByRole('tab',{name:t.ar,exact:true}).click();await selectBL('Master \u00b7 MBL-001');await pickStatement('ST-000001');
  await dialog.locator('[data-delete-settlement]').click();
  const retryDelete=workflow.retryDelete;await dialog.getByRole('button',{name:retryDelete,exact:true}).waitFor();assert.equal(await dialog.locator('[data-settlement-bill]').getByRole('combobox').getAttribute('aria-disabled'),'true');await dialog.locator('[data-delete-settlement]').click();await page.waitForFunction(()=>document.querySelector('[name=description]')?.value==='');assert.deepEqual(deleteWrites[0],deleteWrites[1]);assert.equal(rows.some(row=>row.settlementNumber==='1'),false);
  console.log('PASS settlement BL, number, keyboard/touch, exact retry and financial navigation',lang,width,theme);await page.close();
 }
}finally{await browser?.close();server.kill();if(existsSync(html))unlinkSync(html);}
