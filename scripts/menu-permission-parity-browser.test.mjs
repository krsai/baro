import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {actualCompanyMenuBlueprint} from './helpers/company-menu-fixture.mjs';
const file='frontend/menu-permission-parity-test.html',port=43619;
assert.ok(!existsSync(file));
writeFileSync(file,`<!doctype html><meta charset="utf-8"><div id="root"></div><script type="module">
import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import theme from'/src/theme';import Board from'/src/pages/App/system/AccessPolicyBoard';import{MenuBlueprintContext}from'/src/context/MenuBlueprintContext';import{companyMenuBlueprint,filterVisibleCompanyMenu}from'/src/utils/companyMenuContract.mjs';import{canAccessPath,resolveFeatureByPath}from'/src/utils/accessControl.js';import{getDefaultRoleAccessPolicy,ROLE_ACCESS_POLICY_SCHEMA_VERSION}from'/src/utils/roleAccessPolicyCore.mjs';import{getUiMessage}from'/src/constants/uiMessages';
const original=${JSON.stringify(actualCompanyMenuBlueprint(true))},lang=new URLSearchParams(location.search).get('lang'),translate=key=>getUiMessage(key,key,lang),localize=nodes=>nodes.map(node=>({...node,label:translate(node.label),...(node.children?{children:localize(node.children)}:{})})),nodes=localize(original);
const flat=nodes=>nodes.flatMap(node=>node.children?flat(node.children):[node]);window.emptyPolicy=()=>({__schemaVersion:ROLE_ACCESS_POLICY_SCHEMA_VERSION,...Object.fromEntries(['MANUFACTURER','SERVICE'].map(type=>[type,Object.fromEntries(['ADMIN','OPERATOR','ACCOUNTANT','WORKER'].map(role=>[role,[]]))]))});window.defaultPolicy=getDefaultRoleAccessPolicy();window.roles=window.defaultPolicy;
function App(){const[policy,setPolicy]=React.useState(window.roles),[profile,setProfile]=React.useState({type:'SERVICE',role:'ADMIN'});window.setRuntimeProfile=setProfile;window.syncRuntimePolicy=setPolicy;const auth={isAuthenticated:true,accessProfile:{entryType:'ORG',orgType:profile.type,orgRole:profile.role,accessPolicy:policy}},blueprint=companyMenuBlueprint(nodes,translate,profile.type),visible=flat(filterVisibleCompanyMenu(blueprint,path=>canAccessPath(path,auth)));window.runtimeAuth=auth;window.runtimeBlueprint=flat(blueprint);window.runtimeVisible=visible;window.canOpenPath=path=>canAccessPath(path,auth);return React.createElement(MenuBlueprintContext.Provider,{value:nodes},React.createElement('output',{'data-runtime-profile':profile.type+':'+profile.role},visible.map(node=>React.createElement('span',{key:node.path,'data-runtime-path':node.path},node.label))),React.createElement(Board));}
createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(App))));
</script>`);
const vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/menu-permission-parity-test.html`)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi']){
  const page=await browser.newPage({viewport:{width:1600,height:1100}}),errors=[];page.on('pageerror',error=>errors.push(error.message));page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  const mock=(pattern,body)=>page.route(pattern,route=>route.fulfill({contentType:'application/javascript',body}));
  await mock('**/src/context/AuthContext.jsx*',"export const useAuth=()=>({activeProfile:{entryType:'SYSTEM',systemRole:'SYSTEM_ADMIN'}});");
  await mock('**/src/context/LanguageContext.jsx*',`export const useLanguage=()=>({languageCode:'${lang}'});`);
  await mock('**/src/context/AppContext.jsx*',"const noop=()=>{};export const useAppActions=()=>({showNotification:noop,setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop});");
  await mock('**/src/utils/apiClient*',"export const activateRequestScope=()=>{};export const deactivateRequestScope=()=>{};export const requestJSON=async(url,options={})=>{if(url.includes('navigation-order'))return {revision:0,order:{}};if(options.method==='PUT'){window.lastSaved=JSON.parse(options.body).policy;window.roles=window.lastSaved;window.syncRuntimePolicy(window.roles);}return {policy:structuredClone(window.roles)};};");
  await page.goto(`http://127.0.0.1:${port}/menu-permission-parity-test.html?lang=${lang}`);
  await page.locator('[data-menu-path="/account-overview"] [data-menu-role="SERVICE:ADMIN"] input').waitFor().catch(error=>{throw Error(errors.join(' / ')+' / '+error.message);});
  await page.waitForFunction(()=>!document.querySelector('[data-menu-path="/account-overview"] [data-menu-drag-handle]').disabled);
  for(const fixture of ['default','empty','inherited']){
   await page.evaluate(fixture=>{const policy=fixture==='default'?window.defaultPolicy:window.emptyPolicy();if(fixture==='inherited'){policy.SERVICE.ACCOUNTANT=['ACCOUNT_OVERVIEW'];policy.MANUFACTURER.OPERATOR=['CUSTOMER'];}window.roles=policy;window.syncRuntimePolicy(policy);window.dispatchEvent(new Event('focus'));},fixture);
   await page.waitForFunction(fixture=>{const cell=document.querySelector('[data-menu-path="/account-overview"] [data-menu-role="SERVICE:ADMIN"]');return cell?.dataset.menuAccess===(fixture==='empty'?'denied':'allowed')&&(fixture!=='inherited'||cell.dataset.menuInherited==='true');},fixture);
   for(const type of ['MANUFACTURER','SERVICE'])for(const role of ['ADMIN','OPERATOR','ACCOUNTANT','WORKER']){
    await page.evaluate(profile=>window.setRuntimeProfile(profile),{type,role});await page.locator(`[data-runtime-profile="${type}:${role}"]`).waitFor({state:'attached'});
    const mismatches=await page.evaluate(({type,role})=>[...document.querySelectorAll('[data-menu-path]')].flatMap(row=>{
     const path=row.dataset.menuPath,cell=row.querySelector('[data-menu-role="'+type+':'+role+'"]'),checkbox=cell.querySelector('input');
     const source=window.runtimeBlueprint.find(node=>node.path===path),paths=[path,...(source?.accessChildren?.map(node=>node.path)||[])];
     const visible=!!source&&window.runtimeVisible.some(node=>paths.includes(node.path));
     const url=!!source&&paths.some(window.canOpenPath);
     return (checkbox?.checked??false)===visible&&visible===url?[]:[{path,type,role,checked:checkbox?.checked,visible,url}];
    }),{type,role});assert.deepEqual(mismatches,[],`${lang}/${fixture}/${type}/${role}`);
   }
  }
  const inherited=page.locator('[data-menu-path="/account-overview"] [data-menu-role="SERVICE:ADMIN"]');assert.equal(await inherited.getByRole('checkbox').isChecked(),true);assert.equal(await inherited.getByRole('checkbox').isDisabled(),true);
  assert.equal(await page.locator('[data-menu-path="/revenue-analysis"] [data-menu-role="SERVICE:ADMIN"] input').count(),0);
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Actual MainLayout menu declarations: SYSTEM matrix, sidebar filtering and direct URLs agree for both company types, all four roles, ko/en/vi, empty/partial/inherited policies.');
}finally{await browser?.close();vite.kill();if(existsSync(file))unlinkSync(file);}
