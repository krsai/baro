import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {shippingText} from '../frontend/src/constants/shippingRequests.js';
const file='frontend/shipping-rejection-test.html',port=43573;
assert.ok(!existsSync(file));
writeFileSync(file,`<html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter,Routes,Route,useNavigate}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import{createAppTheme}from'/src/theme';const theme=createAppTheme(new URLSearchParams(location.search).get('theme')||'standard');import Page from'/src/pages/App/ShippingRequests';import PageDialogProvider from'/src/components/PageDialogProvider';import'/src/styles/form.css';
function Root(){window.nav=useNavigate();return React.createElement(PageDialogProvider,null,React.createElement('button',{onClick:()=>window.nav('/shipping')},'List'),React.createElement(Routes,null,React.createElement(Route,{path:'/shipping',element:React.createElement(Page)}),React.createElement(Route,{path:'/shipping/:jobId',element:React.createElement(Page)})));}createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,{initialEntries:['/shipping']},React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(Root))));
</script></html>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/shipping-rejection-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const width of [1440,390])for(const orgType of ['SERVICE','BRAND']){
  const page=await browser.newPage({viewport:{width,height:1050},hasTouch:width===390}),errors=[],writes=[],t=shippingText[lang];page.setDefaultTimeout(20000);page.setDefaultNavigationTimeout(60000);page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useAuth=()=>({activeOrgId:7,activeOrgType:'${orgType}'});`}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const a={showNotification(){},setUnsavedChangesGuard(){},clearUnsavedChangesGuard(){},markTabChanged(){},clearTabChanged(){},navigateToPath(path){window.nav(path);},closeTab(id){window.closedTab=id;}};export const useAppActions=()=>a;'}));
  await page.route('**/text-acronyms',r=>r.fulfill({json:{revision:0,entries:[]}}));
  const job={id:'job1',number:'JOB-000001',orgId:7,requestCreatedByOrgId:7,mode:'ROAD',receiptStatus:'ACCEPTED',status:'DRAFT',version:1,bills:[],documents:[],data:{customer:{id:11,name:'CUSTOMER'},origin:'Hanoi',destination:'Seoul',shipper:'Sender',consignee:'Buyer',cargo:'Garment'}};
  let deleted=false,failDelete=true;
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,DELETE,OPTIONS','Access-Control-Allow-Headers':'*'};
  await page.route('**/freight/**',async r=>{const req=r.request();if(req.method()==='OPTIONS')return r.fulfill({headers});const p=new URL(req.url()).pathname.split('/freight/')[1];let json;
   if(p==='options')json=[];else if(p==='transport-jobs/options')json={forwarder:{id:7,name:'DEX'},employees:[],currencies:[]};else if(p==='transport-jobs')json={rows:deleted?[]:[job],total:deleted?0:1};else if(p==='transport-jobs/job1')json=job;else throw Error('Unexpected '+p);return r.fulfill({headers,json});});
  await page.route('**/shipping-requests/job1*',async r=>{const req=r.request();if(req.method()==='OPTIONS')return r.fulfill({headers});const body=req.postDataJSON();writes.push({method:req.method(),body});
   assert.equal(req.method(),'DELETE','no reject prerequisite or unrelated writes');
   if(failDelete){failDelete=false;return r.fulfill({headers,status:503,json:{error:'TEMPORARY'}});}deleted=true;return r.fulfill({headers,json:{id:job.id,deleted:true}});});
  if(orgType==='BRAND')await page.route('**/shipping-requests**',async r=>{
   const req=r.request(),path=new URL(req.url()).pathname;if(req.method()==='OPTIONS')return r.fulfill({headers});
   if(req.method()==='DELETE'){writes.push({method:'DELETE',body:req.postDataJSON()});if(failDelete){failDelete=false;return r.fulfill({headers,status:503,json:{error:'TEMPORARY'}});}deleted=true;return r.fulfill({headers,json:{id:job.id,deleted:true}});}
   return r.fulfill({headers,json:path.endsWith('/options')?{self:{id:7,name:'BRAND'},customers:[],forwarders:[]}:[...(deleted?[]:[{...job,company:'DEX',receiptStatus:'ACCEPTED',request:{mode:'ROAD',status:'DRAFT',data:job.data}}])]});
  });
  await page.goto(`http://127.0.0.1:${port}/shipping-rejection-test.html?theme=${theme}`);
  const row=page.locator('[data-shipping-row=job1]');await row.waitFor();assert.ok((await row.locator('td').first().textContent()).includes(t.ACCEPTED));
  const remove=orgType==='BRAND'?row.getByRole('button',{name:t.deleteUnused,exact:true}):row.getByRole('button',{name:t.deleteUnused+' '+job.number,exact:true});
  assert.equal(await remove.isDisabled(),false);assert.equal(await page.locator('[data-shipping-reject]').count(),0);
  const activate=async target=>{if(width===390)await target.tap();else if(theme==='compact'){await target.focus();await target.press('Enter');}else await target.click();};
  const confirm=page.locator('[data-page-confirmation]');await activate(remove);await confirm.getByRole('button').first().click();assert.equal(writes.length,0);
  await activate(remove);await confirm.getByRole('button').last().click();await page.waitForFunction(()=>!document.querySelector('[data-page-confirmation]'));await page.waitForTimeout(150);assert.equal(deleted,false);assert.ok(await row.isVisible());
  await activate(remove);await confirm.getByRole('button').last().click();await row.waitFor({state:'hidden'});assert.equal(deleted,true);assert.deepEqual(writes[0],writes[1]);assert.ok(writes.every(write=>write.method==='DELETE'));assert.equal(job.receiptStatus,'ACCEPTED');assert.deepEqual(errors,[]);
  await page.close();console.log('PASS direct unused shipment deletion, confirm/cancel and exact retry',lang,theme,width,orgType);

 }
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
