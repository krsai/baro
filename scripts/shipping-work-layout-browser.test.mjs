import {shippingDocumentEntryText} from '../frontend/src/constants/shippingDocumentEntry.js';
import {billWorkflowText} from '../frontend/src/constants/billWorkflow.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {shippingOperationText} from '../frontend/src/constants/shippingOperations.js';
import {shippingBillText} from '../frontend/src/constants/shippingBills.js';
import {shippingWorkbenchText} from '../frontend/src/constants/shippingWorkbench.js';
import {titleCaseWords} from '../frontend/src/utils/humanTextCase.mjs';
import {changeApprovalText} from '../frontend/src/constants/changeApprovals.js';
const html='frontend/shipping-work-layout-test.html',port=43563;
assert.ok(!existsSync(html));
writeFileSync(html,`<html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter,Routes,Route}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import{appThemes}from'/src/theme';import Page from'/src/pages/App/FreightJobs';import'/src/styles/base.css';import'/src/styles/form.css';
const theme=new URLSearchParams(location.search).get('theme');createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,{initialEntries:['${(process.argv.includes('--shared-sr-only')||process.argv.includes('--incoterms-only'))?'/shipping':'/shipping/job1'}']},React.createElement(ThemeProvider,{theme:appThemes[theme]},React.createElement(CssBaseline),React.createElement(Routes,null,React.createElement(Route,{path:'/shipping/:jobId?',element:React.createElement(Page)})))));
</script></html>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/shipping-work-layout-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1440,390])for(const mode of ['FCL','LCL','AIR','EXPRESS',...(process.argv.includes('--request-summary-only')||process.argv.includes('--delivery-only')?['ROAD']:[])])for(const theme of (process.argv.includes('--inline-bl-only')||process.argv.includes('--shared-sr-only')||process.argv.includes('--route-stops-only')||process.argv.includes('--incoterms-only')||process.argv.includes('--info-layout-only')||process.argv.includes('--customer-only')||process.argv.includes('--stage-partners-only'))?['standard','compact']:[null]){
  if(process.argv.includes('--delivery-only')&&!['ROAD','EXPRESS'].includes(mode))continue;
  const importHouse=process.argv.includes('--import-house-only');
  const exportHouse=process.argv.includes('--export-house-only');
  if((importHouse||exportHouse)&&mode!=='FCL')continue;
  if(process.argv.includes('--exclude-bl-only')&&mode!=='FCL')continue;
  if(process.argv.includes('--inline-smoke')&&(lang!=='ko'||width!==1440))continue;
  if((process.argv.includes('--info-layout-only')||process.argv.includes('--numeric-only')||process.argv.includes('--close-ui-only')||process.argv.includes('--empty-bl-only')||process.argv.includes('--inline-bl-only')||process.argv.includes('--multi-bl-only'))&&mode!=='FCL')continue;
  if((process.argv.includes('--shared-sr-only')||process.argv.includes('--stage-partners-only'))&&mode!=='FCL')continue;
  if(process.argv.includes('--customer-only')&&mode!=='FCL')continue;
  if((process.argv.includes('--route-stops-only')||process.argv.includes('--incoterms-only'))&&mode!=='FCL')continue;
  if(process.argv.includes('--volume-formula-only')&&mode!=='EXPRESS')continue;
  if(process.argv.includes('--return-locks-only')&&(lang!=='ko'||width!==1440||mode!=='FCL'))continue;
  if(process.argv.includes('--preview-only')&&(lang!=='ko'||width!==1440||mode!=='FCL'))continue;
  if(process.argv.includes('--date-sync-only')&&(lang!=='ko'||width!==1440||mode!=='FCL'))continue;
  if(process.argv.includes('--scope-only')&&(lang!=='ko'||width!==1440||mode!=='LCL'))continue;
  if((process.argv.includes('--route-colors-only')||process.argv.includes('--reject-footer-only'))&&mode!=='FCL')continue;
  const page=await browser.newPage({viewport:{width,height:1050},hasTouch:width===390,timezoneId:'Asia/Ho_Chi_Minh'}),errors=[],writes=[],billWrites=[],chargeWrites=[],t=shippingOperationText[lang],b=shippingBillText[lang],w=shippingWorkbenchText[lang];
  console.log('CHECK shipping work layout',lang,width,mode,theme);
  if(process.argv.includes('--route-colors-only'))await page.clock.install({time:new Date('2026-11-27T05:00:00Z')});
  page.setDefaultTimeout(15000);page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});page.on('dialog',d=>d.dismiss());
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({activeOrgId:7,activeOrgType:"SERVICE"});'}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const a={showNotification(message,severity){window.notices=[...(window.notices||[]),{message,severity}];},setUnsavedChangesGuard(){},clearUnsavedChangesGuard(){},markTabChanged(){},clearTabChanged(){},navigateToPath(){}};export const useAppActions=()=>a;'}));
  await page.route('**/text-acronyms',r=>r.fulfill({json:{revision:0,entries:[{acronym:'MBL'},{acronym:'HBL'},{acronym:'AR'},{acronym:'AP'}]}}));
  const customer={id:11,name:'CUSTOMER'},job={id:'job1',number:'JOB-000001',createdAt:'2026-11-25T04:00:00Z',orgId:7,mode:['FCL','LCL'].includes(mode)?'SEA':mode==='ROAD'?'ROAD':'AIR',service:mode==='EXPRESS'?'EXPRESS':'GENERAL',receiptStatus:'ACCEPTED',status:'DRAFT',version:1,bills:[],documents:[],data:{customer,jobType:'IMPORT',shipmentType:mode,shipper:'SENDER\nSender Address',consignee:'BUYER\nBuyer Address',notify:'NOTIFY',origin:'Origin Address',destination:'Destination Address',originPortCode:'VNHPH',destinationPortCode:'KRINC',cargo:'Garment',marks:'PRESERVE MARKS',placeOfReceipt:'PRESERVE RECEIPT',placeOfDelivery:'PRESERVE DELIVERY',incoterms:'CIF',freightTerms:'Prepaid',quantity:'99',cbm:'88',weightKg:'120',unit:'PKG',containers:mode==='FCL'?[{size:'20',type:'DC',count:'1'}]:[],packages:mode==='FCL'?[]:[{quantity:'3',lengthM:'0.1',widthM:'0.2',heightM:'0.3'}]}},original=structuredClone(job.data);
  if(process.argv.includes('--shared-sr-only'))Object.assign(job.data,{dangerousGoods:true,dgClass:'3',unNumber:'1203'});
  if(process.argv.includes('--request-summary-only')){
   job.data.transportService=job.service;
   job.data.routeLocationDetails={ORIGIN_DOOR:{country:'VN'},DESTINATION_DOOR:{country:'KR'}};
  }
  if(process.argv.includes('--shared-sr-only')||process.argv.includes('--incoterms-only')||process.argv.includes('--request-summary-only')){job.customerId=11;job.clientKey='sr-edit';job.data.customerRole='shipper';job.data.shipperId=11;job.data.consigneeId=12;job.requestCreatedByOrgId=7;job.requestSnapshot={mode:job.mode,status:'DRAFT',data:structuredClone(job.data)};}
  if(exportHouse)Object.assign(job.data,{originPortCode:'KRINC',destinationPortCode:'VNHPH'});
  if(importHouse)job.bills=['LEGACY','WBKO2612015'].map((number,i)=>({id:'h'+i,jobId:job.id,kind:'HOUSE',version:1,number,issuer:'Partner',data:i?{sourceImportId:'partner',cargo:'Partner cargo'}:{}}));
  if(process.argv.includes('--multi-bl-only')||process.argv.includes('--exclude-bl-only'))job.bills=[['m-a','MASTER','M-A',null],['m-b','MASTER','M-B',null],['h-a','HOUSE','H-A','m-a'],['h-b','HOUSE','H-B','m-b']].map(([id,kind,number,masterId])=>({id,orgId:7,jobId:job.id,kind,number,masterId,version:1,data:{shipper:number+' Shipper',consignee:'Consignee',cargo:number+' Cargo',weightKg:'100',quantity:'1',cbm:'1',releaseType:'ORIGINAL',surrenderStatus:'NONE'}}));
  if(process.argv.includes('--info-layout-only')||process.argv.includes('--customer-only'))job.customerId=11;
  if(mode==='FCL')job.data.workScope={start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'};
  if(!['FCL','LCL'].includes(mode)){job.data.incoterms='CIP';original.incoterms='CIP';}
  const requestedStops=[{id:'stop-packing',after:'ORIGIN_DOOR',kind:'PACKING_CENTER',place:'Incheon Export Packing Center',arrangedBy:'CUSTOMER',pickup:'CUSTOMER_DELIVERS'},{id:'stop-cfs',after:'ORIGIN_DOOR',kind:'CFS',place:'Incheon CFS'}];
  const pickupPartner={isLogisticsPartner:true,id:13,code:'PICKUP-KR',name:'Korean Pickup Forwarder'};
  const industry=(id,code,stageKeys)=>({id,code,nameKo:code,nameEn:code,nameVi:code,stageKeys});
  const forwarding=industry(100,'FWD',['pickup:*','mainCarriage:*','originHandling:*','destinationHandling:*','delivery:*','packing:*','exportCustoms:*','importCustoms:*']);
  pickupPartner.logisticsIndustries=[forwarding];
  const truck=industry(101,'TRUCK',['pickup:*','delivery:*','mainCarriage:ROAD']);
  const sea=industry(102,'SHIPPING_LINE',['mainCarriage:SEA']);
  const air=industry(103,'AIRLINE',['mainCarriage:AIR']);
  const partnerFixtures=[{id:31,name:'Truck Company',code:'T',isLogisticsPartner:true,logisticsIndustries:[truck]},{id:32,name:'Sea Company',code:'S',isLogisticsPartner:true,logisticsIndustries:[sea]},{id:33,name:'Air Company',code:'A',isLogisticsPartner:true,logisticsIndustries:[air]},{id:34,name:'Multi Company',code:'M',isLogisticsPartner:true,logisticsIndustries:[truck,forwarding]}];

  if(process.argv.includes('--route-stops-only')){
   job.data.origin='Origin Address';
   job.data.routeLocationDetails={...job.data.routeLocationDetails,DESTINATION_TERMINAL:{label:'Green Port'}};
   job.data.routeLocations={ORIGIN_DOOR:job.data.origin,ORIGIN_TERMINAL:'Haiphong (VNHPH)',DESTINATION_TERMINAL:'Incheon (KRINC)',DESTINATION_DOOR:job.data.destination};
   job.stagePartners={exportCustoms:13,importCustoms:13};
   job.data.shipperParty={name:'SENDER',address:'Sender Address',contactName:'Stored McDonald',phone:'00123'};job.partyContacts={shipper:{name:'SENDER',contactName:'Jeong Dongwon',contactPhone:'0123456789',email:''}};
   job.data.workScope.stops=structuredClone(requestedStops);
   job.requestSnapshot={mode:job.mode,data:{...structuredClone(job.data),incoterms:'FOB',incotermsPlace:'Busan'}};
   job.data.incotermsPlace='Incheon';
   job.data.servicePlan={version:1,services:{mainCarriage:{settlement:'EXCLUDED'}}};
  }
  if(process.argv.includes('--incoterms-only')){job.data.incoterms='';job.requestSnapshot={mode:job.mode,data:structuredClone(job.data)};}
  if(mode==='LCL')job.data.workScope={start:'ORIGIN_TERMINAL',end:'DESTINATION_TERMINAL'};
  if(mode==='AIR')job.data.workScope={start:'ORIGIN_DOOR',end:'DESTINATION_TERMINAL'};
  if(mode==='LCL')job.bills=[{id:'shared-master',jobId:'source-job',kind:'MASTER',number:'M-001',data:{}},{id:'own-house',jobId:'job1',kind:'HOUSE',number:'H-001',data:{}}];
  if(process.argv.includes('--route-colors-only'))Object.assign(job.data,{plannedDate:'2026-11-26',etd:'2026-11-27',routeDateDESTINATION_TERMINAL:'2026-11-28',routeDateDESTINATION_DOOR:''});
  const outputWrites=[];
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'},charges=[];
  await page.route('**/app-settings?**',route=>route.fulfill({headers,json:{defaultVatRate:'0'}}));
  await page.route('**/transaction-codes?**',route=>route.fulfill({headers,json:[]}));
  await page.route('**/approval-action-settings?*',route=>route.fulfill({headers,json:{grades:[],settings:{}}}));
  await page.route('**/change-approval-preview?*',route=>route.request().method()==='OPTIONS'?route.fulfill({headers}):route.fulfill({headers,json:{complete:true,drafter:{id:21,name:'Forwarder Operator'},stages:[],reasonRequired:theme!=='compact',policy:{autoApproved:theme==='compact',resolvedStages:[{employeeId:theme==='compact'?21:22,role:'ADMIN'}]}}}));
  await page.route('**/change-approval-requests?*',route=>{if(route.request().method()==='OPTIONS')return route.fulfill({headers});const request=route.request().postDataJSON(),body=request.payload.input;assert.equal(request.menu,'SHIPPING');assert.equal(request.operation,'UPDATE');writes.push(body);if(theme!=='compact')return route.fulfill({headers,json:{id:'shipping-edit-approval',status:'PENDING'}});Object.assign(job,body);job.version++;job.requestSnapshot.data=structuredClone(job.data);return route.fulfill({headers,json:{id:'shipping-edit-approval',status:'APPROVED',result:job}});});
  await page.route('**/freight/**',async route=>{const req=route.request();if(req.method()==='OPTIONS')return route.fulfill({headers});const key=new URL(req.url()).pathname.split('/freight/')[1];let json;
   if(key==='transport-jobs')json={rows:[job],total:1};else if(key==='options')json=[customer,{id:12,code:'NEW',name:'NEW CUSTOMER'},...(process.argv.includes('--stage-partners-only')?partnerFixtures:process.argv.includes('--route-stops-only')?[pickupPartner]:[])];else if(key==='transport-jobs/options')json={forwarder:{id:7,name:'DEX LOGIS',country:'KR',isLogisticsPartner:true,logisticsIndustries:[forwarding]},employees:[{id:21,name:'Forwarder Operator',employeeNo:'FW001'}],currencies:[{code:'USD'}]};else if(key==='transport-jobs/job1'){if(req.method()==='PUT'){const body=req.postDataJSON();writes.push(body);Object.assign(job,body);job.version++;job.requestSnapshot.data=structuredClone(job.data);}json=job;}
   else if(process.argv.includes('--exclude-bl-only')&&key==='transport-jobs/job1/bills/h-a'&&req.method()==='DELETE'){
    billWrites.push(req.postDataJSON());
    if(billWrites.length===1)return route.fulfill({headers,status:503,json:{error:'UNCONFIRMED'}});
    job.bills=job.bills.filter(b=>b.id!=='h-a');json={id:'h-a'};
   }
   else if(process.argv.includes('--inline-bl-only')&&key==='transport-jobs/job1/documents'){
    const body=req.postDataJSON();outputWrites.push(body);if(outputWrites.length===1)return route.fulfill({headers,status:503,json:{error:'UNCONFIRMED'}});const bill=job.bills.find(row=>row.id===body.billId);json={id:'output-1',number:'HOUSE_DRAFT-OUTPUT',kind:'HOUSE_DRAFT',sourceVersion:job.version,snapshot:{layout:'bill-form-v3',issuer:{name:'DEX LOGIS'},source:{mode:'SEA',bill:{id:bill.id,number:bill.number,kind:bill.kind,issuer:bill.issuer},data:structuredClone(bill.data)}}};
   }
   else if(process.argv.includes('--inline-bl-only')&&key.startsWith('transport-jobs/job1/bills')){
    const body=req.postDataJSON();billWrites.push(body);if(billWrites.length===1)return route.fulfill({headers,status:503,json:{error:'UNCONFIRMED'}});json={...body,number:body.kind==='HOUSE'&&!body.number?'DEXL2611001':body.number,houseNumberManaged:body.kind==='HOUSE',orgId:7,jobId:job.id,version:(body.version||0)+1};job.bills=job.bills.filter(row=>row.id!==body.id).concat(json);
   }
   else if(key==='transport-jobs/job1/bills'){const body=req.postDataJSON();billWrites.push(body);if(billWrites.length===1)return route.fulfill({headers,status:503,json:{error:'UNCONFIRMED'}});json={...body,jobId:job.id,orgId:7,version:1};job.bills=[json];}
   else if(key==='transport-jobs/job1/operation-details'){const body=req.postDataJSON();writes.push(body);if((process.argv.includes('--info-layout-only')||process.argv.includes('--customer-only'))&&body.fields.assigneeId&&writes.length===1)return route.fulfill({headers,status:503,json:{error:'UNCONFIRMED'}});if(body.fields.customerId){if(process.argv.includes('--customer-only')&&writes.length===1)return route.fulfill({headers,status:503,json:{error:'UNCONFIRMED'}});job.customerId=body.fields.customerId;job.data.customer={id:12,name:'NEW CUSTOMER'};job.version++;return route.fulfill({headers,json:job});}const {stagePartners,stagePartnerIds,...details}=body.fields;if(details.workScope){job.data.workScope=details.workScope;job.data.workDetails={...job.data.workDetails,routeStops:details.workScope.stops||[]};}if(stagePartners)job.stagePartners=stagePartners;if(stagePartnerIds){job.stagePartnerIds=stagePartnerIds;job.stagePartners=Object.fromEntries(Object.entries(stagePartnerIds).filter(([,ids])=>ids.length).map(([stage,ids])=>[stage,ids[0]]));}job.data.workDetails={...job.data.workDetails,...details};if(process.argv.includes('--shared-sr-only')){Object.assign(job.data,body.fields);Object.assign(job.requestSnapshot.data,body.fields);}job.version++;json=job;}
   else if(importHouse&&key==='transport-jobs/job1/bl-imports/partner')json={mime:'text/plain',base64:Buffer.from('Original').toString('base64')};
   else if(['transport-jobs/job1/bl-imports','transport-jobs/job1/document-reviews'].includes(key))json={rows:[]};
   else throw Error('Unexpected freight API '+key);return route.fulfill({headers,json});});
  await page.route('**/shipping-requests/**',async route=>{const req=route.request();if(req.method()==='OPTIONS')return route.fulfill({headers});const key=new URL(req.url()).pathname.split('/shipping-requests/')[1];let json;
   if(key==='job1/charges'&&req.method()==='POST'){const body=req.postDataJSON();chargeWrites.push(body);if(chargeWrites.length===1)return route.fulfill({headers,status:503,json:{error:'UNCONFIRMED'}});json={...body,version:1};charges.push(json);}
   else if(key==='job1/charges')json={rows:charges,currencies:[{code:'USD'}],parties:[customer]};else json=[];return route.fulfill({headers,json});});
  await page.goto(`http://127.0.0.1:${port}/shipping-work-layout-test.html?theme=${theme||(width===390?'standard':'compact')}`,{waitUntil:'domcontentloaded',timeout:60000});
  if(exportHouse){
   await page.locator('[data-bl-tab=HOUSE] button').nth(1).click();
   const editor=page.locator('[data-shipping-bills]:visible');
   await editor.locator('[name=billNumber]').waitFor();
   assert.ok(await editor.locator('[name=billNumber]').evaluate(input=>input.readOnly));
   assert.equal(await editor.getByText('PDF',{exact:true}).count(),1);
   assert.equal(await page.getByRole('dialog').count(),0);
   assert.equal(billWrites.length,0);await page.close();continue;
  }
  if(importHouse){
   page.setDefaultTimeout(7000);
   const tab=page.locator('[data-bl-tab=HOUSE] button'),entry=shippingDocumentEntryText[lang];
   await tab.nth(1).click();const dialog=page.getByRole('dialog');await dialog.waitFor();
   assert.equal(await dialog.getByText(entry.manual,{exact:true}).count(),0);
   await dialog.locator('input[type=file]').waitFor({state:'attached'});
   await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
   await tab.first().click();const editor=page.locator('[data-shipping-bills]:visible');
   await editor.locator('[name=billNumber]').waitFor();
   assert.equal(await editor.locator('[name=billNumber]').inputValue(),'WBKO2612015');
   assert.equal(await editor.locator('[name=cargo]').inputValue(),'Partner cargo');
   assert.equal(await editor.getByText('PDF',{exact:true}).count(),0);
   await editor.getByRole('button',{name:entry.original,exact:true}).click();
   await dialog.locator('iframe').waitFor();
   await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
   await editor.locator('[data-bl-document-picker] [role=combobox]').click();
   await page.getByRole('option').filter({hasText:'LEGACY'}).click();
   await page.waitForFunction(()=>document.querySelector('[name=billNumber]')?.value==='LEGACY');
   assert.equal(await editor.locator('[name=cargo]').isDisabled(),true);
   assert.equal(billWrites.length,0);
   await page.close();continue;
  }
  if(process.argv.includes('--incoterms-only')){
   const row=page.locator('[data-shipping-row="job1"]');await row.waitFor();await row.getByRole('button',{name:new RegExp(t.viewSr)}).click();
   const dialog=page.getByRole('dialog');await dialog.locator('[data-incoterms-edit]').waitFor();assert.ok((await dialog.locator('[data-incoterms-edit]').textContent()).includes('Incoterms'));
   await dialog.locator('[data-incoterms-edit]').click();const selector=dialog.getByRole('combobox',{name:'Incoterms',exact:true});await selector.click();await page.getByRole('option',{name:'FOB',exact:true}).click();assert.equal(await dialog.locator('[name=incoterms]').inputValue(),'FOB');assert.equal(writes.length,0);
   await selector.click();await page.getByRole('option',{name:'—',exact:true}).click();assert.equal(await dialog.locator('[name=incoterms]').inputValue(),'');await dialog.getByRole('textbox',{name:(await import('../frontend/src/constants/freightJobEditor.js')).freightJobEditorText[lang].cargo,exact:true}).fill('Changed Cargo');await dialog.getByRole('button',{name:t.save,exact:true}).click();assert.equal(writes.length,0);assert.ok((await dialog.innerText()).includes('Incoterms'));
   page.removeAllListeners('dialog');page.on('dialog',d=>d.accept());job.requestCreatedByOrgId=999;await page.reload({waitUntil:'domcontentloaded'});await row.waitFor();await row.getByRole('button',{name:new RegExp(t.viewSr)}).click();await dialog.locator('[data-incoterms-summary]').waitFor();assert.equal(await dialog.locator('[data-incoterms-edit]').count(),0);assert.equal(await dialog.getByRole('combobox',{name:'Incoterms',exact:true}).count(),0);assert.deepEqual(errors,[]);
   console.log('PASS missing Incoterms stays visible, permitted view opens shared selector, foreign request stays read-only',lang,width,theme);await page.close();continue;
  }
  if(process.argv.includes('--shared-sr-only')){
   const originalSnapshot=structuredClone(job.requestSnapshot);
   await page.getByRole('button',{name:opView(),exact:true}).click();
   function opView(){return t.viewSr+' \u00b7 '+job.number;}
   const dialog=page.getByRole('dialog');assert.match(await dialog.locator('[data-sr-booking-summary]').innerText(),/20' DC × 1/);
   await dialog.getByRole('button',{name:t.editSr,exact:true}).click();
   const sr=dialog.getByTestId('shipping-detail-form');await sr.waitFor();await sr.getByLabel((await import('../frontend/src/constants/freightJobEditor.js')).freightJobEditorText[lang].cargo,{exact:true}).fill('SR Changed Cargo');
   const sliders=sr.getByRole('slider');assert.equal(await sliders.count(),2);await sliders.first().focus();await sliders.first().press('ArrowRight');assert.equal(await sr.locator('[data-route-card=ORIGIN_DOOR]').getAttribute('data-work-included'),'false');
   assert.equal(await sr.locator('[data-route-node=ORIGIN_DOOR]').isEnabled(),true);
   const stop=sr.locator('[data-route-node=DESTINATION_DOOR]');if(width===390)await stop.tap();else await stop.click();const address=page.getByTestId('route-address-dialog');await address.waitFor();await address.getByRole('button',{name:(await import('../frontend/src/constants/shippingEditor.js')).shippingEditorText[lang].close,exact:true}).last().click();
   const count=sr.locator('[data-container-row] input').first();await count.fill('3');assert.equal(writes.length,0);
   await dialog.getByRole('button',{name:t.save,exact:true}).click();if(theme!=='compact'){const approval=page.getByRole('dialog').last(),approvalText=changeApprovalText[lang];await approval.getByRole('textbox',{name:approvalText.reason,exact:false}).fill('Update shipping request');await approval.getByRole('button',{name:approvalText.request,exact:true}).click();}await page.waitForFunction(()=>window.notices?.some(n=>n.severity==='success'));
   for(const key of ['dangerousGoods','dgClass','unNumber'])assert.equal(writes[0].data[key],originalSnapshot.data[key],'hidden DG source is preserved on save');
   assert.equal(writes.length,1);assert.equal(writes[0].data.cargo,'SR Changed Cargo');assert.deepEqual(writes[0].data.containers,[{size:'20',type:'DC',count:'3'}]);assert.deepEqual(writes[0].data.workScope,{start:'ORIGIN_TERMINAL',end:'DESTINATION_DOOR'});if(theme==='compact')assert.equal(job.requestSnapshot.data.cargo,'SR Changed Cargo');else{assert.deepEqual(job.requestSnapshot,originalSnapshot);assert.equal(await dialog.locator('[data-sr-cargo-readonly-summary] textarea:not([aria-hidden="true"])').first().inputValue(),originalSnapshot.data.cargo);}
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);await dialog.getByRole('button',{name:t.close,exact:true}).last().click();console.log('PASS current SR shared cargo/containers edit and save',lang,width);await page.close();continue;
  }
  const form=page.getByTestId('shipping-operations-form');await form.waitFor({timeout:60000});
  if(process.argv.includes('--delivery-only')){
   const group=form.locator('[data-delivery-fields]'),express=mode==='EXPRESS';
   assert.equal(await form.locator('[name=notify]').count(),0);
   const key=express?'trackingNumber':'plate';
   const inputs=group.locator('input[name='+key+']');
   if(express)await group.locator('[name=carrier]').fill('DHL');
   await inputs.first().fill('001aB');
   await group.locator('button').first().click();
   await inputs.nth(1).fill('002cD');
   assert.deepEqual(await inputs.evaluateAll(nodes=>nodes.map(n=>n.value)),['001aB','002cD']);
   if(express)assert.match(await group.locator('a').first().getAttribute('href'),/001aB/);
   else assert.equal(await group.locator('[name=trackingNumber]').count(),0);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.deepEqual(errors,[]);await page.close();console.log('PASS delivery',mode,lang,width);continue;
  }
  if(process.argv.includes('--stage-partners-only')){
   const pickup=form.locator('[data-stage-partner=pickup]'),main=form.locator('[data-stage-partner=mainCarriage]');
   await form.locator('[name=cargo]').fill('Saved without partners');const save=page.locator('button[form=shipping-operation-job1]');await save.click();await page.waitForFunction(()=>document.querySelector('button[form=shipping-operation-job1]')?.disabled);assert.equal(writes.length,1);assert.equal(writes[0].fields.stagePartnerIds,undefined);

   await pickup.getByRole('button').click();const dialog=page.getByRole('dialog');await dialog.locator('[data-stage-industries]').waitFor();
   assert.equal(await dialog.getByRole('button',{name:'SHIPPING_LINE',exact:true}).count(),0);assert.equal(await dialog.getByRole('button',{name:'AIRLINE',exact:true}).count(),0);
   const left=await dialog.locator('[data-stage-industries]').boundingBox(),right=await dialog.locator('[data-stage-companies]').boundingBox();assert.ok(width>1000?left.x+left.width<=right.x:right.y>left.y);
   await dialog.getByRole('button',{name:'TRUCK',exact:true}).click();await dialog.getByText('Truck Company',{exact:true}).waitFor();assert.equal(await pickup.locator('input').inputValue(),'');
   await dialog.locator('[data-stage-companies] [data-record-row]').filter({hasText:'Truck Company'}).click();assert.equal(await dialog.getByRole('checkbox',{name:'Truck Company',exact:true}).isChecked(),false);await dialog.getByRole('checkbox',{name:'Truck Company',exact:true}).check();assert.equal(await pickup.locator('input').inputValue(),'');await dialog.getByRole('checkbox',{name:'Multi Company',exact:true}).check();await dialog.getByRole('button',{name:'FWD',exact:true}).click();assert.equal(await dialog.getByRole('checkbox',{name:'Multi Company',exact:true}).isChecked(),true);
   await dialog.locator('[data-page-primary]').click();assert.equal(await pickup.locator('input').inputValue(),'Truck Company, Multi Company');assert.equal(await pickup.locator('input').getAttribute('required'),null);assert.equal(writes.length,1);
   await main.getByRole('button').click();await dialog.getByRole('button',{name:'SHIPPING_LINE',exact:true}).click();await dialog.getByText('Sea Company',{exact:true}).waitFor();assert.equal(await dialog.getByRole('button',{name:'TRUCK',exact:true}).count(),0);assert.equal(await dialog.getByRole('button',{name:'AIRLINE',exact:true}).count(),0);
   const seaRow=dialog.locator('[data-stage-companies] [data-record-row]').filter({hasText:'Sea Company'});await seaRow.click();assert.equal(await seaRow.getByRole('checkbox').isChecked(),false);await seaRow.getByRole('checkbox').check();await dialog.locator('[data-page-primary]').click();assert.equal(await main.locator('input').inputValue(),'Sea Company');assert.equal(writes.length,1);
   await main.getByRole('button').last().click();await dialog.getByRole('button',{name:'FWD',exact:true}).click();await dialog.getByText('DEX LOGIS',{exact:true}).waitFor();await dialog.getByText('Multi Company',{exact:true}).waitFor();await page.keyboard.press('Escape');assert.equal(await main.locator('input').inputValue(),'Sea Company');assert.deepEqual(errors,[]);
   console.log('PASS industry/company modal, stage filters, explicit selection and own forwarder',lang,width,theme);await page.close();continue;
  }

  if(process.argv.includes('--request-summary-only')){
   const summary=form.locator('[data-shipping-request-summary]');await summary.waitFor();const jobs=(await import('../frontend/src/constants/freightJobs.js')).jobText[lang];assert.ok((await summary.innerText()).includes(jobs.IMPORT));const labels=(await import('../frontend/src/constants/freightJobEditor.js')).freightJobEditorText[lang];assert.ok((await summary.innerText()).includes(labels[mode]||labels[job.mode]||mode));
   await form.getByRole('heading',{name:t.assignment,exact:true}).waitFor();
   if(['ROAD','EXPRESS'].includes(mode))assert.equal(await form.locator('[name=incoterms],[data-freight-payer]').count(),0);
   else assert.equal(await form.locator('[name=incoterms]').evaluate(node=>node.required),true);
   const cargo=form.locator('[name=cargo]');await cargo.fill('Preserved Request Draft');
   await summary.locator('..').getByRole('button',{name:t.viewSr,exact:true}).click();
   const dialog=page.getByRole('dialog');await dialog.waitFor();await dialog.getByText('Garment',{exact:true}).first().waitFor();
   if(['ROAD','EXPRESS'].includes(mode))assert.equal(await dialog.locator('[data-incoterms-edit],[data-incoterms-summary],[data-freight-payer]').count(),0);
   assert.equal(writes.length,0);await dialog.getByRole('button',{name:t.close,exact:true}).last().click();assert.equal(await cargo.inputValue(),'Preserved Request Draft');assert.deepEqual(errors,[]);
   console.log('PASS request modal, summary and mode-specific Incoterms',lang,width,mode);await page.close();continue;
  }

  if(process.argv.includes('--route-stops-only')){
   if(width===1440&&lang==='ko'){
    const number=page.locator('span').getByText(job.number,{exact:true}).first();
    await number.waitFor({timeout:5000});
    const box=await number.boundingBox(), y=box.y+box.height/2;
    await page.mouse.move(box.x+1,y);await page.mouse.down();
    await page.mouse.move(box.x+box.width-1,y,{steps:12});await page.mouse.up();
    assert.equal(await page.evaluate(()=>window.getSelection().toString()),job.number);
   }
   const scope=form.getByTestId('freight-route-scope');await scope.waitFor();
   assert.equal(await form.locator('[data-stage-partner=pickup] input').inputValue(),'');
   assert.equal(await form.locator('[data-stage-partner=mainCarriage] input').inputValue(),'');
   assert.equal(await form.locator('[data-stage-partner=mainCarriage] input').getAttribute('required'),null);
   assert.equal(await form.locator('[data-stage-partner=pickup] input').getAttribute('placeholder'),t.selectPartner);
   assert.equal(await form.locator('[data-stage-partner=mainCarriage] input').getAttribute('placeholder'),t.selectPartner);
   assert.equal(await page.locator('.app-page-header').getByRole('button',{name:t.save,exact:true}).isDisabled(),true,'opening blank required selectors does not mutate a draft');
   assert.equal(await form.locator('[data-shipping-route-step=DESTINATION_TERMINAL] input').first().inputValue(),'INCHEON, KOREA');
   await form.getByRole('combobox',{name:'Incoterms',exact:true}).click();await page.getByRole('option',{name:'FOB',exact:true}).click();

   assert.equal(await scope.locator('xpath=ancestor::details').count(),0);
   assert.equal(await form.locator('[data-confirmed-route-stops],[data-confirmed-handover]').count(),0);
   assert.equal(await form.locator('[data-shipping-route-step],[data-carriage-step]').count(),5);
   const stageBoxes=await form.locator('[data-shipping-route-step],[data-carriage-step]').evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return {x:r.x,y:r.y};}));
   assert.ok(stageBoxes.every((box,index)=>Math.abs(box.x-stageBoxes[0].x)<1&&(!index||box.y>stageBoxes[index-1].y)),'each numbered stage has its own row');
   for(const step of await form.locator('[data-shipping-route-step]').all()){
    const inputs=await step.locator('input:not([type=hidden])').evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return {x:r.x,y:r.y+r.height/2};}));
    assert.ok(inputs.length>=3);
    assert.ok(inputs.every((box,index)=>Math.abs(box.y-inputs[0].y)<12&&(!index||box.x>inputs[index-1].x)),'location, schedule and partners stay on the same line');
   }
   const strip=form.locator('[data-shipping-route-steps]');
   assert.ok(await strip.evaluate(node=>{const grid=node.querySelector('[data-shipping-route-step-grid]'),width=grid.getBoundingClientRect().width;return width>=node.clientWidth-1&&[...grid.children].every(row=>Math.abs(row.getBoundingClientRect().width-width)<1);}), 'route rows fill the available card width');
   const stripTop=await strip.evaluate(node=>node.getBoundingClientRect().top);
   const routeLabels=await strip.locator('label').evaluateAll(nodes=>nodes.filter(node=>node.getBoundingClientRect().width>0).map(node=>node.getBoundingClientRect().top));
   assert.ok(routeLabels.every(top=>top>=stripTop),'floating labels remain inside the scroll viewport');
   const partnerWidths=await strip.locator('[data-stage-partner]').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().width));
   assert.ok(partnerWidths.every(value=>value<=161),'partner fields use compact company-name widths');
   assert.equal(await strip.evaluate(node=>getComputedStyle(node).overflowX),'auto');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'route scrolling stays inside its own strip');
   const carriage=form.locator('[data-carriage-step]');assert.equal(await carriage.locator('[name=vessel]').count(),1);assert.equal(await carriage.locator('[name=voyageNumber]').count(),1);
   const origins=await form.locator('[data-shipping-route-step=ORIGIN_DOOR] input,[data-carriage-step] input').evaluateAll(nodes=>nodes.filter(node=>node.name==='origin'||node.name==='vessel').map(node=>node.getBoundingClientRect().x));
   assert.equal(origins.length,2);assert.ok(Math.abs(origins[0]-origins[1])<1,'vessel uses the same main field column as route locations');
   assert.equal(await form.locator('[data-shipping-work-side] [data-stage-partner],[data-shipping-work-side] [name=vessel]').count(),0);
   assert.equal(await form.locator('[name=shipper]').inputValue(),'SENDER\nSender Address\nStored McDonald / 00123');assert.equal(await form.locator('[name=shipper]').evaluate(node=>getComputedStyle(node).textTransform),'none');await form.locator('[name=shipper]').focus();await carriage.locator('[name=vessel]').focus();assert.equal(await form.locator('[name=shipper]').inputValue(),'SENDER\nSender Address\nStored McDonald / 00123');
   assert.equal(await form.locator('[data-stage-partner]').count(),5);
   assert.equal(await form.locator('[data-stage-partner] input[required]').count(),0);
   await form.locator('[data-stage-partner=pickup]').getByRole('button').click();
   const partnerDialog=page.getByRole('dialog');await partnerDialog.waitFor();
   assert.match(await partnerDialog.innerText(),/DEX LOGIS/);assert.match(await partnerDialog.innerText(),/Korean Pickup Forwarder/);assert.doesNotMatch(await partnerDialog.innerText(),/NEW CUSTOMER/);
   await partnerDialog.getByRole('textbox').first().press('Escape');await partnerDialog.waitFor({state:'hidden'});
   const choosePartner=async(field,name)=>{await field.getByRole('button').last().click();const dialog=page.getByRole('dialog');while(await dialog.locator('.MuiChip-deleteIcon').count())await dialog.locator('.MuiChip-deleteIcon').first().click();await dialog.locator('[data-stage-companies] [data-record-row]').filter({hasText:name}).getByRole('checkbox').check();await dialog.locator('[data-page-primary]').click();};
   for(const field of await form.locator('[data-stage-partner]').all())await choosePartner(field,'DEX LOGIS');
   assert.equal(await form.locator('[data-stage-partner=exportCustoms],[data-stage-partner=importCustoms]').count(),0);
   const rightGaps=await form.locator('[data-shipping-route-step],[data-carriage-step]').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().right-node.querySelector('[data-stage-partner]')?.getBoundingClientRect().right));
   assert.ok(rightGaps.every(gap=>Math.abs(gap)<2),'remaining fields fill each row without unused customs columns');
   const partnerInput=form.locator('[data-shipping-route-step=ORIGIN_DOOR] [data-stage-partner=pickup] input');
   await choosePartner(form.locator('[data-stage-partner=pickup]'),'Korean Pickup Forwarder');
   await choosePartner(form.locator('[data-stage-partner=pickup]'),'DEX LOGIS');assert.equal(await partnerInput.inputValue(),'DEX LOGIS');
   await choosePartner(form.locator('[data-stage-partner=pickup]'),'Korean Pickup Forwarder');
   await carriage.locator('[name=vessel]').fill('New Vessel');await carriage.locator('[name=voyageNumber]').fill('V2');
   if(width===390)await scope.locator('[data-stop-id="stop-packing"] [data-remove-stop]').tap();else await scope.locator('[data-stop-id="stop-packing"] [data-remove-stop]').click();
   const button=page.locator('.app-page-header').getByRole('button',{name:t.save,exact:true});
   await Promise.all([page.waitForResponse(r=>r.url().includes('/operation-details')&&r.request().method()==='PUT'),button.click()]);
   await page.waitForFunction(()=>document.querySelector('.app-page-header button')?.disabled);
   assert.equal(writes.length,1);assert.equal(writes[0].fields.stagePartnerIds.pickup[0],13);assert.equal(writes[0].fields.vessel,'New Vessel');assert.equal(writes[0].fields.voyage,'V2');assert.equal(writes[0].fields.incoterms,'FOB');assert.deepEqual(writes[0].fields.workScope.stops,[requestedStops[1]]);
   assert.equal(writes[0].fields.stagePartnerIds.exportCustoms[0],13);assert.equal(writes[0].fields.stagePartnerIds.importCustoms[0],13);
   assert.equal(writes[0].fields.stagePartnerIds.mainCarriage[0],7,'own company must be explicitly selected');
   assert.equal(Object.hasOwn(writes[0].fields,'shipper'),false);assert.equal(Object.hasOwn(writes[0].fields,'routeStops'),false);assert.equal(Object.hasOwn(writes[0].fields,'confirmedHandover'),false);
   await page.reload({waitUntil:'domcontentloaded'});await form.waitFor();assert.equal(await scope.locator('[data-stop-id]').count(),1);assert.equal(await form.locator('[name=vessel]').inputValue(),'New Vessel');assert.equal(await form.locator('[name=incoterms]').inputValue(),'FOB');
   assert.deepEqual(errors,[]);assert.equal(chargeWrites.length,0);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   console.log('PASS unified route, inline partners, vessel, stored contact snapshot and explicit save',lang,width,theme);await page.close();continue;
  }
  if(process.argv.includes('--exclude-bl-only')){
   await page.locator('[data-bl-tab=HOUSE] button').first().click();
   const editor=page.locator('[data-shipping-bills]:visible'),exclude=editor.locator('[data-exclude-bill]');
   await exclude.waitFor();
   assert.equal(await editor.locator('[name=billNumber]').inputValue(),'H-A');
   await exclude.click();assert.equal(billWrites.length,0);
   page.removeAllListeners('dialog');page.on('dialog',d=>d.accept());
   await exclude.click();await page.waitForFunction(()=>document.querySelector('[name=billNumber]')?.disabled);
   await exclude.click();await page.waitForFunction(()=>document.querySelector('[name=billNumber]')?.value==='H-B');
   assert.equal(billWrites.length,2);assert.deepEqual(billWrites[0],billWrites[1]);
   assert.equal(await editor.locator('[data-bl-document-picker]').count(),0);
   assert.deepEqual(errors,[]);console.log('PASS exclude one HBL, cancel and retry',lang,width);await page.close();continue;
  }
  if(process.argv.includes('--multi-bl-only')){
   const flow=billWorkflowText[lang];
   for(const [kind,first,second] of [['MASTER','M-A','M-B'],['HOUSE','H-A','H-B']]){
    await page.locator('[data-bl-tab='+kind+'] button').first().click();await page.getByRole('button',{name:first,exact:true}).click();const editor=page.locator('[data-shipping-bills]:visible');await editor.waitFor();assert.equal(await page.getByRole('dialog').count(),0);const picker=editor.locator('[data-bl-document-picker] [role=combobox]');await picker.click();const options=page.getByRole('option');assert.equal(await options.count(),2);await options.filter({hasText:second}).click();assert.equal(await editor.locator('[name=billNumber]').inputValue(),second);assert.equal(await editor.locator('[name=cargo]').inputValue(),second+' Cargo');
    await editor.locator('[name=cargo]').fill('Unsaved Change');await picker.click();await page.getByRole('option').filter({hasText:first}).click();assert.equal(await editor.locator('[name=billNumber]').inputValue(),second);assert.equal(await editor.locator('[name=cargo]').inputValue(),'Unsaved Change');
    page.removeAllListeners('dialog');page.once('dialog',d=>d.accept());await picker.click();await page.getByRole('option').filter({hasText:first}).click();assert.equal(await editor.locator('[name=billNumber]').inputValue(),first);assert.equal(await editor.locator('[name=cargo]').inputValue(),first+' Cargo');page.on('dialog',d=>d.dismiss());await page.getByRole('button',{name:t.detail,exact:true}).click();await editor.waitFor({state:'hidden'});
   }
   assert.equal(writes.length,0);assert.equal(billWrites.length,0);assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));console.log('PASS multi Master/House selection with same-kind options and discard guards',lang,width);await page.close();continue;
  }
  if(process.argv.includes('--inline-bl-only')){
   const flow=billWorkflowText[lang],labels=shippingWorkbenchText[lang],header=page.locator('.app-page-header'),save=header.getByRole('button',{name:b.save,exact:true});const activate=async button=>{if(width===390)await button.tap();else{await button.focus();await button.press('Enter');}};await page.evaluate(()=>{window.printed=[];window.open=()=>({opener:null,document:{write(html){window.printed.push(html);},close(){}},focus(){},print(){},close(){}});});
   await form.locator('[name=cargo]').fill('Waybill Draft');await page.getByRole('button',{name:flow.addMaster,exact:true}).click();await page.getByRole('button',{name:flow.direct,exact:true}).click();
   const editor=page.locator('[data-shipping-bills]:visible');await editor.waitFor();assert.equal(await page.getByRole('dialog').count(),0);assert.equal(await form.isVisible(),false);assert.equal(await editor.locator('[data-list-detail-list]').count(),0);assert.equal(await editor.locator('[data-shipping-bl-form] fieldset').first().evaluate(n=>getComputedStyle(n).borderTopWidth),'1px');assert.equal(await editor.locator('[data-bl-surrender]').count(),0);assert.equal(await editor.getByRole('button',{name:labels.print,exact:true}).count(),0);
   assert.equal(await save.count(),1);assert.equal(await editor.getByRole('button',{name:b.save,exact:true}).count(),0);assert.equal(await save.isEnabled(),true);await editor.locator('[name=billNumber]').fill('MASTER-INLINE');await activate(save);await header.getByRole('button',{name:b.retry,exact:true}).waitFor();assert.equal(await page.locator('[data-bl-tab=HOUSE] button').first().isDisabled(),true);await activate(header.getByRole('button',{name:b.retry,exact:true}));await page.waitForFunction(()=>document.querySelector('[data-bl-tab=MASTER]').textContent.includes('(1)'));assert.deepEqual(billWrites[0],billWrites[1]);await page.waitForFunction(()=>document.querySelector('[data-bl-save-actions] button')?.disabled);assert.equal(writes.length,0);
   await page.locator('[data-bl-tab=HOUSE] button').first().click();await editor.waitFor({state:'hidden'});await page.getByRole('button',{name:flow.addHouse,exact:true}).click();await page.getByRole('button',{name:flow.standalone,exact:true}).click();await editor.waitFor();assert.equal(await page.getByRole('dialog').count(),0);assert.equal(await editor.getByRole('button',{name:labels.print,exact:true}).isDisabled(),true);
   await editor.getByRole('combobox',{name:/^Surrender/}).click();await page.getByRole('option',{name:flow.confirmed,exact:true}).click();await editor.getByLabel(flow.confirmDate,{exact:true}).fill('2026-11-27');await editor.getByRole('textbox',{name:flow.reference,exact:true}).fill('CONFIRM-1');await activate(save);await page.waitForFunction(()=>document.querySelector('[name=billNumber]')?.value==='DEXL2611001');
   assert.equal(await editor.getByRole('button',{name:b.save,exact:true}).count(),0);assert.equal(await save.isDisabled(),true);if(lang==='ko'&&width===1440&&theme==='standard')await page.screenshot({path:'logs/inline-house-bl-preview.png',fullPage:true});
   await editor.getByRole('button',{name:labels.print,exact:true}).click();await editor.getByRole('button',{name:b.retry,exact:true}).waitFor().catch(async e=>{console.log('INLINE_PRINT_DIAGNOSTIC',JSON.stringify({outputWrites,bills:job.bills,body:await editor.innerText()}));throw e;});assert.equal(await page.locator('[data-bl-tab=MASTER] button').first().isDisabled(),true);await editor.getByRole('button',{name:b.retry,exact:true}).click();await page.waitForFunction(()=>window.printed.length===1);assert.deepEqual(outputWrites[0],outputWrites[1]);assert.equal(outputWrites[1].kind,'HOUSE_DRAFT');assert.equal(outputWrites[1].billVersion,1);assert.match((await page.evaluate(()=>window.printed[0])),/SURRENDERED/);
   await editor.locator('[name=cargo]').fill('Unsaved House');assert.equal(await editor.getByRole('button',{name:labels.print,exact:true}).isDisabled(),true);await page.getByRole('button',{name:t.detail,exact:true}).click();assert.equal(await editor.isVisible(),true);page.removeAllListeners('dialog');page.once('dialog',d=>d.accept());await page.getByRole('button',{name:t.detail,exact:true}).click();await editor.waitFor({state:'hidden'});assert.equal(await header.locator('[data-bl-save-actions]').count(),0);assert.equal(await header.getByRole('button',{name:t.save,exact:true}).isEnabled(),true);assert.equal(await form.locator('[name=cargo]').inputValue(),'Waybill Draft');await page.getByRole('button',{name:flow.addMaster,exact:true}).click();await page.getByRole('button',{name:flow.combined,exact:true}).click();await editor.locator('[name=billNumber]').fill('MASTER-COMBINED');await activate(save);await page.waitForFunction(()=>document.querySelector('[name=billNumber]')?.readOnly===true);assert.equal(await editor.getByRole('textbox',{name:flow.master,exact:true}).inputValue(),'MASTER-COMBINED');assert.equal(await page.getByRole('dialog').count(),0);assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));console.log('PASS inline BL, no editor dialog, House-only surrender/print, retry and draft guards',lang,width,theme);await page.close();continue;
  }
  if(process.argv.includes('--empty-bl-only')){
   await page.route('**/transaction-codes?**',r=>r.fulfill({json:[]}));
   await page.route('**/app-settings?**',r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{defaultVatRate:'0'}}));
   await page.getByRole('button',{name:t.arAp,exact:true}).click();const workspace=page.locator('[data-shipping-settlement-page]');await workspace.locator('[data-shipping-charges]').waitFor();assert.equal(await page.getByRole('dialog').count(),0);await workspace.locator('[data-document-entry-card] [data-settlement-picker]').waitFor();assert.equal(await form.isVisible(),false);const remark=workspace.locator('textarea').first();await remark.fill('Preserved Settlement');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.getByRole('button',{name:t.detail,exact:true}).click();await workspace.waitFor({state:'hidden'});assert.equal(await workspace.isVisible(),false);await page.getByRole('button',{name:t.arAp,exact:true}).click();await workspace.waitFor();assert.equal(await remark.inputValue(),'Preserved Settlement');await page.getByRole('button',{name:t.detail,exact:true}).click();assert.equal(chargeWrites.length,0);

   await form.locator('[name=cargo]').fill('Preserved Draft');
   for(const kind of ['MASTER','HOUSE']){
    const tab=page.locator('[data-bl-tab='+kind+']');assert.match(await tab.innerText(),/\(0\)/);await tab.locator('button').first().click();assert.equal(await form.isVisible(),false);assert.equal(await page.getByRole('button',{name:t.save,exact:true}).count(),1);assert.equal(await page.locator('[data-shipping-bl-form]').count(),0);assert.equal(await page.getByText(kind==='MASTER'?t.noMaster:t.noHouse,{exact:true}).isVisible(),true);assert.equal(writes.length,0);assert.equal(billWrites.length,0);
   }
   await page.getByRole('button',{name:t.detail,exact:true}).click();await form.waitFor();assert.equal(await form.isVisible(),true);assert.equal(await form.locator('[name=cargo]').inputValue(),'Preserved Draft');
   await page.locator('[data-bl-tab=MASTER] button').first().click();await page.getByRole('button',{name:billWorkflowText[lang].addMaster,exact:true}).click();assert.equal(await page.locator('[data-shipping-bl-form]').count(),0);await page.getByRole('button',{name:billWorkflowText[lang].direct,exact:true}).click();await page.locator('[data-shipping-bl-form]').waitFor();assert.equal(billWrites.length,0);assert.match(await page.locator('[data-bl-tab=MASTER]').innerText(),/\(0\)/);
   await page.getByRole('button',{name:t.detail,exact:true}).click();await form.waitFor();assert.equal(await form.isVisible(),true);assert.equal(await form.locator('[name=cargo]').inputValue(),'Preserved Draft');assert.deepEqual(errors,[]);console.log('PASS empty BL tabs show no shipment or fabricated document and preserve drafts',lang,width);await page.close();continue;
  }
  if(process.argv.includes('--close-ui-only')){
   const workflow=billWorkflowText[lang];await page.getByRole('button',{name:workflow.addMaster,exact:true}).click();await page.getByRole('button',{name:workflow.direct,exact:true}).click();
   const editor=page.locator('[data-shipping-bills]:visible');await editor.waitFor();assert.equal(await page.getByRole('dialog').count(),0);assert.equal(await page.getByRole('button',{name:t.returnDetail,exact:true}).count(),0);
   await editor.locator('input[name=billNumber]').fill('UNSAVED');await page.getByRole('button',{name:t.detail,exact:true}).click();assert.equal(await editor.isVisible(),true);page.removeAllListeners('dialog');page.once('dialog',d=>d.accept());await page.getByRole('button',{name:t.detail,exact:true}).click();await editor.waitFor({state:'hidden'});assert.equal(billWrites.length,0);assert.deepEqual(errors,[]);console.log('PASS inline navigation preserves unsaved guard',lang,width);await page.close();continue;
  }
  if(process.argv.includes('--numeric-only')){
   for(const key of ['quantity','weightKg']){
    const input=form.locator('[name='+key+']');await input.fill('0012345.2500');assert.equal(await input.inputValue(),'12,345.2500');assert.equal(await input.evaluate(n=>getComputedStyle(n).textAlign),'right');
    await input.fill('0');await input.press('End');await input.pressSequentially('100');assert.equal(await input.inputValue(),'100');await input.fill('12345.2500');
   }
   const volume=form.locator('[name=cbm]');await volume.fill('0012345.2500');await form.locator('[name=cargo]').click();assert.equal(await volume.inputValue(),'12,345.25');assert.equal(await volume.evaluate(n=>getComputedStyle(n).textAlign),'right');
   await Promise.all([page.waitForResponse(r=>r.url().includes('/operation-details')&&r.request().method()==='PUT'),page.locator('.app-page-header').getByRole('button',{name:t.save,exact:true}).click()]);
   assert.equal(writes.at(-1).fields.quantity,'12345.2500');assert.equal(writes.at(-1).fields.weightKg,'12345.2500');assert.equal(writes.at(-1).fields.cbm,'12345.25');assert.deepEqual(errors,[]);console.log('PASS numeric formatting and raw save',lang,width);await page.close();continue;
  }
  if(process.argv.includes('--info-layout-only')||process.argv.includes('--customer-only')){
   const summary=form.locator('[data-shipping-work-summary]'),company=summary.locator('[data-shipping-work-forwarder]'),date=summary.locator('.MuiOutlinedInput-root'),assignee=form.locator('[data-shipping-work-assignee]'),input=assignee.locator('input');
   assert.ok((await company.textContent()).includes('DEX LOGIS'));assert.equal(await company.locator('input,[role=combobox]').count(),0);assert.equal(await summary.getByRole('textbox',{name:t.customer,exact:true}).count(),0);
   const a=await company.boundingBox(),b=await date.boundingBox(),c=await assignee.boundingBox();assert.ok(Math.abs(a.y-b.y)<=1);assert.ok(c.y>=Math.max(a.y+a.height,b.y+b.height));
   assert.equal(await date.locator('input').inputValue(),'2026-11-25');assert.equal(await date.locator('input').getAttribute('readonly'),'');assert.equal(writes.length,0);
   await input.fill('FW001');await input.press('Enter');assert.equal(writes.length,0);const save=page.locator('button[form=shipping-operation-job1]');
   await Promise.all([page.waitForResponse(r=>r.url().includes('/operation-details')&&r.request().method()==='PUT'),save.click()]);await save.filter({hasText:t.retry}).waitFor();assert.equal(await input.isDisabled(),true);
   await Promise.all([page.waitForResponse(r=>r.url().includes('/operation-details')&&r.request().method()==='PUT'),save.click()]);await page.waitForFunction(()=>document.querySelector('button[form=shipping-operation-job1]')?.disabled);
   assert.equal(writes.length,2);assert.deepEqual(writes[0],writes[1]);assert.deepEqual(writes[1].fields,{assigneeId:21});assert.equal(job.customerId,11);assert.equal(job.data.customer.name,'CUSTOMER');assert.equal(job.data.shipper,original.shipper);
   await page.reload({waitUntil:'domcontentloaded'});await company.waitFor();assert.ok((await company.textContent()).includes('DEX LOGIS'));assert.equal(await input.inputValue(),'Forwarder Operator');assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   console.log('PASS actual forwarder company, own assignee, date, unchanged customer and guarded save retry',lang,width,theme);await page.close();continue;
  }
  if(process.argv.includes('--reject-footer-only'))await page.addStyleTag({content:'#root{height:100vh;overflow:auto;}'});
  if(process.argv.includes('--route-colors-only')){
   const sourceBefore=structuredClone(job.data),summary=form.locator('[data-shipping-work-summary] > div'),assignee=await form.locator('[data-shipping-work-assignee]').boundingBox();
   const customer=await summary.nth(0).boundingBox(),sr=await summary.nth(1).boundingBox();assert.ok(Math.abs(customer.y-sr.y)<1);assert.ok(sr.x>=customer.x+customer.width);assert.ok(assignee.y>=Math.max(customer.y+customer.height,sr.y+sr.height));
   const markers=form.locator('[data-route-complete]'),passed=()=>markers.evaluateAll(nodes=>nodes.map(node=>node.dataset.routeComplete==='true'));
   assert.deepEqual(await passed(),[true,false,false,false]);
   const terminal=form.locator('[data-shipping-route-step="ORIGIN_TERMINAL"]'),circle=terminal.locator('[data-route-complete] > div'),beforeColor=await circle.evaluate(node=>getComputedStyle(node).backgroundColor);
   await terminal.evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}));await terminal.getByRole('button').click();await page.clock.runFor(500);await page.locator('.MuiPickersDay-root').filter({hasText:/^25$/}).first().click();
   await page.waitForFunction(()=>document.querySelector('[data-shipping-route-step="ORIGIN_TERMINAL"] [data-route-complete]')?.dataset.routeComplete==='true');assert.notEqual(await circle.evaluate(node=>getComputedStyle(node).backgroundColor),beforeColor);assert.equal(writes.length,0);
   await terminal.evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}));await terminal.getByRole('button').click();await page.clock.runFor(500);await page.locator('.MuiPickersDay-root').filter({hasText:/^27$/}).first().click();await page.waitForFunction(()=>document.querySelector('[data-shipping-route-step="ORIGIN_TERMINAL"] [data-route-complete]')?.dataset.routeComplete==='false');
   await page.clock.fastForward(24*60*60*1000);await page.waitForFunction(()=>document.querySelector('[data-shipping-route-step="ORIGIN_TERMINAL"] [data-route-complete]')?.dataset.routeComplete==='true');assert.deepEqual(await passed(),[true,true,false,false]);
   assert.equal(writes.length,0);assert.deepEqual(job.data,sourceBefore);assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   if(lang==='ko'&&width===1440)await page.screenshot({path:'logs/shipping-summary-route-colors-preview.png',fullPage:true});console.log('PASS customer/SR row, assignee below, live date colors, ETD fallback and midnight rollover',lang,width);await page.close();continue;
  }
  assert.equal(await page.locator('[data-shipping-reject]').count(),0,'the retired request-return footer is absent; shipping writes use configured approval');
  if(process.argv.includes('--reject-footer-only')){
   await form.locator('[name=cargo]').fill('Unsaved Cargo');assert.equal(writes.length,0);assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));console.log('PASS retired request-return footer absent and work drafts remain unsaved',lang,width);await page.close();continue;
  }
  if(mode==='FCL')for(const hint of ['CARGO READY','ETD/ATD','ETA/ATA','DELIVERY'])assert.ok(await form.locator('[data-shipping-work-route]').innerText().then(text=>text.includes(hint)));
  if(process.argv.includes('--date-sync-only')){
   for(const [node,key,day] of [['ORIGIN_TERMINAL','etd','15'],['DESTINATION_TERMINAL','eta','16']]){
    await form.locator(`[data-shipping-route-step="${node}"]`).getByRole('button').click();
    await page.locator('.MuiPickersDay-root').filter({hasText:new RegExp('^'+day+'$')}).first().click();
    await Promise.all([page.waitForResponse(response=>response.url().includes('/operation-details')&&response.request().method()==='PUT'),page.locator('.app-page-header').getByRole('button',{name:t.save,exact:true}).click()]);
    assert.match(writes.at(-1).fields[key],/^\d{4}-\d{2}-\d{2}$/);assert.equal(writes.at(-1).fields[key],job.data.workDetails['routeDate'+node]);assert.equal(Object.hasOwn(writes.at(-1).fields,'plannedDate'),false);
   }
   assert.deepEqual(errors,[]);console.log('PASS route dates save matching ETD/ETA without changing cargo ready');await page.close();continue;
  }
  if(process.argv.includes('--volume-formula-only')){
   const volume=form.locator('input[name=cbm]');await form.locator('input[name=quantity]').fill('2');await volume.fill('=0.5*0.5*0.3');await form.locator('[name=cargo]').click();assert.equal(await volume.inputValue(),'0.075');assert.equal(await volume.getAttribute('title'),'=0.5*0.5*0.3');await page.waitForFunction(()=>window.notices?.some(n=>n.severity==='warning'));await volume.click();assert.equal(await volume.inputValue(),'=0.5*0.5*0.3');await form.locator('[name=cargo]').click();
   await Promise.all([page.waitForResponse(response=>response.url().includes('/operation-details')&&response.request().method()==='PUT'),page.locator('.app-page-header').getByRole('button',{name:t.save,exact:true}).click()]);await page.waitForFunction(()=>document.querySelector('.app-page-header button')?.disabled);assert.equal(writes.length,1);assert.equal(writes[0].fields.cbm,'0.075');assert.equal(writes[0].fields.cbmFormula,'=0.5*0.5*0.3');assert.equal(job.data.cbm,'88');assert.equal(job.data.workDetails.quantity,'2');
   await volume.fill('0.15');await form.locator('[name=cargo]').click();assert.equal(await volume.getAttribute('title'),'');await Promise.all([page.waitForResponse(response=>response.url().includes('/operation-details')&&response.request().method()==='PUT'),page.locator('.app-page-header').getByRole('button',{name:t.save,exact:true}).click()]);await page.waitForFunction(()=>document.querySelector('.app-page-header button')?.disabled);assert.equal(writes.length,2);assert.equal(writes[1].fields.cbmFormula,'');assert.equal(job.data.workDetails.cbm,'0.15');assert.equal(job.data.cbm,'88');assert.deepEqual(errors,[]);console.log('PASS private work volume formula',lang,width);await page.close();continue;
  }
