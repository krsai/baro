import {ledgerEvidenceText} from '../frontend/src/constants/ledgerEvidence.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {ENTITY_TEXT} from '../frontend/src/constants/entityProfile.js';
import {bankLedgerMessages} from '../frontend/src/constants/bankLedgerMessages.js';
const fixture=path.resolve('frontend/business-accounts-acceptance.html');assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<!doctype html><html><head><meta charset="UTF-8"></head><body><div id="root"></div><script type="module">
import React from 'react';import{MemoryRouter,useLocation,useNavigate}from'react-router-dom';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import theme from'/src/theme';import Accounts from'/src/components/EntityBankAccounts.jsx';import Ledger from'/src/pages/App/BankLedger.jsx';import Approval from'/src/components/ExpenseApprovalActions.jsx';import Entry from'/src/pages/App/BankLedgerEntry.jsx';
import * as Context from '/src/context/AppContext.jsx';import * as Language from '/src/context/LanguageContext.jsx';import Organization from '/src/pages/App/organization/OrganizationBoard.jsx';const p=new URLSearchParams(location.search);function Screen(){window.testNavigate=useNavigate();const loc=useLocation();return loc.pathname==='/bank-ledger/new'?React.createElement(Entry):p.get('screen')==='organization'?React.createElement(Language.LanguageContext.Provider,{value:{languageCode:'en'}},React.createElement(Context.AppProvider,null,React.createElement(Organization))):p.get('screen')==='approval'?React.createElement(Approval,{requestId:1,version:1,orgId:1,languageCode:p.get('lang')}):p.get('screen')==='ledger'?React.createElement(Ledger):React.createElement(Accounts,{entityId:Number(p.get('entity')||1),languageCode:p.get('lang')});}createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(MemoryRouter,null,React.createElement(Screen))));</script></body></html>`);
const port=43254,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/business-accounts-acceptance.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of (process.env.ACCOUNTS_SERVICE_ONLY?[]:['ko','en','vi'])){
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],writes=[],labels=ENTITY_TEXT[lang],money=bankLedgerMessages[lang];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useAuth=()=>({activeOrgId:1,activeOrgRole:window.testRole||'ADMIN',activeProfile:{orgRole:'ADMIN',orgName:'Company'}});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`const a={showNotification:()=>{},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{},navigateToPath:path=>window.testNavigate(path)};export const useAppActions=()=>a;`}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useLanguage=()=>({languageCode:'${lang}'});`}));
  const currencies=[{id:1,code:'VND'},{id:2,code:'USD'},{id:3,code:'KRW'}];let accounts=[1,1,2,3].map((currencyId,index)=>({id:'a'+index,displayName:'Cash '+index,accountKind:'CASH',currencyId,currency:currencies.find(c=>c.id===currencyId),ledgerAccounts:[{id:'l'+index,openingBalance:'0'}]}));
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  await page.route('**/entities/*/bank-accounts**',r=>{
   if(r.request().method()==='OPTIONS')return r.fulfill({headers,status:204});
   if(r.request().method()==='PUT'){const body=r.request().postDataJSON();writes.push(body);if(body.ids)accounts=body.ids.map(id=>accounts.find(a=>a.id===id));else accounts=accounts.map(a=>a.id===body.id?{...a,...body,currency:currencies.find(c=>c.id===body.currencyId)}:a);return r.fulfill({headers,json:{ok:true}});}
   if(r.request().method()==='POST'){const body=r.request().postDataJSON();writes.push(body);accounts.push({id:'a4',...body,currency:currencies.find(c=>c.id===body.currencyId),ledgerAccounts:[]});return r.fulfill({headers,status:201,json:{id:'a4'}});}
   return r.fulfill({headers,json:{accounts,currencies,revision:'r1',canLedger:true}});
  });
  await page.route('**/text-acronyms*',r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{revision:0,entries:[]}}));
  await page.goto(`http://127.0.0.1:${port}/business-accounts-acceptance.html?lang=${lang}`);
  const rows=page.locator('[data-account-id]');await rows.nth(3).waitFor();assert.equal(await page.getByRole('checkbox').count(),0);assert.equal(await page.getByText(labels.default,{exact:true}).count(),0);
  const handle=page.locator('[data-rfd-drag-handle-draggable-id="a0"]');await handle.focus();await page.keyboard.press('Space');await page.waitForTimeout(100);await page.keyboard.press('ArrowDown');await page.waitForTimeout(100);await page.keyboard.press('Space');await page.waitForTimeout(150);
  assert.deepEqual(await rows.evaluateAll(nodes=>nodes.map(n=>n.dataset.accountId)),['a1','a0','a2','a3']);assert.equal(writes.length,0);
  await page.getByRole('button',{name:{ko:'순서 저장',en:'Save order',vi:'Lưu thứ tự'}[lang],exact:true}).click();await page.waitForTimeout(200);assert.deepEqual(writes[0].ids,['a1','a0','a2','a3']);
  if(lang==='ko'){
   await page.waitForTimeout(500);
   const from=await page.locator('[data-rfd-drag-handle-draggable-id="a1"]').boundingBox(),to=await page.locator('[data-account-id="a3"]').boundingBox();
   await page.mouse.move(from.x+from.width/2,from.y+from.height/2);await page.mouse.down();await page.mouse.move(from.x+from.width/2,from.y+from.height/2+8);await page.waitForFunction(()=>document.querySelector('[data-account-id="a1"]')?.style.position==='fixed');await page.mouse.move(from.x+from.width/2,to.y+to.height/2,{steps:20});await page.waitForTimeout(200);await page.mouse.up();await page.waitForFunction(()=>Array.from(document.querySelectorAll('[data-account-id]')).map(n=>n.dataset.accountId).join(',')==='a0,a2,a3,a1');
   assert.deepEqual(await rows.evaluateAll(nodes=>nodes.map(n=>n.dataset.accountId)),['a0','a2','a3','a1']);
   await page.getByRole('button',{name:'순서 저장',exact:true}).click();await page.waitForTimeout(200);
  }
  await page.getByRole('button',{name:labels.add,exact:true}).press('Enter');const dialog=page.getByRole('dialog');
  assert.equal(await dialog.getByRole('textbox',{name:labels.bank,exact:false}).count(),1);assert.equal(await dialog.getByRole('textbox',{name:labels.number,exact:false}).count(),1);assert.equal(await dialog.getByRole('textbox',{name:labels.holder,exact:false}).count(),1);assert.equal(await dialog.getByRole('checkbox').count(),1);const primary=dialog.getByRole('checkbox');await primary.focus();await primary.press('Space');assert.equal(await primary.isChecked(),true);await primary.press('Space');assert.equal(await primary.isChecked(),false);
  await dialog.getByLabel({ko:'구분',en:'Type',vi:'Loại'}[lang],{exact:true}).click();await page.getByRole('option',{name:{ko:'현금',en:'Cash',vi:'Tiền mặt'}[lang],exact:true}).click();
  await dialog.getByLabel(new RegExp({ko:'계좌명',en:'Account name',vi:'Tên tài khoản'}[lang],'i')).fill('VND cash extra');
  assert.equal(await dialog.getByLabel(money.openingDate,{exact:true}).count(),0);assert.equal(await dialog.getByLabel(money.openingBalance).count(),0);
  await dialog.getByRole('button',{name:labels.save,exact:true}).click();await dialog.waitFor({state:'hidden'});assert.equal(writes.at(-1).accountKind,'CASH');assert.equal(writes.at(-1).currencyId,1);assert.notEqual(writes.at(-1).isDefault,true,'cash must not become the primary bank account');assert.equal('isActive' in writes.at(-1),false);
  await page.locator('[data-account-id="a0"]').getByRole('button',{name:labels.edit,exact:true}).click();
  assert.equal(await dialog.getByLabel({ko:'구분',en:'Type',vi:'Loại'}[lang],{exact:true}).getAttribute('aria-disabled'),null);
  await dialog.getByLabel({ko:'구분',en:'Type',vi:'Loại'}[lang],{exact:true}).click();await page.getByRole('option',{name:{ko:'은행',en:'Bank',vi:'Ngân hàng'}[lang],exact:true}).click();
  await dialog.getByLabel(labels.currency,{exact:true}).click();await page.getByRole('option',{name:'USD',exact:true}).click();await dialog.getByRole('textbox',{name:labels.bank,exact:false}).fill('VCB');await dialog.getByRole('textbox',{name:labels.number,exact:false}).fill('001234');await dialog.getByRole('textbox',{name:labels.holder,exact:false}).fill('DEX LOGIS');
  await dialog.getByRole('button',{name:labels.save,exact:true}).click();await dialog.waitFor({state:'hidden'});assert.equal(writes.at(-1).id,'a0');assert.equal(writes.at(-1).accountKind,'BANK');assert.equal(writes.at(-1).currencyId,2);assert.equal(writes.at(-1).accountHolder,'DEX LOGIS');assert.equal(accounts.length,5);assert.equal(accounts.find(a=>a.id==='a0').ledgerAccounts[0].id,'l0');
  await page.locator('[data-account-id="a1"]').getByRole('button',{name:labels.edit,exact:true}).click();assert.equal(await dialog.getByLabel({ko:'구분',en:'Type',vi:'Loại'}[lang],{exact:true}).getAttribute('aria-disabled'),null);await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  await page.addInitScript(()=>{window.testRole='ACCOUNTANT';});await page.reload();await page.locator('[data-account-id="a0"]').waitFor();assert.equal(await page.getByRole('button',{name:labels.add,exact:true}).isDisabled(),true);assert.equal(await page.locator('[data-account-id="a0"]').getByRole('button',{name:labels.edit,exact:true}).isDisabled(),true);assert.equal(await page.locator('[data-rfd-drag-handle-draggable-id]').count(),0);
  for(const role of ['ACCOUNTANT','OPERATOR']){
   await page.addInitScript(value=>{window.testRole=value;},role);
   await page.goto(`http://127.0.0.1:${port}/business-accounts-acceptance.html?lang=${lang}&entity=2`);
   await page.locator('[data-account-id="a0"]').waitFor();
   assert.equal(await page.getByRole('button',{name:labels.add,exact:true}).isEnabled(),true);
   await page.locator('[data-account-id="a0"]').getByRole('button',{name:labels.edit,exact:true}).click();
   await dialog.getByRole('textbox',{name:labels.number,exact:false}).fill('access-'+role);
   await dialog.getByRole('button',{name:labels.save,exact:true}).click();await dialog.waitFor({state:'hidden'});
   assert.equal(writes.at(-1).accountNumber,'access-'+role);
   await page.locator('[data-rfd-drag-handle-draggable-id]').first().waitFor();
  }
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  const et=ledgerEvidenceText[lang];
  let approved=false;await page.route('**/expense-requests/1/approval?*',r=>{if(r.request().method()==='POST')approved=true;return r.fulfill({headers,json:{version:1,steps:[{id:'s1',position:1,employee:{name:'Approver'},approved}],approved,canApprove:!approved}});});
  await page.goto(`http://127.0.0.1:${port}/business-accounts-acceptance.html?lang=${lang}&screen=approval`);await page.getByRole('button',{name:et.approve,exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:et.approve,exact:true}).click();await page.getByText(et.approved,{exact:true}).first().waitFor();
  assert.deepEqual(errors,[]);await page.close();
 }
 const service=await browser.newPage({viewport:{width:1440,height:1000}}),serviceErrors=[],requested=[];let fail=true;
 service.on('pageerror',e=>serviceErrors.push(e.message));
 await service.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from'/node_modules/.vite/deps/react.js';let org=1;const listeners=new Set();window.switchCompany=()=>{org=1845;listeners.forEach(fn=>fn());};export const useAuth=()=>{const id=React.useSyncExternalStore(fn=>{listeners.add(fn);return()=>listeners.delete(fn);},()=>org);return{isAuthenticated:true,accessProfile:{entryType:'ORG',orgRole:'ADMIN',orgType:id===1?'MANUFACTURER':'SERVICE'},activeOrgId:id,activeOrgRole:'ADMIN',activeProfile:{orgType:id===1?'MANUFACTURER':'SERVICE',orgRole:'ADMIN'},updateActiveProfile:()=>{}};};`}));
 const serviceHeaders={'Access-Control-Allow-Origin':'*'};
 await service.route('**/organizations/primary*',r=>{const id=Number(new URL(r.request().url()).searchParams.get('orgId'));return r.fulfill({headers:serviceHeaders,json:{id,name:id===1?'BARO GARMENT':'DEX LOGIS',type:id===1?'MANUFACTURER':'SERVICE',code:id===1?'BARO':'DEXLOG'}});});
 await service.route('**/employees**',r=>r.fulfill({headers:serviceHeaders,json:[]}));
 await service.route('**/entities/*/bank-accounts*',r=>{const url=new URL(r.request().url());requested.push({entity:Number(url.pathname.split('/')[2]),org:Number(url.searchParams.get('orgId'))});return r.fulfill({headers:serviceHeaders,status:fail?503:200,json:fail?{error:'temporary failure'}:{accounts:[],currencies:[{id:1,code:'USD'},{id:2,code:'VND'},{id:3,code:'KRW'}]}});});
 await service.goto(`http://127.0.0.1:${port}/business-accounts-acceptance.html?screen=organization`);
 await service.getByRole('button',{name:'Reload',exact:true}).waitFor({timeout:10000}).catch(async error=>{console.log(JSON.stringify({serviceErrors,requested,body:(await service.locator('body').innerText()).slice(0,1800)}));throw error;});assert.equal(await service.getByRole('button',{name:ENTITY_TEXT.en.add,exact:true}).isDisabled(),true);
 fail=false;await service.getByRole('button',{name:'Reload',exact:true}).click();await service.waitForFunction(()=>!document.querySelector('[role=progressbar]'));
 await service.evaluate(()=>window.switchCompany());
 await service.waitForFunction(()=>Array.from(document.querySelectorAll('input')).some(n=>n.value==='DEX LOGIS'));
 await service.setViewportSize({width:390,height:844});
  const tabs=service.locator('.MuiToggleButtonGroup-root[data-focus-next=group]').first();
  await tabs.waitFor();
  assert.ok(await tabs.evaluate(group=>{
    const box=group.getBoundingClientRect();
    return [...group.querySelectorAll('button')].every(button=>{
      const rect=button.getBoundingClientRect();
      return rect.left>=0&&rect.right<=innerWidth+1&&rect.top>=box.top-1&&rect.bottom<=box.bottom+1&&rect.height>=36;
    });
  }), 'Mobile organization tabs must fit inside the toolbar group');
 await service.setViewportSize({width:1440,height:1000});
 await service.getByRole('button',{name:ENTITY_TEXT.en.add,exact:true}).click();const serviceDialog=service.getByRole('dialog');
 await serviceDialog.getByLabel(ENTITY_TEXT.en.currency,{exact:true}).click();
 for(const currency of ['USD','VND','KRW'])await service.getByRole('option',{name:currency,exact:true}).waitFor();
 assert.ok(requested.some(r=>r.entity===1845&&r.org===1845));assert.ok(requested.every(r=>r.entity===r.org));assert.deepEqual(serviceErrors,[]);await service.close();
 console.log('Business accounts: ko/en/vi accounts and ordering; failed loading blocks empty registration and retries; BARO to DEX switch reloads scoped entity and shared USD/VND/KRW choices.');
}finally{await browser?.close();server.kill();if(existsSync(fixture))unlinkSync(fixture);}
