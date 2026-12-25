import {shippingDocumentEntryText} from '../frontend/src/constants/shippingDocumentEntry.js';
import {billWorkflowText} from '../frontend/src/constants/billWorkflow.js';
import {shippingOperationText} from '../frontend/src/constants/shippingOperations.js';
import {shippingBillText} from '../frontend/src/constants/shippingBills.js';
﻿import {freightWorkflowText} from '../frontend/src/constants/freightWorkflow.js';
import {shippingLabel as textName,enterRouteAddress,enterRoutePort,selectContainer} from './helpers/shipping-route-browser.mjs';
import {shippingEditorText} from '../frontend/src/constants/shippingEditor.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {freightJobEditorText} from '../frontend/src/constants/freightJobEditor.js';
import {jobText} from '../frontend/src/constants/freightJobs.js';
import {shippingText} from '../frontend/src/constants/shippingRequests.js';
const file=path.resolve('frontend/freight-jobs-acceptance.html'),port=43422;
assert.ok(!existsSync(file));writeFileSync(file,`<html><head><meta charset="UTF-8"></head><body><div id="root"></div><script type="module">
import '/src/styles/form.css';import React from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter,Routes,Route,useNavigate,useLocation} from 'react-router-dom';import {ThemeProvider,CssBaseline} from '@mui/material';import {appThemes} from '/src/theme';const theme=appThemes["${process.argv.includes('--compact')?'compact':'standard'}"];import Page from '/src/pages/App/FreightJobs.jsx';
function Harness(){window.testNavigate=useNavigate();window.testSearch=useLocation().search;return React.createElement(Routes,null,React.createElement(Route,{path:'/shipping',element:React.createElement(Page)}),React.createElement(Route,{path:'/shipping/:jobId',element:React.createElement(Page)}));}createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,{initialEntries:['/shipping']},React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(Harness))));</script></body></html>`);
const vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/freight-jobs-acceptance.html`)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'].filter(value=>!process.argv.some(arg=>arg.startsWith('--lang='))||process.argv.includes('--lang='+value))){
  console.log('Checking job and BL management',lang);
  const page=await browser.newPage({hasTouch:process.argv.includes('--compact'),viewport:{width:1440,height:1000}}),errors=[],t={...jobText[lang],...shippingText[lang]},e=freightJobEditorText[lang];page.setDefaultTimeout(15000);page.setDefaultNavigationTimeout(60000);page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});page.on('dialog',d=>d.accept());
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({activeOrgId:7,activeOrgType:"SERVICE"});'}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const a={navigateToPath:path=>window.testNavigate(path),openTab:()=>{},closeTab:()=>{},markTabChanged:()=>{},clearTabChanged:()=>{},showNotification:()=>{},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{}};export const useAppActions=()=>a;'}));
   await page.route('**/src/utils/textAcronymLoader*',r=>r.fulfill({contentType:'application/javascript',body:'export const loadTextAcronyms=async()=>[];'}));
  let job=null,bills=[],customerAddress='Hanoi',optionReads=0;
  const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  await page.route('**/approval-action-settings?*',r=>r.fulfill({headers:cors,json:{grades:[],settings:{}}}));
  await page.route('**/change-approval-preview?*',r=>r.fulfill({headers:cors,json:{complete:true,policy:{noApprovalRequired:true},drafter:{id:1,name:'Author'},stages:[]}}));
  await page.route('**/change-approval-requests?*',r=>{
   if(r.request().method()==='OPTIONS')return r.fulfill({headers:cors});
   const body=r.request().postDataJSON(),v=body.payload.input;
   assert.equal(body.menu,'SHIPPING');assert.equal(body.operation,'CREATE');assert.equal(body.payload.entry,'FORWARDER');
   assert.equal(v.customerId,11);assert.equal(v.masterId,undefined);assert.equal(v.houseNumber,undefined);
   job={...v,receiptStatus:'PENDING',requestCreatedByOrgId:7,bills:[],id:'job1',number:'SHP-001',version:1,data:{...v.data,customer:{name:'BARO'}}};
   return r.fulfill({headers:cors,json:{status:'APPROVED',result:job}});
  });
  await page.route('**/freight/**',async route=>{
   const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'},req=route.request();if(req.method()==='OPTIONS')return route.fulfill({headers});
   const p=new URL(req.url()).pathname.split('/freight/')[1];let json;
   if(p==='options'){optionReads++;json=[{id:11,code:'BARO',name:'BARO',nameKo:'BARO',address:customerAddress,contactName:'Customer Contact',phone:'+84 111',email:'customer@example.test'},{id:12,code:'BUYER',name:'Buyer',nameKo:'Buyer',address:'Buyer office'}];}
   else if(p==='transport-jobs/options')json={forwarder:{id:7,code:'DEXL',name:'DEX LOGIS'},employees:[{id:9,employeeNo:'DEXL0004',name:'DEX operator'}]};
   else if(p==='transport-jobs')json={rows:job?[job]:[],total:job?1:0};
   else if(p==='transport-jobs/job1/document-setup'){job={...job,version:job.version+1,data:{...job.data,documentSetup:req.postDataJSON()}};json=job;}
   else if(p==='transport-jobs/job1'&&req.method()==='GET')json={...job,bills};
   else if(p==='transport-jobs/job1'&&req.method()==='PUT'){job={...job,...req.postDataJSON(),version:job.version+1};json=job;}
   else if(p==='transport-jobs/job1/bills'&&req.method()==='POST'){json={...req.postDataJSON(),version:1};if(json.kind==='HOUSE')json.number='H-'+String(bills.filter(row=>row.kind==='HOUSE').length+1).padStart(3,'0');bills.push(json);await page.evaluate(numbers=>window.savedBills=numbers,bills.map(row=>row.number));}
   else if(p.startsWith('transport-jobs/job1/bills/')){const id=p.split('/').at(-1);if(req.method()==='DELETE'){bills=bills.filter(b=>b.id!==id);json={};}else{const v=req.postDataJSON();json={...v,version:v.version+1};bills=bills.map(b=>b.id===id?json:b);await page.evaluate(()=>window.houseLinked=true);}}
   else if(['transport-jobs/job1/bl-imports','transport-jobs/job1/document-reviews','transport-jobs/job1/documents'].includes(p))json={rows:[]};
   else {errors.push('Unexpected request '+p);return route.fulfill({headers,status:404,json:{}});}
   await route.fulfill({headers,json});
  });
  await page.route('**/shipping-requests/parties**',r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:[]}));
  await page.route('**/shipping-requests/job1*',r=>{if(r.request().method()==='OPTIONS')return r.fulfill({headers:cors,status:204});const input=r.request().postDataJSON();assert.equal(input.action,'ACCEPT');job={...job,receiptStatus:'ACCEPTED',version:job.version+1};return r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:job});});
  let addressEntries=[];
  await page.route('**/shipping-requests/presets**',r=>{const req=r.request(),headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});if(req.method()==='DELETE'){addressEntries=addressEntries.filter(row=>row.id!==new URL(req.url()).pathname.split('/').at(-1));return r.fulfill({headers,json:{}});}if(req.method()==='POST'){const input=req.postDataJSON();const index=addressEntries.findIndex(row=>row.id===input.id),row={...input,partyId:input.partyId??null,version:index<0?1:addressEntries[index].version+1};if(index<0)addressEntries.push(row);else addressEntries[index]=row;return r.fulfill({headers,json:row});}return r.fulfill({headers,json:addressEntries.filter(row=>row.kind===new URL(req.url()).searchParams.get('kind'))});});
  let portAttempts=0;await page.route('**/shipping-requests/ports*',r=>{if(new URL(r.request().url()).searchParams.get('q')==='Ha'&&++portAttempts===1)return r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},status:500,json:{error:'TEST_PORT_FAILURE'}});return r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{rows:[{code:'KRPUS',country:'KR',name:'Busan',asciiName:'Busan'},{code:'VNHPH',country:'VN',name:'Haiphong',asciiName:'Haiphong'}].filter(row=>{const q=new URL(r.request().url()).searchParams.get('q')||'';return [row.code,row.name,row.country].join(' ').toLowerCase().includes(q.toLowerCase());}),hasMore:false}});});
  await page.route('**/shipping-requests/job1/charges*',r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{rows:[],currencies:[]}}));
  await page.goto(`http://127.0.0.1:${port}/freight-jobs-acceptance.html`);
  if(process.argv.includes('--contact-refresh-only')){
   for(const width of [1440,390]){
    await page.setViewportSize({width,height:1000});await page.getByRole('button',{name:textName(t.new)}).waitFor();
    const before=optionReads;customerAddress='Updated Partner Address '+width;
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent('baro:workspace-data-changed',{detail:{orgId:7,topics:['customers','business-partners'],source:'business-partner'}})));
    for(let i=0;i<100&&optionReads===before;i++)await page.waitForTimeout(50);assert.ok(optionReads>before,'partner save refreshes shipping options');
    const refreshed=page.waitForResponse(r=>r.url().includes('/freight/options')&&r.status()===200);await page.getByRole('button',{name:textName(t.new)}).click();await refreshed;
    const customer=page.getByRole('textbox',{name:textName(t.customer)});await customer.fill('BARO');await customer.press('Enter');await page.getByTestId('freight-party-shipper').getByRole('textbox').focus();await page.getByTestId('freight-party-shipper').getByRole('textbox').press('F2');
    const details=page.getByRole('dialog').last(),address=details.getByRole('textbox',{name:textName(e.address)});assert.equal(await address.inputValue(),customerAddress);await address.fill('My Unsaved Shipping Address');
    customerAddress='Later Partner Address';const during=optionReads;await page.evaluate(()=>window.dispatchEvent(new CustomEvent('baro:workspace-data-changed',{detail:{orgId:7,topics:['customers'],source:'business-partner'}})));await page.waitForTimeout(200);assert.equal(optionReads,during);assert.equal(await address.inputValue(),'My Unsaved Shipping Address');
    await details.locator('[data-dialog-close]').click();await page.keyboard.press('Escape');await page.getByTestId('shipping-editor').waitFor({state:'hidden'});console.log('PASS partner contact refresh and draft preservation',lang,width);
   }
   assert.deepEqual(errors,[]);await page.close();continue;
  }
  await page.getByRole('button',{name:textName(t.new)}).click();let dialog=page.getByRole('dialog');await dialog.getByRole('button',{name:shippingEditorText[lang].seaFcl,exact:true}).and(page.locator(':focus')).waitFor();
  for(const width of [1920,1440,1100,900,600,390]){await page.setViewportSize({width,height:1000});await page.waitForTimeout(80);const modeLayout=await dialog.getByRole('group',{name:textName(t.mode)}).evaluate(root=>{const r=root.getBoundingClientRect();return {left:r.left,right:r.right,buttons:[...root.querySelectorAll('button')].map(button=>{const b=button.getBoundingClientRect();return {left:b.left,right:b.right,overflow:button.scrollWidth>button.clientWidth+1};})};});assert.equal(modeLayout.buttons.length,5);assert.ok(modeLayout.buttons.every(button=>button.left>=modeLayout.left-1&&button.right<=modeLayout.right+1&&!button.overflow),JSON.stringify({width,modeLayout}));const layout=await page.locator('[data-shipping-basics]').evaluate(root=>{const rect=el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom};};const children=[...root.children].map(rect),group=root.querySelector('.MuiToggleButtonGroup-root');return {root:rect(root),children,group:rect(group),buttons:[...group.querySelectorAll('button')].map(rect)};});if(width>=1100){const widths=layout.children.map(child=>child.right-child.left);assert.ok(Math.max(...widths)-Math.min(...widths)<2,JSON.stringify({width,widths}));}for(const child of layout.children)assert.ok(child.left>=layout.root.left-1&&child.right<=layout.root.right+1,JSON.stringify({width,layout}));for(const button of layout.buttons)assert.ok(button.left>=layout.group.left-1&&button.right<=layout.group.right+1,JSON.stringify({width,layout}));for(let i=1;i<layout.buttons.length;i++)assert.ok(layout.buttons[i-1].right<=layout.buttons[i].left+1,JSON.stringify({width,layout}));for(let i=0;i<layout.children.length;i++)for(let j=i+1;j<layout.children.length;j++){const a=layout.children[i],b=layout.children[j];assert.ok(a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1,JSON.stringify({width,layout}));}}await page.setViewportSize({width:1440,height:1000});if(process.argv.includes('--layout-only')){assert.deepEqual(errors,[]);console.log('PASS equal-width shipping basics',lang);await page.close();continue;}
  const routePanel=page.getByTestId('freight-route-scope'),slider=routePanel.locator('.MuiSlider-root');
  const start=slider.getByRole('slider').first(),end=slider.getByRole('slider').last();
  const freight=routePanel.locator('[data-main-carriage="SEA"]');
  const oceanLabel={ko:'해상 운송',en:'Ocean freight',vi:'Vận tải biển'}[lang];
  assert.ok(await freight.getByText(oceanLabel,{exact:true}).isVisible());
  assert.ok(await routePanel.locator('[data-main-carriage-card]').isVisible());
  const directions=routePanel.locator('[data-route-direction]');
  assert.equal(await directions.count(),4);
  const doorToDoor=async()=>{await start.press('Home');await end.press('End');};
  const portToPort=async()=>{await doorToDoor();await start.press('ArrowRight');await end.press('ArrowLeft');};
  await portToPort();
  assert.equal(await start.inputValue(),'1');assert.equal(await end.inputValue(),'3');
  assert.ok(await freight.locator('[data-freight-payer]').isVisible());
  assert.equal(await freight.locator('[data-settlement-scope]').count(),0);
  const mutedColors=await directions.evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).color));
  await doorToDoor();
  const fullColors=await directions.evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).color));
  assert.notEqual(fullColors[0],mutedColors[0]);assert.notEqual(fullColors.at(-1),mutedColors.at(-1));assert.deepEqual(fullColors.slice(1,-1),mutedColors.slice(1,-1));
  await slider.scrollIntoViewIfNeeded();
  const track=await slider.locator('.MuiSlider-rail').boundingBox(),thumb=await slider.locator('.MuiSlider-thumb').first().boundingBox();
  await page.mouse.move(thumb.x+thumb.width/2,thumb.y+thumb.height/2);await page.mouse.down();await page.mouse.move(track.x+track.width/4,track.y+track.height/2,{steps:8});await page.mouse.up();
  assert.equal(await start.inputValue(),'1');await doorToDoor();
  if(process.argv.includes('--main-carriage-only')){assert.deepEqual(errors,[]);await page.close();console.log('PASS sea leg and route handles',lang);continue;}
  const bookingInput=dialog.locator('[data-sr-fcl-booking] input').first();
  const firstMode=dialog.getByRole('button',{name:shippingEditorText[lang].seaFcl,exact:true}),nextMode=dialog.getByRole('button',{name:shippingEditorText[lang].seaLcl,exact:true});await firstMode.focus();await firstMode.press('ArrowRight');await nextMode.and(page.locator(':focus')).waitFor();assert.equal(await firstMode.getAttribute('aria-pressed'),'true');assert.equal(await nextMode.getAttribute('aria-pressed'),'false');await nextMode.press('Enter');await dialog.getByRole('textbox',{name:textName(t.customer)}).and(page.locator(':focus')).waitFor();assert.equal(await nextMode.getAttribute('aria-pressed'),'true');await firstMode.click();await bookingInput.and(page.locator(':focus')).waitFor();
  await firstMode.focus();await firstMode.press('End');const expressButton=dialog.getByRole('button',{name:textName(e.EXPRESS)});await expressButton.and(page.locator(':focus')).waitFor();await expressButton.press('Space');await expressButton.and(page.locator('[aria-pressed=true]')).waitFor();await dialog.getByRole('textbox',{name:textName(t.customer)}).and(page.locator(':focus')).waitFor();assert.equal(await expressButton.getAttribute('aria-pressed'),'true');await firstMode.click();await bookingInput.and(page.locator(':focus')).waitFor();
  const customer=page.getByRole('textbox',{name:textName(t.customer)});await customer.fill('BARO');await customer.press('Enter');
  const x=shippingEditorText[lang];assert.equal(await page.getByRole('dialog').count(),1);const fixedCustomer=page.getByTestId('freight-party-shipper');assert.equal(await fixedCustomer.getByRole('button').last().isDisabled(),false);await fixedCustomer.getByRole('textbox').focus();await fixedCustomer.getByRole('textbox').press('F2');let fixedDetails=page.getByRole('dialog').last();await fixedDetails.getByRole('textbox',{name:textName(e.address)}).waitFor();await fixedDetails.locator('[data-dialog-close]').click();
  assert.equal(await page.getByRole('textbox',{name:textName(e.forwarderCompany)}).inputValue(),'DEX LOGIS');
  assert.equal(await page.getByRole('textbox',{name:textName(e.forwarderAssignee)}).count(),0);
  for(const [mode,label] of [['AIR',x.air],['ROAD',x.road],['SEA',x.seaFcl]]){await page.getByRole('button',{name:label,exact:true}).click();await (mode==='SEA'?bookingInput:customer).and(page.locator(':focus')).waitFor();assert.equal(await page.locator('[data-container-row]').count(),mode==='SEA'?1:0);assert.equal(await page.locator('[data-sr-cargo-summary]').count(),1);}
  await page.getByRole('button',{name:textName(x.seaLcl)}).click();assert.equal(await page.getByRole('button',{name:'LCL',exact:true}).count(),0);assert.equal(await page.locator('[data-sr-cargo-summary]').count(),1);await page.getByRole('button',{name:textName(x.seaFcl)}).click();
  assert.equal(await page.getByRole('combobox',{name:textName(e.exportCustoms)}).count(),0);assert.equal(await page.getByRole('checkbox',{name:textName(e.pickupRequired)}).count(),0);
  await page.locator('[data-route-node="ORIGIN_DOOR"]').click();let defaults=page.getByTestId('route-address-dialog');
  for(const label of [x.savedAddress,x.addressTitle,x.addressContact]){
   assert.equal(await defaults.getByRole('textbox',{name:textName(label)}).inputValue(),'','party details are not pickup defaults');
  }
  await page.keyboard.press('Escape');assert.equal(await page.locator('[data-route-node="ORIGIN_DOOR"]').getAttribute('data-complete'),'false','defaults are not applied without confirmation');
  const cneeCard=page.getByTestId('freight-party-consignee');
  await cneeCard.getByRole('textbox').focus();await cneeCard.getByRole('textbox').press('F2');let book=page.getByTestId('shipping-party-book');
  await book.waitFor();
  await book.getByRole('textbox',{name:textName(x.country)}).fill('VN');await book.getByRole('textbox',{name:textName(x.country)}).press('Enter');await book.getByText('+84',{exact:true}).waitFor();await book.getByRole('textbox',{name:textName(x.partyName)}).fill('Third Party');await book.getByRole('textbox',{name:textName(x.savedAddress)}).fill('Third Party Warehouse');await book.getByRole('textbox',{name:textName(x.addressContact)}).fill('Recipient Contact');await book.getByRole('textbox',{name:textName(x.addressPhone)}).fill('+84 82222');
  await book.getByRole('button',{name:textName(x.savePreset)}).click();await book.getByRole('row').filter({hasText:'Third Party'}).waitFor();assert.equal(addressEntries[0].data.country,'VN');assert.equal(addressEntries[0].partyId,null);assert.equal(addressEntries[0].customerId,11);assert.equal(addressEntries[0].data.name,'THIRD PARTY');assert.equal(addressEntries[0].data.phone,'82222');
  assert.equal(await cneeCard.locator('input').inputValue(),'','saving source does not apply document');await book.getByRole('button',{name:textName(x.loadPreset)}).click();await book.waitFor({state:'hidden'});assert.equal(await cneeCard.getByRole('textbox').inputValue(),'THIRD PARTY');
  await page.locator('[data-route-node="DESTINATION_DOOR"]').click();defaults=page.getByTestId('route-address-dialog');assert.equal(await defaults.getByRole('textbox',{name:textName(x.savedAddress)}).inputValue(),'');await defaults.getByRole('button',{name:/^third party$/i}).first().click();await defaults.getByRole('button',{name:textName(x.applyLocation)}).click();
  for(const width of [1440,390]){await page.setViewportSize({width,height:1000});await cneeCard.getByRole('textbox').focus();await cneeCard.getByRole('textbox').press('F2');book=page.getByTestId('shipping-party-book');await book.getByRole('row').filter({hasText:'Third Party'}).click();assert.equal(await book.getByRole('textbox',{name:textName(x.partyName)}).inputValue(),'THIRD PARTY');await book.locator('[data-dialog-close]').click();await book.waitFor({state:'hidden'});}
  await cneeCard.getByRole('textbox').focus();await cneeCard.getByRole('textbox').press('F2');book=page.getByTestId('shipping-party-book');await book.getByRole('row').filter({hasText:'Third Party'}).click();await book.getByRole('textbox',{name:textName(x.addressContact)}).fill('Updated Contact');await book.getByRole('button',{name:textName(x.updatePreset)}).click();await page.waitForFunction(()=>!document.querySelector('[data-testid="shipping-party-book"] input:disabled'));assert.equal(addressEntries[0].version,2);await book.getByRole('button',{name:textName(x.deletePreset)}).click();await book.getByRole('button',{name:textName(x.deletePreset)}).waitFor({state:'hidden'});assert.equal(addressEntries.length,0);await book.locator('[data-dialog-close]').click();assert.equal(await cneeCard.getByRole('textbox').inputValue(),'THIRD PARTY','source deletion preserves document snapshot');
  await page.setViewportSize({width:1440,height:1000});await cneeCard.getByRole('textbox').focus();await cneeCard.getByRole('textbox').press('F2');book=page.getByTestId('shipping-party-book');await book.getByRole('textbox',{name:textName(x.partyName)}).fill('Buyer');await book.getByRole('textbox',{name:textName(x.savedAddress)}).fill('B/L Address');await book.getByRole('button',{name:textName(x.loadPreset)}).click();
  await page.locator('[data-route-node="DESTINATION_DOOR"]').click();defaults=page.getByTestId('route-address-dialog');assert.equal(await defaults.getByRole('textbox',{name:textName(x.savedAddress)}).inputValue(),'Third Party Warehouse','applied location snapshot is preserved');await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('checkbox',{name:textName(e.sameAsConsignee)}).count(),0);assert.equal(await page.getByTestId('freight-party-notify').getByRole('textbox').inputValue(),'BUYER');assert.equal(await page.getByTestId('freight-party-notify').getByRole('textbox').isDisabled(),false);

  if(process.argv.includes('--cargo-entry-only')){
   for(const width of [1440,390]){await page.setViewportSize({width,height:1000});assert.equal(await dialog.locator('input[type=date]').count(),0);const row=page.locator('[data-container-row]').first(),oog=page.getByRole('checkbox',{name:textName(x.oog)});await selectContainer(page,row,x,'20','DC');assert.equal(await oog.count(),0);await selectContainer(page,row,x,'20','OT');await selectContainer(page,row,x,'40','FR');assert.equal(await oog.count(),0);assert.equal(await row.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);}
   assert.deepEqual(errors,[]);await page.close();continue;
  }
  if(process.argv.includes('--party-selection-only')){assert.equal(await page.getByTestId('shipping-editor').getByRole('button',{name:textName(x.details)}).count(),0);assert.deepEqual(errors,[]);await page.close();console.log('PASS selected party details',lang,'PC/mobile direct manager, source CRUD, document preservation, fixed customer and NOTIFY');continue;}
  await enterRouteAddress(page,'ORIGIN_DOOR','Hanoi',x);await enterRouteAddress(page,'DESTINATION_DOOR','Busan warehouse',x);await page.getByRole('textbox',{name:textName(e.cargo)}).fill('Garments');
  const container=page.locator('[data-container-row]');await selectContainer(page,container,x,'40','HQ');await container.getByRole('textbox',{name:textName(x.count)}).fill('2');
  assert.equal(await page.getByRole('textbox',{name:textName(x.unNumber)}).count(),0);assert.equal(await page.getByRole('textbox',{name:textName(x.hsCode)}).count(),0);
  await page.getByRole('combobox',{name:/^Incoterms$/i}).click();await page.getByRole('option',{name:'FOB',exact:true}).click();
  assert.equal(await page.locator('[data-route-direction] path').first().getAttribute('fill'),'currentColor');
  await container.getByRole('button',{name:textName(x.add)}).click();let second=page.locator('[data-container-row]').nth(1);await selectContainer(page,second,x,'20','DC');await second.getByRole('textbox',{name:textName(x.count)}).fill('1');
  const handle=second.getByRole('button',{name:x.reorder+' 2',exact:true});assert.deepEqual(await second.getByRole('combobox').evaluateAll(nodes=>nodes.map(n=>n.value)),["20'",'DC']);await handle.focus();await page.keyboard.press('Space');await page.locator('[data-container-row][data-dragging="true"]').waitFor();await page.keyboard.press('ArrowUp');await page.waitForTimeout(250);await page.keyboard.press('Space');await page.locator('[data-container-row][data-dragging="true"]').waitFor({state:'hidden'});assert.deepEqual(await page.locator('[data-container-row]').first().getByRole('combobox').evaluateAll(nodes=>nodes.map(n=>n.value)),["20'",'DC']);const sourceHandle=page.locator('[data-container-row]').first().getByRole('button',{name:x.reorder+' 1',exact:true});await page.locator('[data-container-row]').nth(1).scrollIntoViewIfNeeded();await sourceHandle.evaluate(el=>el.scrollIntoView({block:'center'}));await page.waitForTimeout(250);const from=await sourceHandle.boundingBox();await page.mouse.move(from.x+from.width/2,from.y+from.height/2);await page.mouse.down();await page.mouse.move(from.x+from.width/2,from.y+from.height/2+8,{steps:3});await page.locator('[data-container-row][data-dragging="true"]').waitFor();await page.waitForTimeout(150);const targetAfterLift=await page.locator('[data-container-row]').nth(1).boundingBox();await page.mouse.move(from.x+from.width/2,targetAfterLift.y+targetAfterLift.height*.7,{steps:12});await page.waitForTimeout(250);await page.mouse.up();await page.locator('[data-container-row][data-dragging="true"]').waitFor({state:'hidden'});await page.waitForFunction(()=>document.querySelectorAll('[data-container-row]')[1]?.querySelector('[role=combobox]')?.value==="20'");assert.deepEqual(await page.locator('[data-container-row]').nth(1).getByRole('combobox').evaluateAll(nodes=>nodes.map(n=>n.value)),["20'",'DC']);await page.locator('[data-container-row]').nth(1).getByRole('button',{name:textName(x.remove)}).click();
  await portToPort();await enterRoutePort(page,'ORIGIN_TERMINAL','VNHPH',lang,x,{retry:true});await enterRoutePort(page,'DESTINATION_TERMINAL','KRPUS',lang,x);
  await selectContainer(page,page.locator('[data-container-row]').first(),x,'40','FR');assert.equal(await page.getByRole('checkbox',{name:textName(x.oog)}).count(),0);
  if(lang==='ko'&&process.env.BARO_SHIPPING_SCREENSHOT){await page.locator('.MuiPopover-root').waitFor({state:'hidden'});await page.getByRole('dialog').locator('.MuiDialogContent-root').first().evaluate(el=>el.scrollTop=0);await page.screenshot({path:process.env.BARO_SHIPPING_SCREENSHOT});}
  await page.getByRole('button',{name:textName(t.save)}).click();await page.getByRole('dialog').getByText(/SHP-001/).first().waitFor();assert.equal(bills.length,0);assert.equal(job.data.notifyParty.address,'B/L Address');assert.equal(job.data.originPortCode,'VNHPH');assert.equal(job.data.destinationPortCode,'KRPUS');assert.equal(job.data.hsCode,undefined);assert.equal(job.data.incoterms,'FOB');assert.ok(!job.data.outOfGauge&&!job.data.dangerousGoods);assert.equal(job.data.assigneeId,undefined);assert.equal(job.data.exportCustoms,undefined);assert.equal(job.data.containerCount,undefined);assert.deepEqual(job.data.containers,[{size:'40',type:'FR',count:'2'}]);

  const b=shippingBillText[lang],flow=billWorkflowText[lang],op=shippingOperationText[lang];await page.getByRole('button',{name:textName(b.receiveTransport)}).click();await page.locator('[data-shipping-work-documents]').waitFor();
  const activate=locator=>process.argv.includes('--compact')?locator.tap():locator.click();
  const add=async(kind,number)=>{
   await activate(page.getByRole('button',{name:textName(kind==='MASTER'?flow.addMaster:flow.addHouse)}).first());
   await activate(page.getByRole('dialog').getByRole('button',{name:textName(shippingDocumentEntryText[lang].manual)}));
   await page.waitForFunction(kind=>new URLSearchParams(window.testSearch).get('newBill')===kind,kind);
   const editor=page.locator('[data-bl-editor-session]:visible');
   await editor.locator('[data-shipping-bl-form]').waitFor();
   if(kind==='MASTER')await editor.locator('[name=billNumber]:not([readonly])').fill(number);
   else await editor.locator('[name=billNumber][readonly]').waitFor();
   await activate(page.locator('.app-page-header').getByRole('button',{name:textName(b.save)}));
   await page.waitForFunction(number=>window.savedBills?.includes(number)&&new URLSearchParams(window.testSearch).has('billId'),number);
   await page.waitForFunction(number=>[...document.querySelectorAll('input[name=billNumber]')].some(n=>n.getClientRects().length&&n.value===number),number);
  };
  await add('MASTER','M-001');await add('HOUSE','H-001');await add('MASTER','M-002');await add('HOUSE','H-002');
  assert.equal(bills.length,4);assert.equal(bills.filter(row=>row.kind==='MASTER').length,2);assert.equal(bills.filter(row=>row.kind==='HOUSE').length,2);
  const house=bills.find(row=>row.number==='H-002'),master=bills.find(row=>row.number==='M-002');const parent=page.getByRole('textbox',{name:textName(flow.master)});await parent.fill('M-002');await parent.press('Enter');await page.locator('.app-page-header').getByRole('button',{name:textName(b.save)}).click();await page.waitForFunction(()=>window.houseLinked);assert.equal(bills.find(row=>row.id===house.id).masterId,master.id);
  await page.getByRole('button',{name:textName(op.shipmentContents),exact:true}).first().click();await page.setViewportSize({width:390,height:900});await page.locator('[data-shipping-work-documents]').waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);await page.close();
 }
 console.log(process.argv.includes('--main-carriage-only')?'PASS: main carriage in the freight jobs editor.':process.argv.includes('--cargo-entry-only')?'PASS: CNEE focus, optional schedule, size/type and simplified cargo fields; requested languages PC/mobile.':process.argv.includes('--contact-refresh-only')?'PASS: partner contact refresh and draft preservation; requested languages PC/mobile.':process.argv.includes('--party-selection-only')?'PASS: selected party details for requested languages; PC/mobile.':'PASS: minimal request creation, receipt, independent Master/House BLs, House reassignment, SR input preservation; requested languages.');
}finally{await browser?.close();vite.kill();unlinkSync(file);}
