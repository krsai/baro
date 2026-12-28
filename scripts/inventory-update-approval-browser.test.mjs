import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {inventoryApprovalText as texts} from '../frontend/src/constants/inventoryApproval.js';
import {inventoryEntryText} from '../frontend/src/constants/inventoryEntry.js';
import {materialItemText} from '../frontend/src/constants/materialItems.js';

const file='frontend/inventory-update-acceptance.html',port=43317,headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
assert.ok(!existsSync(file));
writeFileSync(file,`<!doctype html><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter} from 'react-router-dom';
import {ThemeProvider,CssBaseline} from '@mui/material';import {createAppTheme} from '/src/theme';import {InventoryRows} from '/src/pages/App/inventory/InventoryMovements.jsx';
createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme:createAppTheme(new URLSearchParams(location.search).get('theme'))},React.createElement(CssBaseline),React.createElement(MemoryRouter,null,React.createElement(InventoryRows,{view:'history'}))));
</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore'});let browser;
try{
 for(let i=0;i<80;i++){try{if((await fetch(`http://127.0.0.1:${port}/${file.split('/')[1]}`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const language of ['ko','en','vi'].filter(value=>!process.argv.includes('--vi-only')||value==='vi'))for(const theme of ['standard','compact'])for(const touch of [false,true]){
  const t=texts[language],e=inventoryEntryText[language],m=materialItemText[language],page=await browser.newPage({viewport:{width:touch?390:1440,height:1000},hasTouch:touch}),errors=[],writes=[];
  page.setDefaultTimeout(10000);page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/text-acronyms',r=>r.fulfill({headers,json:{revision:1,entries:[]}}));
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({activeOrgId:1,isAuthenticated:true,accessProfile:{entryType:"ORG",orgType:"MANUFACTURER",orgRole:"ADMIN"}});'}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({});export const useLanguage=()=>({languageCode:${JSON.stringify(language)}});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const noop=()=>{};export const useAppActions=()=>({showNotification:noop,setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop,markTabChanged:noop,clearTabChanged:noop});'}));
  let pending=false,fail=true;
  const row={id:'movement',revision:2,status:'APPROVED',date:'2026-12-01',quantity:'10.0000',remark:'Original',master:{nameEn:'Material',unit:{nameEn:'Each'},baseSnapshot:{code:'MAT'}},attributes:{owner:{name:'Owner'}}};
  await page.route('**/inventory-entry**',r=>{
   const path=new URL(r.request().url()).pathname;
   if(r.request().method()==='OPTIONS')return r.fulfill({headers,status:204});
   if(path.endsWith('/history'))return r.fulfill({headers,json:[{...row,updatePending:pending}]});
   if(path.endsWith('/approvals'))return r.fulfill({headers,json:[]});
   if(path.endsWith('/approval-preview')){assert.equal(new URL(r.request().url()).searchParams.get('operation'),'UPDATE');return r.fulfill({headers,json:{policy:{revision:7},drafter:{id:1,name:'Drafter'},stages:[]}});}
   if(path.endsWith('/update-request')){writes.push(r.request().postDataJSON());if(fail){fail=false;return r.fulfill({headers,status:500,json:{error:'UNKNOWN_RESULT'}});}pending=true;return r.fulfill({headers,json:{id:'approval',status:'PENDING'}});}
   return r.fulfill({headers,json:[]});
  });
  await page.goto(`http://127.0.0.1:${port}/${file.split('/')[1]}?theme=${theme}`);
  const edit=page.getByRole('button',{name:t.edit,exact:true});await edit.waitFor();
  if(touch)await edit.tap();else{await edit.focus();await page.keyboard.press('Enter');}
  let dialog=page.getByRole('dialog',{name:t.UPDATE});await dialog.waitFor();
  await dialog.getByRole('button',{name:t.cancel,exact:true}).click();await dialog.waitFor({state:'hidden'});assert.equal(writes.length,0);
  await edit.click();dialog=page.getByRole('dialog',{name:t.UPDATE});await dialog.waitFor();await dialog.getByRole('textbox',{name:new RegExp('^'+t.quantity+'$','i')}).fill('15');await dialog.getByRole('textbox',{name:new RegExp('^'+e.remark+'$','i')}).fill('Proposed');
  const submit=dialog.getByRole('button',{name:t.submit,exact:true});
  const day=dialog.getByRole('spinbutton').nth(2);
  await day.click();await day.press('Delete');
  assert.ok(await submit.isDisabled(),'an incomplete date must block an update even when the quantity changed');
  await day.fill('02');
  await submit.click();
  await dialog.getByRole('button',{name:m.retry,exact:true}).last().waitFor();assert.equal(await dialog.getByRole('button',{name:t.cancel,exact:true}).isDisabled(),true);assert.equal(await dialog.getByRole('textbox',{name:new RegExp('^'+t.quantity+'$','i')}).isDisabled(),true);
  await dialog.getByRole('button',{name:m.retry,exact:true}).last().click();await dialog.waitFor({state:'hidden'});
  assert.equal(writes.length,2);assert.deepEqual(writes[0],writes[1]);assert.equal(writes[0].approvalRevision,7);assert.equal(writes[0].quantity,'15');assert.equal(writes[0].revision,2);assert.equal(writes[0].date,'2026-12-02');
  await page.waitForFunction(label=>[...document.querySelectorAll('button')].some(button=>button.textContent===label&&button.disabled),t.edit);assert.equal(await edit.isDisabled(),true);assert.equal(await page.getByText('Proposed',{exact:true}).count(),0);assert.deepEqual(errors,[]);
  await page.close();console.log('PASS inventory update '+[language,theme,touch?'touch':'keyboard'].join('/'));
 }
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
