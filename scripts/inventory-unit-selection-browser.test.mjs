import {unitCategoryFieldLabel,unitCategoryLabel} from '../frontend/src/constants/unitCategories.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {materialItemText,materialRepresentativeUnitText} from '../frontend/src/constants/materialItems.js';
import {materialWindingText} from '../frontend/src/constants/materialWinding.js';
import {inventoryApprovalText} from '../frontend/src/constants/inventoryApproval.js';
const fixture='frontend/inventory-unit-selection-test.html',port=43617;
assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import{MemoryRouter}from'react-router-dom';import{createAppTheme}from'/src/theme';import{InventoryEntry}from'/src/pages/App/inventory/InventoryMovements';
function Page(){const[done,setDone]=React.useState(false);return done?React.createElement('p',null,'Movement saved'):React.createElement(InventoryEntry,{onSaved:()=>setDone(true)});}
createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(ThemeProvider,{theme:createAppTheme(new URLSearchParams(location.search).get('theme'))},React.createElement(CssBaseline),React.createElement(Page))));</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${fixture.split('/')[1]}`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],writes=[],moves=[];page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  const t=materialItemText[lang],w=materialWindingText[lang],a=inventoryApprovalText[lang];
  const mock=(path,body)=>page.route(path,r=>r.fulfill({contentType:'application/javascript',body}));
  await mock('**/src/context/AuthContext.jsx*','export const useAuth=()=>({activeOrgId:1});');
  await mock('**/src/context/LanguageContext.jsx*',`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:${JSON.stringify(lang)}});export const useLanguage=()=>({languageCode:${JSON.stringify(lang)}});`);
  await mock('**/src/context/AppContext.jsx*','const noop=()=>{};export const useAppActions=()=>({showNotification:noop,setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop,markTabChanged:noop,clearTabChanged:noop});');
  const names=name=>({nameEn:name,nameKo:name,nameVi:name}),unit={id:1,code:'m',categories:['LENGTH'],...names('Meter')},yard={id:2,code:'yd',categories:['LENGTH'],...names('Yard'),masterId:'system:1:2:1'},owner={id:2,code:'VENDOR',name:'Vendor'};
  const base={id:1,code:'LIN',...names('Lining'),materialSettings:{enabled:true,representativeUnitId:1,masterInputs:{type:'HIDDEN',color:'HIDDEN'}}},master={id:'lining-master',baseId:1,unitId:1,data:{...names('Lining'),unit,baseSnapshot:base}};
  const rows=[{id:'lining',masterId:master.id,baseId:1,revision:1,unit,attributes:{owner,type:null,color:null,dimensions:{}},master:master.data,materialSettings:base.materialSettings}];
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  await page.route(/\/(material-items|inventory-entry|code-item-options|text-acronyms)(\/|\?|$)/,r=>{
   const req=r.request(),path=new URL(req.url()).pathname;if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});let result;
   if(path==='/text-acronyms')result={revision:0,entries:[]};
   else if(path==='/material-items/catalogue')result={codes:[{baseId:1,base}],units:[unit]};
   else if(path==='/material-items/registration-preview')result={policy:{revision:0},complete:true,stages:[]};
   else if(path==='/material-items/variant-options')result={master,masters:[master],units:[unit,yard],reportingUnit:unit,measureUnits:[unit,yard],materialSettings:base.materialSettings,fields:{type:'HIDDEN',color:'HIDDEN'},colors:[],windingOptions:[]};
   else if(path==='/code-item-options')result={owners:[owner],types:[],customers:[]};
   else if(path==='/inventory-entry/items'||path==='/material-items/variants'&&req.method()==='GET')result=rows;
   else if(path==='/inventory-entry/employees')result={currentEmployeeId:1,employees:[{id:1,name:'Warehouse user'}]};
   else if(path==='/inventory-entry/approval-preview')result={policy:{revision:0},drafter:{name:'Warehouse user'},stages:[]};
   else if(path==='/inventory-entry/options')result={fields:{color:'HIDDEN'},units:[{...unit,masterId:master.id},yard]};
   else if(path==='/inventory-entry'&&req.method()==='POST'){moves.push(req.postDataJSON());result={id:'movement'};}
   else throw Error('Unexpected request '+req.method()+' '+path);
   return r.fulfill({headers,json:result});
  });
  await page.goto(`http://127.0.0.1:${port}/${fixture.split('/')[1]}?theme=${width===390?'compact':'standard'}`);
  const lines=page.getByTestId('inventory-entry-lines');await lines.locator('tbody td').nth(2).getByRole('button').click().catch(async error=>{console.error(JSON.stringify({errors,text:(await page.locator('body').innerText()).slice(0,2000)}));throw error;});
  const dialog=page.getByRole('dialog'),category=unitCategoryFieldLabel(lang);
  await dialog.getByRole('columnheader',{name:materialRepresentativeUnitText[lang],exact:true}).waitFor();await dialog.getByRole('cell',{name:'Meter',exact:true}).waitFor();
  assert.equal(await dialog.getByRole('columnheader',{name:category,exact:true}).count(),0);
  assert.equal(moves.length,0);
  await dialog.getByRole('button',{name:t.add,exact:true}).click();
  const form=page.locator('[data-material-item-form]'),registeredUnit=form.getByRole('textbox',{name:materialRepresentativeUnitText[lang],exact:true});await registeredUnit.waitFor();
  assert.equal(await registeredUnit.inputValue(),'Meter');assert.equal(await registeredUnit.isEditable(),false,'registration uses the reporting unit; movement unit remains selectable below');
  assert.equal(await form.getByRole('textbox',{name:new RegExp('^'+category+'$','i')}).count(),0);
  await form.getByRole('button',{name:t.cancel,exact:true}).click();
  await dialog.getByRole('button',{name:t.select,exact:true}).click();await dialog.waitFor({state:'hidden'});
  const unitField=lines.getByRole('textbox',{name:t.unit,exact:true});await unitField.fill('yd');await unitField.press('Enter');
  await lines.getByRole('textbox',{name:{ko:'수량',en:'Quantity',vi:'Số lượng'}[lang],exact:true}).fill('7');
  await page.getByRole('button',{name:t.save,exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:a.submit,exact:true}).click();await page.getByText('Movement saved',{exact:true}).waitFor();
  assert.equal(moves.length,1);assert.equal(moves[0].variantId,'lining');assert.equal(moves[0].unitId,2);assert.equal(moves[0].quantity,'7');assert.deepEqual(errors,[]);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await page.close();console.log('PASS representative material units and explicit inventory unit selection',lang,width);
 }
}finally{await browser?.close();server.kill();if(existsSync(fixture))unlinkSync(fixture);}
