import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {materialItemText} from '../frontend/src/constants/materialItems.js';
const file='frontend/material-items-acceptance.html',port=43542;assert.ok(!existsSync(file));
writeFileSync(file,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline,Button}from'@mui/material';import theme from'/src/theme';import Master from'/src/components/MaterialMasterList';import Picker from'/src/components/MaterialItemPicker';
function App(){const[view,setView]=React.useState('MASTER'),[selected,setSelected]=React.useState(null),lang=new URLSearchParams(location.search).get('lang');return <ThemeProvider theme={theme}><CssBaseline/>{['MASTER','EXPENSE','LEDGER'].map(name=><Button key={name} onClick={()=>{setSelected(null);setView(name)}}>{name}</Button>)}{view==='MASTER'?<Master/>:<Picker key={view} orgId={1} baseId={1} context={view} selectVariants autoOpen languageCode={lang} value={selected?.id} snapshot={selected?.data} onChange={row=>{window.selectedMaterial=row;setSelected(row)}}/>}<output>{selected?.variantId||''}</output></ThemeProvider>;}createRoot(document.getElementById('root')).render(<MemoryRouter><App/></MemoryRouter>);
</script>`);
// Inline JSX is transformed before the fixture is served.
const {transformSync}=await import('../frontend/node_modules/esbuild/lib/main.js');
const {readFileSync}=await import('node:fs');writeFileSync(file,readFileSync(file,'utf8').replace(/<script type="module">([\s\S]*?)<\/script>/,(_,source)=>'<script type="module">'+transformSync(source,{loader:'jsx',format:'esm'}).code+'</script>'));
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch('http://127.0.0.1:'+port+'/material-items-acceptance.html')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],writes=[],t=materialItemText[lang];page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));
  const mock=(pattern,body)=>page.route(pattern,r=>r.fulfill({contentType:'application/javascript',body}));
  await mock('**/src/context/AuthContext.jsx*','export const useAuth=()=>({activeOrgId:1});');
  await mock('**/src/context/LanguageContext.jsx*',`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({});export const useLanguage=()=>({languageCode:${JSON.stringify(lang)}});`);
  await mock('**/src/context/AppContext.jsx*','const noop=()=>{};export const useAppActions=()=>({showNotification:noop,markTabChanged:noop,clearTabChanged:noop,setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop});');
  const names=name=>({nameEn:name,nameKo:name,nameVi:name}),unit={id:1,code:'EA',...names('Each'),isActive:true,categories:['QUANTITY']},owner={id:11,code:'OWNER',name:'Owner'};
  const base={id:1,code:'TST',...names('TEST BOX'),materialSettings:{enabled:true,unitCategories:['QUANTITY'],masterInputs:{owner:'REQUIRED',type:'HIDDEN',color:'HIDDEN'}}},code={baseId:1,base},master={id:'material-1',baseId:1,unitId:1,data:{...names('TEST BOX'),unit,baseSnapshot:base}};
  const variant={id:'variant-1',masterId:master.id,baseId:1,unit,revision:1,used:false,attributes:{owner,type:null,color:null,dimensions:{}}};
  const selected={...master,variantId:variant.id,data:{...master.data,variantId:variant.id,variantRevision:1,itemOwnerOrgId:owner.id,itemOwnerSnapshot:owner,itemAttributeSnapshot:{type:null},details:{}}};
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'*','Access-Control-Allow-Headers':'*'};
  await page.route(/\/(material-items|code-item-options|text-acronyms)(\/|\?|$)/,r=>{
   const req=r.request(),url=new URL(req.url()),path=url.pathname;if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});assert.ok(['GET','HEAD'].includes(req.method()),'browsing and selecting must not mutate material records');
   if(path==='/text-acronyms')return r.fulfill({headers,json:{revision:0,entries:[]}});assert.equal(url.searchParams.get('orgId'),'1');
   let result;if(path==='/material-items/catalogue')result={codes:[code],units:[unit]};else if(path==='/material-items/variants')result=[variant];else if(path==='/material-items/options')result=[selected];else if(path==='/material-items/variant-options')result={master,masters:[master],fields:{type:'HIDDEN',color:'HIDDEN'},colors:[]};else if(path==='/material-items/registration-preview')result={complete:true,policy:{revision:0},stages:[]};else if(path==='/code-item-options')result={owners:[owner],types:[],colors:[]};else {writes.push(path);throw Error('Unexpected material request '+path)}return r.fulfill({headers,json:result});
  });
  await page.goto('http://127.0.0.1:'+port+'/material-items-acceptance.html?lang='+lang);
  await page.getByRole('cell',{name:'TST',exact:true}).dblclick();let dialog=page.getByRole('dialog');await dialog.getByRole('cell',{name:'Owner',exact:true}).waitFor();
  assert.equal(await page.locator('[data-material-item-form]').count(),0);await dialog.getByRole('cell',{name:'Owner',exact:true}).click();assert.equal(await page.locator('[data-material-item-form]').count(),0,'row preview never starts registration');await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  await page.getByRole('button',{name:t.add,exact:true}).click();await page.locator('[data-material-item-form]').waitFor();assert.equal(await page.getByRole('dialog').count(),1,'registration uses the common item dialog');await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});
  for(const context of ['EXPENSE','LEDGER']){
   await page.getByRole('button',{name:context,exact:true}).click();dialog=page.getByRole('dialog');await dialog.getByRole('cell',{name:'Owner',exact:true}).waitFor();assert.equal(await page.locator('output').textContent(),'');
   await dialog.getByRole('cell',{name:'Owner',exact:true}).click();assert.equal(await page.locator('output').textContent(),'','preview never applies the item');
   await dialog.getByRole('row').filter({has:page.getByRole('cell',{name:'Owner',exact:true})}).getByRole('button',{name:t.select,exact:true}).click();await dialog.waitFor({state:'hidden'});assert.equal(await page.locator('output').textContent(),'variant-1');assert.equal((await page.evaluate(()=>window.selectedMaterial)).data.unit.id,1);
  }
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);await page.close();console.log('PASS material catalogue, common registration dialog and explicit expense/ledger selection',lang,width);
 }
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