const main=page.locator('[data-shipping-work-main]'),side=page.locator('[data-shipping-work-side]'),actions=page.locator('[data-shipping-work-actions]');
  const a=await main.boundingBox(),c=await side.boundingBox(),toolbar=await actions.boundingBox();assert.ok(width>1000?a.x+a.width<=c.x+1:a.y<c.y);assert.ok(toolbar.y<a.y);assert.ok(toolbar.width>=a.width);
  const overview=side.locator('section').filter({has:page.getByRole('heading',{name:t.overview,exact:true})}),schedule=side.locator('section').filter({has:page.getByRole('heading',{name:t.schedule,exact:true})});
  assert.equal(await overview.locator('.MuiChip-root,input[name=plannedDate]').count(),0);assert.equal(await form.locator('[data-shipping-work-route] input[name=plannedDate]').count(),mode==='LCL'?0:1);
  const summary=form.locator('[data-shipping-cargo-summary]'),controls=await summary.locator('.MuiOutlinedInput-root').evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,height:r.height};}));assert.equal(controls.length,5);
  if(width>1000){assert.ok(controls.every(r=>Math.abs(r.y-controls[0].y)<1));assert.ok(controls.every(r=>Math.abs(r.height-controls[0].height)<1));assert.ok(controls.every((r,i)=>!i||r.x>controls[i-1].x));}
  const summaryY=(await summary.boundingBox()).y;if(mode==='FCL'){assert.equal(await main.locator('[data-container-row]').count(),1);assert.equal(await side.locator('[data-container-row]').count(),0);}else assert.equal(await form.locator('[data-package-row]').count(),0);
  const partyBoxes=await form.locator('[data-shipping-work-parties] .MuiOutlinedInput-root').evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width};}));assert.equal(partyBoxes.length,3);assert.ok(partyBoxes.every((r,i)=>!i||r.y>partyBoxes[i-1].y&&Math.abs(r.x-partyBoxes[0].x)<1&&Math.abs(r.width-partyBoxes[0].width)<1));
  const steps=form.locator('[data-shipping-route-step]');assert.equal(await steps.count(),mode==='FCL'?4:mode==='AIR'?3:2);const stepBoxes=await steps.evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y};}));assert.ok(stepBoxes.every((r,i)=>!i||r.y>stepBoxes[i-1].y&&Math.abs(r.x-stepBoxes[0].x)<1),'work stages form vertical rows');if(width>1000){const heights=await steps.locator('.MuiOutlinedInput-root').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().height));assert.ok(heights.every(height=>height<48));assert.ok(heights.every(height=>height>24));}
  assert.equal(await form.locator('[name=marks],[name=placeOfReceipt],[name=placeOfDelivery]').count(),0);assert.equal(await main.locator('[name=incoterms]').count(),mode==='EXPRESS'?0:1);assert.equal(await form.locator('[name=freightTerms],[name=remark]').count(),0);assert.equal(await form.locator('input[name=quantity]').inputValue(),'99');assert.equal(writes.length,0);
  if(mode==='FCL'){for(const kind of ['MASTER','HOUSE']){await page.locator('[data-bl-tab='+kind+'] button').first().click();assert.equal(await page.getByRole('dialog').count(),0);assert.equal(await page.locator('[data-shipping-bills]:visible').count(),0);await page.getByRole('button',{name:kind==='MASTER'?t.newMaster:t.newHouse,exact:true}).waitFor();await page.getByRole('button',{name:t.shipmentContents,exact:true}).click();await form.waitFor();}assert.equal(await form.locator('[data-container-row]').count(),1);}
  else{assert.equal(await form.locator('[data-package-row]').count(),0);await form.locator('input[name=cbm]').fill('=0.1*0.2*0.3');await form.locator('[name=cargo]').click();}
  await form.locator('[name=cargo]').first().fill('Working Garment');
  if(mode==='FCL'){
   const kind='MASTER';await page.locator('[data-bl-tab='+kind+'] button').nth(1).click();
   await page.getByRole('button',{name:shippingDocumentEntryText[lang].manual,exact:true}).click();
   const editor=page.locator('[data-bl-editor-session]:visible');await editor.waitFor();assert.equal(await page.getByRole('dialog').count(),0);await editor.locator('[name=cargo]').fill('Unsaved Bill Cargo');await page.getByRole('button',{name:t.shipmentContents,exact:true}).click();await editor.waitFor({state:'hidden'});assert.equal(await form.locator('[name=cargo]').inputValue(),'Working Garment');await page.locator('[data-bl-tab='+kind+'] button').first().click();await editor.waitFor();assert.equal(await editor.locator('[name=cargo]').inputValue(),'Unsaved Bill Cargo');assert.equal(billWrites.length,0,'switching document tabs preserves drafts without saving');await page.getByRole('button',{name:t.shipmentContents,exact:true}).click();await editor.waitFor({state:'hidden'});
   if(process.argv.includes('--return-locks-only')){
    await page.locator('[data-bl-tab=MASTER] button').first().click();await editor.waitFor();await editor.locator('[name=billNumber]').fill('RETRY-MBL');await page.locator('[data-bl-save-actions]').getByRole('button',{name:b.save,exact:true}).click();const retry=page.locator('[data-bl-save-actions]').getByRole('button',{name:b.retry,exact:true});await retry.waitFor();assert.equal(await page.getByRole('button',{name:t.shipmentContents,exact:true}).isDisabled(),true);await retry.click();await page.waitForFunction(()=>document.querySelector('[data-bl-save-actions] button')?.disabled);await page.getByRole('button',{name:t.shipmentContents,exact:true}).click();await editor.waitFor({state:'hidden'});assert.deepEqual(billWrites[0],billWrites[1]);assert.equal(await form.locator('[name=cargo]').inputValue(),'Working Garment');
   }
   await form.locator('[data-shipping-document-kind=MASTER]').waitFor();await form.locator('[data-shipping-document-kind=HOUSE]').waitFor();
  }

  await page.getByRole('button',{name:t.arAp,exact:true}).click();const workspace=page.locator('[data-shipping-settlement-page]');await workspace.locator('[data-shipping-charges]').waitFor();await page.getByRole('button',{name:t.shipmentContents,exact:true}).click();await workspace.waitFor({state:'hidden'});assert.equal(await form.locator('[name=cargo]').first().inputValue(),'Working Garment');
  await Promise.all([page.waitForResponse(response=>response.url().includes('/operation-details')&&response.request().method()==='PUT'),page.locator('.app-page-header').getByRole('button',{name:t.save,exact:true}).click()]);await page.waitForFunction(()=>document.querySelector('.app-page-header button')?.disabled);assert.equal(writes.length,1);for(const key of ['marks','placeOfReceipt','placeOfDelivery'])assert.equal(Object.hasOwn(writes[0].fields,key),false);assert.equal(job.data.marks,original.marks);assert.equal(job.data.cargo,original.cargo);
  if(mode!=='FCL'){assert.equal(Object.hasOwn(writes[0].fields,'packages'),false);assert.equal(job.data.workDetails.cbm,'0.006');assert.equal(job.data.workDetails.cbmFormula,'=0.1*0.2*0.3');assert.equal(job.data.packages[0].heightM,'0.3');}
  await page.getByRole('button',{name:t.arAp,exact:true}).click();await workspace.getByRole('tab').first().waitFor();assert.equal(await workspace.getByRole('tab').count(),2);assert.equal(await workspace.getByRole('button',{name:t.returnDetail,exact:true}).count(),0);await page.getByRole('button',{name:t.shipmentContents,exact:true}).click();
  assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await workspace.waitFor({state:'hidden'});console.log('PASS work layout, cargo, preserved source and AR/AP exact retry',lang,width,mode);await page.close();
 }
}finally{await browser?.close();server.kill();if(existsSync(html))unlinkSync(html);}
