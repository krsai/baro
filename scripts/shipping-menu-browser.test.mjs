import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const fixture='frontend/shipping-menu-acceptance.html',port=43434;assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter,Routes,Route}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import{createAppTheme}from'/src/theme';const theme=createAppTheme(new URLSearchParams(location.search).get('theme'));import Layout from'/src/layouts/MainLayout.jsx';createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(MemoryRouter,{initialEntries:['/shipping']},React.createElement(Routes,null,React.createElement(Route,{element:React.createElement(Layout)},React.createElement(Route,{path:'/shipping',element:React.createElement('h1',null,'Shipping content')}))))));</script></body></html>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/shipping-menu-acceptance.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const themeName of ['standard','compact'])for(const lang of ['ko','en','vi'])for(const type of ['MANUFACTURER','SERVICE','BRAND']){
  const page=await browser.newPage({viewport:{width:1440,height:1000},hasTouch:true}),errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`const profile={entryType:'ORG',orgId:7,orgType:'${type}',orgRole:'ADMIN',orgName:'Test company',employeeName:'Admin',employeeId:1};export const useAuth=()=>({activeOrgId:7,activeOrgType:'${type}',activeProfile:profile,accessProfile:profile,isAuthenticated:true,user:{},signOut:()=>{}});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:"const actions=new Proxy({},{get:()=>()=>{}}),state={sidebarOpen:true,openTabs:[{id:'/shipping',path:'/shipping',label:'Transport'}],notification:null};export const useAppActions=()=>actions;export const useAppState=()=>state;"}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}',setLanguageCode:()=>{}});`}));
  const headers={'Access-Control-Allow-Origin':'*'};
  for(const endpoint of ['work-time/pending-count','material-items/registration-requests','inventory-entry/approvals'])await page.route('**/'+endpoint+'?*',r=>r.fulfill({headers,json:{total:0}}));
  await page.route('**/approval-reviews?*',r=>r.fulfill({headers,json:{total:0}}));
  for(const path of ['expense-deletion-requests','change-approval-requests','customers','org-memberships'])await page.route('**/'+path+'?*',r=>r.fulfill({headers,json:[]}));
  await page.route('**/system/onboarding-requests',r=>r.fulfill({headers,json:{pendingCompanyRequests:[]}}));
  const checkBadge=type==='MANUFACTURER'&&lang==='ko'&&themeName==='standard';
  let counts=0;
  if(checkBadge)await page.route('**/customers?*',r=>{
   if(r.request().method()==='GET'&&new URL(r.request().url()).searchParams.has('countOnly'))counts++;
   return r.fulfill({headers:{...headers,'Access-Control-Allow-Headers':'*'},json:{total:1}});
  });
  await page.goto(`http://127.0.0.1:${port}/shipping-menu-acceptance.html?theme=${themeName}`,{timeout:90000});
  const [name,old]=await page.evaluate(async lang=>{const {getUiMessage}=await import('/src/constants/uiMessages.js');return [getUiMessage('menu.transportList','Transport',lang),getUiMessage('menu.transportExchange','Transport exchange',lang)];},lang);
  assert.equal(name.toLowerCase(),{ko:'운송',en:'Transport',vi:'Vận chuyển'}[lang].toLowerCase());
  const drawer=page.locator('.MuiDrawer-paper:visible');
  const logisticsLabel=await page.evaluate(async ({lang,type})=>{const {getUiMessage}=await import('/src/constants/uiMessages.js');return getUiMessage(type==='MANUFACTURER'?'menu.dispatchTransport':'menu.logistics','Logistics',lang);},{lang,type});
  await drawer.getByText(logisticsLabel,{exact:true}).waitFor();
  if(checkBadge){
   await page.waitForTimeout(400);assert.equal(counts,1,'initial quotation badge count');
   await page.evaluate(async()=>{
    const {emitWorkspaceDataChanged}=await import('/src/utils/workspaceDataEvents.js');
    for(const topic of ['orders','styles','customers'])emitWorkspaceDataChanged({orgId:7,topics:[topic]});
   });
   await page.waitForTimeout(400);assert.equal(counts,2,'one additional count for three related events');
   await page.evaluate(async()=>{const {emitWorkspaceDataChanged}=await import('/src/utils/workspaceDataEvents.js');emitWorkspaceDataChanged({orgId:8,topics:['orders']});});
   await page.waitForTimeout(200);assert.equal(counts,2,'ignore other companies');
  }
  assert.equal(await drawer.getByText(name,{exact:true}).isVisible(),false,'direct entry must not expand its menu group');
  await drawer.getByText(logisticsLabel,{exact:true}).click();
  await drawer.getByText(name,{exact:true}).waitFor();assert.equal(await drawer.getByText(name,{exact:true}).count(),1);assert.equal(await drawer.getByText(old,{exact:true}).count(),0);
  const logistics=logisticsLabel,inventory=await page.evaluate(async lang=>{const {getUiMessage}=await import('/src/constants/uiMessages.js');return getUiMessage('menu.inventoryMaterials','Inventory & materials',lang);},lang);
  const logisticsGroup=drawer.locator('li').filter({has:page.getByText(logistics,{exact:true})}).first();await drawer.getByText(logistics,{exact:true}).waitFor();assert.equal(await logisticsGroup.getByText(name,{exact:true}).count(),1);
  if(process.argv.includes('--shipping-names-only')){await page.setViewportSize({width:390,height:900});await page.locator('.MuiDrawer-paper:visible').getByText(name,{exact:true}).waitFor();await drawer.getByText(logisticsLabel,{exact:true}).tap();await page.waitForTimeout(150);assert.equal(await drawer.getByText(name,{exact:true}).isVisible(),false);await drawer.getByText(logisticsLabel,{exact:true}).tap();await drawer.getByText(name,{exact:true}).waitFor();assert.deepEqual(errors,[]);await page.close();console.log('PASS shipping request menu naming',lang,type);continue;}
  const labels=await page.evaluate(async lang=>{const {getUiMessage}=await import('/src/constants/uiMessages.js');return ['shipmentManagement','stockManagement','materials','inventoryHistory','materialSettings','inventoryStock','orderShipmentHistory'].map(key=>getUiMessage('menu.'+key,key,lang));},lang);
  assert.equal(await logisticsGroup.getByText(labels[0],{exact:true}).count(),type==='MANUFACTURER'?1:0);
  assert.equal(await logisticsGroup.getByText(labels[6],{exact:true}).count(),0);
  if(type==='MANUFACTURER'){
   await drawer.getByText(inventory,{exact:true}).click();const group=drawer.locator('li').filter({has:page.getByText(inventory,{exact:true})}).first();
   for(const label of labels.slice(1,3))await group.getByText(label,{exact:true}).waitFor();
   assert.equal(await group.getByText(labels[4],{exact:true}).count(),0,'reference data is inside materials');
   for(const label of [labels[3],labels[5]])assert.equal(await group.getByText(label,{exact:true}).count(),0);
   assert.equal(await group.evaluate((el,{a,b})=>{const nodes=[...el.querySelectorAll('.MuiListItemText-primary')];return nodes.findIndex(n=>n.textContent===a)<nodes.findIndex(n=>n.textContent===b);},{a:labels[1],b:labels[2]}),true);
   await drawer.getByText(logistics,{exact:true}).click();await drawer.getByText(name,{exact:true}).waitFor();
  }
  assert.equal(await drawer.getByText(inventory,{exact:true}).count(),type==='MANUFACTURER'?1:0);
  await drawer.getByText(logistics,{exact:true}).click();await drawer.getByText(name,{exact:true}).waitFor({state:'hidden'});await drawer.getByText(logistics,{exact:true}).click();await drawer.getByText(name,{exact:true}).waitFor();
  await page.setViewportSize({width:390,height:900});await page.locator('.MuiDrawer-paper:visible').getByText(name,{exact:true}).waitFor();assert.equal(await page.locator('.MuiDrawer-paper:visible').getByText(old,{exact:true}).count(),0);
  assert.deepEqual(errors,[]);await page.close();console.log('PASS actual shipping menu',lang,type);
 }
}finally{await browser?.close();server.kill();unlinkSync(fixture);}
