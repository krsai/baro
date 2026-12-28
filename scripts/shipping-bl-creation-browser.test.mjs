import {voyageText} from '../frontend/src/constants/shippingVoyage.mjs';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {shippingOperationText} from '../frontend/src/constants/shippingOperations.js';
import {shippingBillText} from '../frontend/src/constants/shippingBills.js';
import {shippingWorkbenchText} from '../frontend/src/constants/shippingWorkbench.js';
import {reviewRepeatText,shippingDocumentReviewText,reviewFailures,reviewQueueText} from '../frontend/src/constants/shippingDocumentReview.js';
import {shippingDocumentEntryText} from '../frontend/src/constants/shippingDocumentEntry.js';
import {titleCaseWords} from '../frontend/src/utils/humanTextCase.mjs';
const reviewOnly=process.argv.includes('--review-only');
const exportHouse=process.argv.includes('--export-house-only');
const html='frontend/shipping-bl-creation-test.html',port=43568;
async function dragFiles(page,files){return page.evaluateHandle(files=>{const transfer=new DataTransfer();for(const file of files)transfer.items.add(new File([file.size?new Uint8Array(file.size):file.text||'BL FILE'],file.name,{type:file.type||'text/plain'}));return transfer;},files);}
async function checkRightEdge(row){
 const colors=await row.locator('td').evaluateAll(cells=>cells.map(cell=>getComputedStyle(cell).backgroundColor));
 const index=await row.locator('td').evaluateAll(cells=>cells.findIndex(cell=>cell.hasAttribute('data-selected')));
 assert.deepEqual(colors,colors.map((_,i)=>i===index?'rgb(227, 239, 255)':'rgb(255, 255, 255)'));
 const gap=await row.locator('td[data-selected] [role=img]').evaluate(icon=>
  icon.closest('td').getBoundingClientRect().right-icon.getBoundingClientRect().right);
 assert.ok(gap>=8&&gap<=16,'Check must stay at the right edge of the selected value cell');
}
async function dropFiles(zone,transfer){assert.equal(await zone.evaluate((node,transfer)=>{const event=new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true});node.dispatchEvent(event);return event.defaultPrevented;},transfer),true);}
assert.ok(!existsSync(html));
writeFileSync(html,`<html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter,Routes,Route}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import{appThemes}from'/src/theme';import Page from'/src/pages/App/FreightJobs';import'/src/styles/form.css';
const theme=new URLSearchParams(location.search).get('theme');createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,{initialEntries:['/shipping/job1']},React.createElement(ThemeProvider,{theme:appThemes[theme]},React.createElement(CssBaseline),React.createElement(Routes,null,React.createElement(Route,{path:'/shipping/:jobId',element:React.createElement(Page)})))));
</script></html>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/shipping-bl-creation-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1440,390])for(const mode of ['FCL']){
  if((reviewOnly||exportHouse||process.argv.includes('--document-entry-only'))&&(lang!=='ko'||width!==1440))continue;
  if(process.argv.includes('--volume-formula-only')&&mode!=='EXPRESS')continue;
  if(process.argv.includes('--return-locks-only')&&(lang!=='ko'||width!==1440||mode!=='FCL'))continue;
  if(process.argv.includes('--preview-only')&&(lang!=='ko'||width!==1440||mode!=='FCL'))continue;
  if(process.argv.includes('--date-sync-only')&&(lang!=='ko'||width!==1440||mode!=='FCL'))continue;
  if(process.argv.includes('--scope-only')&&(lang!=='ko'||width!==1440||mode!=='LCL'))continue;
  const page=await browser.newPage({viewport:{width,height:1050}}),errors=[],writes=[],billWrites=[],chargeWrites=[],t=shippingOperationText[lang],b=shippingBillText[lang],w=shippingWorkbenchText[lang];
  page.setDefaultTimeout(15000);page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});page.on('dialog',d=>d.dismiss());
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({activeOrgId:7,activeOrgType:"SERVICE"});'}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const a={showNotification(message,severity){window.notices=[...(window.notices||[]),{message,severity}];},setUnsavedChangesGuard(){},clearUnsavedChangesGuard(){},markTabChanged(){},clearTabChanged(){},navigateToPath(){}};export const useAppActions=()=>a;'}));
  await page.route('**/src/components/AppNotice.jsx*',r=>r.fulfill({contentType:'application/javascript',body:"import React from '/node_modules/.vite/deps/react.js';export default function Notice({children,action}){return React.createElement('aside',null,children,action)}"}));
  await page.route('**/text-acronyms',r=>r.fulfill({json:{revision:0,entries:[{acronym:'MBL'},{acronym:'HBL'},{acronym:'AR'},{acronym:'AP'}]}}));
  const customer={id:11,name:'CUSTOMER'},job={id:'job1',number:'JOB-000001',orgId:7,mode:['FCL','LCL'].includes(mode)?'SEA':'AIR',service:mode==='EXPRESS'?'EXPRESS':'GENERAL',receiptStatus:'ACCEPTED',status:'DRAFT',version:1,bills:[],documents:[],data:{customer,shipmentType:mode,shipper:'SENDER\nSender Address',consignee:'BUYER\nBuyer Address',notify:'NOTIFY',origin:'Origin Address',destination:'Destination Address',originPortCode:'VNHPH',destinationPortCode:'KRINC',cargo:'Garment',marks:'PRESERVE MARKS',placeOfReceipt:'PRESERVE RECEIPT',placeOfDelivery:'PRESERVE DELIVERY',incoterms:'CIF',freightTerms:'Prepaid',quantity:'99',cbm:'88',weightKg:'120',unit:'PKG',containers:mode==='FCL'?[{size:'20',type:'DC',count:'1'}]:[],packages:mode==='FCL'?[]:[{quantity:'3',lengthM:'0.1',widthM:'0.2',heightM:'0.3'}]}},original=structuredClone(job.data);
  if(mode==='FCL')job.data.workScope={start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'};
  if(mode==='LCL')job.data.workScope={start:'ORIGIN_TERMINAL',end:'DESTINATION_TERMINAL'};
  if(mode==='AIR')job.data.workScope={start:'ORIGIN_DOOR',end:'DESTINATION_TERMINAL'};
  if(mode==='LCL')job.bills=[{id:'shared-master',jobId:'source-job',kind:'MASTER',number:'M-001',data:{}},{id:'own-house',jobId:'job1',kind:'HOUSE',number:'H-001',data:{}}];
  if(process.argv.includes('--sea-details-only')){job.data.workScope={start:'DESTINATION_TERMINAL',end:'DESTINATION_DOOR'};job.data.origin='Haiphong (VNHPH)';job.data.destination='Full warehouse address';job.data.routeLocations={DESTINATION_TERMINAL:'Haiphong (VNHPH)',DESTINATION_DOOR:'Full warehouse address'};job.data.routeLocationDetails={DESTINATION_TERMINAL:{label:'Green Terminal',country:'VN'},DESTINATION_DOOR:{label:'Factory A',country:'VN'}};}
  let importReads=0,reviewReads=0;
  const analyses=[],importWrites=[],importRetries=[],reviews=[],reviewWrites=[],removalWrites=[],relationWrites=[];
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'},charges=[];
  await page.route('**/freight/**',async route=>{const req=route.request();if(req.method()==='OPTIONS')return route.fulfill({headers});const key=new URL(req.url()).pathname.split('/freight/')[1];let json;
   if(process.argv.includes('--list-failure')&&req.method()==='GET'&&key==='transport-jobs/job1/bl-imports'&&++importReads<=3)
    return route.fulfill({headers,status:503,json:{error:'UNAVAILABLE'}});
   if(process.argv.includes('--queue-status')&&req.method()==='GET'){
    if(key==='transport-jobs/job1/bl-imports'&&++importReads===1)return route.fulfill({headers,status:503,json:{error:'UNAVAILABLE'}});
    if(key==='transport-jobs/job1/bl-imports'&&importReads===2)return route.fulfill({headers,status:200,json:{}});
    if(key==='transport-jobs/job1/document-reviews'&&++reviewReads===2)return route.abort('failed');
   }
   if(key==='options')json=[customer];else if(key==='transport-jobs/options')json={forwarder:{id:7,country:exportHouse?'VN':'KR',name:'DEX LOGIS',address:'Forwarder Address',representative:'Forwarder Representative',phone:'+84 111',email:'ops@example.test'},employees:[],currencies:[{code:'USD'}]};else if(key==='transport-jobs/job1')json=job;else if(key==='transport-jobs/job1/document-reviews/review-1/confirm'){assert.equal(req.method(),'POST');const decision=req.postDataJSON();assert.deepEqual(decision.choices,reviewOnly?['keep','actual']:['actual']);assert.equal(decision.version,job.version);Object.assign(reviews.find(row=>row.id==='review-1'),{choices:decision.choices,confirmedBy:7,confirmedName:'Test Reviewer',confirmedAt:new Date().toISOString()});json={rows:reviews};}else if(key==='transport-jobs/job1/document-reviews'){if(req.method()==='POST'){reviewWrites.push(req.postDataJSON());if(!reviews.length){const bill=job.bills.find(row=>row.kind==='HOUSE')||job.bills[0];reviews.push({id:'review-1',billId:bill.id,kind:bill.kind,status:'PENDING',stale:false,result:null});}if(reviewWrites.length===1)return route.fulfill({headers,status:503,json:{error:'UNCONFIRMED'}});}json={rows:reviews};}else if(key==='transport-jobs/job1/bl-imports'){if(req.method()==='POST'){const body=req.postDataJSON();importWrites.push(body);if(importWrites.length===1)return route.fulfill({headers,status:503,json:{error:'UNCONFIRMED'}});if(!analyses.some(row=>row.id===body.id))analyses.push({...body,status:'PENDING',registration:{autoRegister:body.autoRegister,masterId:body.masterId}});json={id:body.id,status:'PENDING'};}else json={rows:analyses};}
   else if(key.startsWith('transport-jobs/job1/bl-imports/')&&key.endsWith('/retry')&&req.method()==='POST'){const id=key.split('/').at(-2);importRetries.push(id);analyses.find(row=>row.id===id).status='PENDING';json={ok:true};}
   else if(key.startsWith('transport-jobs/job1/bl-imports/')&&req.method()==='DELETE'){removalWrites.push({key,body:req.postDataJSON()});if(removalWrites.length===1)return route.fulfill({headers,status:503,json:{error:'UNCONFIRMED'}});const id=key.split('/').at(-1),index=analyses.findIndex(row=>row.id===id);if(index>=0)analyses.splice(index,1);job.removedImportIds=[...(job.removedImportIds||[]),id];json={ok:true};}
   else if(key.startsWith('transport-jobs/job1/bl-imports/')&&req.method()==='GET'){const row=analyses.find(row=>row.id===key.split('/').at(-1));json={base64:row.base64,mime:row.mime};}
   else if(key.startsWith('transport-jobs/job1/bills/')&&req.method()==='PUT'){const body=req.postDataJSON(),id=key.split('/').at(-1);relationWrites.push(body);const index=job.bills.findIndex(row=>row.id===id);job.bills[index]={...job.bills[index],...body,version:job.bills[index].version+1};json=job.bills[index];}
   else if(key==='transport-jobs/job1/documents'&&exportHouse){
    const body=req.postDataJSON(),bill=job.bills.find(item=>item.id===body.billId);
    assert.equal(body.kind,'HOUSE_DRAFT');assert.equal(body.billVersion,bill.version);
    json={snapshot:{layout:'bill-form-v3',issuer:{name:'DEX LOGIS'},source:{mode:'SEA',bill,data:bill.data}}};
   }
   else if(key==='transport-jobs/job1/bills'){const body=req.postDataJSON();billWrites.push(body);if(billWrites.length===1)return route.fulfill({headers,status:503,json:{error:'UNCONFIRMED'}});json={...body,...(exportHouse?{number:'EXPORT-HBL'}:{}),jobId:job.id,orgId:7,version:1};job.bills=[...job.bills.filter(row=>row.id!==json.id),json];}
   else if(key==='transport-jobs/job1/operation-details'){const body=req.postDataJSON();writes.push(body);job.data.workDetails={...job.data.workDetails,...body.fields};job.version++;json=job;}
   else if(key==='transport-jobs/job1/master-bills')json={rows:[...job.bills.filter(row=>row.kind==='MASTER').map(row=>({...row,linked:true})),{id:'shared-master',jobId:'other-job',kind:'MASTER',number:'SHARED-MBL',issuer:'Carrier',linked:false,data:{vessel:'Shared Vessel',shipper:'Other Forwarder'},version:1}]};
   else if(key==='transport-jobs/job1/master-links/shared-master'){job.bills.push({id:'shared-master',jobId:'other-job',kind:'MASTER',number:'SHARED-MBL',issuer:'Carrier',data:{vessel:'Shared Vessel',shipper:'Other Forwarder'},version:1});job.version++;json=job;}
   else throw Error('Unexpected freight API '+key);return route.fulfill({headers,json});});
  await page.route('**/shipping-requests/**',async route=>{const req=route.request();if(req.method()==='OPTIONS')return route.fulfill({headers});const key=new URL(req.url()).pathname.split('/shipping-requests/')[1];let json;
   if(key==='job1/charges'&&req.method()==='POST'){const body=req.postDataJSON();chargeWrites.push(body);if(chargeWrites.length===1)return route.fulfill({headers,status:503,json:{error:'UNCONFIRMED'}});json={...body,version:1};charges.push(json);}
   else if(key==='job1/charges')json={rows:charges,currencies:[{code:'USD'}],parties:[customer]};else json=[];return route.fulfill({headers,json});});
  if(reviewOnly){
   if(process.argv.includes('--failed-review')){
    job.bills=[{id:'house-1',kind:'HOUSE',number:'HBL-1',version:1,data:{sourceImportId:'house-file'}}];
    reviews.push({id:'review-failed',billId:'house-1',kind:'HOUSE',status:'FAILED',errorCode:'BL_REVIEW_READBACK_FAILED'});
    analyses.push({id:'house-file',kind:'HOUSE',status:'READY',fileName:'House.pdf',mime:'application/pdf',base64:'JVBERi0xLjQK'});
   }
   analyses.push({id:'doc-1',kind:'REFERENCE',documentKind:'PACKING_LIST',status:'READY',fileName:'Packing.pdf',mime:'application/pdf',base64:'JVBERi0xLjQK'});
   job.documents=[{id:'doc-1',kind:'PACKING_LIST',number:'Packing.pdf',sourceMode:'FILE'}];
   reviews.push({id:'review-1',billId:'doc-1',kind:'PACKING_LIST',status:'READY',jobVersion:job.version,options:[{},{expected:'2635',actual:'2615'}],result:{findings:[{field:'quantity',source:'RELATED',documents:['CI-123'],expected:'40',actual:'38'},{field:'marks',source:'REREAD',expected:'2635',actual:'2615'}]}});
  }
  if(reviewOnly&&process.argv.includes('--code-diff')){
   const task=reviews.find(r=>r.id==='review-1');
   Object.assign(task.result.findings[1],{field:'voyage',actual:'WBKO2611054',expected:'2618S'});
   task.options[1]={expected:'2618S',current:'2617S'};
  }
  if(reviewOnly&&process.argv.includes('--queue-status'))Object.assign(reviews.find(r=>r.id==='review-1'),{status:'PENDING',workerOnline:false});
  if(process.argv.includes('--voyage-only')){
   job.data.vessel='';job.data.voyage='';
   job.seaVoyage={vessel:'BLUE SEA',voyage:'001S',packages:[{unit:'PLT',quantity:'6'},{unit:'CTN',quantity:'3'}],numbers:['H1','H2','M2'],weightKg:'135.3',cbm:'0.015003'};
   if(process.argv.includes('--port-conflict'))job.seaVoyage={vessel:'BLUE SEA',voyage:'001S',conflict:true,conflicts:['destination']};
   analyses.push({id:'blocked',kind:'MASTER',fileName:'other.pdf',status:'READY',registrationError:'FREIGHT_VOYAGE_MISMATCH'});
  }
  if(process.argv.includes('--review-sailing')){
   job.bills=[{id:'hbl',kind:'HOUSE',number:'WBKO2611054',data:{voyage:'WBKO2611054'}}];
   job.seaVoyage={conflict:true,conflicts:['destination']};
   reviews.push({id:'read',billId:'hbl',kind:'HOUSE',status:'READY',snapshot:{fileId:'hbl',checks:[{field:'vessel',source:'FILE',expected:'SKY IRIS 2618S'}]},result:{findings:[{field:'voyage',source:'REREAD',actual:'WBKO2611054',expected:'2618S'}]}});
  }
  const sourceBefore=structuredClone(job.data);
  if(!process.argv.includes('--links-only')){
  await page.goto(`http://127.0.0.1:${port}/shipping-bl-creation-test.html?theme=${width===390?'standard':'compact'}`);
  const form=page.getByTestId('shipping-operations-form');await form.waitFor();
  if(process.argv.includes('--review-sailing')){
   await form.locator('[data-sailing-choices] button').filter({hasText:'SKY IRIS / 2618S'}).click();
   assert.equal(await form.locator('[name=vessel]').inputValue(),'SKY IRIS');
   assert.equal(await form.locator('[name=voyageNumber]').inputValue(),'2618S');
   assert.equal(writes.length,0);
   await Promise.all([page.waitForResponse(r=>r.url().includes('/operation-details')),page.locator('.app-page-header').getByRole('button',{name:b.save,exact:true}).click()]);
   assert.deepEqual(writes[0].fields,{vessel:'SKY IRIS',voyage:'2618S'});
   assert.deepEqual(errors,[]);await page.close();console.log('PASS reviewed sailing',lang,width);continue;
  }
  if(process.argv.includes('--voyage-only')){
   await form.getByText(/other\.pdf/).waitFor();
   assert.ok((await form.getByText(/other\.pdf/).innerText()).includes(voyageText(lang).mismatch));
   assert.equal(await form.locator('[name=vessel]').inputValue(),'BLUE SEA');
   assert.equal(await form.locator('[name=voyageNumber]').inputValue(),'001S');
   if(process.argv.includes('--port-conflict')){
    assert.equal(await form.locator('[data-voyage-totals]').count(),0);
    await form.getByText(voyageText(lang).fields.destination+' —',{exact:true}).waitFor();
    assert.equal(writes.length,0);assert.deepEqual(errors,[]);
    await page.close();console.log('PASS sailing with port conflict',lang,width);continue;
   }
   const totals=form.locator('[data-voyage-totals]');
   for(const text of ['6 PLT','3 CTN','135.3','0.015003','H1, H2, M2'])assert.ok((await totals.innerText()).includes(text));
   assert.ok(await totals.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   assert.equal(writes.length,0);assert.deepEqual(errors,[]);
   await page.close();console.log('PASS sea voyage',lang,width);continue;
  }
  if(process.argv.includes('--sea-details-only')){
   const carriage=form.locator('[data-carriage-step]');await carriage.locator('[name=vessel]').waitFor();assert.equal(await carriage.locator('[name=vessel]').isEnabled(),true);assert.equal(await carriage.locator('[data-stage-partner=mainCarriage] button').isDisabled(),true);
   const port=form.locator('[data-shipping-route-step=DESTINATION_TERMINAL] input').first(),door=form.locator('[data-shipping-route-step=DESTINATION_DOOR] input').first();assert.equal(await port.inputValue(),'Haiphong');assert.equal(await door.inputValue(),'Factory A');assert.ok((await port.locator('..').locator('..').getAttribute('title')).includes('VNHPH'));assert.equal(await port.evaluate(node=>Math.round(node.closest('.MuiFormControl-root').getBoundingClientRect().width)),240);
   await form.locator('[data-main-carriage=SEA]').click();assert.equal(await carriage.locator('[name=vessel]').evaluate(node=>node===document.activeElement),true);await carriage.locator('[name=vessel]').fill('Document Vessel');await carriage.locator('[name=voyageNumber]').fill('V-2026');await page.locator('.app-page-header').getByRole('button',{name:b.save,exact:true}).click();await page.waitForFunction(()=>document.querySelector('.app-page-header button:disabled'));
   assert.equal(writes.length,1);assert.deepEqual(writes[0].fields,{vessel:'Document Vessel',voyage:'V-2026'});assert.deepEqual(job.data.workScope,sourceBefore.workScope);assert.equal(job.data.incoterms,'CIF');assert.equal(job.data.destination,'Full warehouse address');assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));console.log('PASS excluded sea documentation and compact location names',lang,width);await page.close();continue;
  }
  if(reviewOnly){
   const text=shippingDocumentReviewText[lang];
   const row=page.locator('[data-shipping-document-kind=PACKING_LIST]');
   if(process.argv.includes('--queue-status')){
    const task=reviews.find(item=>item.id==='review-1'),queue=reviewQueueText[lang];
    await row.getByRole('button',{name:new RegExp(text.PENDING)}).click();
    const queued=page.locator('[data-bill-review="doc-1"]');
    await queued.getByText(queue.offline).waitFor();
    task.workerOnline=true;
    await queued.getByText(queue.queued).waitFor();
    assert.equal(importReads,4);assert.equal(reviewReads,3);
    assert.equal(await page.getByText(/서류 목록을 불러오지/).count(),0);
    task.status='PROCESSING';
    await queued.getByText(queue.working).waitFor();
    task.status='READY';
    await queued.getByText('CI-123').waitFor();
    assert.equal(reviewWrites.length,0);
    assert.deepEqual(errors,[]);await page.close();console.log('PASS disconnected, queued, running and ready without resubmission');continue;
   }
   await row.getByRole('button',{name:new RegExp(text.issues)}).click();
   const modal=page.locator('[data-bill-review="doc-1"]');
   await modal.getByText('CI-123').waitFor();await modal.getByText(text.noChoice,{exact:true}).waitFor();assert.ok((await modal.innerText()).includes('Packing.pdf'));
   if(process.argv.includes('--list-failure')){
    const inline=page.locator('[data-document-load-error]');
    await inline.waitFor({timeout:15000});
    assert.equal(await page.getByText(shippingDocumentEntryText[lang].failedLoad).count(),1);
    assert.equal(await page.locator('[role=alert]').filter({hasText:shippingDocumentEntryText[lang].failedLoad}).count(),0);
    await modal.getByRole('button',{name:text.useNew,exact:true}).click();
    await page.keyboard.press('Escape');
    await inline.getByRole('button').click();
    await page.waitForFunction(()=>!document.querySelector('[data-document-load-error]'));
    await page.waitForTimeout(300);
    assert.ok(importReads>=4);
    assert.equal(reviewWrites.length,0);
    await page.close();console.log('PASS inline list recovery during review');continue;
   }
   await page.locator('[data-result-dialog="document"] [data-information-button]').click();
   await page.locator('[data-information-dialog]').waitFor();
   await page.keyboard.press('Escape');
   await page.locator('[data-information-dialog]').waitFor({state:'hidden'});
   if(process.argv.includes('--code-diff')){
    const voyage=modal.locator('[data-review-finding="voyage"]');
    assert.deepEqual(await voyage.locator('mark').allTextContents(),['WBKO2611054','2618S']);
    await voyage.locator('td').first().getByText(/2617S/).waitFor();
    assert.equal(await voyage.locator('th').innerText(),text.voyage);
    await checkRightEdge(voyage);
    const cell=voyage.locator('td').first();
    assert.ok(await cell.evaluate(el=>{
     const mark=el.querySelector('mark'),original=mark.textContent;
     mark.textContent=original.repeat(12);
     const fits=mark.getBoundingClientRect().right<=el.querySelector('[role=img]').getBoundingClientRect().left;
     mark.textContent=original;
     return fits;
    }),'Long values must wrap before the check');
    assert.equal(await voyage.locator('td').first().locator('[role=img]').count(),1);
    assert.equal(await modal.getByText(text.reread,{exact:false}).count(),0);
    await voyage.locator('td').last().click();
    await voyage.locator('td').first().click();
    await checkRightEdge(voyage);
    await voyage.locator('td').last().click();
    assert.equal(await voyage.locator('td').nth(1).getAttribute('data-selected'),'true');
    await checkRightEdge(voyage);
    assert.deepEqual(errors,[]);await page.close();console.log('PASS different formats and selection');continue;
   }
   const reread=modal.locator('[data-review-finding="marks"]');
   await checkRightEdge(reread);
   assert.deepEqual(await reread.locator('td').allTextContents().then(values=>values.slice(1)),[text.firstRead+'2615',text.newRead+'2635']);
   assert.deepEqual(await reread.locator('mark').allTextContents(),['1','3']);
   await modal.getByRole('button',{name:text.useNew,exact:true}).click();
   assert.equal(await reread.locator('td').last().getAttribute('data-selected'),'true');
   assert.equal(await reread.locator('[data-selected] [role=img]').count(),1);
   assert.equal(await reread.locator('th[data-selected]').count(),0);
   await checkRightEdge(reread);
   await reread.getByText(text.newRead,{exact:true}).waitFor();
   await reread.getByText(text.firstRead,{exact:true}).waitFor();
   await reread.locator('td').nth(1).getByRole('button').press('Enter');
   assert.equal(await reread.locator('td').nth(1).getAttribute('data-selected'),'true');
   assert.equal(await reread.locator('[data-selected]').count(),1);
   await checkRightEdge(reread);
   await modal.getByRole('button',{name:text.viewOriginal}).click();
   await page.locator('iframe[src^="blob:"]').waitFor();
   await page.keyboard.press('Escape');
   await page.locator('iframe[src^="blob:"]').waitFor({state:'detached'});
   assert.equal(await modal.getByRole('button',{name:text.useFirst,exact:true}).getAttribute('aria-pressed'),'true');
   await modal.getByRole('button',{name:text.apply,exact:true}).click();
   await modal.getByText(/Test Reviewer/).waitFor();
   await modal.getByText(text.useFirst,{exact:true}).waitFor();
   await page.keyboard.press('Escape');
   const checklist=page.locator('[data-shipping-document-checklist]');
   const full=page.getByRole('button',{name:text.request,exact:true});
   const repeat=reviewRepeatText[lang];
   await full.click();
   await page.getByRole('button',{name:repeat.cancel,exact:true}).click();
   assert.equal(reviewWrites.length,0);
   await full.click();
   await page.getByRole('button',{name:repeat.repeat,exact:true}).click();await checklist.getByRole('button',{name:text.retry,exact:true}).click();
   await full.click();
   await Promise.all([page.waitForResponse(r=>r.url().includes('document-reviews')&&r.request().method()==='POST'),page.getByRole('button',{name:repeat.skip,exact:true}).click()]);
   assert.ok(reviewWrites[0].repeatIds.includes('review-1'));
   assert.deepEqual(reviewWrites[1],reviewWrites[0]);
   assert.deepEqual(reviewWrites[2].repeatIds,[]);
   assert.equal(reviewWrites.length,3);assert.ok(reviewWrites[0].clientKey);
   assert.equal(reviewWrites[0].clientKey,reviewWrites[1].clientKey);
   assert.notEqual(reviewWrites[1].clientKey,reviewWrites[2].clientKey);
   if(process.argv.includes('--failed-review')){
    await page.locator('[data-shipping-document-kind=HOUSE]').getByRole('button',{name:new RegExp(text.FAILED)}).click();
    const failed=page.locator('[data-bill-review="house-1"]');
    await failed.getByText(reviewFailures[lang].BL_REVIEW_READBACK_FAILED).waitFor();
    await failed.getByText(reviewFailures[lang].retry).waitFor();
    await Promise.all([page.waitForResponse(r=>r.url().includes('/bl-imports/house-file')&&r.status()===200),
     page.locator('[data-bill-review="house-1"]').getByRole('button',{name:text.viewOriginal}).click()]);
    await page.locator('iframe[src^="blob:"]').waitFor();
   }
   assert.deepEqual(errors,[]);await page.close();console.log('PASS review originals and distinct manual requests');continue;
  }
  assert.equal(await page.getByRole('dialog').count(),0);
  assert.equal(await page.locator('[data-shipping-bill-connections]').count(),1);assert.equal(await page.locator('[data-shipping-bill-connections]').locator('[data-connected-bill]').count(),0);assert.equal((await page.getByRole('button',{name:t.viewSr,exact:true}).textContent()).trim(),'');
  const checklist=page.locator('[data-shipping-document-checklist]');assert.equal(await checklist.getByRole('table').count(),1);assert.equal(await checklist.locator('tbody tr').count(),8);assert.equal(await checklist.getByText(shippingDocumentReviewText[lang].hint,{exact:true}).count(),0);assert.ok(await checklist.locator('tbody tr').evaluateAll(rows=>rows.every(row=>row.getBoundingClientRect().height<=48)));assert.equal(await checklist.getByRole('img',{name:shippingDocumentEntryText[lang].empty,exact:true}).count(),8);
  if(exportHouse){
   const row=checklist.locator('[data-shipping-document-kind=HOUSE]');
   await row.getByRole('button',{name:/직접 작성/}).click();
   const editor=page.locator('[data-bl-editor-session]:visible');
   await editor.locator('[data-shipping-bl-form]').waitFor();
   assert.equal(await editor.locator('textarea[name=shipper]').inputValue(),original.shipper);
   assert.equal(await editor.locator('textarea[name=consignee]').inputValue(),original.consignee);
   assert.equal(billWrites.length,0);assert.equal(importWrites.length,0);
   assert.equal(await editor.locator('[name=billNumber]').isEditable(),false);
   const header=page.locator('.app-page-header');
   await header.getByRole('button',{name:b.save,exact:true}).click();
   await header.getByRole('button',{name:b.retry,exact:true}).click();
   assert.equal(billWrites[0].issuer,'DEX LOGIS');assert.equal(billWrites[0].kind,'HOUSE');
   const download=page.waitForEvent('download');
   await editor.getByRole('button',{name:'PDF',exact:true}).click();
   const pdf=await download;
   assert.equal(pdf.suggestedFilename(),'EXPORT-HBL.pdf');
   assert.equal((await import('node:fs')).readFileSync(await pdf.path()).subarray(0,4).toString(),'%PDF');
   assert.deepEqual(errors,[]);await page.close();console.log('PASS export House BL entry and PDF');continue;
  }
  const headings=checklist.locator('thead th');
  for(const [index,key] of [[1,'status'],[2,'review']]){
   const cell=headings.nth(index);
   assert.equal(await cell.textContent(),shippingDocumentEntryText[lang][key]);
   assert.ok(await cell.evaluate(el=>{
    const range=document.createRange();
    range.selectNodeContents(el);
    return range.getClientRects().length===1 && el.scrollWidth<=el.clientWidth;
   }),lang+' '+key+' must fit on one line');
  }
  if(process.argv.includes('--checklist-layout-only')){assert.deepEqual(errors,[]);console.log('PASS checklist headings',lang,width);await page.close();continue;}
  assert.ok((await page.locator('.app-page-header').innerText()).includes(t.title));
  const masterButton=()=>page.locator('[data-bl-tab=MASTER]').getByRole('button').first(),houseButton=()=>page.locator('[data-bl-tab=HOUSE]').getByRole('button').first();
  await page.locator('[data-bl-tab=MASTER]').getByRole('button').last().click();
  const uploadText=shippingDocumentEntryText[lang],zone=page.locator('[data-bill-upload-zone]');
  const multiple=await dragFiles(page,[{name:'one.txt'},{name:'two.txt'}]);await zone.dispatchEvent('dragenter',{dataTransfer:multiple});assert.equal(await zone.getAttribute('data-dragging'),'true');await dropFiles(zone,multiple);await page.getByText(uploadText.singleFile,{exact:true}).waitFor();assert.equal(importWrites.length,0);assert.equal(await zone.getAttribute('data-dragging'),null);await multiple.dispose();
  const oversized=await dragFiles(page,[{name:'oversized.txt',size:6*1024*1024+1}]);await dropFiles(zone,oversized);await page.getByText(uploadText.fileTooLarge,{exact:true}).waitFor();assert.equal(importWrites.length,0);await oversized.dispose();
  await page.getByRole('button',{name:shippingDocumentEntryText[lang].manual,exact:true}).click();
  let editor=page.locator('[data-bl-editor-session]:visible');await editor.locator('[data-shipping-bl-form]').waitFor();
  assert.equal(await editor.locator('textarea[name=shipper]').inputValue(),original.shipper);
  assert.equal(await editor.locator('textarea[name=consignee]').inputValue(),original.consignee);
  await editor.locator('[name=billNumber]').fill('DIRECT-MBL');await page.locator('.app-page-header').getByRole('button',{name:b.save,exact:true}).click();await page.locator('.app-page-header').getByRole('button',{name:b.retry,exact:true}).waitFor();
  const saved=page.waitForResponse(response=>response.url().includes('/bills')&&response.request().method()==='POST'&&response.status()===200);await page.locator('.app-page-header').getByRole('button',{name:b.retry,exact:true}).click();await saved;assert.deepEqual(billWrites[0],billWrites[1]);
  await page.getByRole('button',{name:t.shipmentContents,exact:true}).click();await form.waitFor();
  assert.equal(await page.locator('[data-shipping-work-actions]').getByRole('button',{name:w.documents,exact:true}).count(),0);
  assert.equal(await page.locator('[data-shipping-work-main] [data-shipping-work-containers]').count(),1);assert.equal(await page.locator('[data-shipping-work-side] [data-shipping-document-checklist]').count(),1);
  if(lang==='ko'&&width===1440){
   const labels=shippingDocumentEntryText[lang];
   await page.locator('[data-bl-tab=MASTER]').getByRole('button').last().click();
   const masterChooser=page.waitForEvent('filechooser');await page.getByRole('button',{name:labels.ai,exact:true}).click();
   let ai=page.getByRole('dialog');assert.equal(await ai.getByText(labels.aiHint,{exact:true}).count(),0);await (await masterChooser).setFiles({name:'original-master.txt',mimeType:'text/plain',buffer:Buffer.from('MBL ORIGINAL')});
   await ai.getByRole('button',{name:labels.retry,exact:true}).waitFor();const blockedDrop=await dragFiles(page,[{name:'blocked.txt'}]);await dropFiles(ai.locator('[data-bill-upload-zone]'),blockedDrop);assert.equal(importWrites.length,1);await blockedDrop.dispose();
   await ai.getByRole('button',{name:labels.retry,exact:true}).click();
   await ai.waitFor({state:'hidden'});
   assert.deepEqual(importWrites[0],importWrites[1]);assert.equal(importWrites[0].autoRegister,true);assert.equal(importWrites[0].kind,'MASTER');assert.equal(importWrites[0].masterId,null);
   const queuedStatus=page.locator('[data-shipping-document-kind=MASTER]');assert.equal(await queuedStatus.locator('th').innerText(),'Master BL');await queuedStatus.getByRole('button',{name:'Master BL \u00b7 '+labels.original,exact:true}).waitFor();
   await queuedStatus.getByRole('button',{name:'Master BL \u00b7 '+labels.original,exact:true}).click();const originalDialog=page.getByRole('dialog');await originalDialog.locator('iframe').waitFor();assert.equal(await originalDialog.locator('[data-bill-upload-zone]').count(),0);await page.keyboard.press('Escape');await originalDialog.waitFor({state:'hidden'});
   await queuedStatus.getByRole('button',{name:'Master BL \u00b7 '+labels.open,exact:true}).click();await page.locator('[data-bl-document-picker]:visible').getByRole('combobox').click();await page.getByRole('option',{name:'original-master.txt',exact:true}).click();const viewer=page.locator('[data-shipping-bill-view]');await viewer.waitFor();await viewer.locator('iframe').waitFor();await viewer.getByText(labels.pending,{exact:true}).waitFor();assert.equal(await page.getByRole('dialog').count(),0);
   analyses[0].status='FAILED';await viewer.getByRole('button',{name:labels.retry,exact:true}).waitFor();await viewer.getByRole('button',{name:labels.retry,exact:true}).click();await viewer.getByText(labels.pending,{exact:true}).waitFor();assert.deepEqual(importRetries,[analyses[0].id]);assert.equal(importWrites.length,2);
   const analysis=analyses[0];analysis.status='READY';analysis.registeredBillId=analysis.id;analysis.result={number:'AI-MBL',issuer:'Carrier',data:{shipper:'FILE SENDER',consignee:'FILE BUYER',origin:'BUSAN',destination:'HAIPHONG',cargo:'FILE CARGO',quantity:'40',unit:'PKG',weightKg:'100'}};
   job.bills.push({id:analysis.id,orgId:7,jobId:job.id,kind:'MASTER',...analysis.result,data:{...analysis.result.data,sourceImportId:analysis.id},version:1});
   editor=page.locator('[data-bl-editor-session]:visible');await editor.locator('[data-shipping-bl-form]').waitFor();assert.equal(await editor.locator('[name=billNumber]').inputValue(),'AI-MBL');assert.equal(await editor.locator('textarea[name=shipper]').inputValue(),'FILE SENDER');assert.equal(await editor.locator('textarea[name=cargo]').inputValue(),'FILE CARGO');await editor.getByRole('button',{name:labels.original,exact:true}).click();const formOriginal=page.getByRole('dialog');await formOriginal.locator('iframe').waitFor();await page.keyboard.press('Escape');await formOriginal.waitFor({state:'hidden'});
   await page.getByRole('button',{name:t.shipmentContents,exact:true}).click();await form.waitFor();
   const masterStatus=page.locator('[data-shipping-document-kind=MASTER]');await masterStatus.getByRole('img',{name:new RegExp(labels.file)}).waitFor();assert.ok((await masterStatus.getByRole('img').getAttribute('aria-label')).includes(labels.complete));
   assert.ok(await masterStatus.locator('[data-shipping-document-actions]').evaluate(group=>{const cell=group.closest('td').getBoundingClientRect(),table=group.closest('table').getBoundingClientRect();return [...group.querySelectorAll('button')].every(button=>{const rect=button.getBoundingClientRect();return rect.left>=cell.left&&rect.right<=Math.min(cell.right,table.right)+1;});}),'all four document actions fit inside their cell and table');
   for(const narrowWidth of [1100,390]){await page.setViewportSize({width:narrowWidth,height:900});assert.ok(await masterStatus.locator('[data-shipping-document-actions]').evaluate(group=>{const cell=group.closest('td').getBoundingClientRect(),table=group.closest('table').getBoundingClientRect();return [...group.querySelectorAll('button')].every(button=>{const rect=button.getBoundingClientRect();return rect.left>=cell.left&&rect.right<=Math.min(cell.right,table.right)+1;});}),'all four document icons fit at '+narrowWidth);const name=masterStatus.locator('th > span');assert.equal(await name.evaluate(node=>node.scrollWidth<=node.clientWidth+1),true,'Master BL name fits at '+narrowWidth);}
   await page.setViewportSize({width,height:900});
   page.removeAllListeners('dialog');const confirmations=[];page.on('dialog',dialog=>{confirmations.push(dialog.message());dialog.accept();});
   const countBeforeRemoval=job.bills.length;
   await masterStatus.getByRole('button',{name:'Master BL \u00b7 '+labels.remove,exact:true}).click();const removal=page.getByRole('dialog',{name:labels.remove,exact:true});await removal.waitFor();assert.equal(await page.getByRole('dialog',{name:labels.files,exact:true}).count(),0);assert.equal(confirmations.length,1);assert.ok(confirmations[0].includes('original-master.txt'));await removal.getByRole('button',{name:labels.retry,exact:true}).click();await removal.waitFor({state:'hidden'});assert.equal(confirmations.length,1);
   assert.deepEqual(removalWrites[0],removalWrites[1]);assert.equal(job.bills.length,countBeforeRemoval);assert.ok(job.removedImportIds.includes(analysis.id));
   await page.locator('[data-bl-tab=HOUSE]').getByRole('button').last().click();ai=page.getByRole('dialog');const houseDrop=await dragFiles(page,[{name:'incomplete-house.txt',text:'PARTIAL HBL'}]);await dropFiles(ai.locator('[data-bill-upload-zone]'),houseDrop);await ai.waitFor({state:'hidden'});await houseDrop.dispose();
   const partial=analyses.find(row=>row.kind==='HOUSE');assert.equal(partial.autoRegister,true);partial.status='READY';partial.registrationError='BL_REGISTRATION_FAILED';partial.result={number:'',issuer:'File issuer',data:{cargo:'Partial file cargo'}};
   const houseChecklist=page.locator('[data-shipping-document-kind=HOUSE]');await houseChecklist.getByRole('img',{name:new RegExp(labels.registerFailed)}).waitFor();await houseChecklist.getByRole('button',{name:'House BL \u00b7 '+labels.open,exact:true}).click();ai=page.locator('[data-shipping-bill-view]');
   editor=page.locator('[data-bl-editor-session]:visible');await editor.locator('[data-shipping-bl-form]').waitFor();
   assert.equal(await editor.locator('textarea[name=shipper]').inputValue(),'');assert.equal(await editor.locator('textarea[name=cargo]').inputValue(),'Partial file cargo');await editor.locator('[name=billNumber]').fill('CORRECTED-HBL');
   const corrected=page.waitForResponse(response=>response.url().includes('/bills')&&response.request().method()==='POST'&&response.status()===200);await page.locator('.app-page-header').getByRole('button',{name:b.save,exact:true}).click();await corrected;assert.equal(billWrites.at(-1).data.sourceImportId,partial.id);assert.equal(billWrites.at(-1).number,'CORRECTED-HBL');
   await page.getByRole('button',{name:t.shipmentContents,exact:true}).click();await form.waitFor();
   const reviewText=shippingDocumentReviewText[lang],savedBillCount=billWrites.length;
   await page.getByRole('button',{name:reviewText.request,exact:true}).click();
   await page.locator('[data-shipping-document-checklist]').getByRole('button',{name:reviewText.retry,exact:true}).click();
   await page.locator('[data-shipping-document-kind=HOUSE]').getByRole('button',{name:new RegExp(reviewText.PENDING)}).click();const reviewRow=page.locator('[data-bill-review="'+reviews[0].billId+'"]');await reviewRow.getByText(new RegExp(reviewText.PENDING)).waitFor();assert.match(reviewWrites[0].clientKey,/^[0-9a-f-]{36}$/);assert.deepEqual(reviewWrites,[{clientKey:reviewWrites[0].clientKey,repeatIds:[]},{clientKey:reviewWrites[0].clientKey,repeatIds:[]}]);
   reviews[0].status='PROCESSING';await reviewRow.getByText(new RegExp(reviewText.PROCESSING)).waitFor();
   reviews[0].status='READY';reviews[0].jobVersion=job.version;reviews[0].options=[{actual:'DIFFERENT BUYER'}];reviews[0].result={findings:[{field:'consignee',source:'TRANSPORT',expected:'THAI HIEN ORIGINAL\n'+ 'X'.repeat(150)+' 7127',actual:'DIFFERENT BUYER\n'+ 'X'.repeat(150)+' 7128',severity:'WARNING',messages:{ko:'CNEE differs',en:'CNEE differs',vi:'CNEE differs'}}]};
   await page.keyboard.press('Escape');await page.locator('[data-shipping-document-kind=HOUSE]').getByRole('button',{name:new RegExp(reviewText.issues)}).waitFor();await page.locator('[data-shipping-document-kind=HOUSE]').getByRole('button',{name:new RegExp(reviewText.issues)}).click();await reviewRow.getByText(new RegExp(reviewText.issues)).waitFor();assert.equal(await reviewRow.locator('summary').count(),0);assert.equal(await reviewRow.getByRole('table').count(),1);await reviewRow.getByText('CNEE differs',{exact:true}).waitFor();assert.ok((await reviewRow.innerText()).includes('THAI HIEN ORIGINAL'));assert.ok((await reviewRow.innerText()).includes('DIFFERENT BUYER'));
   assert.equal(await page.getByRole('dialog').locator('[data-review-finding]').count(),1);
   const cells=reviewRow.locator('[data-review-finding] td');
   assert.equal(await cells.first().locator('mark').last().innerText(),'7');
   assert.equal(await cells.last().locator('mark').last().innerText(),'8');
   assert.ok((await page.getByRole('dialog').boundingBox()).width>900);
   for(const viewportWidth of [390,1440]){
    await page.setViewportSize({width:viewportWidth,height:1050});
    for(const cell of await cells.all()){
     assert.ok(await cell.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1));
    }
   }
   const apply=reviewRow.getByRole('button',{name:reviewText.useBill,exact:true});
   await apply.click();assert.equal(await apply.getAttribute('aria-pressed'),'true');
   await reviewRow.getByRole('button',{name:reviewText.apply,exact:true}).click();
   await reviewRow.getByText(/Test Reviewer/).waitFor();
   assert.equal(await reviewRow.locator('table').count(),1);
   await page.keyboard.press('Escape');
   await page.locator('[data-shipping-document-kind=HOUSE]').getByRole('button',{name:new RegExp(reviewText.confirmed)}).waitFor();
   assert.equal(billWrites.length,savedBillCount);

  }
  }
  const writesBeforeTree=billWrites.length;
  job.bills=[{id:'m-a',kind:'MASTER',number:'M-A',issuer:'Korea Marine Transport Co., Ltd',partyBasis:'HOUSE_EXPECTED'},{id:'m-b',kind:'MASTER',number:'M-B'},{id:'h-a1',kind:'HOUSE',number:'H-A1',masterId:'m-a'},{id:'h-a2',kind:'HOUSE',number:'H-A2',masterId:'m-a'},{id:'h-b1',kind:'HOUSE',number:'H-B1',masterId:'m-b'},{id:'h-standalone',kind:'HOUSE',number:'H-STANDALONE',masterId:null}].map(row=>({...row,jobId:job.id,orgId:7,version:1,data:{}}));
  await page.goto(`http://127.0.0.1:${port}/shipping-bl-creation-test.html?theme=${width===390?'standard':'compact'}`);
  const tree=page.locator('[data-shipping-bill-connections]');await tree.waitFor();assert.equal(await tree.locator('[data-connected-bill]').count(),5);assert.equal(await tree.locator('[data-house-expected="m-a"]').count(),1);assert.equal(await tree.locator(':scope > li').count(),2);assert.equal(await tree.locator('[data-master-children="m-a"] [data-connected-bill]').count(),2);assert.equal(await tree.locator('[data-master-children="m-b"] [data-connected-bill]').count(),1);
  assert.ok(await tree.evaluate(node=>Boolean(node.closest('section').parentElement.previousElementSibling?.querySelector('[data-shipping-work-assignee]'))));assert.equal(await page.locator('[data-shipping-work-documents]').getByRole('button',{name:t.linkMaster,exact:true}).count(),0);
  const branch=tree.locator('[data-master-children="m-a"] > li');
  assert.deepEqual(await branch.evaluateAll(rows=>rows.map(row=>{
   const elbow=getComputedStyle(row,'::before');
   return [elbow.borderLeftWidth,elbow.borderBottomWidth,getComputedStyle(row,'::after').borderLeftWidth];
  })),[['2px','2px','2px'],['2px','2px','0px']]);
  assert.equal(await tree.evaluate(node=>node.scrollWidth>node.clientWidth+1),false);
  assert.equal(await tree.locator('[data-connected-bill] button svg').count(),0);
  assert.equal(await tree.locator('[data-connected-bill] button').count(),5);
  assert.equal(await tree.locator('[data-connected-bill="h-a2"] button').textContent(),'H-A2');
  assert.equal(await tree.getByRole('button',{name:t.unlink,exact:true}).count(),0);
  await page.locator('[data-link-needed]').waitFor();
  await page.getByRole('button',{name:t.linkMaster,exact:true}).click();
  const assignment=page.getByRole('dialog');
  const houseLink=assignment.locator('[data-link-house="h-a2"]'),target=assignment.locator('[data-link-target="m-b"]');
  await assignment.locator('[data-link-house="h-standalone"]').waitFor();
  const group=assignment.locator('[data-link-group="m-a"]');
  for(const header of [tree.locator('[data-connected-bill="m-a"]'),group.locator(':scope > :first-child')]){
   assert.equal(await header.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
  }
  const branchStyle=el=>{
   const bend=getComputedStyle(el,'::before'),dot=getComputedStyle(el.firstElementChild,'::before');
   return [bend.borderBottomLeftRadius,bend.borderLeftColor,dot.borderRadius,dot.backgroundColor];
  };
  assert.deepEqual(await houseLink.locator('../..').evaluate(branchStyle),await branch.first().evaluate(branchStyle));
  const looseBox=await assignment.locator('[data-link-group=""]').boundingBox();
  const linkedBox=await group.boundingBox();
  assert.ok(width>400?linkedBox.x<looseBox.x:linkedBox.y<looseBox.y);
  assert.doesNotMatch(await assignment.innerText(),/\b[MH]BL\b/);
  const masterBox=await group.getByText('Master BL M-A',{exact:true}).boundingBox();
  const issuerBox=await group.getByText('Korea Marine Transport Co., Ltd',{exact:true}).boundingBox();
  assert.ok(issuerBox.x>masterBox.x && Math.abs(issuerBox.y-masterBox.y)<6);
  assert.ok((await houseLink.boundingBox()).x>masterBox.x);
  assert.equal(await group.evaluate(node=>node.scrollWidth>node.clientWidth+1),false);
  if(width>400)await houseLink.dragTo(target);
  else {await houseLink.click();await target.click();}
  await tree.locator('[data-master-children="m-b"] [data-connected-bill="h-a2"]').waitFor({state:'attached'});
  await page.keyboard.press('Escape');await assignment.waitFor({state:'hidden'});
  assert.equal(relationWrites.length,1);assert.equal(relationWrites[0].masterId,'m-b');await tree.locator('[data-master-children="m-b"] [data-connected-bill="h-a2"]').waitFor();
  const section=tree.locator('..');await section.getByRole('button',{name:t.linkMaster,exact:true}).click();await assignment.waitFor();
  await assignment.locator('[data-link-house="h-standalone"]').click();
  await assignment.locator('[data-link-target="m-a"]').click();
  await tree.locator('[data-master-children="m-a"] [data-connected-bill="h-standalone"]').waitFor({state:'attached'});
  assert.equal(await page.locator('[data-link-needed]').count(),0);
  assert.equal(relationWrites.length,2);
  await group.locator('[data-link-house="h-standalone"]').click();
  await assignment.locator('[data-link-target=""]').click();
  await assignment.locator('[data-link-group=""] [data-link-house="h-standalone"]').waitFor();
  assert.equal(relationWrites.length,3);
  assert.ok(!relationWrites[2].masterId);
  assert.doesNotMatch(await assignment.innerText(),/[?�]/);
  assert.match(await assignment.innerText(),/House BL · H-A2/);
  await page.keyboard.press('Escape');await assignment.waitFor({state:'hidden'});
  await tree.locator('[data-connected-bill="h-a2"]').getByRole('button',{name:'H-A2',exact:true}).click();await page.locator('[data-bl-editor-session]:visible [name=billNumber]').waitFor();assert.equal(await page.locator('[data-bl-editor-session]:visible [name=billNumber]').inputValue(),'H-A2');assert.equal(billWrites.length,writesBeforeTree);
  assert.deepEqual(job.data,sourceBefore);assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));

  console.log('PASS manual/AI BL entry, document checklist layout, source preservation and exact retry',lang,width);await page.close();
 }
}finally{await browser?.close();server.kill();if(existsSync(html))unlinkSync(html);}
