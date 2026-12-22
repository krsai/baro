import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {shipmentEditingText} from '../frontend/src/constants/shipmentEditing.js';
import {orderShipmentText} from '../frontend/src/constants/orderShipments.js';
const html='frontend/shipment-edit-test.html',jsx='frontend/shipment-edit-test.jsx',port=43582;
for(const file of [html,jsx])assert.ok(!existsSync(file));
writeFileSync(html,'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/shipment-edit-test.jsx"></script>');
writeFileSync(jsx,`import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter,Routes,Route,useNavigate}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import theme from'/src/theme';import History from'/src/pages/App/OrderShipmentHistory';import Entry from'/src/pages/App/OrderShipments';function Bridge(){window.go=useNavigate();return null;}createRoot(document.getElementById('root')).render(<ThemeProvider theme={theme}><CssBaseline/><MemoryRouter initialEntries={['/shipment-history']}><Bridge/><Routes><Route path="/shipment-history" element={<History/>}/><Route path="/order/:orderId/shipments" element={<Entry/>}/></Routes></MemoryRouter></ThemeProvider>);`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/shipment-edit-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 for(const lang of ['ko','en','vi'])for(const width of [1440,430]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],updates=[],cancels=[],t=shipmentEditingText[lang],entry=orderShipmentText[lang];
  page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
  const stub=(pattern,body)=>page.route(pattern,r=>r.fulfill({contentType:'application/javascript',body}));
  await stub('**/src/context/AuthContext.jsx*','export const useAuth=()=>({activeOrgId:7});');
  await stub('**/src/context/LanguageContext.jsx*',`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`);
  await stub('**/src/context/AppContext.jsx*','const actions={navigateToPath:path=>window.go(path),showNotification:()=>{},markTabChanged:()=>{},clearTabChanged:()=>{},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{}};export const useAppActions=()=>actions;');
  const cell={itemId:1,style:{id:2,name:'Shirt'},color:{id:3,name:'White'},gender:'M',size:'XL',ordered:20};
  const original={id:'shipment-1',workOrderId:12,orderNumber:'ORD-12',shipmentDate:'2026-12-15',version:1,remark:'Saved remark',transportReference:'TRACK-1',isFinal:false,createdByName:'Operator',lines:[{...cell,quantity:8}]};
  const shipments=[structuredClone(original)],receipts=new Map();
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  await page.route('**/text-acronyms*',r=>r.fulfill({headers,json:{revision:1,entries:[]}}));
  await page.route('**/orders/**',r=>{
   if(r.request().method()==='OPTIONS')return r.fulfill({headers,status:204});
   const url=new URL(r.request().url()),method=r.request().method();
   if(url.pathname==='/orders/shipment-history'){const rows=shipments.filter(row=>!row.cancelledAt);return r.fulfill({headers,json:{rows,total:rows.length}});}
   if(method==='GET'){
    const shipped=shipments.filter(row=>!row.cancelledAt).reduce((sum,row)=>sum+row.lines.reduce((n,line)=>n+line.quantity,0),0);
    return r.fulfill({headers,json:{order:{id:12,orderNumber:'ORD-12',sizeSetCode:'LEGACY_APPAREL'},shipments,policy:{excluded:false},cells:[{...cell,shipped,remaining:20-shipped,excess:0}],totals:{ordered:20,shipped,remaining:20-shipped,excess:0}}});
   }
   const body=r.request().postDataJSON();
   if(method==='PUT'){
    updates.push(body);if(receipts.has(body.clientKey))return r.fulfill({headers,json:receipts.get(body.clientKey)});
    assert.equal(url.pathname,'/orders/12/shipments/shipment-1');shipments[0].cancelledAt=new Date().toISOString();
    const next={...original,...body,id:'shipment-2',version:1,lines:body.lines.map(line=>({...cell,...line}))};shipments.push(next);receipts.set(body.clientKey,next);
    return r.fulfill({headers,status:500,json:{error:'Result lost after commit'}});
   }
   assert.equal(url.pathname,'/orders/12/shipments/shipment-2/cancel');cancels.push(body);shipments[1].cancelledAt=new Date().toISOString();return r.fulfill({headers,json:shipments[1]});
  });
  await page.goto(`http://127.0.0.1:${port}/shipment-edit-test.html`);
  await page.getByRole('row').filter({hasText:'ORD-12'}).dblclick();
  const quantity=page.getByRole('textbox',{name:'Shirt White '+entry.M+' XL '+entry.current,exact:true});await quantity.waitFor();assert.equal(await quantity.inputValue(),'8');
  assert.equal(await page.getByRole('button',{name:t.edit,exact:true}).isDisabled(),true);
  await quantity.fill('5');await page.getByRole('textbox',{name:new RegExp(t.reason,'i')}).fill('Wrong quantity');
  await page.getByRole('button',{name:t.edit,exact:true}).click();await page.getByRole('button',{name:entry.retry,exact:true}).waitFor();
  assert.equal(await quantity.inputValue(),'5');assert.equal(await quantity.isDisabled(),true);
  await page.getByRole('button',{name:entry.retry,exact:true}).click();
  await page.waitForFunction(name=>[...document.querySelectorAll('input')].some(input=>input.getAttribute('aria-label')===name&&!input.disabled),'Shirt White '+entry.M+' XL '+entry.current);
  assert.equal(updates.length,2,JSON.stringify({errors,body:await page.locator('body').innerText()}));assert.deepEqual(updates[0],updates[1]);assert.equal(updates[0].version,1);assert.equal(updates[0].lines[0].quantity,5);
  assert.equal(await quantity.inputValue(),'5');assert.equal(shipments[0].lines[0].quantity,8);
  await page.evaluate(()=>window.go('/shipment-history'));await page.getByRole('row').filter({hasText:'ORD-12'}).waitFor();
  await page.getByRole('button',{name:t.remove,exact:true}).click();const dialog=page.getByRole('dialog');
  assert.equal(await dialog.getByRole('button',{name:t.confirm,exact:true}).isDisabled(),true);
  await dialog.getByRole('textbox',{name:new RegExp(t.removeReason,'i')}).fill('Duplicate dispatch');await dialog.getByRole('button',{name:t.confirm,exact:true}).click();await dialog.waitFor({state:'hidden'});
  await page.getByRole('row').filter({hasText:'ORD-12'}).waitFor({state:'hidden'});assert.equal(await page.getByRole('row').filter({hasText:'ORD-12'}).count(),0);
  assert.deepEqual(cancels,[{version:1,reason:'Duplicate Dispatch'}]);assert.deepEqual(errors,[]);await page.close();console.log('PASS history → edit → uncertain retry → delete',lang,width);
 }
}finally{await browser?.close();server.kill();for(const file of [html,jsx])if(existsSync(file))unlinkSync(file);}
