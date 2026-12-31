import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {orderShipmentHistoryText} from '../frontend/src/constants/orderShipmentHistory.js';
import {shipmentHistoryMonth} from '../frontend/src/utils/orderShipmentHistory.mjs';
const file='frontend/order-shipment-history-test.html',port=43581,origin='http://127.0.0.1:'+port;
assert.ok(!existsSync(file));
writeFileSync(file,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import{createAppTheme}from'/src/theme';import Page from'/src/pages/App/OrderShipmentHistory.jsx';import{AuthContext}from'/src/context/AuthContext.jsx';
import {PageNamingProvider} from '/src/context/PageNamingContext.jsx';
import {NavigationMenuContext} from '/src/context/MenuBlueprintContext.jsx';
function Views(){
 const nodes=[{path:'/shipment-management',label:'Dispatch'},{path:'/shipment-history',label:window.historyHeading}];
 return React.createElement(NavigationMenuContext.Provider,{value:nodes},React.createElement(PageNamingProvider,{path:'/shipment-history',onSwitch:(path,options)=>window.switchView={path,options}},React.createElement(Page)));
}
function App(){const[org,setOrg]=React.useState(7);window.switchCompany=()=>setOrg(8);return React.createElement(AuthContext.Provider,{value:{activeOrgId:org}},React.createElement(Views));}
createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme:createAppTheme(new URLSearchParams(location.search).get('theme'))},React.createElement(CssBaseline),React.createElement(MemoryRouter,{initialEntries:['/shipment-history']},React.createElement(App))));</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin+'/order-shipment-history-test.html')).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({headless:true,executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync)});
 for(const language of ['ko','en','vi'])for(const width of [1440,430]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],reads=[],details=[],writes=[],t=orderShipmentHistoryText[language];page.setDefaultTimeout(15000);page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
  await page.route('**/src/context/AuthContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const AuthContext=React.createContext({activeOrgId:7});export const useAuth=()=>React.useContext(AuthContext);`}));
  await page.route('**/src/context/LanguageContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${language}'});export const useLanguage=()=>React.useContext(LanguageContext);`}));
  await page.route('**/src/context/AppContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:'window.moves=[];export const useAppActions=()=>({navigateToPath:path=>window.moves.push(path),markTabChanged:()=>{},clearTabChanged:()=>{},showNotification:()=>{},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{}});'}));
  await page.route('**/src/components/AppNotice.jsx*',route=>route.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export default function Notice({children,action}){return React.createElement('div',{role:'alert'},children,action);}`}));
  const lines=[{itemId:1,style:{id:11,name:'Saved shirt',code:'SH-01'},color:{name:'Red'},gender:'M',size:'S',quantity:3},{itemId:1,style:{id:11,name:'Saved shirt',code:'SH-01'},color:{name:'Red'},gender:'M',size:'M',quantity:5},{itemId:2,style:{id:12,name:'Saved trousers'},color:{name:'Blue'},gender:'W',size:'L',quantity:7}];
  const row={id:'shipment-1',workOrderId:12,orderNumber:'ORD-12',customerName:'Saved customer',createdByName:'Saved employee',shipmentDate:'2026-12-15',createdAt:'2026-12-15T01:00:00Z',transportReference:'TRACK-123',remark:'Stored dispatch remark',version:1,lines};
  let detailFails=false,detailDelay=false;
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url()),headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,OPTIONS'};
   if(!url.pathname.startsWith('/orders/'))return route.fallback();
   if(route.request().method()==='OPTIONS')return route.fulfill({headers,status:204});
   if(route.request().method()!=='GET')writes.push(url.pathname);
   if(url.pathname==='/orders/shipment-history'){reads.push(Object.fromEntries(url.searchParams));const org=url.searchParams.get('orgId');return route.fulfill({headers,json:{rows:org==='7'?[row]:[],total:org==='7'?51:0}});}
   if(url.pathname==='/orders/12/shipments'){
    details.push(url.searchParams.get('orgId'));if(detailDelay)await new Promise(resolve=>setTimeout(resolve,600));
    if(detailFails)return route.fulfill({headers,status:500,json:{message:'INTERNAL_ERROR'}});
    return route.fulfill({headers,json:{order:{id:12,orderNumber:'ORD-12',customerOrg:{name:'Saved customer'}},shipments:[{...row,id:'other-shipment',remark:'Other dispatch must stay hidden'},row]}});
   }
   return route.fulfill({headers,status:404,json:{}});
  });
  await page.addInitScript(title=>{window.historyHeading=title;},t.title);
  await page.goto(origin+'/order-shipment-history-test.html?theme='+(width===430?'compact':'standard'));
  await page.getByRole('heading',{name:t.title,exact:true}).waitFor();await page.getByRole('row').filter({hasText:'ORD-12'}).waitFor();
  const month=shipmentHistoryMonth();assert.equal(reads[0].from,month.from.format('YYYY-MM-DD'));assert.equal(reads[0].to,month.to.format('YYYY-MM-DD'));
  assert.equal(await page.locator('[data-search-panel]').count(),1);assert.equal(await page.locator('[data-list-pagination]').count(),1);
  const record=page.locator('[data-record-interaction="open"]').first();assert.equal(await record.getByText('Saved trousers',{exact:true}).count(),0);assert.ok((await record.boundingBox()).height<90,JSON.stringify({language,width,cells:await record.locator('td').evaluateAll(cells=>cells.map(cell=>({text:cell.textContent,width:cell.getBoundingClientRect().width,height:cell.getBoundingClientRect().height})))}));
  assert.equal(await page.getByText('Stored dispatch remark',{exact:true}).count(),0);
  await record.getByRole('button',{name:t.detail,exact:true}).click();const dialog=page.getByRole('dialog');await dialog.getByText('Stored dispatch remark',{exact:true}).waitFor();
  assert.equal(await dialog.getByText('Other dispatch must stay hidden',{exact:true}).count(),0);assert.equal(await dialog.locator('tbody tr').count(),3);assert.equal(await dialog.getByText('Saved shirt',{exact:true}).count(),2);assert.equal(await dialog.getByText('Saved trousers',{exact:true}).count(),1);
  assert.equal(await dialog.getByRole('textbox').count(),0);assert.deepEqual(details,['7']);await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  await page.getByRole('navigation').getByRole('button',{name:'Dispatch'}).click();
  assert.deepEqual(await page.evaluate(()=>window.switchView),{path:'/shipment-management',options:{closeTabId:'/shipment-history'}});
  await record.getByRole('button',{name:'ORD-12'}).click();
  assert.equal(await page.evaluate(()=>window.moves.pop()),'/order/12/shipment-status');
  await record.click();assert.equal(await page.getByRole('dialog').count(),0);await record.dblclick();assert.equal(await page.evaluate(()=>window.moves.at(-1)),'/order/12/shipments?shipmentId=shipment-1');await record.press('Enter');assert.equal(await page.evaluate(()=>window.moves.length),2);assert.equal(await page.getByRole('dialog').count(),0);
  const previous=({ko:'시작일을 이전 달 1일로',en:'Extend start to first day of previous month',vi:'Mở rộng từ ngày đầu tháng trước'})[language];
  await page.getByRole('button',{name:previous,exact:true}).click();
  await page.waitForTimeout(350);assert.equal(reads.at(-1).from,month.from.subtract(1,'month').format('YYYY-MM-DD'));
  await page.evaluate(async()=>{const {emitWorkspaceDataChanged}=await import('/src/utils/workspaceDataEvents.js');emitWorkspaceDataChanged({orgId:7,topics:['order-shipments'],source:'test'});});await page.waitForTimeout(350);assert.equal(reads.at(-1).from,month.from.subtract(1,'month').format('YYYY-MM-DD'));
  await page.locator('[data-search-reset]').click();await page.waitForTimeout(350);assert.equal(reads.at(-1).from,month.from.format('YYYY-MM-DD'));
  detailFails=true;await record.getByRole('button',{name:t.detail,exact:true}).click();await dialog.getByRole('button',{name:t.retry,exact:true}).waitFor();detailFails=false;await dialog.getByRole('button',{name:t.retry,exact:true}).click();await dialog.getByText('Stored dispatch remark',{exact:true}).waitFor();await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  detailDelay=true;await record.getByRole('button',{name:t.detail,exact:true}).click();await page.evaluate(()=>window.switchCompany());await page.waitForTimeout(800);assert.equal(await page.getByRole('dialog').count(),0);assert.equal(await page.getByText('Stored dispatch remark',{exact:true}).count(),0);assert.equal(reads.at(-1).orgId,'8');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Shipment history: common page/search/pagination, month defaults/reset/refresh, exact saved detail, errors and company isolation passed in ko/en/vi desktop/mobile.');
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
