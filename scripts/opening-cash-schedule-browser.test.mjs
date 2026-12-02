import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {ledgerBalanceText} from '../frontend/src/constants/ledgerBalance.js';
import {cashScheduleText} from '../frontend/src/constants/cashSchedule.js';
const html=path.resolve('frontend/opening-schedule-test.html'),jsx=html.replace('.html','.jsx');
assert.ok(!existsSync(html)&&!existsSync(jsx));
writeFileSync(html,'<html><body><div id="root"></div><script type="module" src="/opening-schedule-test.jsx"></script></body></html>');
writeFileSync(jsx,`import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider}from'@mui/material';import theme from'/src/theme';import History from'/src/components/AccountingOpeningHistory';import{LanguageContext}from'/src/context/LanguageContext';import{setRequestContext}from'/src/utils/apiClient';setRequestContext({orgId:1,userEmail:'admin@example.test',accessToken:'test-token'});const lang=new URLSearchParams(location.search).get('lang');createRoot(document.getElementById('root')).render(<ThemeProvider theme={theme}><LanguageContext.Provider value={{languageCode:lang}}><History orgId={1} languageCode={lang} active onChanged={()=>{}} onLocked={()=>{}}/></LanguageContext.Provider></ThemeProvider>);`);
const port=43329,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});
let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/opening-schedule-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[],writes=[],t=cashScheduleText[lang];let date='2026-12-15',revision=1;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const actions={showNotification:()=>{},removeNotification:()=>{},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{}};export const useAppActions=()=>actions;export const useOptionalAppActions=()=>actions;'}));
  await page.route('**/*',r=>{
   const url=new URL(r.request().url()),headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
   if(r.request().method()==='OPTIONS')return r.fulfill({headers,status:204});
   if(url.pathname==='/text-acronyms')return r.fulfill({headers,json:{revision:1,entries:[]}});
   if(url.pathname==='/bank-ledger/opening/history')return r.fulfill({headers,json:{hasMore:false,rows:[{id:'opening',source:'ARAP',side:'AR',date:'2026-11-01',party:'Customer',code:'SALE',reference:'',treatment:'OPENING',currencyCode:'USD',amount:'100',remaining:'75',reason:'Prior debt',scheduledDate:date,scheduleRevision:revision,matched:true}]}});
   if(url.pathname==='/bank-ledger/opening/opening/schedule'){
    writes.push(r.request().postDataJSON());date=writes.at(-1).scheduledDate;revision=2;
    return r.fulfill({headers,status:writes.length===1?503:200,json:writes.length===1?{error:'temporary'}:{id:'saved'}});
   }
   return r.fallback();
  });
  await page.goto(`http://127.0.0.1:${port}/opening-schedule-test.html?lang=${lang}`);
  await page.getByRole('button',{name:t.edit,exact:true}).click();
  const dialog=page.getByRole('dialog').last();
  await dialog.locator('.MuiInputAdornment-root button').click();
  await page.getByRole('gridcell',{name:'20',exact:true}).click();
  await dialog.getByRole('button',{name:t.save,exact:true}).click();
  await dialog.getByRole('button',{name:ledgerBalanceText[lang].retry,exact:true}).waitFor();
  assert.equal(await dialog.locator('input').isDisabled(),true);
  await dialog.getByRole('button',{name:ledgerBalanceText[lang].retry,exact:true}).click();
  await dialog.waitFor({state:'hidden',timeout:5000}).catch(async e=>{console.error({lang,writes,errors,dialog:await dialog.innerText()});throw e;});
  assert.deepEqual(writes[0],writes[1]);assert.equal(writes[0].scheduledDate,'2026-12-20');assert.equal(writes[0].revision,1);assert.ok(writes[0].clientKey);
  await page.getByRole('cell',{name:'2026-12-20',exact:true}).waitFor();
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS opening date edits: ko/en/vi desktop/mobile, real date picker, partial balances and identical retries after unknown results.');
}finally{await browser?.close();server.kill();for(const f of [html,jsx])if(existsSync(f))unlinkSync(f);}
