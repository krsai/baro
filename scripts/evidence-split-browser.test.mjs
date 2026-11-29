import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {evidenceInputText} from '../frontend/src/constants/evidenceInput.js';
import {evidenceSplitText} from '../frontend/src/constants/evidenceSplit.js';
const html='frontend/evidence-split-test.html',jsx='frontend/evidence-split-test.jsx',port=43591;
assert.ok(!existsSync(html)&&!existsSync(jsx));
writeFileSync(html,'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/evidence-split-test.jsx"></script>');
writeFileSync(jsx,`import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{AppProvider}from'/src/context/AppContext';import{ThemeProvider,CssBaseline,Button}from'@mui/material';import{createAppTheme}from'/src/theme';import Evidence from'/src/components/DocumentEvidenceFiles';import Header from'/src/components/InvoiceFormHeader';import{setRequestContext}from'/src/utils/apiClient';const q=new URLSearchParams(location.search);setRequestContext({accessToken:'test',userEmail:'test@example.test',orgId:7});function App(){const[value,setValue]=React.useState([{path:'/nas-evidence/12345678-1234-1234-1234-123456789abc/invoice.pdf',reference:'INV-1000'}]),[busy,setBusy]=React.useState(false);return <><Button data-reset onClick={()=>setValue([])}>Next Request</Button><Button data-save disabled={busy}>Save</Button><Evidence orgId={7} purpose="EXPENSE" languageCode={q.get('lang')} value={value} onChange={setValue} onBusyChange={setBusy}/><Header languageCode={q.get('lang')} fields={{date:'2026-11-29',number:'',buyer:{name:'Buyer'},seller:{name:'Seller'}}} onChange={()=>{}}/><pre data-values style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(value)}</pre></>}createRoot(document.getElementById('root')).render(<MemoryRouter><ThemeProvider theme={createAppTheme(q.get('theme'))}><CssBaseline/><AppProvider><App/></AppProvider></ThemeProvider></MemoryRouter>);`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/evidence-split-test.html`,{signal:AbortSignal.timeout(2000)})).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of (process.argv.includes('--smoke')?['ko']:['ko','en','vi']))for(const theme of (process.argv.includes('--smoke')?['standard']:['standard','compact']))for(const width of (process.argv.includes('--smoke')?[1440]:[1440,390])){
  const page=await browser.newPage({viewport:{width,height:1000},hasTouch:width===390}),t=evidenceSplitText[lang],u=evidenceInputText[lang],errors=[];let used='0.0000';
  page.setDefaultTimeout(45000);page.on('pageerror',error=>errors.push(error.message));
  const source=()=>({id:'evidence-source-1000',path:'/nas-evidence/12345678-1234-1234-1234-123456789abc/invoice.pdf',reference:'INV-1000',currency:'USD',total:'1000.0000',used,remaining:used==='0.0000'?'1000.0000':'200.0000'});
  await page.route('**/src/context/LanguageContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/text-acronyms',route=>route.fulfill({json:{revision:0,entries:[]}}));
  await page.route('**/evidence-attachments/status?**',route=>route.fulfill({json:{configured:false}}));
  await page.route('**/evidence-sources**',route=>route.fulfill({json:route.request().method()==='POST'||new URL(route.request().url()).pathname.includes('/evidence-sources/')?source():[{...source(),id:'legacy-source',path:'C:/Legacy.pdf',reference:'LEGACY'},source(),{...source(),id:'evidence-source-2000',reference:'INV-2000',path:'/nas-evidence/12345678-1234-1234-1234-123456789abc/second.pdf'}]}));
  await page.goto(`http://127.0.0.1:${port}/evidence-split-test.html?lang=${lang}&theme=${theme}`,{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:t.split,exact:true}).click();
  await page.getByLabel(t.total,{exact:true}).fill('1000');
  await page.getByRole('button',{name:t.register,exact:true}).click();
  await page.getByLabel(t.amount,{exact:true}).fill('800');
  await page.waitForFunction(()=>JSON.parse(document.querySelector('[data-values]').textContent)[0]?.allocationAmount==='800');
  assert.equal((JSON.parse(await page.locator('[data-values]').textContent()))[0].sourceId,'evidence-source-1000');
  used='800.0000';await page.locator('[data-reset]').click();
  await page.getByRole('button',{name:u.add,exact:true}).click();const choice=page.getByRole('menu',{name:u.title,exact:true});assert.deepEqual(JSON.parse(await page.locator('[data-values]').textContent()),[]);await choice.getByRole('menuitem',{name:u.appAction,exact:true}).click();await choice.waitFor({state:'hidden'});
  const candidates=page.locator('[data-lookup-dialog] tbody tr[data-record-interaction]');const old=candidates.filter({hasText:'LEGACY'});await old.waitFor();assert.equal(await old.getByRole('checkbox').isDisabled(),true);assert.equal(await page.getByRole('button',{name:t.apply+' (0)',exact:true}).isDisabled(),true);
  const row=candidates.filter({hasText:'INV-1000'});await row.getByRole('checkbox').waitFor();
  if(width===390)await row.getByRole('checkbox').tap();else await row.getByRole('checkbox').check();
  assert.deepEqual(JSON.parse(await page.locator('[data-values]').textContent()),[]);
  await candidates.filter({hasText:'INV-2000'}).getByRole('checkbox').check();
  const apply=page.getByRole('button',{name:t.apply+' (2)',exact:true});await apply.waitFor();
  await page.waitForFunction(label=>[...document.querySelectorAll('button')].some(button=>button.textContent===label&&!button.disabled),t.apply+' (2)');
  if(width===390)await apply.tap();else{await apply.focus();await apply.press('Enter');}
  await page.getByLabel(t.amount,{exact:true}).first().waitFor();
  assert.equal(JSON.parse(await page.locator('[data-values]').textContent())[0].allocationAmount,'200.0000');assert.equal(JSON.parse(await page.locator('[data-values]').textContent()).length,2);
  assert.equal(await page.locator('[data-invoice-form-header="editing"] [data-testid="document-entry-header"]').count(),1);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
  console.log('PASS split usage and common invoice header',lang,theme,width);await page.close();
 }
}finally{await browser?.close();server.kill();for(const file of [html,jsx])if(existsSync(file))unlinkSync(file);}
