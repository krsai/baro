import {materialConversionText} from '../frontend/src/constants/materialConversion.js';
import {unitCategoryFieldLabel,unitCategoryLabel} from '../frontend/src/constants/unitCategories.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {materialItemText} from '../frontend/src/constants/materialItems.js';
import {materialWindingText} from '../frontend/src/constants/materialWinding.js';
import {inventoryApprovalText} from '../frontend/src/constants/inventoryApproval.js';
const fixture='frontend/material-composite-units-test.html',port=43621;
assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import{MemoryRouter}from'react-router-dom';import{createAppTheme}from'/src/theme';import{InventoryEntry,InventoryRows}from'/src/pages/App/inventory/InventoryMovements';
function Page(){const[done,setDone]=React.useState(false);if(new URLSearchParams(location.search).has('stock'))return React.createElement(InventoryRows,{view:'stock'});return done?React.createElement('p',null,'Movement saved'):React.createElement(InventoryEntry,{onSaved:()=>setDone(true)});}
createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(ThemeProvider,{theme:createAppTheme(new URLSearchParams(location.search).get('theme'))},React.createElement(CssBaseline),React.createElement(Page))));</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${fixture.split('/')[1]}`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const kind of ['winding','bundle'])for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],writes=[],moves=[];page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  const t=materialItemText[lang],w=materialWindingText[lang],a=inventoryApprovalText[lang];
  const mock=(path,body)=>page.route(path,r=>r.fulfill({contentType:'application/javascript',body}));
  await mock('**/src/context/AuthContext.jsx*','export const useAuth=()=>({activeOrgId:1});');
  await mock('**/src/context/LanguageContext.jsx*',`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:${JSON.stringify(lang)}});export const useLanguage=()=>({languageCode:${JSON.stringify(lang)}});`);
  await mock('**/src/context/AppContext.jsx*','const noop=()=>{};export const useAppActions=()=>({showNotification:noop,setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop,markTabChanged:noop,clearTabChanged:noop});');
  const names=name=>({nameEn:name,nameKo:name,nameVi:name}),unit={id:1,code:kind==='winding'?'m':'PCS',categories:[kind==='winding'?'LENGTH':'PACKAGING'],...names(kind==='winding'?'Meter':'Pieces')},yard={id:2,code:'yd',categories:['LENGTH'],...names('Yard')},composite={id:3,code:kind==='winding'?'cone':'bundle',categories:[kind==='winding'?'WINDING':'BUNDLE'],...names(kind==='winding'?'Cone':'Bundle'),masterId:'composite-master'},owner={id:2,code:'VENDOR',name:'Vendor'};
  const base={id:1,code:'LIN',...names('Material'),materialSettings:{enabled:true,unitCategories:[...unit.categories,...composite.categories],representativeUnitId:1,masterInputs:{type:'HIDDEN',color:'HIDDEN'}}},master={id:'material-master',baseId:1,unitId:1,data:{...names('Material'),unit,baseSnapshot:base}};
  const rows=[{id:'material',masterId:master.id,baseId:1,revision:1,unit,attributes:{owner,type:null,color:null,dimensions:{}},master:master.data,materialSettings:base.materialSettings}];
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  await page.route(/\/(material-items|inventory-entry|code-item-options|text-acronyms)(\/|\?|$)/,r=>{
   const req=r.request(),path=new URL(req.url()).pathname;if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});let result;
   if(path==='/text-acronyms')result={revision:0,entries:[]};
   else if(path==='/material-items/catalogue')result={codes:[{baseId:1,base}],units:[unit]};
   else if(path==='/material-items/registration-preview')result={policy:{revision:0},complete:true,stages:[]};
   else if(path==='/material-items/variant-options')result={master,masters:[master],materialSettings:base.materialSettings,fields:{type:'HIDDEN',color:'HIDDEN'},colors:[],windingOptions:[]};
   else if(path==='/code-item-options')result={owners:[owner],types:[],customers:[]};
   else if(path==='/inventory-entry/items'||path==='/material-items/variants'&&req.method()==='GET')result=rows;
   else if(path==='/inventory-entry/employees')result={currentEmployeeId:1,employees:[{id:1,name:'Warehouse user'}]};
   else if(path==='/inventory-entry/approval-preview')result={policy:{revision:0},drafter:{name:'Warehouse user'},stages:[]};
   else if(path==='/inventory-entry/color-transfers')result=[];
   else if(path==='/inventory-entry/stock')result=[{...rows[0],quantity:kind==='winding'?'192.7944':'300',representative:true,sources:[{...rows[0],quantity:'2',master:{...master.data,unit:composite}}]}];
   else if(path==='/inventory-entry/options')result={fields:{color:'HIDDEN'},units:[{...unit,masterId:master.id},composite],measureUnits:[unit,yard]};
   else if(path==='/inventory-entry'&&req.method()==='POST'){moves.push(req.postDataJSON());result={id:'movement'};}
   else throw Error('Unexpected request '+req.method()+' '+path);
   return r.fulfill({headers,json:result});
  });
  await page.goto(`http://127.0.0.1:${port}/${fixture.split('/')[1]}?theme=${width===390?'compact':'standard'}`);
  const lines=page.getByTestId('inventory-entry-lines');await lines.locator('tbody td').nth(2).getByRole('button').click().catch(async error=>{console.error(JSON.stringify({errors,text:(await page.locator('body').innerText()).slice(0,2000)}));throw error;});
  const dialog=page.getByRole('dialog');await dialog.getByRole('button',{name:t.select,exact:true}).click();await dialog.waitFor({state:'hidden'});
  const unitField=lines.getByRole('textbox',{name:t.unit,exact:true});await unitField.fill(composite.code);await unitField.press('Enter');
  const measure=page.locator('[data-material-measure-fields]'),text=materialConversionText[lang];
  const quantity=measure.getByRole('combobox',{name:new RegExp(text.bundleQuantity,'i')});await quantity.fill('100');
  const inner=measure.locator('[data-material-conversion-unit]').getByRole('combobox');await inner.click();await page.getByRole('option').filter({hasText:kind==='winding'?'(yd)':'(PCS)'}).click();
  assert.equal(await quantity.inputValue(),'100');assert.ok((await inner.innerText()).includes(kind==='winding'?'yd':'PCS'));assert.equal(moves.length,0);
  await lines.locator('tbody td').nth(3).getByRole('textbox').fill('2');
  await page.getByRole('button',{name:t.save,exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:a.submit,exact:true}).click();await page.getByText('Movement saved',{exact:true}).waitFor();
  assert.equal(moves.length,1);assert.equal(moves[0].variantId,'material');assert.equal(moves[0].unitId,3);assert.equal(moves[0].quantity,'2');assert.equal(moves[0].bundle.quantity,'100');assert.equal(moves[0].bundle.unitId,kind==='winding'?2:1);assert.equal(moves[0].winding,undefined);assert.deepEqual(errors,[]);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await page.goto(`http://127.0.0.1:${port}/${fixture.split('/')[1]}?stock=1`);
  await page.getByRole('cell',{name:kind==='winding'?'192.7944':'300',exact:true}).waitFor();await page.getByRole('cell',{name:kind==='winding'?'Meter':'Pieces',exact:true}).waitFor();assert.equal(moves.length,1);assert.deepEqual(errors,[]);
  await page.close();console.log('PASS composite inventory specification input',kind,lang,width);
 }
}finally{await browser?.close();server.kill();if(existsSync(fixture))unlinkSync(fixture);}
