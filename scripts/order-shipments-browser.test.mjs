import {orderShipmentHistoryText} from '../frontend/src/constants/orderShipmentHistory.js';
import {shipmentControlsText} from '../frontend/src/constants/shipmentControls.js';
import {orderFinalSettlementText} from '../frontend/src/constants/orderFinalSettlement.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {orderShipmentText} from '../frontend/src/constants/orderShipments.js';
const fixture=path.resolve('frontend/order-shipments-exclusion-test.html');assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<!doctype html><html><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">import React from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter,Routes,Route,useNavigate} from 'react-router-dom';import {ThemeProvider,CssBaseline} from '@mui/material';import {createAppTheme} from '/src/theme';import Page from '/src/pages/App/OrderShipments.jsx';import Manager from '/src/pages/App/ShipmentManagement.jsx';import History from '/src/pages/App/OrderShipmentHistory.jsx';function Bridge(){window.testNavigate=useNavigate();return null;}createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme:createAppTheme(new URLSearchParams(location.search).get('theme'))},React.createElement(CssBaseline),React.createElement(MemoryRouter,{initialEntries:['/order/12/shipments']},React.createElement(Bridge),React.createElement(Routes,null,React.createElement(Route,{path:'/shipment-management',element:React.createElement(Manager)}),React.createElement(Route,{path:'/shipment-history',element:React.createElement(History)}),React.createElement(Route,{path:'/order/:orderId/shipments',element:React.createElement(Page)}),React.createElement(Route,{path:'/order/:orderId/shipment-status',element:React.createElement(Page)})))));</script></html>`);
const port=43301,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch('http://127.0.0.1:'+port+'/order-shipments-exclusion-test.html')).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const theme of ['standard','compact'])for(const lang of ['ko','en','vi'])for(const width of [1440,430]){
  if(process.argv.includes('--history-only')&&(theme!=='standard'||width!==1440))continue;
  if(process.argv.includes('--batch-only')&&(theme!=='standard'||lang!=='ko'))continue;
  console.log('Shipment workspace',theme,lang,width);
  const page=await browser.newPage({viewport:{width,height:1000},hasTouch:width===430}),errors=[],writes=[],t=orderShipmentText[lang];page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/src/context/AuthContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({activeOrgId:7,activeOrgType:"MANUFACTURER",activeProfile:{orgRole:"ACCOUNTANT"}});'}));
  await page.route('**/src/context/LanguageContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:"import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'"+lang+"'});export const useLanguage=()=>({languageCode:'"+lang+"'});"}));
  await page.route('**/src/context/AppContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:'const actions={markTabChanged:()=>{},clearTabChanged:()=>{},showNotification:(message)=>{window.toasts=(window.toasts||[]).concat(message);},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{}};export const useAppActions=()=>({...actions,navigateToPath:path=>window.testNavigate(path)});'}));
  await page.route('**/src/components/OrderShipmentGrid.jsx*',async route=>{
   const response=await route.fetch();let body=await response.text();
   const start=body.indexOf('const ShipmentQuantityInput ='),at=body.indexOf('return ',start);
   assert.ok(start>=0&&at>start,'instrument the actual memoized input');
   body=body.slice(0,at)+'window.quantityRenders=(window.quantityRenders||[]).concat(shipmentCellKey(cell));'+body.slice(at);
   await route.fulfill({response,body});
  });
  let shipments=[],excluded=false;const finalRequests=new Map();let finalFailure=false;
  const cells=['Red','Blue'].flatMap((color,index)=>['M','W','U'].flatMap(gender=>['XS','S','M','L','XL','2XL','3XL','4XL','FREE'].map(size=>({itemId:index+1,style:{id:5,code:'SHIRT',...(index===0?{name:'Linen Shirt'}:{})},color:{id:index+10,name:color},gender,size,ordered:gender==='M'&&size==='S'?(index===0?100:40):gender==='M'&&size==='M'&&index===0?50:0}))));
  const detail=()=>{const current=cells.map(cell=>{const shipped=shipments.filter(s=>!s.cancelledAt).flatMap(s=>s.lines).filter(c=>c.itemId===cell.itemId&&c.gender===cell.gender&&c.size===cell.size).reduce((n,c)=>n+c.quantity,0);return {...cell,shipped,remaining:Math.max(0,cell.ordered-shipped),excess:Math.max(0,shipped-cell.ordered)};});return {finalShipment:shipments.find(s=>s.isFinal&&!s.cancelledAt)||null,policy:{excluded},order:{id:12,orderNumber:'ORD-12',sizeSetCode:'LEGACY_APPAREL',customerOrg:{name:'Customer'}},shipments,cells:current,totals:{ordered:190,shipped:current.reduce((n,c)=>n+c.shipped,0),remaining:current.reduce((n,c)=>n+c.remaining,0),excess:current.reduce((n,c)=>n+c.excess,0)}};};
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  await page.route('**/text-acronyms*',route=>route.fulfill({headers,json:{revision:1,entries:[]}}));
  if(process.argv.includes('--batch-only')){
   page.on('pageerror',e=>console.error(e.message));
   await page.route('**/src/utils/accessControl.js*',r=>r.fulfill({contentType:'application/javascript',body:'export const canAccessPath=()=>true;'}));
   await page.route('**/orders/**',route=>{
    const request=route.request(),url=new URL(request.url());
    if(request.method()==='OPTIONS')return route.fulfill({headers});
    if(request.method()==='POST'){const body=request.postDataJSON();writes.push(body);return route.fulfill({headers,json:{batch:body.clientKey}});}
    if(url.pathname.endsWith('shipment-batches'))return route.fulfill({headers,json:[]});
    if(url.pathname.endsWith('outbound-orders'))return route.fulfill({headers,json:[12,13].map(id=>({id,customerId:77,orderNumber:'ORD-'+id}))});
    const id=url.pathname.includes('/13/')?13:12,d=detail();
    return route.fulfill({headers,json:{...d,order:{...d.order,id,customerId:77,orderNumber:'ORD-'+id}}});
   });
   await page.goto('http://127.0.0.1:'+port+'/order-shipments-exclusion-test.html');
   await page.waitForFunction(()=>window.testNavigate!==undefined);
   await page.evaluate(()=>window.testNavigate('/shipment-management?orderId=12'));
   await page.getByText('ORD-12',{exact:true}).first().waitFor();
   const search=page.locator('[data-lookup-values] input').first();
   await Promise.all([page.waitForResponse(r=>r.request().method()==='GET'&&r.url().includes('outbound-orders')&&r.url().includes('ORD-13')).then(r=>r.finished()),search.fill('ORD-13')]);
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
   await search.press('Enter');
   const fill=page.getByRole('button',{name:'잔량 입력'});
   await fill.nth(1).click();await fill.first().click();
   await page.evaluate(()=>{window.testNavigate=url=>window.target=url;});
   await page.getByRole('button',{name:'출고 저장 후 운송의뢰'}).click();
   await page.waitForFunction(()=>window.target?.startsWith('/shipping?shipmentBatch='));
   assert.equal(writes.length,1);
   assert.deepEqual(writes[0].orders.map(o=>o.orderId),[12,13]);
   assert.equal(await page.evaluate(()=>window.target),'/shipping?shipmentBatch='+writes[0].clientKey);
   assert.deepEqual(errors,[]);await page.close();continue;
  }
  await page.route('**/orders/**',route=>{if(route.request().method()==='OPTIONS')return route.fulfill({headers});const method=route.request().method(),url=new URL(route.request().url());if(url.pathname==='/orders/shipment-history'){const q=(url.searchParams.get('q')||'').toLowerCase(),status=url.searchParams.get('status')||'active';const rows=shipments.filter(row=>(status==='all'||status==='cancelled'?status==='all'||!!row.cancelledAt:!row.cancelledAt)&&(!q||(row.transportReference||'').toLowerCase().includes(q))).map(row=>({...row,workOrderId:12,orderNumber:'ORD-12',customerName:'Customer'}));return route.fulfill({headers,json:{rows,total:rows.length}});}assert.ok(url.pathname.includes('/orders/12/shipments'));if(method==='GET')return route.fulfill({headers,json:detail()});const input=route.request().postDataJSON();writes.push({method,input,path:url.pathname});if(url.pathname.endsWith('/final')){if(finalRequests.has(input.clientKey))return route.fulfill({headers,json:finalRequests.get(input.clientKey)});const shipment=shipments.find(s=>url.pathname.includes('/'+s.id+'/'));shipment.isFinal=input.isFinal;shipment.version++;finalRequests.set(input.clientKey,structuredClone(shipment));if(!finalFailure){finalFailure=true;return route.fulfill({headers,status:500,json:{error:'Connection interrupted after final status commit'}});}return route.fulfill({headers,json:shipment});}if(url.pathname.endsWith('/cancel')){const shipment=shipments.find(s=>url.pathname.includes('/'+s.id+'/'));shipment.cancelledAt=new Date().toISOString();shipment.cancellationReason=input.reason;return route.fulfill({headers,json:shipment});}const previous=shipments.find(s=>s.clientKey===input.clientKey);if(previous)return route.fulfill({headers,json:previous});const shipment={...input,id:'shipment-'+shipments.length,createdByName:'Operator',version:1,lines:input.lines.map(line=>({...cells.find(c=>c.itemId===line.itemId&&c.gender===line.gender&&c.size===line.size),...line}))};shipments.unshift(shipment);return route.fulfill({headers,status:shipments.length===1?500:200,json:shipments.length===1?{error:'Connection interrupted after commit'}:shipment});});
  await page.goto('http://127.0.0.1:'+port+'/order-shipments-exclusion-test.html?theme='+theme);await page.getByText('ORD-12',{exact:true}).waitFor();
  const dateLabel=page.locator('label').filter({hasText:t.date}).first();await dateLabel.waitFor();
  const labelBounds=await dateLabel.evaluate(label=>({top:label.getBoundingClientRect().top,containerTop:label.closest('.MuiPaper-root').getBoundingClientRect().top}));assert.ok(labelBounds.top>=labelBounds.containerTop,'Shipment date label must fit inside its clipping container: '+JSON.stringify(labelBounds));
  const quantity=page.getByRole('textbox',{name:'Linen Shirt Red '+t.M+' S '+t.current,exact:true}),zero=page.getByRole('textbox',{name:'Linen Shirt Red '+t.M+' XS '+t.current,exact:true}),women=page.getByRole('textbox',{name:'Linen Shirt Red '+t.W+' S '+t.current,exact:true});
  assert.equal(await page.getByRole('button',{name:t.back,exact:true}).count(),0);assert.equal(await page.getByTestId('shipment-input-total').innerText(),'0');
  const header=page.getByTestId('order-shipment-grid').locator('thead tr').first();assert.equal(await header.getByRole('columnheader').count(),6);assert.equal(await page.locator('input[data-unordered="true"]').count(),51);assert.equal(await zero.isEnabled(),true);assert.equal(await women.isEnabled(),true);
  assert.equal(await page.getByTestId('order-shipment-grid').getByText('Linen Shirt',{exact:true}).count(),1);assert.equal(await page.getByTestId('order-shipment-grid').getByText('SHIRT',{exact:true}).count(),0);
  const bg=field=>field.evaluate(el=>getComputedStyle(el.closest('.MuiOutlinedInput-root')).backgroundColor);assert.notEqual(await bg(zero),await bg(quantity));assert.equal(await page.getByText(t.history,{exact:true}).count(),0);
  await page.evaluate(()=>{window.quantityRenders=[];});await quantity.fill('20');assert.equal(await page.getByTestId('shipment-input-total').innerText(),'20');
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.deepEqual(await page.evaluate(()=>[...new Set(window.quantityRenders)]),['1:M:S'],'editing one cell does not render the other 53 inputs');
if(width===430)await page.getByRole('button',{name:t.summary,exact:true}).tap();else await page.getByRole('button',{name:t.summary,exact:true}).click();await page.getByTestId('order-shipment-summary').waitFor();assert.equal(await page.getByRole('dialog').count(),0);assert.equal(await page.getByTestId('shipment-shipped-total').innerText(),'0');assert.equal(await page.getByTestId('shipment-cell-ratio').filter({hasText:'0 / 100'}).count(),1);assert.ok(await page.locator('[data-activity=empty]').count()>0);assert.ok(await page.locator('[data-activity=active]').count()>0);assert.ok((await page.getByTestId('shipment-cell-shipped').allTextContents()).every(value=>value==='0'));await page.getByRole('button',{name:t.title,exact:true}).focus();await page.keyboard.press('Enter');await quantity.waitFor();assert.equal(await quantity.inputValue(),'20');
  await zero.fill('2');await women.fill('3');await page.getByRole('textbox',{name:shipmentControlsText[lang].reference,exact:true}).fill('DEX-BL-123');await page.locator('input[maxlength="2000"]').fill('First dispatch');await page.getByRole('button',{name:t.register,exact:true}).click();await page.getByRole('button',{name:t.retry,exact:true}).waitFor();assert.equal(await quantity.isDisabled(),true);assert.equal(await page.getByRole('button',{name:t.summary,exact:true}).isDisabled(),true);await page.getByRole('button',{name:t.retry,exact:true}).click();await page.waitForFunction(()=>document.querySelector('input[placeholder="80"]'));assert.equal(shipments.length,1);assert.equal(writes[0].input.transportReference,'DEX-BL-123');assert.deepEqual(writes[0].input,writes[1].input);assert.equal(detail().totals.shipped,25);assert.equal(detail().totals.excess,5);
  await page.getByRole('button',{name:t.summary,exact:true}).click();await page.getByTestId('order-shipment-summary').waitFor();assert.equal(await page.getByRole('textbox').count(),0);assert.equal(await page.getByTestId('shipment-balance-total').innerText(),'170');assert.deepEqual(await page.getByTestId('shipment-row-balance').allTextContents(),['130','40']);assert.deepEqual(await page.getByTestId('shipment-row-shipped').allTextContents(),['25','0']);assert.equal(await page.getByTestId('shipment-shipped-total').innerText(),'25');assert.equal(await page.getByTestId('shipment-cell-ratio').filter({hasText:'20 / 100'}).count(),1);assert.ok(await page.locator('[data-activity=active]').filter({hasText:'2 / 0'}).count()>0);const fixedHeaders=page.getByTestId('order-shipment-grid').locator('thead tr').first().locator('th');assert.ok(Math.abs(await fixedHeaders.nth(0).evaluate(el=>el.getBoundingClientRect().width)-await fixedHeaders.nth(1).evaluate(el=>parseFloat(getComputedStyle(el).left)))<2);if(width===430){await page.getByTestId('order-shipment-grid').evaluate(el=>{el.parentElement.scrollLeft=el.parentElement.scrollWidth;});await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));assert.ok(Math.abs(await fixedHeaders.nth(0).evaluate(el=>{const container=el.closest('table').parentElement;return el.getBoundingClientRect().left-container.getBoundingClientRect().left-container.clientLeft;}))<2);await page.getByTestId('order-shipment-grid').evaluate(el=>{el.parentElement.scrollLeft=0;});}await page.getByRole('button',{name:new RegExp('^'+t.history)}).click();await page.getByText(/^First dispatch$/i).waitFor();
  const dialog=page.getByRole('dialog');await page.getByRole('button',{name:t.cancelShipment,exact:true}).first().click();await dialog.getByRole('textbox',{name:t.reason,exact:false}).fill('Wrong record');await dialog.getByRole('button',{name:t.confirm,exact:true}).click();await dialog.waitFor({state:'hidden'});await page.getByText(t.cancelled,{exact:true}).waitFor();assert.equal(detail().totals.shipped,0);
  await page.getByRole('button',{name:t.title,exact:true}).click();await quantity.fill('100');await page.getByRole('textbox',{name:'Linen Shirt Red '+t.M+' M '+t.current,exact:true}).fill('50');await page.getByRole('textbox',{name:'SHIRT Blue '+t.M+' S '+t.current,exact:true}).fill('40');await page.getByRole('checkbox',{name:orderFinalSettlementText[lang].finalShipment,exact:true}).check();await page.getByRole('button',{name:t.register,exact:true}).click();await page.waitForFunction(label=>{const input=[...document.querySelectorAll('input')].find(el=>el.getAttribute('aria-label')===label);return input?.placeholder==='0'&&input.value==='';},'Linen Shirt Red '+t.M+' S '+t.current);await page.getByRole('button',{name:t.summary,exact:true}).click();await page.getByTestId('order-shipment-summary').getByText(orderFinalSettlementText[lang].finalClosed,{exact:true}).first().waitFor();assert.equal(writes.at(-1).input.isFinal,true);assert.equal(await page.getByTestId('shipment-shipped-total').innerText(),'190');await page.getByRole('button',{name:t.remainingOnly,exact:true}).click();assert.equal(await page.getByTestId('order-shipment-grid').count(),0);await page.getByRole('button',{name:t.all,exact:true}).click();await page.getByTestId('order-shipment-grid').waitFor();assert.equal(detail().totals.remaining,0);
  excluded=true;
  await page.evaluate(()=>window.testNavigate('/order/12/shipments'));
  await page.getByText(t.excluded,{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:t.register,exact:true}).count(),0);
  assert.equal(await quantity.count(),0);
  const writeCount=writes.length;
  await page.getByRole('button',{name:t.summary,exact:true}).click();
  await page.getByRole('button',{name:new RegExp('^'+t.history)}).click();
  assert.equal(await page.getByRole('button',{name:t.cancelShipment,exact:true}).first().isEnabled(),true);
  assert.equal(writes.length,writeCount);
  assert.equal(await page.getByRole('button',{name:t.title,exact:true}).count(),0);
  excluded=false;
  await page.evaluate(()=>window.testNavigate('/order/12/shipments'));
  await quantity.waitFor();
  assert.equal(await quantity.isDisabled(),true);
  await page.getByRole('checkbox',{name:orderFinalSettlementText[lang].finalShipment,exact:true}).uncheck();
  await page.getByRole('button',{name:t.register,exact:true}).click();
  const retry=page.getByRole('button',{name:t.retry,exact:true});await retry.waitFor();const finalAttempt=writes.at(-1);assert.match(finalAttempt.path,/\/final$/);
  await Promise.all([page.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/final')&&response.request().method()==='PUT'),retry.click()]);
  assert.equal(writes.at(-1).path,finalAttempt.path);assert.deepEqual(writes.at(-1).input,finalAttempt.input);assert.equal(finalRequests.size,1,'retry reuses the committed final-status request');
  await quantity.waitFor();await page.waitForFunction(label=>[...document.querySelectorAll('input')].some(input=>input.getAttribute('aria-label')===label&&!input.disabled),await quantity.getAttribute('aria-label'));assert.equal(await quantity.isEnabled(),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  if(theme==='standard'&&width===1440){
   const count=writes.length;await page.evaluate(()=>window.testNavigate('/shipment-history'));
   await page.getByRole('combobox').waitFor();await page.getByRole('combobox').click();await page.getByRole('option',{name:t.all,exact:true}).click();
   await page.getByPlaceholder(orderShipmentHistoryText[lang].search,{exact:true}).fill('DEX-BL-123');await page.getByRole('cell',{name:/DEX-BL-123/}).waitFor();
   assert.equal(await page.getByRole('button',{name:t.back,exact:true}).count(),0);assert.equal(writes.length,count);
  }
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log(process.argv.includes('--batch-only')?'PASS multi-order dispatch desktop and touch':'PASS shipment gender layout, editable shaded zero-order cells, status pages, draft preservation, retry, balances and cancellation: ko/en/vi standard/compact desktop/touch.');
}finally{await browser?.close();server.kill();unlinkSync(fixture);}
