import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {factoryLifecycleText,factoryUsageMessage} from '../frontend/src/constants/factoryLifecycle.js';
const file='frontend/factory-lifecycle-test.html',port=43581;
assert.ok(!existsSync(file));
writeFileSync(file,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import{createAppTheme}from'/src/theme';import Page from'/src/pages/App/organization/FactoryBoard';import Dialogs from'/src/components/PageDialogProvider';createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(ThemeProvider,{theme:createAppTheme(new URLSearchParams(location.search).get('theme'))},React.createElement(CssBaseline),React.createElement(Dialogs,null,React.createElement(Page)))));
</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${file.split('/').at(-1)}`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000},hasTouch:width===390}),errors=[],mutations=[],text=factoryLifecycleText[lang];page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>console.log('request failed',r.url(),r.failure()));
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({activeOrgId:7});'}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const actions={setUnsavedChangesGuard(){},clearUnsavedChangesGuard(){},markTabChanged(){},clearTabChanged(){},showNotification(message){window.notices=[...(window.notices||[]),String(message)];},removeNotification(){}};export const useAppActions=()=>actions;'}));
  const rows=[{id:1,name:'USED'},{id:2,name:'EMPTY'},{id:3,name:'STALE'}].map(row=>({...row,orgId:7,isActive:true,updatedAt:'2026-11-30T00:00:00.000Z'}));
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  await page.route('**/text-acronyms',r=>r.fulfill({headers,json:{revision:1,entries:[]}}));
  await page.route('**/factories**',async r=>{const req=r.request();if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});if(req.method()==='GET')return r.fulfill({headers,json:rows});
   const id=Number(new URL(req.url()).pathname.split('/')[2]),body=req.postDataJSON();assert.equal(body.updatedAt,'2026-11-30T00:00:00.000Z');mutations.push({id,method:req.method()});
   if(req.method()==='PATCH'){await new Promise(resolve=>setTimeout(resolve,100));const row=rows.find(row=>row.id===id);row.isActive=body.isActive;return r.fulfill({headers,json:{ok:true,id,isActive:row.isActive,updatedAt:row.updatedAt}});}
   if(id===1)return r.fulfill({headers,status:409,json:{error:'FACTORY_IN_USE',usage:{Employee:2}}});
   if(id===3)return r.fulfill({headers,status:409,json:{error:'FACTORY_CHANGED'}});
   rows.splice(rows.findIndex(row=>row.id===id),1);return r.fulfill({headers,json:{ok:true,deletedFactoryId:id}});
  });
  await page.goto(`http://127.0.0.1:${port}/${file.split('/').at(-1)}?theme=${theme}`);
  const del=id=>page.locator(`[data-factory-delete="${id}"]`),status=id=>page.locator(`[data-factory-status="${id}"]`),activate=async target=>{if(width===390)await target.tap();else if(theme==='compact'){await target.focus();await target.press('Enter');}else await target.click();};
  await del(2).waitFor().catch(e=>{console.log(errors);throw e;});
  const ok={ko:'확인',en:'OK',vi:'Đồng ý'}[lang],cancel={ko:'취소',en:'Cancel',vi:'Hủy'}[lang];
  await activate(del(2));await page.getByRole('dialog').getByRole('button',{name:cancel,exact:true}).click();assert.equal(mutations.length,0);
  await activate(del(1));await page.getByRole('dialog').getByRole('button',{name:ok,exact:true}).click();await page.waitForFunction(value=>window.notices?.includes(value),factoryUsageMessage({Employee:2},lang));assert.equal(await del(1).count(),1);
  await activate(del(3));await page.getByRole('dialog').getByRole('button',{name:ok,exact:true}).click();await page.waitForFunction(value=>window.notices?.includes(value),text.changed);assert.equal(await del(3).count(),1);
  await activate(status(1));await page.getByRole('dialog').getByRole('button',{name:ok,exact:true}).click();await page.waitForFunction(value=>window.notices?.includes(value),text.saved).catch(async error=>{console.log({lang,theme,width,errors,mutations,notices:await page.evaluate(()=>window.notices)});throw error;});await page.getByRole('button',{name:text.resume,exact:true}).waitFor();assert.equal(await del(1).count(),1);
  await activate(status(1));await page.getByRole('dialog').getByRole('button',{name:ok,exact:true}).click();await page.waitForFunction(()=>window.notices?.filter(n=>n===window.notices.at(-1)).length>=2);await page.getByRole('button',{name:text.stop,exact:true}).first().waitFor();
  await activate(del(2));await page.getByRole('dialog').getByRole('button',{name:ok,exact:true}).click();await del(2).waitFor({state:'detached'});assert.equal(mutations.filter(m=>m.id===2).length,1);assert.equal(mutations.filter(m=>m.method==='PATCH').length,2);
  assert.deepEqual(errors,[]);console.log('PASS factory lifecycle',lang,theme,width);await page.close();
 }
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
