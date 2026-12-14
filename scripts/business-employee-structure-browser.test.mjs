import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const businessTitle={ko:'사업체',en:'Business',vi:'Doanh nghiệp'};
const file='frontend/business-employee-structure-test.html',port=43581;
assert.ok(!existsSync(file));writeFileSync(file,`<!doctype html><meta charset="utf-8"><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter} from 'react-router-dom';import {ThemeProvider,CssBaseline} from '@mui/material';import {createAppTheme} from '/src/theme';import Page from '/src/pages/App/Organization';import {PageNamingProvider} from '/src/context/PageNamingContext';
const query=new URLSearchParams(location.search),path=query.has('legacySalary')?'/salary-system':query.has('legacy')?'/employee-system':'/business';
createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,{initialEntries:[path]},React.createElement(ThemeProvider,{theme:createAppTheme(query.get('theme'))},React.createElement(CssBaseline),React.createElement(PageNamingProvider,{path},React.createElement(Page,{initialTab:query.has('legacySalary')?'salary':query.has('legacy')?'employees':undefined})))));
</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${file.split('/').at(-1)}`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const language of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const touch of [false,true]){
  const page=await browser.newPage({viewport:{width:touch?390:1440,height:1000},hasTouch:touch}),errors=[],writes=[];let reads=0,release;
  page.setDefaultTimeout(15000);page.on('pageerror',err=>errors.push(err.message));
  page.on('dialog',dialog=>dialog.accept());
  const js=(pattern,body)=>page.route(pattern,r=>r.fulfill({contentType:'application/javascript',body}));
  await js('**/src/context/AuthContext.jsx*',`export const useAuth=()=>({isAuthenticated:true,activeOrgId:1,activeProfile:{orgType:'MANUFACTURER'},accessProfile:{entryType:'ORG',orgType:'MANUFACTURER',orgRole:'ADMIN'}});`);
  await js('**/src/context/LanguageContext.jsx*',`export const useLanguage=()=>({languageCode:'${language}'});`);
  await js('**/src/context/AppContext.jsx*',`const noop=()=>{};export const useAppActions=()=>({showNotification:noop,removeNotification:noop,setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop});`);
  await js('**/src/pages/App/organization/OrganizationDetail.jsx*',`import React from '/node_modules/.vite/deps/react.js';export default function Detail(){const [value,setValue]=React.useState('Business original');return React.createElement('input',{'aria-label':'Business draft',value,onChange:e=>setValue(e.target.value)});}`);
  for(const name of ['FactoryBoard','WorkplaceBoard'])await js('**/src/pages/App/organization/'+name+'.jsx*',`export default function Detail(){return null;}`);
  await page.route('**/text-acronyms',r=>r.fulfill({headers,json:{revision:1,entries:[]}}));
  let grades=[{id:1,code:'CL1',name:'OriginalEn',nameKo:'Original',nameEn:'OriginalEn',nameVi:'OriginalVi',sortOrder:1,isDefault:true,isActive:true}];
  let salaryWrites=0;
  await page.route('**/factories?*',r=>r.fulfill({headers,json:[{id:1,name:'Factory',managementStartDate:'2026-04-01'}]}));
  await page.route('**/salary-system/revision?*',r=>r.fulfill({headers,json:{editRevision:'r1'}}));
  await page.route('**/salary-system?*',r=>{if(r.request().method()!=='GET')salaryWrites++;return r.fulfill({headers,json:{items:[{id:'baseSalary',nameEn:'Base',nameKo:'Base',nameVi:'Base',category:'BASE',payTypes:['GENERAL','OUTPUT_FIXED','OUTPUT'],formula:['GRADE_RATE'],payCycle:'MONTHLY',paymentMonths:[1,2,3,4,5,6,7,8,9,10,11,12],required:true}],rates:[{payType:'GENERAL',gradeId:1,salaryItemCode:'baseSalary',amount:1000}],currencyCode:'VND',editRevision:'r1',versions:[]}});});
  await page.route('**/employee-grades?*',r=>{reads++;return r.fulfill({headers,json:[{id:1,code:'CL',name:'CL',grades}]});});
  await page.route('**/employee-grade-sets/1/grades?*',async r=>{if(r.request().method()==='OPTIONS')return r.fulfill({headers});const body=r.request().postDataJSON();writes.push(body);await new Promise(resolve=>release=resolve);grades=grades.map(grade=>({...grade,...body.grades[0]}));return r.fulfill({headers,json:{ok:true}});});
  await page.goto(`http://127.0.0.1:${port}/${file.split('/').at(-1)}?theme=${theme}`);
  await page.getByRole('heading',{level:1,name:businessTitle[language]}).waitFor();
  const employees=page.locator('button[value="employees"]'),business=page.locator('button[value="business"]');
  await page.getByRole('textbox',{name:'Business draft'}).fill('Business changed');
  if(touch)await employees.tap();else{await employees.focus();await page.keyboard.press('Enter');}
  const grade=page.locator('input[value="Original"]').first();await grade.fill('Changed');await business.click();assert.equal(await page.getByRole('textbox',{name:'Business draft'}).inputValue(),'Business changed');await employees.click();
  assert.equal(await page.locator('input[value="Changed"]').count(),1);assert.equal(reads,1);assert.equal(writes.length,0);assert.equal(await page.getByRole('heading',{level:1}).count(),1);
  const save=page.locator('.app-page-header').getByRole('button');assert.equal(await save.count(),1);await save.click();await page.waitForFunction(()=>document.querySelector('button[value="business"]')?.disabled);assert.equal(writes.length,1);release();await page.waitForFunction(()=>!document.querySelector('button[value="business"]')?.disabled);assert.equal(writes[0].grades[0].nameKo,'Changed');
  const salary=page.locator('button[value="salary"]');await salary.click();const rate=page.locator('[data-salary-item="baseSalary"] input').first();await rate.waitFor();await rate.fill('1200');await business.click();await salary.click();assert.equal((await rate.inputValue()).replace(/,/g,''),'1200');assert.equal(await page.getByRole('heading',{level:1}).count(),1);
  const revisionRequest=page.waitForRequest(request=>request.url().includes('/salary-system/revision?'));
  await page.evaluate(async()=>{const {emitWorkspaceDataChanged}=await import('/src/utils/workspaceDataEvents.js');emitWorkspaceDataChanged({orgId:1,topics:['salary-system-settings']});});await revisionRequest;assert.equal(salaryWrites,0);
  await page.goto(`http://127.0.0.1:${port}/${file.split('/').at(-1)}?theme=${theme}&legacy`);await page.locator('input[value="Changed"]').waitFor();assert.equal(await employees.getAttribute('aria-pressed'),'true');assert.equal((await page.getByRole('heading',{level:1}).innerText()).toLocaleLowerCase(language),businessTitle[language].toLocaleLowerCase(language));assert.deepEqual(errors,[]);
  await page.goto(`http://127.0.0.1:${port}/${file.split('/').at(-1)}?theme=${theme}&legacySalary`);await rate.waitFor();assert.equal(await salary.getAttribute('aria-pressed'),'true');assert.equal((await page.getByRole('heading',{level:1}).innerText()).toLocaleLowerCase(language),businessTitle[language].toLocaleLowerCase(language));assert.deepEqual(errors,[]);
  if(language==='ko'&&theme==='standard'&&!touch){
   await js('**/src/utils/accessControl.js*',`export const canAccessPath=path=>new URLSearchParams(location.search).get('grant')==='employees'?path==='/employee-system':path==='/business';`);
   await page.goto(`http://127.0.0.1:${port}/${file.split('/').at(-1)}?grant=employees`);await page.locator('input[value="Changed"]').waitFor();assert.equal(await business.count(),0);assert.equal(await page.getByRole('textbox',{name:'Business draft'}).count(),0);
   const before=reads;await page.goto(`http://127.0.0.1:${port}/${file.split('/').at(-1)}?grant=business`);await page.getByRole('textbox',{name:'Business draft'}).waitFor();assert.equal(await employees.count(),0);assert.equal(reads,before);
  }
  await page.close();console.log('PASS business/employee structure '+[language,theme,touch?'touch':'keyboard'].join('/'));
 }
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
