import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';

const html='frontend/dashboard-dialog-layout-test.html',jsx='frontend/dashboard-dialog-layout-test.jsx',port=43547;
assert.ok(!existsSync(html)&&!existsSync(jsx));
writeFileSync(html,'<html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/dashboard-dialog-layout-test.jsx"></script></html>');
writeFileSync(jsx,`import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline,Button}from'@mui/material';import{MemoryRouter}from'react-router-dom';import theme from'/src/theme';import{AppProvider}from'/src/context/AppContext';import Policy from'/src/components/DashboardWidgetPolicy';import Recipients from'/src/components/DashboardRecipientSettings';import PageDialogProvider from'/src/components/PageDialogProvider';import Quantity from'/src/components/QuantityReviewDrawer';
const p=new URLSearchParams(location.search),lang=p.get('lang');function Demo(){const[open,setOpen]=React.useState(false);return <ThemeProvider theme={theme}><CssBaseline/><MemoryRouter><AppProvider><PageDialogProvider><Button onClick={()=>setOpen(true)}>Open</Button>{open&&(p.get('mode')==='quantity'?<Quantity externalId="plan-17" orgId={1} languageCode={lang} headerOrderNo="ORDER-17" headerStyleLabel="Shirt" onClose={()=>setOpen(false)}/>:p.get('mode')==='policy'?<Policy orgId={1} languageCode={lang} onClose={()=>setOpen(false)}/>:<Recipients orgId={1} languageCode={lang} widget={{id:'suspected-errors',label:'Review'}} onClose={()=>setOpen(false)}/>)}</PageDialogProvider></AppProvider></MemoryRouter></ThemeProvider>}createRoot(document.getElementById('root')).render(<Demo/>);`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/dashboard-dialog-layout-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1440,390])for(const mode of ['policy','recipients','quantity']){
  const page=await browser.newPage({viewport:{width,height:850}}),errors=[];let writes=[],release;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/utils/textAcronymLoader*',r=>r.fulfill({contentType:'application/javascript',body:'export const loadTextAcronyms=async()=>[];'}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route(/\/dashboard\/(widget-policy|alert-recipients)\?/,async r=>{
   const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'},req=r.request();
   if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});
   if(req.method()==='PUT'){writes.push(req.postDataJSON());await new Promise(resolve=>release=resolve);return r.fulfill({headers,json:{revision:1}});}
   return r.fulfill({headers,json:mode==='policy'?{revision:0,roles:Object.fromEntries(['notifications','suspected-errors','work-requests','approvals'].map(id=>[id,['ADMIN','ACCOUNTANT','OPERATOR']]))}:{revision:0,uncodedRoles:['ADMIN'],handledRoles:['ADMIN']}});
  });
  await page.route('**/assignment-plans/plan-17/quantity-review?*',r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{plannedQuantity:170,producedQuantity:120,recordedTotalQuantity:125,processTotals:[],workRecords:[]}}));
  await page.goto(`http://127.0.0.1:${port}/dashboard-dialog-layout-test.html?lang=${lang}&mode=${mode}`);await page.getByRole('button',{name:'Open',exact:true}).click();
  if(mode==='quantity'){const drawer=page.locator('.MuiDrawer-paper');await drawer.locator('[data-dashboard-metrics]').waitFor();for(const value of ['170','120','125'])assert.equal(await drawer.getByText(value,{exact:true}).count(),1);assert.equal(await drawer.evaluate(n=>n.scrollWidth>n.clientWidth+1),false);await drawer.getByRole('button',{name:{ko:'\uB2EB\uAE30',en:'Close',vi:'\u0110\u00F3ng'}[lang],exact:true}).click();await drawer.waitFor({state:'hidden'});assert.deepEqual(errors,[]);await page.close();continue;}
  const dialog=page.getByRole('dialog'),close=dialog.getByRole('button',{name:{ko:'닫기',en:'Close',vi:'Đóng'}[lang],exact:true});await dialog.getByRole('checkbox').first().waitFor();
  assert.equal(await close.count(),1);assert.equal(await dialog.evaluate(n=>n.scrollWidth>n.clientWidth+1),false);
  const box=await close.boundingBox(),title=await dialog.getByRole('heading').first().boundingBox();assert.ok(box.y<title.y+title.height+12);
  await close.click();await dialog.waitFor({state:'hidden'});assert.equal(writes.length,0);await page.getByRole('button',{name:'Open',exact:true}).click();await dialog.getByRole('checkbox').first().waitFor();
  await dialog.getByRole('checkbox').first().uncheck();await dialog.getByRole('button',{name:{ko:'저장',en:'Save',vi:'Lưu'}[lang],exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[role="dialog"] button[aria-label]')?.disabled);assert.equal(await close.isDisabled(),true);await page.keyboard.press('Escape');assert.equal(await dialog.isVisible(),true);
  assert.equal(writes.length,1);release();await dialog.waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS dashboard settings: ko/en/vi PC/mobile, title/close alignment, no overflow, close without writes, original revision payload, pending-save close lock and successful save.');
}finally{await browser?.close();server.kill();for(const p of [html,jsx])if(existsSync(p))unlinkSync(p);}
