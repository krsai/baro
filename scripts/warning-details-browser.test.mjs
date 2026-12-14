import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {ENTITY_TEXT} from '../frontend/src/constants/entityProfile.js';
import {changeApprovalText} from '../frontend/src/constants/changeApprovals.js';
import {ORG_ROLE_DEFAULT_LABELS} from '../frontend/src/constants/organizationAccess.js';
const html='frontend/warning-details-test.html',source='frontend/warning-details-test.jsx',port=43623;
writeFileSync(html,'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/warning-details-test.jsx"></script>');
writeFileSync(source,`import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline,Button}from'@mui/material';import{appThemes}from'/src/theme';import{AppProvider}from'/src/context/AppContext';import{LanguageProvider}from'/src/context/LanguageContext';import Bank from'/src/components/BankAccountEditorDialog.jsx';import Approval from'/src/components/ChangeApprovalDialog.jsx';import Salary from'/src/pages/App/EmployeeSalaryPreview.jsx';
const languageCode=new URLSearchParams(location.search).get('lang');localStorage.setItem('baro_language_override',languageCode);window.saves=0;
function App(){const[bank,B]=React.useState(false),[salary,S]=React.useState(false),[value,V]=React.useState({accountKind:'BANK',currencyId:'',bankName:'Existing Bank',accountNumber:'',accountHolder:''}),ref=React.useRef();return <><Button onClick={()=>B(true)}>Open bank</Button><Button onClick={()=>ref.current.prepare({menu:'EXPENSE',operation:'UPDATE',sourceKind:'expense',sourceId:'expense1',version:1,reason:'Keep my reason'})}>Open approval</Button><Button onClick={()=>S(true)}>Open salary</Button><Bank open={bank} title="Bank" value={value} onChange={patch=>V(v=>({...v,...patch}))} onSave={()=>window.saves++} onClose={()=>B(false)} currencies={[{value:1,label:'USD'}]} languageCode={languageCode}/><Approval ref={ref} orgId={7} languageCode={languageCode}/><Salary open={salary} onClose={()=>S(false)} orgId={7} languageCode={languageCode}/></>;}
createRoot(document.getElementById('root')).render(<ThemeProvider theme={appThemes[new URLSearchParams(location.search).get('theme')]}><CssBaseline/><LanguageProvider><AppProvider><App/></AppProvider></LanguageProvider></ThemeProvider>);`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/warning-details-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],writes=[],labels=ENTITY_TEXT[lang];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  await page.route('**/text-acronyms**',r=>r.fulfill({headers,json:{revision:0,entries:[]}}));
  await page.route('**/approval-action-settings?**',r=>r.fulfill({headers,json:{grades:[],settings:{}}}));
  await page.route('**/change-approval-preview?**',r=>r.request().method()==='OPTIONS'?r.fulfill({headers,status:204}):r.fulfill({headers,json:{complete:false,drafter:{id:3,name:'Requester'},stages:[{key:'step1',role:'ACCOUNTANT',employeeId:null,candidates:[]},{key:'step2',role:'ADMIN',employeeId:null,candidates:[{id:9,name:'Eligible Admin'}]}],policy:{autoApproved:false}}}));
  await page.route('**/change-approval-requests?**',r=>{writes.push(r.request().method());return r.fulfill({headers,json:{}});});
  await page.route('**/salary-system/employee-preview?**',r=>r.request().method()==='OPTIONS'?r.fulfill({headers,status:204}):r.fulfill({headers,status:403,json:{error:'SALARY_SYSTEM_ACCESS_DENIED'}}));
  await page.goto(`http://127.0.0.1:${port}/warning-details-test.html?lang=${lang}&theme=${width===390?'compact':'standard'}`);
  await page.getByRole('button',{name:'Open bank',exact:true}).click();let dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:labels.save,exact:true}).click();let alert=page.getByRole('alert');await alert.waitFor();let message=await alert.innerText();
  for(const label of [labels.currency,labels.number,labels.holder])assert.ok(message.includes(label),'missing field must be named: '+label);
  assert.ok(!message.includes('Existing Bank'));assert.equal(await page.evaluate(()=>window.saves),0);
  assert.equal(await dialog.locator('input[name=bankName]').inputValue(),'Existing Bank');
  await dialog.getByRole('combobox',{name:labels.currency}).click();await page.getByRole('option',{name:'USD',exact:true}).click();
  await dialog.locator('input[name=accountNumber]').fill('123456');await dialog.locator('input[name=accountHolder]').fill('Holder');
  await dialog.getByRole('button',{name:labels.save,exact:true}).click();assert.equal(await page.evaluate(()=>window.saves),1);
  await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'Open approval',exact:true}).click();dialog=page.getByRole('dialog');alert=page.getByRole('alert').filter({hasText:ORG_ROLE_DEFAULT_LABELS.ACCOUNTANT[lang]});await alert.waitFor();message=await alert.innerText();
  assert.ok(message.includes(ORG_ROLE_DEFAULT_LABELS.ACCOUNTANT[lang]));assert.ok(message.includes(ORG_ROLE_DEFAULT_LABELS.ADMIN[lang]));assert.ok(message.includes('1')&&message.includes('2'));
  assert.equal(await dialog.getByRole('textbox',{name:changeApprovalText[lang].reason,exact:false}).inputValue(),'Keep my reason');assert.equal(await dialog.getByRole('button',{name:changeApprovalText[lang].request,exact:true}).isDisabled(),true);assert.deepEqual(writes,[]);
  await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'Open salary',exact:true}).click();alert=page.getByRole('alert').filter({hasText:({ko:'\uad8c\ud55c',en:'not authorized',vi:'kh\u00f4ng c\u00f3 quy\u1ec1n'})[lang]});await alert.waitFor();message=await alert.innerText();
  assert.ok(message.includes(({ko:'권한',en:'not authorized',vi:'không có quyền'})[lang]),'real 403 reason must survive the boolean error state');assert.ok(!message.includes('SALARY_SYSTEM_ACCESS_DENIED'));
  const bounds=await alert.boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1);assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Specific bank fields, per-stage approval blockers, retained salary failure reason and preserved input in ko/en/vi desktop/mobile: PASS');
}finally{await browser?.close();server.kill();unlinkSync(html);unlinkSync(source);}
