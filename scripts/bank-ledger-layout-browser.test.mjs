import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';

const file='frontend/bank-ledger-layout-test.html',port=43617;
assert.ok(!existsSync(file));
writeFileSync(file,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import{appThemes}from'/src/theme';import BankLedger from'/src/pages/App/BankLedger';
createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme:appThemes[new URLSearchParams(location.search).get('theme')||'standard']},React.createElement(CssBaseline),React.createElement(MemoryRouter,null,React.createElement('div',{'data-workspace-viewport':true,style:{height:'calc(100dvh - 106px)',marginTop:106,overflow:'auto'}},React.createElement(BankLedger)))));</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<150;i++){try{if((await fetch(`http://127.0.0.1:${port}/bank-ledger-layout-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const theme of ['standard','compact'])for(const viewport of [{width:1718,height:1237},{width:1280,height:900},{width:390,height:844}]){
  const page=await browser.newPage({viewport}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const stub=(pattern,body)=>page.route(pattern,r=>r.request().url().includes('review-original')?r.continue():r.fulfill({contentType:'application/javascript',body}));
  await stub('**/src/context/AuthContext.jsx*','export const useAuth=()=>({activeOrgId:1,activeOrgRole:"ADMIN",user:{id:1}});');
  await stub('**/src/context/LanguageContext.jsx*',`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'en'});export const useLanguage=()=>({languageCode:'en'});`);
  await stub('**/src/context/AppContext.jsx*','const a={navigateToPath:()=>{},showNotification:()=>{},markTabChanged:()=>{},clearTabChanged:()=>{},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{}};export const useOptionalAppActions=()=>a;export const useAppActions=()=>a;export const useAppState=()=>({});');
  await stub('**/src/components/PageDialogProvider.jsx*','export const getDiscardChangesMessage=()=>"Discard?";export const usePageDialogs=()=>({confirm:async()=>false,prompt:async()=>null,alert:async()=>{}});');
  await stub('**/src/hooks/useWorkspaceRefreshOnEvent.js*','export default ()=>{};');
  await stub('**/src/utils/apiClient.js*',"export * from '/src/utils/apiClient.js?review-original';export const buildQueryString=q=>'?'+new URLSearchParams(q);export const requestJSON=url=>new Promise(resolve=>{window.entryReads=(window.entryReads||0)+1;window.resolveEntries=resolve;});");
  await page.goto(`http://127.0.0.1:${port}/bank-ledger-layout-test.html?theme=${theme}`);
  await page.waitForFunction(()=>typeof window.resolveEntries==='function').catch(async e=>{throw Error(e.message+' '+errors.join('; ')+' '+await page.locator('body').innerText());});
  const frame=page.locator('.app-page-content [data-result-viewport]');await frame.waitFor();
  const geometry=()=>frame.evaluate(el=>{const r=el.getBoundingClientRect(),layout=el.closest('.app-page-layout'),workspace=el.closest('[data-workspace-viewport]');return {height:r.height,bottom:r.bottom,expectedBottom:workspace.getBoundingClientRect().bottom-parseFloat(getComputedStyle(layout).paddingBottom)};});
  const settle=async()=>{await page.waitForTimeout(150);const g=await geometry();assert.ok(Math.abs(g.bottom-g.expectedBottom)<3,JSON.stringify({theme,viewport,g}));return g;};
  const loading=await settle();
  await page.evaluate(()=>window.resolveEntries({accounts:[{id:'bank',displayName:'MB(VND)',currencyCode:'VND'}],rows:Array.from({length:100},(_,i)=>({id:'entry'+i,accountId:'bank',accountName:'MB(VND)',transactionDate:'2026-12-16',direction:'OUT',currencyCode:'VND',amount:'100',counterpartyName:'Vendor',createdByName:'Accountant',accountingCode:null,settlementLines:[]})),hasMore:true}));
  await page.locator('[data-ledger-amount]').first().waitFor();const loaded=await settle();assert.ok(Math.abs(loading.height-loaded.height)<2,'loading and rows keep the same frame');
  assert.ok(await frame.locator('.MuiTableContainer-root').evaluate(el=>el.scrollHeight>el.clientHeight),'long results scroll inside the table');
  await page.getByRole('button',{name:'Hide filters',exact:true}).click();const collapsed=await settle();assert.ok(collapsed.height>loaded.height,'collapsing filters grows the table');
  await page.setViewportSize({...viewport,height:viewport.height+150});const resized=await settle();assert.ok(Math.abs(resized.height-collapsed.height-150)<3,'height follows window resize');
  const footer=await frame.locator('[data-list-pagination]').boundingBox();assert.ok(footer.y+footer.height<=resized.bottom+1,'pagination remains inside the visible frame');
  for(const count of [0,1]){const reads=await page.evaluate(()=>window.entryReads);await page.getByRole('button',{name:count?'Previous':'Next',exact:true}).click();await page.waitForFunction(before=>window.entryReads>before,reads);await page.evaluate(count=>window.resolveEntries({accounts:[{id:'bank',displayName:'MB(VND)',currencyCode:'VND'}],rows:count?[{id:'single',accountId:'bank',accountName:'MB(VND)',transactionDate:'2026-12-16',direction:'OUT',currencyCode:'VND',amount:'100',counterpartyName:'Vendor',createdByName:'Accountant',accountingCode:null,settlementLines:[]}]:[],hasMore:false}),count);if(count)await page.locator('[data-ledger-amount]').first().waitFor();else await page.locator('[data-table-status=empty]').waitFor();const short=await settle();assert.ok(Math.abs(short.height-resized.height)<2,'empty and short pages keep the available height');}
  if(theme==='standard'&&viewport.width===1718){
   await page.getByRole('button',{name:'Show filters',exact:true}).click();
   const before=await page.evaluate(()=>window.entryReads);
   const input=page.locator('[data-text-case="preserve"] input').first();
   await input.pressSequentially('garment',{delay:20});
   await page.waitForTimeout(350);
   assert.equal(await page.evaluate(()=>window.entryReads),before+1,'a typing burst triggers one ledger read');
  }
  assert.deepEqual(errors,[]);await page.close();console.log('PASS ledger available height, loading/rows, filters, resize and pagination',theme,viewport.width);
 }
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
