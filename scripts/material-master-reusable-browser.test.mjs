import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {materialItemText} from '../frontend/src/constants/materialItems.js';
import {materialMasterText} from '../frontend/src/constants/materialMaster.js';
const file='frontend/material-master-reusable-test.html',port=43588;
assert.ok(!existsSync(file));
writeFileSync(file,`<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import{MemoryRouter}from'react-router-dom';import theme from'/src/theme';import Master from'/src/components/MaterialMasterList';import Picker from'/src/components/MaterialItemPicker';import{InventoryEntry}from'/src/pages/App/inventory/InventoryMovements';
const view=new URLSearchParams(location.search).get('view');const component=view==='master'?React.createElement(Master):view==='entry'?React.createElement(InventoryEntry):React.createElement(Picker,{orgId:1,baseId:1,languageCode:new URLSearchParams(location.search).get('lang'),selectVariants:true,searchOnly:true,autoOpen:true,onChange:row=>{window.selected=row;}});createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),component)));
</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let n=0;n<100;n++){try{if((await fetch(`http://127.0.0.1:${port}/material-master-reusable-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1440,390])for(const view of ['master','picker','entry']){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],writes=[];page.setDefaultTimeout(12000);page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  const t=materialItemText[lang],m=materialMasterText[lang],names=name=>({nameEn:name,nameKo:name,nameVi:name});
  const mock=(path,body)=>page.route(path,r=>r.fulfill({contentType:'application/javascript',body}));
  await mock('**/src/context/AuthContext.jsx*','export const useAuth=()=>({activeOrgId:1});');
  await mock('**/src/utils/accessControl*','export const canAccessPath=()=>true;');
  await mock('**/src/context/LanguageContext.jsx*',`import React from'/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:${JSON.stringify(lang)}});export const useLanguage=()=>({languageCode:${JSON.stringify(lang)}});`);
  await mock('**/src/context/AppContext.jsx*','const noop=()=>{};export const useAppActions=()=>({showNotification:noop,setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop,markTabChanged:noop,clearTabChanged:noop});');
  const unit={id:1,...names('Each')},owner={id:2,code:'VENDOR',name:'Vendor'},color={id:3,code:'BLU',...names('Blue')};
  const base={id:1,code:'CTN',...names('Carton Box'),materialUnitId:1,materialSettings:{enabled:true,masterInputs:{owner:'REQUIRED',type:'REQUIRED',color:'REQUIRED'}}},code={baseId:1,base},master={id:'system:1:1:1',data:{...names('Carton Box'),unit,baseSnapshot:base}};
  let rows=[],types=[],attempt=0;
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  await page.route(/\/(material-items|inventory-entry|code-item-options|code-item-types|text-acronyms)(\/|\?|$)/,r=>{
   const req=r.request(),url=new URL(req.url()),path=url.pathname;if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});
   let result;
   if(path==='/material-items/catalogue')result={codes:[code],units:[unit]};
   else if(path==='/material-items/variant-options')result={master,fields:{type:'REQUIRED',color:'REQUIRED'},colors:[color]};
   else if(path==='/code-item-options')result={owners:[owner],types,customers:[]};
   else if(path==='/material-items/variants'&&req.method()==='GET')result=rows;
   else if(path==='/material-items/options')result=rows.map(row=>({id:row.masterId,variantId:row.id,variantRevision:1,data:{...master.data,variantId:row.id,itemOwnerSnapshot:owner,itemAttributeSnapshot:{type:row.attributes.type},color}}));
   else if(path==='/inventory-entry/items')result=rows.map(row=>({...row,master:master.data,materialSettings:base.materialSettings}));
   else if(path==='/inventory-entry/employees')result={currentEmployeeId:1,employees:[{id:1,name:'Employee',employeeNo:'001'}]};
   else if(path==='/inventory-entry/approval-preview')result={policy:{revision:0},stages:[],drafter:{name:'Employee'}};
   else if(path==='/text-acronyms')result={revision:1,entries:[]};
   else if(path==='/code-item-types'){const body=req.postDataJSON();result={id:4,...body};types=[result];}
   else if(path==='/material-items/variants'&&req.method()==='POST'){
    const body=req.postDataJSON();writes.push(body);
    if(view==='picker'&&++attempt===1)return r.fulfill({headers,status:503,json:{error:'UNAVAILABLE'}});
    rows=[{id:body.clientKey,baseId:1,masterId:'saved-master',unit,revision:1,used:false,attributes:{owner,type:types[0],color,dimensions:{}}}];result={id:body.clientKey,revision:1};
   }else throw Error('Unexpected request '+req.method()+' '+path);
   return r.fulfill({headers,json:result});
  });
  await page.goto(`http://127.0.0.1:${port}/material-master-reusable-test.html?lang=${lang}&view=${view}`);
  if(view==='master'){
   await page.getByRole('table',{name:m.title,exact:true}).waitFor();
   assert.equal(await page.getByRole('columnheader',{name:m.required,exact:true}).count(),1);
   assert.equal(writes.length,0);await page.getByRole('cell',{name:'CTN',exact:true}).dblclick();
   await page.getByRole('button',{name:t.add,exact:true}).click();
  }else if(view==='picker')await page.getByRole('button',{name:t.add,exact:true}).click();
  else{
   await page.locator('#inventory-entry-form input[inputmode="decimal"]').fill('7');
   await page.locator('#inventory-entry-form td').nth(2).getByRole('button').click();
   await page.getByRole('button',{name:t.add,exact:true}).click();
   await page.getByRole('cell',{name:'CTN',exact:true}).dblclick();
  }
  let form=page.getByRole('dialog').last();
  await form.getByRole('textbox',{name:t.owner,exact:false}).fill('VENDOR');await form.getByRole('textbox',{name:t.owner,exact:false}).press('Enter');
  await form.getByRole('combobox',{name:t.variant,exact:false}).fill('30 x 40');
  assert.equal(await form.getByRole('button',{name:t.save,exact:true}).isDisabled(),true,'required color must be supplied');
  await form.getByRole('textbox',{name:t.color,exact:false}).fill('BLU');await form.getByRole('textbox',{name:t.color,exact:false}).press('Enter');
  await form.getByRole('button',{name:t.save,exact:true}).click();
  if(view==='picker'){
   await form.getByRole('button',{name:t.retry,exact:true}).waitFor();
   assert.equal(await form.getByRole('textbox',{name:t.color,exact:false}).isDisabled(),true);
   await form.getByRole('button',{name:t.retry,exact:true}).click();
   await page.waitForFunction(()=>window.selected?.data?.color?.id===3);assert.deepEqual(writes[0],writes[1],'unknown result retries preserve the same item and attributes');
  }else if(view==='master')await page.getByRole('cell',{name:'30 x 40',exact:true}).waitFor();
  else{
   await page.waitForFunction(label=>Array.from(document.querySelectorAll('#inventory-entry-form input')).some(input=>input.getAttribute('aria-label')===label&&input.value==='Each'),t.unit);
   assert.equal(await page.locator('#inventory-entry-form input[inputmode="decimal"]').inputValue(),'7','registration preserves the movement draft');
  }
  assert.equal(writes.at(-1).colorId,3);assert.equal(writes.at(-1).ownerId,2);assert.equal(writes.at(-1).typeId,4);assert.deepEqual(errors,[]);
  await page.close();console.log(`${view} ${lang} ${width}: shared master / complete reusable item passed`);
 }
}finally{await browser?.close();server.kill();unlinkSync(file);}
