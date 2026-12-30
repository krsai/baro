import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {orderShipmentText} from '../frontend/src/constants/orderShipments.js';
const t=orderShipmentText.en;

// Real page components and API client; synthetic API responses, no production writes.
const filename='order-read-browser-test.html',fixture=path.resolve('frontend',filename);
assert.ok(!existsSync(fixture));
const port=43529,origin='http://127.0.0.1:'+port,apiOrigin='http://127.0.0.1:43530';
const colors=Array.from({length:25},(_,i)=>({id:i+1,code:'C'+i,name:'Color '+i}));
const items=colors.map(color=>({id:'item-'+color.id,styleId:7,styleName:'Large Shirt',styleCode:'LS',colorId:color.id,colorName:color.name,colorCode:color.code,gender:'M',sizeQuantities:{S:100},totalQuantity:100}));
const orders=Array.from({length:100},(_,i)=>({id:'order-'+(i+1),dbId:i+1,orderNumber:'PERF-'+String(i+1).padStart(3,'0'),buyerOrgId:2,buyerOrgName:'Customer',sellerOrgId:1,sellerOrgName:'Factory',sizeSetCode:'LEGACY_APPAREL',createdAt:'2026-12-01',dueDate:'2026-12-31',workflowStatus:'PRODUCTION',productionProgressPercent:50,producedQuantity:1250,totalQuantity:2500,items,currentOrderValue:{status:'AVAILABLE',amount:'2500',currencyCode:'USD'},hasAssignments:true}));
orders[1].shippingManagementExcluded=true;
const cells=colors.flatMap(color=>['M','W','U'].flatMap(gender=>['XS','S','M','L','XL','2XL','3XL','4XL','FREE'].map(size=>({itemId:color.id,style:{id:7,name:'Large Shirt'},color,gender,size,ordered:gender==='M'&&size==='S'?100:0,shipped:0,remaining:gender==='M'&&size==='S'?100:0,excess:0}))));
const shipmentData={order:{id:1,orderNumber:'PERF-001',sizeSetCode:'LEGACY_APPAREL',customerOrg:{name:'Customer'}},policy:{excluded:false},cells,shipments:[],totals:{ordered:2500,shipped:0,remaining:2500,excess:0}};
writeFileSync(fixture,`<!doctype html><html><meta charset="UTF-8"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter,Routes,Route,useNavigate,useLocation}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import{createAppTheme}from'/src/theme';import Order from'/src/pages/App/order/OrderList.jsx';import Shipments from'/src/pages/App/OrderShipments.jsx';
function Bridge(){window.testNavigate=useNavigate();window.testPath=useLocation().pathname;return null;}
const h=React.createElement;
const routes=[...['/order','/order/:orderId'].map(path=>h(Route,{key:path,path,element:h(Order)})),...['/order/:orderId/shipments','/order/:orderId/shipment-status'].map(path=>h(Route,{key:path,path,element:h(Shipments)}))];
const router=h(MemoryRouter,{initialEntries:['/order']},h(Bridge),h(Routes,null,...routes));
createRoot(document.getElementById('root')).render(h(ThemeProvider,{theme:createAppTheme('standard')},h(CssBaseline),router));
</script></html>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore',windowsHide:true,env:{...process.env,VITE_API_BASE_URL:apiOrigin}});
let browser,page;
const productionLayout=process.argv.includes('--production-layout');
const errors=[],requests=[];
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin+'/'+filename)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 page=await browser.newPage({viewport:{width:1600,height:1000}});
 page.setDefaultTimeout(60000);page.on('pageerror',e=>errors.push(e.message));
 page.on('console',msg=>{if(msg.type()==='error')console.error('BROWSER',msg.text());});
 page.on('requestfailed',req=>console.error('REQUEST_FAILED',new URL(req.url()).pathname,req.failure()?.errorText));
 await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`const auth={activeOrgId:1,activeOrgType:"MANUFACTURER",activeProfile:{employeeId:77,entryType:"ORG",orgRole:"${productionLayout?"ADMIN":"OPERATOR"}"}};export const useAuth=()=>auth;`}));
 await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'import React from "/node_modules/.vite/deps/react.js";export const LanguageContext=React.createContext({languageCode:"en"});export const useLanguage=()=>({languageCode:"en"});'}));
 await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const noop=()=>{};const actions={navigateToPath:path=>window.testNavigate(path),showNotification:noop,markTabChanged:noop,clearTabChanged:noop,setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop};export const useAppActions=()=>actions;export const useAppState=()=>({});'}));
 await page.route('**/src/components/OrderShipmentGrid.jsx*',async route=>{
  const response=await route.fetch();let body=await response.text();
  const start=body.indexOf('const ShipmentQuantityInput ='),at=body.indexOf('return ',start);
  assert.ok(start>=0&&at>start);
  body=body.slice(0,at)+'window.quantityRenders=(window.quantityRenders||[]).concat(shipmentCellKey(cell));'+body.slice(at);
  const rowStart=body.indexOf('const ShipmentGridRow ='),rowAt=body.indexOf('return ',rowStart);
  assert.ok(rowStart>=0&&rowAt>rowStart);
  body=body.slice(0,rowAt)+'window.rowRenders=(window.rowRenders||[]).concat(cells[0].itemId);'+body.slice(rowAt);
  await route.fulfill({response,body});
 });
 await page.route(url=>url.origin===apiOrigin,route=>{
  const req=route.request(),url=new URL(req.url());requests.push({path:url.pathname,unfinished:url.searchParams.get('productionIncomplete'),excludeClosed:url.searchParams.get('excludeClosed'),from:url.searchParams.get("from"),to:url.searchParams.get("to"),projection:url.searchParams.get('projection'),orderId:url.searchParams.get('orderId'),method:req.method()});
  if(process.argv.includes('--instructions')&&url.pathname==='/orders'&&req.method()==='POST'){
   const data=req.postDataJSON();
   orders.push({...data,dbId:101});
   return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:orders.at(-1)});
  }
  if(process.argv.includes('--instructions')&&url.pathname==='/orders/instructions/upload'&&req.method()==='POST'){
   const {fileName,analyze}=req.postDataJSON();
   assert.equal(analyze,true);
   return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{id:fileName,fileName,status:'PENDING'}});
  }
  assert.ok(['GET','OPTIONS'].includes(req.method()),'this browser inspection must not save business data');
  let json=[];
  if(url.pathname==='/orders')json=url.searchParams.has('orderId')?orders.filter(o=>o.id===url.searchParams.get('orderId')):orders;
  if(url.pathname==='/orders'&&url.searchParams.get('projection')==='numberKeys')json=orders.map(({orderNumber,buyerOrgId,sellerOrgId})=>({orderNumber,buyerOrgId,sellerOrgId}));
  if(url.pathname==='/orders/1/production-control')json={
   today:'2026-12-30',version:'1',allocationGaps:[{styleId:7,name:'Large Shirt',quantity:500}],
   plans:[{id:1,style:'Large Shirt',factory:'Factory',planned:2000,ordered:2500,recorded:1250,percent:62.5,
     lastDate:'2026-12-01',action:'COMPLETE',history:[{actor:'Lee',action:'REOPEN',reason:'Correction',adjustedAt:'2026-12-02T00:00:00Z'}]}]};
  if(url.pathname==='/styles')json=[{id:7,name:'Large Shirt',styleCode:'LS',customerOrgId:2}];
  if(url.pathname==='/attributes')json={colors};
  if(url.pathname==='/orders/instructions/files'&&url.searchParams.get('ids')){
   json=url.searchParams.get('ids').split(',').map(fileName=>({id:fileName,fileName,status:'READY',result:{orderNumber:'AI-001',buyer:'Customer',dueDate:'2026-12-31',rows:[{style:'LS',color:'C0',size:'S',gender:'M',quantity:20}]}}));
  }
  if(url.pathname==='/order-parties')json={buyerOrgOptions:[{id:2,name:'Customer'}],sellerOrgOptions:[{id:1,name:'Factory'}],currentOrg:{id:1,name:'Factory'},roleHint:'MANUFACTURER',relationshipPairs:[{brandOrgId:2,manufacturerOrgId:1}]};
  if(url.pathname==='/orders/1/shipments')json=shipmentData;
  if(url.pathname==='/text-acronyms')json={revision:1,entries:[]};
  return route.fulfill({headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'},json});
 });
 const frames=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const start=performance.now();await page.goto(origin+'/'+filename);await page.getByText('PERF-100',{exact:true}).waitFor();await frames();
 const listMs=performance.now()-start;
 const reads=requests.filter(r=>r.path==='/orders'&&r.method==='GET');
 assert.equal(reads.length,1);
 assert.equal(reads[0].projection,'list');
 assert.equal(reads[0].unfinished,'true');
 assert.equal(reads[0].excludeClosed,'true');
 assert.equal(reads[0].from,null);
 assert.equal(reads[0].to,null);
 console.log('Synthetic list first render (ms)',Math.round(listMs));
 const row=page.getByRole('row').filter({has:page.getByText('PERF-001',{exact:true})});
 assert.equal(await row.getByRole('button',{name:t.title,exact:true}).count(),1);
 const excludedRow=page.getByRole('row').filter({has:page.getByText('PERF-002',{exact:true})});
 const excludedButton=excludedRow.getByRole('button',{name:t.title,exact:true});
 assert.equal(await excludedButton.isDisabled(),true);
 assert.deepEqual(await excludedButton.evaluate(el=>({filter:getComputedStyle(el).filter,opacity:getComputedStyle(el).opacity})),{filter:'grayscale(1)',opacity:'0.38'});
 if(productionLayout){
   assert.ok(await row.evaluate(tr=>tr.clientHeight<=37&&[...tr.cells].every(c=>c.scrollWidth<=c.clientWidth+1)),
     'desktop order progress and quantities fit a single small row');
   await row.getByRole('button',{name:/50.*%/}).click();
   const modal=page.locator('[data-production-control] .MuiDialog-paper');
   await modal.getByRole('status').filter({hasText:'500'}).waitFor({timeout:5000});
   const table=modal.locator('table');
   const dimensions=()=>table.evaluate(el=>({width:el.clientWidth,parent:el.parentElement.clientWidth,
     row:el.tBodies[0].rows[0].clientHeight,overflow:el.closest('.MuiDialog-paper').scrollWidth-el.closest('.MuiDialog-paper').clientWidth}));
   const fit=await dimensions();
   assert.ok(Math.abs(fit.width-fit.parent)<2 && fit.row<=48 && fit.overflow<=1);
   const date=modal.locator('input[type=date]'),reason=modal.getByRole('textbox',{name:/Reason/});
   assert.ok(Math.abs((await date.boundingBox()).y-(await reason.boundingBox()).y)<4);
   await modal.locator('tbody input[type=checkbox]').check();
   await date.fill('2026-12-15');await reason.fill('Reviewed');
   await modal.locator('[aria-pressed=true]').click();
   assert.equal(await reason.inputValue(),'Reviewed');
   await modal.locator('.MuiDialogActions-root button').last().click();
   await modal.getByRole('button',{name:'Back',exact:true}).click();
   assert.equal(await reason.inputValue(),'Reviewed');
   await modal.getByRole('button',{name:'History',exact:true}).click();
   assert.equal(await modal.locator('tbody tr').count(),1);
   await modal.getByText('Correction').waitFor();
   await page.setViewportSize({width:390,height:844});await frames();
   const mobile=await dimensions();assert.ok(mobile.width>mobile.parent && mobile.overflow<=1);
   await modal.locator('.MuiDialogTitle-root button').first().click();
   assert.equal(await reason.inputValue(),'Reviewed');
   assert.equal(await date.inputValue(),'2026-12-15');
   assert.ok(await modal.locator('tbody input[type=checkbox]').isChecked());
   assert.ok((await dimensions()).overflow<=1);
   assert.deepEqual(errors,[]);
   console.log('PASS production dialog, review, draft, history and mobile containment');
 }else if(process.argv.includes('--entry-only')){
   await row.locator('td').nth(1).dblclick();
   const field=page.locator('[data-order-quantity] input').first();
   await field.waitFor();
   await field.fill('123');
   await frames();
   assert.equal(await field.inputValue(),'123');
   await field.fill('100');
   await frames();
   const startAt=requests.length;
   const keys=page.waitForResponse(response=>new URL(response.url()).searchParams.get('projection')==='numberKeys');
   await page.evaluate(()=>window.testNavigate('/order/new'));
   await page.locator('input[name="orderNumber"]').waitFor();
   await keys;
   const calls=requests.slice(startAt).filter(r=>r.path==='/orders'&&r.method==='GET');
   assert.ok(calls.length>0&&calls.every(r=>r.projection==='numberKeys'));
   assert.deepEqual(errors,[]);
   if(process.argv.includes('--instructions')){
    await page.locator('input[type=file][multiple]').first().setInputFiles(['first.xlsx','second.xlsx'].map(name=>({name,mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from('PKtest')})));
    await page.getByRole('button',{name:'Apply',exact:true}).first().click({timeout:9000});
    assert.equal(await page.locator('input[name=orderNumber]').inputValue(),'AI-001');
    await page.getByText(/20 [+] 20 = 40/).waitFor({timeout:5000});
    await page.getByRole('button',{name:'Confirm addition'}).click();
    assert.ok((await page.locator('[data-order-quantity] input').evaluateAll(ns=>ns.map(n=>n.value))).includes('40'));
    const saving=page.waitForRequest(req=>req.method()==='POST'&&new URL(req.url()).pathname==='/orders',{timeout:5000});
    await page.getByRole('button',{name:'Save',exact:true}).first().click({timeout:5000});
    const payload=(await saving).postDataJSON();
    assert.deepEqual(payload.instructionIds,['first.xlsx','second.xlsx']);
    assert.equal(payload.totalQuantity,40);
    assert.equal(payload.orderNumber,'AI-001');
    assert.deepEqual(errors,[]);
   }
   console.log('PASS editable quantity and new order number-only lookup');
 }else if(process.argv.includes('--columns-only')){
   const edit=page.locator('thead [data-table-actions]').getByRole('button',{name:'Edit columns',exact:true});
   await edit.locator('[data-testid=SwapHorizIcon]').waitFor();
   assert.ok(await edit.evaluate(button=>{
     const label=document.createRange();
     label.selectNodeContents(button.parentElement.firstChild);
     const text=label.getBoundingClientRect(),icon=button.getBoundingClientRect();
     return text.width>0&&text.right<=icon.left&&text.top<icon.bottom&&text.bottom>icon.top;
   }),'column button follows the actions label on the same line');
   const dialog=page.getByRole('dialog');
   const save=async()=>{await dialog.getByText('Save',{exact:true}).click();await dialog.waitFor({state:'hidden'});};
   await edit.click();
   const checks=dialog.getByRole('checkbox');
   assert.equal(await checks.count(),9);
   assert.ok(await checks.nth(1).isDisabled());
   await checks.first().uncheck();
   await dialog.getByRole('textbox').nth(1).fill('195');
   await dialog.getByRole('button').nth(1).press('ArrowDown');
   await save();
   assert.equal(await row.locator('td').count(),9);
   assert.equal(await row.locator('td').nth(1).innerText(),'PERF-001');
   await page.setViewportSize({width:1920,height:1000});await frames();
   assert.ok(await row.evaluate(el=>el.closest('table').clientWidth>=el.closest('table').parentElement.clientWidth-1));
   await page.reload();await row.waitFor();
   assert.equal(await row.locator('td').count(),9);
   await edit.click();
   assert.equal(await dialog.getByRole('textbox').nth(2).inputValue(),'195');
   await dialog.getByText('Reset',{exact:true}).click();
   await dialog.getByText('Cancel',{exact:true}).click();
   await dialog.waitFor({state:'hidden'});
   assert.equal(await row.locator('td').count(),9);
   await edit.click();await dialog.getByText('Reset',{exact:true}).click();await save();
   assert.equal(await row.locator('td').count(),10);
   assert.deepEqual(errors,[]);
   console.log('PASS order columns, reorder, width, reload, cancel and reset');
 }else if(process.argv.includes('--shipment-exclusions-only')){console.log('PASS operator order list disables and greys shipment entry for excluded orders.');}else{
 const detailStart=performance.now();await row.locator('td').nth(1).dblclick();await page.locator('input[name="orderNumber"]').waitFor();await frames();
 assert.equal(await page.locator('input[name="orderNumber"]').inputValue(),'PERF-001');
 const detailMs=performance.now()-detailStart;
 assert.ok(requests.some(r=>r.path==='/orders'&&r.orderId==='order-1'),'detail requests only the selected order');
 const statusStart=performance.now();await page.getByRole('button',{name:t.summary,exact:true}).click();await page.getByTestId('order-shipment-summary').waitFor();await frames();
 const statusMs=performance.now()-statusStart;
 const entryStart=performance.now();await page.getByRole('button',{name:t.title,exact:true}).click();
 const input=page.getByRole('textbox',{name:'Large Shirt Color 0 '+t.M+' S '+t.current,exact:true});
 await page.getByTestId('order-shipment-grid').locator('input').first().waitFor();await page.getByRole('progressbar').waitFor({state:'hidden'});await frames();
 const entryMs=performance.now()-entryStart;
 assert.equal(await page.getByTestId('order-shipment-grid').locator('input').count(),675);
 const target=await input.count()?input:page.getByTestId('order-shipment-grid').locator('input[placeholder="100"]').first();
 const cdp=await page.context().newCDPSession(page);
 const measurements=[];
 for(const rate of [1,4]){
  await cdp.send('Emulation.setCPUThrottlingRate',{rate});
  const samples=[];
  for(let i=0;i<8;i++){
   await page.evaluate(()=>{window.quantityRenders=[];window.rowRenders=[];});
   const start=performance.now();await target.fill(String(i+1));await frames();samples.push(performance.now()-start);
   assert.deepEqual(await page.evaluate(()=>[...new Set(window.quantityRenders)]),['1:M:S']);
   assert.deepEqual(await page.evaluate(()=>[...new Set(window.rowRenders)]),[1],'the other 24 color rows must not render');
  }
  measurements.push({cpuRate:rate,medianInputToTwoFramesMs:+samples.sort((a,b)=>a-b)[4].toFixed(1),maxMs:+Math.max(...samples).toFixed(1)});
 }
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});
 await page.getByRole('button',{name:t.summary,exact:true}).click();await page.getByTestId('order-shipment-summary').waitFor();
 await page.getByRole('button',{name:t.title,exact:true}).click();await target.waitFor();assert.equal(await target.inputValue(),'8');
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({environment:'local Vite, synthetic read-only API',orders:100,colorRows:25,shipmentInputs:675,listColdMs:+listMs.toFixed(1),detailMs:+detailMs.toFixed(1),statusMs:+statusMs.toFixed(1),entryMs:+entryMs.toFixed(1),measurements}));
 console.log('PASS actual list -> order-scoped detail -> shipment status -> entry, 675 inputs, single-cell rerender, CPU throttling, draft preservation, no business writes.');
 }
}catch(error){console.error('INPUT_DIAGNOSTIC',await page.locator('input').evaluateAll(ns=>ns.slice(0,4).map(n=>({html:n.outerHTML,rect:n.getBoundingClientRect().toJSON(),hidden:n.closest('[aria-hidden=true]')?.outerHTML.slice(0,300),styles:[getComputedStyle(n).display,getComputedStyle(n).visibility]}))));console.error(JSON.stringify({errors,requests,body:(await page.locator('body').innerText()).slice(0,500)}));throw error;}
finally{await browser?.close();server.kill();if(existsSync(fixture))unlinkSync(fixture);}
