import {shippingBillText} from '../frontend/src/constants/shippingBills.js';
import {shippingOperationText} from '../frontend/src/constants/shippingOperations.js';
import {shippingLabel as textName,enterRouteAddress,enterRoutePort,selectContainer} from './helpers/shipping-route-browser.mjs';
import {shippingEditorText} from '../frontend/src/constants/shippingEditor.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {shippingText} from '../frontend/src/constants/shippingRequests.js';
import {freightText} from '../frontend/src/constants/freight.js';
import {jobText} from '../frontend/src/constants/freightJobs.js';
import {freightJobEditorText} from '../frontend/src/constants/freightJobEditor.js';
import {routeScopeText} from '../frontend/src/constants/freightRouteScope.js';
import {changeApprovalText} from '../frontend/src/constants/changeApprovals.js';
const submitApproval=async(page,lang)=>{const dialog=page.getByRole('dialog').last(),t=changeApprovalText[lang];await dialog.getByRole('textbox',{name:t.reason,exact:false}).fill('Register transport');await dialog.getByRole('button',{name:t.request,exact:true}).click();};
const simpleSave=process.argv.includes('--terminal-save-only')||process.argv.includes('--optional-terminals-only');
const file=path.resolve('frontend/shipping-requests-acceptance.html'),port=43433;
assert.ok(!existsSync(file));writeFileSync(file,`<html><head><meta charset="UTF-8"></head><body><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter,Routes,Route,useNavigate}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import{appThemes}from'/src/theme';const theme=appThemes[new URLSearchParams(location.search).get('theme')||'standard'];import Detail from'/src/pages/App/FreightJobs.jsx';import Page from'/src/pages/App/ShippingRequests.jsx';function Harness(){window.testNavigate=useNavigate();return React.createElement(Routes,null,React.createElement(Route,{path:'/shipping',element:React.createElement(Page)}),React.createElement(Route,{path:'/shipping/:jobId',element:React.createElement(Detail)}));}window.notices=[];createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,{initialEntries:[new URLSearchParams(location.search).get('entry')||'/shipping']},React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(Harness))));</script></body></html>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/shipping-requests-acceptance.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'].filter(value=>!process.argv.some(arg=>arg.startsWith('--lang='))||process.argv.includes('--lang='+value)))for(const width of [1440,390].filter(value=>!process.argv.some(arg=>arg.startsWith('--width='))||process.argv.includes('--width='+value))){
  let job=null,submits=0,accepts=0,clientKey=null,presets=[],presetAttempts=0,posted=[];const t={...freightText[lang],...shippingText[lang]},ownerText={...jobText[lang],...shippingText[lang]},errors=[];
  const makePage=async service=>{
   const page=await browser.newPage({viewport:{width,height:1000},hasTouch:width<600});page.setDefaultTimeout(18000);page.setDefaultNavigationTimeout(60000);page.pending=new Set();page.on('request',r=>page.pending.add(r.url()));page.on('requestfinished',r=>page.pending.delete(r.url()));page.on('requestfailed',r=>page.pending.delete(r.url()));page.on('console',m=>{if(m.type()==='error')console.error('BROWSER_CONSOLE',m.text());});page.on('dialog',d=>d.accept());page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE_ERROR',e.message);});page.on('response',r=>{if(r.status()>=400&&r.url().includes('127.0.0.1'))console.error('LOAD_ERROR',r.status(),new URL(r.url()).pathname);});
   await page.routeWebSocket('ws://127.0.0.1:'+port+'/**',socket=>socket.close());
   await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useAuth=()=>({activeOrgId:${service?2:1},activeOrgType:'${service?'SERVICE':(lang==='vi'?'BRAND':'MANUFACTURER')}'});`}));
   await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
   await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const a={navigateToPath:path=>window.testNavigate(path),openTab:()=>{},closeTab:()=>{},markTabChanged:()=>{},clearTabChanged:()=>{},showNotification:(message,level)=>window.notices.push({message,level}),setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{}};export const useAppActions=()=>a;'}));
   await page.route('**/src/utils/textAcronymLoader*',r=>r.fulfill({contentType:'application/javascript',body:'export const loadTextAcronyms=async()=>[];'}));
   const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
   const shippingRoute=async(r,overrideBody,overridePath)=>{
    const req=r.request(),p=overridePath||new URL(req.url()).pathname;if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});let json;
    if(p.endsWith('/options'))json={self:{id:1,code:'BARO',name:'BARO',address:'Brand Pickup Address',contactName:'Brand Contact',phone:'+84 111'},forwarders:[{id:2,code:'DEXL',name:'DEX'}],customers:[{id:12,code:'BUYER',name:'Buyer',address:'Buyer Delivery Address',contactName:'Buyer Contact',phone:'+82 222'}]};
    else if(p.includes('/ports/')&&p.endsWith('/terminals'))json={rows:[]};
    else if(p.endsWith('/ports'))json={rows:[...(new URL(req.url()).searchParams.get('kind')==='AIR'?[{id:'RKSI',code:'ICN',name:'Incheon International Airport',country:'KR'}]:[]),{code:'VNHPH',name:'Haiphong',country:'VN'},{code:'KRPUS',name:'Busan',country:'KR'}].filter(row=>[row.code,row.name].join(' ').toLowerCase().includes((new URL(req.url()).searchParams.get('q')||'').toLowerCase())),hasMore:false};
    else if(p.includes('/presets')){const url=new URL(req.url());if(req.method()==='GET')json=presets.filter(row=>row.customerId===Number(url.searchParams.get('customerId'))&&row.kind===url.searchParams.get('kind'));else if(req.method()==='DELETE'){presets=presets.filter(row=>row.id!==p.split('/').at(-1));json={};}else{const v=req.postDataJSON();presetAttempts++;const existing=presets.findIndex(row=>row.id===v.id);if(existing<0)presets.push({...v,version:1});else presets[existing]={...v,version:presets[existing].version+1};if(presetAttempts===1&&!process.argv.includes('--address-book-only'))return r.fulfill({headers,status:500,json:{error:'FAILED_AFTER_COMMIT'}});json=presets.find(row=>row.id===v.id);}}
    else if(p.endsWith('/charges'))json={rows:[],currencies:[{code:'USD',name:'USD'}]};
    else if(req.method()==='GET')json=p.endsWith('/sr-1')?{id:job.id,number:job.number,ownerOrgId:2,company:'DEX',receiptStatus:job.receiptStatus,version:job.version,request:job.requestSnapshot,shared:job.sharedSnapshot,documents:[],...job.confirmedRoute}:job?[{id:job.id,number:job.number,company:'DEX',receiptStatus:job.receiptStatus}]:[];
    else if(p.endsWith('/sr-1')){const body=req.postDataJSON();if(body.action==='ACCEPT'){accepts++;assert.equal(body.version,job.version);job={...job,receiptStatus:'ACCEPTED',version:job.version+1};}else if(body.action==='PUBLISH'){job={...job,version:job.version+1,sharedSnapshot:{mode:'SEA',status:'BOOKED',data:{...job.data,eta:'2026-12-01'}}};}else throw Error('Unexpected action');json={id:job.id,version:job.version};}
    else{const v=overrideBody||req.postDataJSON();submits++;posted.push(v);if(clientKey)assert.equal(v.clientKey,clientKey);clientKey=v.clientKey;assert.equal(v.forwarderOrgId,2);assert.equal(v.data.cargo,'Garments');if(process.argv.includes('--optional-terminals-only')){assert.ok(!v.data.routeLocationDetails.ORIGIN_TERMINAL);assert.ok(!v.data.routeLocationDetails.DESTINATION_TERMINAL);}else{assert.equal(v.data.routeLocationDetails.ORIGIN_TERMINAL.label,'Lach Huyen');assert.equal(v.data.routeLocationDetails.DESTINATION_TERMINAL.label,'');}if(submits===1&&!simpleSave)return r.fulfill({headers,status:409,json:{error:'SHIPPING_CUSTOMER_MAPPING_REQUIRED'}});job={customerId:11,requestCreatedByOrgId:1,id:'sr-1',number:'SR-001',version:1,receiptStatus:'PENDING',status:'DRAFT',mode:v.mode,requestSnapshot:{mode:v.mode,status:'DRAFT',data:v.data},sharedSnapshot:null,data:{...v.data,customer:{name:'BARO'}},bills:[]};if(submits===2&&!simpleSave)return r.fulfill({headers,status:500,json:{error:'FAILED_AFTER_COMMIT'}});json={id:job.id};}
    await r.fulfill({headers,json});
   };
   await page.route(/\/shipping-requests(?:[/?]|$)/,r=>shippingRoute(r));
   const freightRoute=async(r,overrideBody,overridePath)=>{
    const req=r.request(),p=overridePath||new URL(req.url()).pathname;if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});let json;
    if(p==='/freight/options')json=[{id:11,code:'BARO',name:'BARO',address:'Factory'},{id:12,code:'BUYER',name:'Buyer',address:'Warehouse'}];
    else if(p.endsWith('/options'))json={forwarder:{id:2,code:'DEXL',name:'DEX'},employees:[]};
    else if(p.endsWith('/operation-details')){job={...job,version:job.version+1,data:{...job.data,...req.postDataJSON().fields}};json=job;}
    else if(p.endsWith('/sr-1'))json=job;
    else if(req.method()==='POST'){const v=overrideBody||req.postDataJSON();assert.equal(v.customerId,11);assert.ok(v.data.workScope);job={...v,id:'sr-2',number:'SR-002',receiptStatus:'ACCEPTED',version:1,bills:[],status:'DRAFT'};json=job;}
    else if(p.endsWith('/sr-2'))json=job;
    else json={rows:job?[job]:[],total:job?1:0};
    await r.fulfill({headers,json});
   };
   await page.route('**/freight/**',r=>freightRoute(r));
   await page.route('**/approval-action-settings?*',r=>r.fulfill({headers,json:{grades:[],settings:{}}}));
   await page.route('**/change-approval-preview?*',r=>r.request().method()==='OPTIONS'?r.fulfill({headers,status:204}):r.fulfill({headers,json:{complete:true,drafter:{id:1,name:'Author'},stages:[{key:'admin',role:'ADMIN',employeeId:2,employeeName:'Reviewer',required:true,candidates:[{id:2,name:'Reviewer'}]}],policy:{autoApproved:false,resolvedStages:[{employeeId:2,role:'ADMIN'}]}}}));
   await page.route('**/change-approval-requests?*',async r=>{if(r.request().method()==='OPTIONS')return r.fulfill({headers,status:204});const body=r.request().postDataJSON(),proxy={request:()=>r.request(),fulfill:response=>r.fulfill((response.status||200)>=400?response:{...response,json:{id:'approval-'+body.clientKey,status:'APPROVED',result:response.json}})};return body.payload.entry==='CUSTOMER'?shippingRoute(proxy,body.payload.input,'/shipping-requests'):freightRoute(proxy,body.payload.input,'/freight/transport-jobs');});
   return page;
  };
  if(process.argv.includes('--batch-only')){
   const customer=await makePage(false),batch='out_00000000-0000-4000-8000-000000000000';
   await customer.route('**/orders/shipment-batches*',r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'},json:[{batch,day:'2026-12-31',orders:[{number:'ORD-12',qty:3},{number:'ORD-13',qty:4}]}]}));
   await customer.goto('http://127.0.0.1:'+port+'/shipping-requests-acceptance.html?entry='+encodeURIComponent('/shipping?shipmentBatch='+batch));
   await customer.locator('[role=dialog] input').first().waitFor();
   assert.ok(await customer.locator('[role=dialog] input,[role=dialog] textarea').evaluateAll(elements=>elements.some(el=>el.value==='Garments - 7 PCS / ORD-12 (3 PCS), ORD-13 (4 PCS)')));
   assert.equal(submits,0);
   await customer.close();continue;
  }
  if(process.argv.includes('--audience-only')){
   job={id:'sr-1',number:'SR-001',receiptStatus:'ACCEPTED',version:3,requestCreatedByOrgId:2,mode:'ROAD',requestSnapshot:{mode:'ROAD',status:'DRAFT',data:{cargo:'Saved Cargo',shipper:'Saved Person',consignee:'Buyer',quantity:'1',unit:'PKG',weightKg:'2',cbm:'1'}},sharedSnapshot:{data:{cargo:'Internal Progress'}}};
   const customer=await makePage(false);let operationalCalls=0;
   customer.on('request',req=>{if(new URL(req.url()).pathname.startsWith('/freight/'))operationalCalls++;});
   await customer.goto(`http://127.0.0.1:${port}/shipping-requests-acceptance.html`);
   const row=customer.locator('[data-shipping-row="sr-1"]'),op=shippingOperationText[lang];await row.waitFor();
   await row.click();await row.press('Space');assert.equal(await customer.getByTestId('customer-shipping-request-dialog').count(),0);
   const eye=row.getByRole('button',{name:op.viewSr+' \u00b7 SR-001',exact:true});await eye.waitFor();assert.equal(await row.locator('[data-testid="DescriptionOutlinedIcon"]').count(),0);
   const actionIcons=await row.locator('[data-table-actions] svg').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-testid')));
   assert.deepEqual(actionIcons,['VisibilityOutlinedIcon','DeleteOutlineIcon']);
   assert.equal(await eye.evaluate(node=>node.classList.contains('MuiIconButton-colorPrimary')),true);
   assert.equal(await customer.getByRole('columnheader').count(),10);assert.equal(await row.locator('[data-shipping-financial]').count(),0);
   const searchInput=customer.getByRole('textbox',{name:textName(ownerText.search)});await searchInput.fill('no-match');await row.waitFor({state:'hidden'});await searchInput.fill('SR-001');await row.waitFor();await searchInput.fill('');
   await row.press('Enter');let sr=customer.getByTestId('customer-shipping-request-dialog');await sr.waitFor();
   assert.equal(await sr.getByRole('textbox',{name:freightJobEditorText[lang].cargo,exact:true}).inputValue(),'Saved Cargo');
   assert.equal(await sr.getByText('Internal Progress',{exact:true}).count(),0);assert.equal(await sr.getByRole('button',{name:op.editSr,exact:true}).count(),0);
   await sr.getByRole('button',{name:t.close,exact:true}).click();await sr.waitFor({state:'hidden'});
   if(width<600)await eye.tap();else await eye.click();await sr.waitFor();await customer.keyboard.press('Escape');await sr.waitFor({state:'hidden'});
   await row.dblclick();await sr.waitFor();await sr.getByRole('button',{name:t.close,exact:true}).click();await sr.waitFor({state:'hidden'});
   await customer.getByRole('button',{name:textName(t.new)}).click();await customer.getByTestId('shipping-editor').waitFor();await customer.keyboard.press('Escape');await customer.getByTestId('shipping-editor').waitFor({state:'hidden'});
   await customer.goto(`http://127.0.0.1:${port}/shipping-requests-acceptance.html?theme=compact&entry=${encodeURIComponent('/shipping/sr-1')}`);await customer.getByTestId('customer-shipping-request-dialog').waitFor();assert.equal(await customer.getByTestId('shipping-detail-form').count(),0);assert.equal(operationalCalls,0);assert.deepEqual(errors,[]);await customer.close();
   job={...job,data:job.requestSnapshot.data,customerId:11,bills:[]};const owner=await makePage(true);await owner.goto(`http://127.0.0.1:${port}/shipping-requests-acceptance.html`);
   const ownerRow=owner.locator('[data-shipping-row="sr-1"]');await ownerRow.waitFor();
   const ownerIcons=await ownerRow.locator('[data-table-actions] svg').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-testid')));
   assert.deepEqual(ownerIcons,['VisibilityOutlinedIcon','DescriptionOutlinedIcon','DeleteOutlineIcon']);
   assert.deepEqual(ownerIcons.filter(icon=>icon!=='DescriptionOutlinedIcon'),actionIcons);
   assert.equal(await owner.getByRole('columnheader').count(),14);
   await owner.getByRole('button',{name:textName(ownerText.new)}).click();await owner.getByTestId('shipping-editor').waitFor();assert.deepEqual(errors,[]);await owner.close();console.log('PASS shared shipping list, actions, direct link, compact theme and creation',lang,width);continue;
  }
  if(process.argv.includes('--pickup-read-only')){
   const packing={id:'packing',after:'ORIGIN_DOOR',kind:'PACKING_CENTER',place:'Incheon Export Packing Center',arrangedBy:'CUSTOMER',pickup:'CUSTOMER_DELIVERS'};
   const cfs={id:'cfs',after:'ORIGIN_DOOR',kind:'CFS',place:'Incheon CFS'};
   const workScope={start:'ORIGIN_DOOR',end:'DESTINATION_DOOR',stops:[packing,cfs]};
   job={id:'sr-1',number:'SR-001',receiptStatus:'ACCEPTED',version:3,requestSnapshot:{mode:'SEA',status:'DRAFT',data:{shipmentType:'FCL',incoterms:'FOB',incotermsPlace:'Incheon',origin:'',destination:'Hanoi Factory',workScope}},sharedSnapshot:null};
   const customer=await makePage(false);
   await customer.goto(`http://127.0.0.1:${port}/shipping-requests-acceptance.html`);
   const openRequest=()=>customer.locator('[data-shipping-row="sr-1"]').dblclick();
   const actual=customer.locator('[data-actual-pickup]');
   await openRequest();assert.ok((await actual.innerText()).includes(packing.place));
   const carriage=customer.locator('[data-main-carriage=SEA]');
   assert.equal(await carriage.locator('[data-freight-payer=BUYER]').count(),1);
   assert.equal(await carriage.locator('[data-settlement-scope=INCLUDED]').count(),1);
   assert.equal(await carriage.locator('[data-confirmed-settlement]').count(),0);
   const requestCard=customer.locator('[data-stop-id="packing"]');
   assert.ok((await requestCard.innerText()).includes(packing.place));
   job.confirmedRoute={routeStops:[{...cfs,after:'DESTINATION_TERMINAL',arrangedBy:'FORWARDER',pickup:'CUSTOMER_DELIVERS'}],routeStopsMode:'SEA',routeStopsService:'GENERAL'};
   await customer.reload();await openRequest();
   assert.ok((await actual.innerText()).includes(cfs.place));
   assert.ok((await requestCard.innerText()).includes(packing.place));
   assert.equal(await carriage.locator('[data-settlement-scope=INCLUDED]').count(),1);
   assert.equal(await carriage.locator('[data-confirmed-settlement=EXCLUDED]').count(),1);
   assert.equal(await carriage.locator('[data-internal-settlement]').count(),0);
   assert.equal(await customer.locator('[data-stage-partner]').count(),0);
   assert.equal(submits,0);assert.deepEqual(errors,[]);
   console.log('PASS customer reads original request and updated pickup',lang,width);await customer.close();continue;
  }
  const customer=await makePage(false);try{await customer.goto(`http://127.0.0.1:${port}/shipping-requests-acceptance.html`);}catch(error){console.error("PENDING_REQUESTS",[...customer.pending]);throw error;}
  const emptyNotice=customer.locator('[data-table-status=empty]').getByRole('status');await emptyNotice.waitFor();assert.ok((await emptyNotice.locator('xpath=ancestor::td').boundingBox()).height>=80);assert.equal(await customer.getByRole('columnheader').count(),10);assert.equal(await emptyNotice.locator('xpath=ancestor::td').getAttribute('colspan'),'10');
  await customer.getByRole('button',{name:textName(t.new)}).click();const dialog=customer.getByRole('dialog');
  const e=freightJobEditorText[lang],x=shippingEditorText[lang];
  if(process.argv.includes('--cargo-layout-only')){
   await dialog.getByRole('button',{name:textName(x.seaFcl)}).click();
   const booking=dialog.locator('[data-sr-fcl-booking]'),modeSection=dialog.locator('[data-sr-transport-mode]');
   assert.equal(await modeSection.locator('[data-sr-fcl-booking]').count(),1,'FCL booking belongs directly below the mode selector');
   const toggle=await modeSection.locator('[role=group]').first().boundingBox(),bounds=await booking.boundingBox();assert.ok(bounds.y>=toggle.y+toggle.height);
   assert.equal(await dialog.getByRole('checkbox',{name:textName(x.oog)}).count(),0);
   assert.equal(await dialog.getByRole('checkbox',{name:'DG',exact:true}).count(),0);assert.equal(await dialog.getByRole('combobox',{name:textName(x.dgClass)}).count(),0);assert.equal(await dialog.getByRole('textbox',{name:textName(x.unNumber)}).count(),0);
   await booking.getByRole('textbox',{name:textName(x.count)}).fill('3');
   const memo=dialog.getByRole('textbox',{name:textName(t.remark)});assert.ok(await memo.evaluate(node=>node.clientHeight>=parseFloat(getComputedStyle(node).lineHeight)*5),'memo initially provides at least five lines');await memo.fill('Keep This Memo');
   for(const label of [x.seaLcl,x.air,x.road,e.EXPRESS]){await dialog.getByRole('button',{name:textName(label)}).click();assert.equal(await booking.count(),0);assert.equal(await memo.inputValue(),'Keep This Memo');}
   await dialog.getByRole('button',{name:textName(x.seaFcl)}).click();assert.equal(await booking.getByRole('textbox',{name:textName(x.count)}).inputValue(),'3');
   assert.equal(await customer.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);assert.equal(posted.length,0);assert.deepEqual(errors,[]);await customer.close();console.log('PASS FCL-only booking below mode, hidden DG inputs, five-line memo and retained drafts',lang,width);continue;
  }
  const partner=dialog.getByRole('textbox',{name:textName(e.forwarderCompany)});await partner.fill('DEXL');await partner.press('Enter');assert.equal(await partner.inputValue(),'DEX');
  assert.equal(await dialog.getByRole('textbox',{name:textName(t.customer)}).inputValue(),'BARO');assert.equal(await dialog.getByRole('textbox',{name:textName(t.customer)}).getAttribute('readonly'),'');
  const cnee=customer.getByTestId('freight-party-consignee').getByRole('textbox');await cnee.focus();await cnee.press('F2');const companyLookup=customer.getByTestId('shipping-party-book');await companyLookup.getByRole('textbox',{name:textName(x.partyName)}).fill('Buyer');await companyLookup.getByRole('textbox',{name:textName(x.savedAddress)}).fill('Buyer Delivery Address');await companyLookup.getByRole('textbox',{name:textName(x.addressContact)}).fill('Buyer Contact');await companyLookup.getByRole('textbox',{name:textName(x.addressPhone)}).fill('82222');await companyLookup.getByRole('button',{name:textName(x.loadPreset)}).click();assert.equal(await cnee.inputValue(),'BUYER');
  await dialog.getByRole('button',{name:textName(x.road)}).click();
  for(const [node,kind,code,place]of [['ORIGIN_DOOR','SEA','VNHPH','HAIPHONG (VNHPH)'],['DESTINATION_DOOR','AIR','ICN','Incheon International Airport (ICN)']]){
   await customer.locator('[data-route-node="'+node+'"]').click();const addressBook=customer.getByTestId('route-address-dialog');const before=await addressBook.getByRole('textbox',{name:textName(x.savedAddress)}).inputValue();
   await addressBook.getByRole('button',{name:kind==='SEA'?x.searchSeaPort:x.searchAirport,exact:true}).click();let terminalSearch=customer.locator('[data-lookup-dialog="true"]');await terminalSearch.getByRole('textbox').fill('cancel');await customer.keyboard.press('Escape');await terminalSearch.waitFor({state:'hidden'});assert.equal(await addressBook.getByRole('textbox',{name:textName(x.savedAddress)}).inputValue(),before);
   await addressBook.getByRole('button',{name:kind==='SEA'?x.searchSeaPort:x.searchAirport,exact:true}).click();terminalSearch=customer.locator('[data-lookup-dialog="true"]');await terminalSearch.getByRole('textbox').fill(code);await terminalSearch.getByRole('row').filter({hasText:code}).getByRole('button').click();await terminalSearch.getByRole('button',{name:textName(x.applyLocation)}).click();await terminalSearch.waitFor({state:'hidden'});assert.equal(await addressBook.getByRole('textbox',{name:textName(x.savedAddress)}).inputValue(),place);assert.equal(await addressBook.getByRole('textbox',{name:textName(x.addressTitle)}).inputValue(),place);assert.equal(await addressBook.getByRole('textbox',{name:textName(x.addressContact)}).inputValue(),'');assert.equal(await addressBook.getByRole('textbox',{name:textName(x.addressPhone)}).inputValue(),'');assert.equal(await customer.locator('[data-route-node="'+node+'"]').getAttribute('data-complete'),'false');await addressBook.getByRole('button',{name:textName(x.applyLocation)}).click();assert.equal(await customer.locator('[data-route-node="'+node+'"]').getAttribute('data-complete'),'true');
   await customer.locator('[data-route-node="'+node+'"]').click();assert.equal(await customer.getByTestId('route-address-dialog').getByRole('textbox',{name:textName(x.savedAddress)}).inputValue(),place);await customer.keyboard.press('Escape');
  }
  await dialog.getByRole('button',{name:textName(x.seaFcl)}).click();
  for(const [node,address,contact,phone]of [['ORIGIN_DOOR','Brand Pickup Address','Brand Contact','111'],['DESTINATION_DOOR','Buyer Delivery Address','Buyer Contact','82222']]){
   await customer.locator(`[data-route-node="${node}"]`).click();const defaults=customer.getByTestId('route-address-dialog');
   assert.equal(await defaults.getByText(x.confirmPartyLocation,{exact:true}).count(),0);
   for(const label of [x.savedAddress,x.addressContact,x.addressPhone])assert.equal(await defaults.getByRole('textbox',{name:textName(label)}).inputValue(),'','document parties do not prefill a physical facility');
   await defaults.locator('[data-address-list]').getByRole('button',{name:node==='ORIGIN_DOOR'?/BARO/:/BUYER/}).click();
   assert.equal(await defaults.getByRole('textbox',{name:textName(x.savedAddress)}).inputValue(),address);
   assert.equal(await defaults.getByRole('textbox',{name:textName(x.addressContact)}).inputValue(),contact);assert.equal(await defaults.getByRole('textbox',{name:textName(x.addressPhone)}).inputValue(),phone);
   assert.equal(await defaults.getByRole('button',{name:textName(x.updateAddress)}).count(),0);
   await defaults.getByRole('textbox',{name:textName(x.savedAddress)}).fill('Temporary route address');await customer.keyboard.press('Escape');
   await customer.locator(`[data-route-node="${node}"]`).click();assert.equal(await customer.getByTestId('route-address-dialog').getByRole('textbox',{name:textName(x.savedAddress)}).inputValue(),'','preview and cancelled edits never apply the facility');
   await customer.keyboard.press('Escape');assert.equal(await customer.locator(`[data-route-node="${node}"]`).getAttribute('data-complete'),'false');
  }
  await dialog.getByRole('combobox',{name:'Incoterms',exact:true}).click();await customer.getByRole('option',{name:'EXW',exact:true}).click();await dialog.getByRole('textbox',{name:textName(e.cargo)}).fill('Garments');
  await enterRouteAddress(customer,'ORIGIN_DOOR','Hai Phong factory',x);await enterRouteAddress(customer,'DESTINATION_DOOR','Busan warehouse',x);
  // Unknown intermediate ports are valid for a door-to-door FCL request.
  assert.equal(submits,0);
  if(process.argv.includes('--optional-terminals-only')){
   const row=customer.locator('[data-container-row]');await selectContainer(customer,row,x,'20','DC');await row.getByRole('textbox',{name:textName(x.count)}).fill('1');
   await dialog.getByRole('button',{name:textName(t.save)}).click();await submitApproval(customer,lang);await customer.getByTestId('shipping-editor').waitFor({state:'hidden'});
   assert.equal(submits,1);assert.ok(!posted[0].data.originPortCode);assert.ok(!posted[0].data.destinationPortCode);assert.equal(posted[0].data.workScope.start,'ORIGIN_DOOR');assert.equal(posted[0].data.workScope.end,'DESTINATION_DOOR');
   assert.deepEqual(errors,[]);await customer.close();console.log('PASS FCL with unknown intermediate ports',lang,width);continue;
  }
  await enterRoutePort(customer,'ORIGIN_TERMINAL','VNHPH',lang,x,{terminal:'Lach Huyen'});await customer.locator('[data-route-node="ORIGIN_TERMINAL"]').click();const selectedPort=customer.locator('[data-lookup-dialog="true"]');assert.equal(await selectedPort.getByRole('combobox',{name:textName(x.terminalName)}).inputValue(),'Lach Huyen');await customer.keyboard.press('Escape');await enterRoutePort(customer,'DESTINATION_TERMINAL','KRPUS',lang,x);
  if(process.argv.includes('--address-book-only')){
   await customer.locator('[data-route-node="ORIGIN_DOOR"]').click();const book=customer.getByTestId('route-address-dialog');assert.equal(await book.locator('[data-address-list]').getByRole('button',{name:textName(x.addAddress)}).count(),0);await book.getByRole('heading',{name:textName(x.addressHeading)}).waitFor();
   const initialAddress=await book.getByRole('textbox',{name:textName(x.savedAddress)}).inputValue();await book.getByRole('button',{name:textName(x.addToAddressBook)}).click();await book.getByRole('button',{name:textName(x.saveAddress)}).waitFor();assert.equal(presets.length,1);assert.equal(await book.getByRole('button',{name:textName(x.saveAddress)}).isDisabled(),true);
   await book.getByRole('textbox',{name:textName(x.addressContact)}).fill('Changed Contact');assert.equal(await book.getByRole('button',{name:textName(x.saveAddress)}).isDisabled(),false);await book.getByRole('button',{name:textName(x.saveAddress)}).click();await customer.waitForFunction(()=>!document.querySelector('[data-address-detail] input:disabled'));assert.equal(presets[0].data.contactName,'Changed Contact');assert.equal(await book.getByRole('button',{name:textName(x.saveAddress)}).isDisabled(),true);
   await book.getByRole('button',{name:textName(x.deleteAddress)}).click();await book.getByRole('button',{name:textName(x.addToAddressBook)}).waitFor();assert.equal(presets.length,0);assert.equal(await book.getByRole('textbox',{name:textName(x.savedAddress)}).inputValue(),initialAddress);await book.getByRole('button',{name:textName(x.applyLocation)}).click();await book.waitFor({state:'hidden'});assert.deepEqual(errors,[]);console.log('PASS address add/change/delete/confirm',lang,width);await customer.close();continue;
  }
  if(process.argv.includes('--terminal-save-only')){
   const container=dialog.locator('[data-container-row]').first();await selectContainer(customer,container,x,'20','DC');await container.getByRole('textbox',{name:textName(x.count)}).fill('1');
   await dialog.getByRole('button',{name:textName(t.save)}).click();await submitApproval(customer,lang);await customer.getByTestId('shipping-editor').waitFor({state:'hidden'});assert.equal(submits,1);assert.equal(posted[0].data.originPortCode,'VNHPH');assert.equal(posted[0].data.destinationPortCode,'KRPUS');assert.deepEqual(errors,[]);console.log('PASS terminal and save validation',lang,width);await customer.close();continue;
  }
  await customer.locator('[data-route-node="ORIGIN_DOOR"]').click();let addressDialog=customer.getByTestId('route-address-dialog');
  assert.equal(await customer.getByRole('dialog').count(),1,'one visible address workspace above the SR editor');
  const listBounds=await addressDialog.locator('[data-address-list]').boundingBox(),detailBounds=await addressDialog.locator('[data-address-detail]').boundingBox();
  if(width>=600)assert.ok(listBounds.x+listBounds.width<detailBounds.x);else assert.ok(listBounds.y+listBounds.height<detailBounds.y);
  await addressDialog.getByRole('textbox',{name:textName(x.addressTitle)}).fill('MAIN FACTORY');await addressDialog.getByRole('textbox',{name:textName(x.addressContact)}).fill('Kim');await addressDialog.getByRole('textbox',{name:textName(x.addressPhone)}).fill('+84 123');
  await addressDialog.getByRole('button',{name:textName(x.addToAddressBook)}).click();await addressDialog.getByRole('button',{name:textName(x.retry)}).waitFor();assert.equal(await addressDialog.getByRole('textbox',{name:textName(x.addressContact)}).isDisabled(),true);await addressDialog.getByRole('button',{name:textName(x.retry)}).click();
  await addressDialog.locator('[data-address-list]').getByRole('row').filter({hasText:'MAIN FACTORY'}).waitFor();await addressDialog.getByRole('textbox',{name:textName(x.addressContact)}).fill('Lee');await addressDialog.getByRole('button',{name:textName(x.saveAddress)}).click();
  await customer.waitForFunction(()=>window.notices.length>=2);assert.equal(presets.length,1);assert.equal(presets[0].data.contactName,'Lee');
  await addressDialog.getByRole('textbox',{name:textName(x.addressSearch)}).fill('Lee');await addressDialog.locator('[data-address-list]').getByRole('row').filter({hasText:'MAIN FACTORY'}).waitFor();await addressDialog.getByRole('textbox',{name:textName(x.addressSearch)}).fill('');
  await addressDialog.getByRole('textbox',{name:textName(x.savedAddress)}).fill('Discard this unsaved address');
  await addressDialog.locator('[data-address-list]').getByRole('row').filter({hasText:'MAIN FACTORY'}).click();assert.equal(await addressDialog.getByRole('textbox',{name:textName(x.addressContact)}).inputValue(),'Lee');assert.equal(await addressDialog.locator('[data-address-list]').getByRole('row').filter({hasText:'MAIN FACTORY'}).getAttribute('data-record-ready'),'true');
  await addressDialog.getByRole('button',{name:textName(x.applyLocation)}).click();await addressDialog.waitFor({state:'hidden'});
  await customer.locator('[data-route-node="ORIGIN_DOOR"]').click();addressDialog=customer.getByTestId('route-address-dialog');await addressDialog.locator('[data-address-list]').getByRole('row').filter({hasText:'MAIN FACTORY'}).click();const deleted=customer.waitForResponse(response=>response.url().includes('/shipping-requests/presets/')&&response.request().method()==='DELETE');await addressDialog.getByRole('button',{name:textName(x.deleteAddress)}).click();await deleted;const retained=addressDialog.locator('[data-record-row]').filter({hasText:'MAIN FACTORY'});if(await retained.count())assert.equal(await retained.getAttribute('data-record-key'),'current-location','address-book deletion retains the current document location snapshot');
  assert.equal(await addressDialog.getByRole('textbox',{name:textName(x.addressContact)}).inputValue(),'Lee');await addressDialog.getByRole('button',{name:textName(x.applyLocation)}).click();assert.equal(presets.length,0);
  await customer.getByRole('button',{name:textName(x.seaLcl)}).click();assert.equal(await dialog.getByRole('button',{name:'LCL',exact:true}).count(),0);assert.equal(await dialog.locator('button[data-route-node][data-complete="true"]').count(),4);assert.equal(await dialog.getByRole('textbox',{name:textName(e.cargo)}).inputValue(),'Garments');
  await dialog.getByRole('textbox',{name:textName(e.quantity)}).fill('2');await dialog.getByRole('textbox',{name:textName(e.weightKg)}).fill('30');await dialog.getByRole('textbox',{name:textName(shippingEditorText[lang].cbm)}).fill('0.36');assert.equal(await dialog.getByRole('textbox',{name:textName(shippingEditorText[lang].cbm)}).inputValue(),'0.36');
  const save=dialog.getByRole('button',{name:textName(t.save)});await save.evaluate(b=>{b.click();b.click();});await submitApproval(customer,lang);await customer.waitForFunction(message=>window.notices.some(n=>n.message===message),t.mapping);assert.equal(submits,1);await customer.getByRole('dialog').last().getByRole('button',{name:changeApprovalText[lang].cancel,exact:true}).click();assert.equal(await dialog.getByRole('textbox',{name:textName(e.cargo)}).inputValue(),'Garments');
  await save.click();await submitApproval(customer,lang);await customer.waitForFunction(message=>window.notices.some(n=>n.message===message),changeApprovalText[lang].uncertain);assert.equal(await customer.getByTestId('shipping-editor').getByRole('textbox',{name:textName(e.cargo),includeHidden:true}).isDisabled(),true);await customer.getByRole('dialog').last().getByRole('button',{name:changeApprovalText[lang].retry,exact:true}).click();await customer.getByTestId('shipping-editor').waitFor({state:'hidden'});await customer.getByText(/SR-001/).first().waitFor();assert.equal(submits,3);assert.deepEqual(posted[1],posted[2]);assert.equal(posted[2].data.originPortCode,'VNHPH');assert.equal(posted[2].data.destinationPortCode,'KRPUS');assert.deepEqual(posted[2].data.routeLocationDetails.ORIGIN_DOOR,{label:'MAIN FACTORY',contactName:'Lee',phone:'123'});
  const owner=await makePage(true);await owner.goto(`http://127.0.0.1:${port}/shipping-requests-acceptance.html`);await owner.locator('[data-shipping-row="sr-1"]').dblclick();

  const accept=owner.getByRole('button',{name:textName(shippingBillText[lang].receiveTransport)});await accept.waitFor();await accept.evaluate(b=>{b.click();b.click();});await owner.locator('[data-shipping-work-documents]').waitFor();assert.equal(accepts,1);assert.equal(job.id,'sr-1');
  await owner.getByRole('textbox',{name:textName(e.cargo)}).fill('Updated Garments');await owner.getByRole('button',{name:textName(shippingOperationText[lang].save)}).click();await owner.waitForFunction(()=>window.notices.length>=1);
  await customer.evaluate(()=>window.dispatchEvent(new CustomEvent('baro:workspace-data-changed',{detail:{orgId:1,topics:['shipping'],source:'test-share'}})));assert.equal(await customer.getByTestId('customer-shipping-request-dialog').getByRole('textbox',{name:textName(e.cargo)}).inputValue(),'Garments');assert.equal(job.data.cargo,'Updated Garments');assert.equal(job.requestSnapshot.data.cargo,'Garments');assert.equal(job.sharedSnapshot,null);assert.equal(await customer.getByRole('button',{name:textName(t.edit)}).count(),0);
  await owner.evaluate(()=>window.testNavigate('/shipping'));await owner.getByRole('button',{name:textName(ownerText.new)}).click();
  const c=owner.getByRole('textbox',{name:textName(ownerText.customer)});await c.fill('BARO');await c.press('Enter');const consignee=owner.getByTestId('freight-party-consignee').getByRole('textbox');await consignee.focus();await consignee.press('F2');const excluded=owner.getByTestId('shipping-party-book');await excluded.getByRole('textbox',{name:textName(x.partyName)}).fill('Buyer');await excluded.getByRole('button',{name:textName(x.loadPreset)}).click();const range=owner.getByTestId('freight-route-scope').getByRole('slider');await range.first().press('Home');await range.last().press('End');await range.first().press('ArrowRight');await range.last().press('ArrowLeft');
  await enterRoutePort(owner,'ORIGIN_TERMINAL','VNHPH',lang,x);await enterRoutePort(owner,'DESTINATION_TERMINAL','KRPUS',lang,x);await owner.getByRole('textbox',{name:textName(e.cargo)}).fill('Garments');
  await owner.getByRole('combobox',{name:'Incoterms',exact:true}).click();await owner.getByRole('option',{name:'EXW',exact:true}).click();
  const container=owner.locator('[data-container-row]');await selectContainer(owner,container,x,'20','DC');await container.getByRole('textbox',{name:textName(x.count)}).fill('1');
  await owner.getByRole('button',{name:textName(ownerText.save)}).click();await submitApproval(owner,lang);await owner.getByText(/SR-002/).first().waitFor();assert.equal(job.receiptStatus,'ACCEPTED');
  for(const page of [owner,customer])assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  assert.deepEqual(errors,[]);await customer.close();await owner.close();console.log('PASS unified shipping request',lang,width);
 }
}finally{await browser?.close();server.kill();unlinkSync(file);}
