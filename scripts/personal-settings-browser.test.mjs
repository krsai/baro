import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';

const html='frontend/personal-settings-review.html',jsx=html.replace('.html','.jsx'),port=43661;
assert.ok(!existsSync(html)&&!existsSync(jsx));
writeFileSync(html,'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/personal-settings-review.jsx"></script>');
writeFileSync(jsx,`import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{AppProvider}from'/src/context/AppContext';import{LanguageProvider}from'/src/context/LanguageContext';import Appearance from'/src/context/AppearanceContext';import Page from'/src/pages/App/PersonalSettings';import{setRequestContext}from'/src/utils/apiClient';setRequestContext({accessToken:'isolated-review-token',userEmail:'review@example.test',orgId:1});import{getDefaultRoleAccessPolicy}from'/src/utils/roleAccessPolicyCore.mjs';import{appearanceKey}from'/src/theme/appearancePreferences.mjs';
const p=new URLSearchParams(location.search),profile={entryType:'ORG',orgType:'MANUFACTURER',orgRole:'ADMIN',orgId:1,email:'review@example.test',employeeName:'Review User',accessPolicy:getDefaultRoleAccessPolicy()};window.reviewAuth={activeOrgId:1,activeOrgType:'MANUFACTURER',activeOrgRole:'ADMIN',activeProfile:profile,accessProfile:profile,isAuthenticated:true,user:{email:profile.email},updateActiveProfile:()=>{}};localStorage.setItem(appearanceKey(profile,window.reviewAuth.user),p.get('theme'));const root=createRoot(document.getElementById('root'));window.render=()=>root.render(<MemoryRouter><LanguageProvider><AppProvider><Appearance><Page/></Appearance></AppProvider></LanguageProvider></MemoryRouter>);window.render();`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/personal-settings-review.html`)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const theme of ['standard','compact'])for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},hasTouch:true}),errors=[],writes=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/context/AuthContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>window.reviewAuth;'}));
  await page.route('**/src/context/LanguageContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:`import React from'/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext(null);export function LanguageProvider({children}){const[languageCode,setLanguageCode]=React.useState('${lang}');return React.createElement(LanguageContext.Provider,{value:{languageCode,setLanguageCode}},children)}export const useLanguage=()=>React.useContext(LanguageContext);`}));
  const exercise=theme==='standard'&&lang==='en'&&width===1440;
  let failLoad=exercise,conflict=false;
  await page.route('**/employees/me?*',route=>{const request=route.request(),headers={'Access-Control-Allow-Origin':request.headers().origin||'http://127.0.0.1:43661','Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':request.headers()['access-control-request-headers']||'Content-Type, Authorization','Access-Control-Allow-Methods':'GET, PATCH, OPTIONS'};if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
   if(failLoad){failLoad=false;return route.fulfill({headers,json:{employeeId:1}});}
   if(request.method()==='PATCH'){
    writes.push(request.postDataJSON());
    if(conflict)return route.fulfill({headers,status:409,json:{error:'PROFILE_CHANGED'}});
   }
   return route.fulfill({headers,json:{employeeId:1,email:'review@example.test',name:'Review User',phone:'+84912345678',bankName:'Bank',bankAccountNumber:'123',...(conflict?{name:'Other Device'}:writes.at(-1)||{}),revision:'r'+writes.length}});
  });
  await page.route('**/text-acronyms',route=>route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{revision:1,entries:[]}}));
  await page.goto(`http://127.0.0.1:${port}/personal-settings-review.html?theme=${theme}`);
  if(exercise){
   const retry=page.getByRole('button',{name:'Retry',exact:true});
   await retry.waitFor();
   assert.equal(await page.locator('#personal-profile-name').count(),0);
   assert.ok(await page.getByRole('button',{name:/^Save$/i}).isDisabled());
   await retry.click();
  }
  const name=page.locator('#personal-profile-name');await name.waitFor();try{await page.waitForFunction(()=>document.querySelector('#personal-profile-name')?.value==='Review User');}catch(error){console.error({errors,name:await name.inputValue(),body:(await page.locator('body').innerText()).slice(0,1800)});throw error;}
  assert.equal(await page.locator('#personal-profile-email').getAttribute('readonly'),'');await name.fill('Changed User');
  const dashboard=page.locator('.MuiSwitch-root input');assert.equal(await dashboard.isChecked(),false);await dashboard.check();assert.equal(writes.length,0,'preferences do not save the profile draft');
  const preferences=await page.evaluate(()=>JSON.parse(localStorage.getItem('baro:personal-preferences:v1:review@example.test:1')));assert.equal(preferences.openDashboardOnLogin,true);
  await page.getByRole('combobox').last().click();await page.getByRole('option',{name:'English',exact:true}).click();assert.equal(await name.inputValue(),'Changed User','language switch preserves profile draft');
  const save=page.getByRole('button',{name:/^Save$/i});await save.click();try{await page.waitForFunction(button=>button.disabled,await save.elementHandle());}catch(error){console.error({writes,errors,body:(await page.locator('body').innerText()).slice(-1600)});throw error;}
  assert.equal(writes.length,1);assert.equal(writes[0].name,'Changed User');assert.deepEqual(Object.keys(writes[0]).sort(),['name','revision']);
  if(exercise){
   const account=page.locator('#personal-profile-bankAccountNumber');
   await account.fill('456');
   await page.locator('#personal-profile-confirm').fill('457');
   assert.ok(await save.isDisabled());
   await page.locator('#personal-profile-confirm').fill('456');
   await save.click();
   await page.locator('#personal-profile-confirm').waitFor({state:'hidden'});
   assert.deepEqual(writes[1],{bankAccountNumber:'456',accountConfirmation:'456',revision:'r1'});
   await account.fill('');
   assert.ok(await save.isDisabled());
   await page.getByRole('checkbox',{name:'Confirm account number removal'}).check();
   conflict=true;
   await save.click();
   const reload=page.getByRole('button',{name:'Discard edits and reload'});
   await reload.waitFor();
   assert.equal(await account.inputValue(),'');
   assert.ok(await save.isDisabled());
   await reload.click();
   await page.waitForFunction(()=>document.querySelector('#personal-profile-name')?.value==='Other Device');
   assert.equal(await account.inputValue(),'123');
  }
  assert.equal(await page.getByRole('dialog').count(),0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);assert.deepEqual(errors,[]);await page.close();console.log('PASS personal settings',theme,lang,width);
 }
}finally{await browser?.close();server.kill();for(const file of [html,jsx])if(existsSync(file))unlinkSync(file);}
