import {materialConversionText} from '../frontend/src/constants/materialConversion.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {materialItemText} from '../frontend/src/constants/materialItems.js';
import {materialWindingText} from '../frontend/src/constants/materialWinding.js';
import {inventoryApprovalText} from '../frontend/src/constants/inventoryApproval.js';
const fixture='frontend/winding-specs-acceptance.html',port=43596;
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
  const names=name=>({nameEn:name,nameKo:name,nameVi:name}),unit={id:1,code:'cone',categories:['PACKAGING'],...names('Cone')},owner={id:2,code:'VENDOR',name:'Vendor'};
  const meter={id:2,code:'m',categories:['LENGTH'],...names('Meter')};
  const base={id:1,code:'THR',...names('Sewing thread'),materialSettings:{enabled:true,masterInputs:{type:'HIDDEN',color:'HIDDEN'}}},master={id:'system:1:1:1',baseId:1,unitId:1,data:{...names('Sewing thread'),unit,baseSnapshot:base}};
  const row=(id,length,bundle)=>({id,masterId:'thread-master',baseId:1,revision:1,used:true,unit,attributes:{owner,type:null,color:null,dimensions:{},...(bundle?{bundle}:{winding:{lengthMeters:length}})},master:master.data,materialSettings:base.materialSettings});
  let rows=[row('five','500')],attempt=0;
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  await page.route(/\/(material-items|inventory-entry|code-item-options|text-acronyms)(\/|\?|$)/,r=>{
   const req=r.request(),path=new URL(req.url()).pathname;if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});let result;
   if(path==='/text-acronyms')result={revision:0,entries:[]};
   else if(path==='/material-items/catalogue')result={codes:[{baseId:1,base}],units:[unit]};
   else if(path==='/material-items/registration-preview')result={policy:{revision:0},complete:true,stages:[]};
   // Legacy unconfigured materials retain package editing; reporting-unit registration has its own suite.
   else if(path==='/material-items/variant-options')result={master,masters:[master],reportingUnit:null,fields:{type:'HIDDEN',color:'HIDDEN'},measureUnits:[meter],colors:[],windingOptions:rows.map(row=>({unitId:1,winding:row.attributes.winding,bundle:row.attributes.bundle}))};
   else if(path==='/code-item-options')result={owners:[owner],types:[],customers:[]};
   else if(path==='/inventory-entry/items'||path==='/material-items/variants'&&req.method()==='GET')result=rows;
   else if(path==='/inventory-entry/options')result={units:[unit],reportingUnit:meter,measureUnits:[meter],colors:[]};
   else if(path==='/inventory-entry/employees')result={currentEmployeeId:1,employees:[{id:1,name:'Warehouse user'}]};
   else if(path==='/inventory-entry/approval-preview')result={policy:{revision:0},drafter:{name:'Warehouse user'},stages:[]};
   else if(path==='/material-items/variants'&&req.method()==='POST'){
    const body=req.postDataJSON();writes.push(body);
    if(++attempt===1)return r.fulfill({headers,status:503,json:{error:'UNAVAILABLE'}});
    rows=[...rows,row(body.clientKey,null,{quantity:body.bundle.quantity,unitId:2,unit:meter})];result={id:body.clientKey,variantId:body.clientKey,pending:false};
   }else if(path==='/inventory-entry'&&req.method()==='POST'){moves.push(req.postDataJSON());result={id:'movement'};}
   else throw Error('Unexpected request '+req.method()+' '+path);
   return r.fulfill({headers,json:result});
  });
  await page.goto(`http://127.0.0.1:${port}/${fixture.split('/')[1]}?theme=${width===390?'compact':'standard'}`);
  const lines=page.getByTestId('inventory-entry-lines');await lines.locator('tbody td').nth(2).getByRole('button').click().catch(async error=>{console.error(JSON.stringify({errors,text:(await page.locator('body').innerText()).slice(0,2000)}));throw error;});
  const dialog=page.getByRole('dialog');await dialog.getByRole('cell',{name:'1 Cone = 500 m',exact:true}).waitFor();assert.equal(writes.length,0);
  await dialog.getByRole('button',{name:t.add,exact:true}).click();
  const form=page.locator('[data-material-item-form]'),length=form.getByRole('combobox',{name:new RegExp(materialConversionText[lang].bundleQuantity,'i')});
  const ownerField=form.getByRole('textbox',{name:t.owner,exact:false});await ownerField.fill('VENDOR');await ownerField.press('Enter');
  assert.equal(await form.getByRole('button',{name:t.save,exact:true}).isDisabled(),true);
  await length.fill('0');assert.equal(await form.getByRole('button',{name:t.save,exact:true}).isDisabled(),true);
  await length.fill('5');await page.getByRole('option',{name:'500',exact:true}).click();assert.equal(await length.inputValue(),'500');
  await length.fill('1000.1234');assert.equal(await length.inputValue(),'1,000.1234');await length.fill('1000');await form.getByRole('button',{name:t.save,exact:true}).click();
  await form.getByRole('button',{name:t.retry,exact:true}).waitFor();assert.equal(await length.inputValue(),'1,000');
  await form.getByRole('button',{name:t.retry,exact:true}).click();await form.waitFor({state:'hidden'});
  assert.deepEqual(writes[0],writes[1]);assert.deepEqual(writes[1].bundle,{quantity:'1000',unitId:2,unit:meter});assert.equal(writes[1].winding,undefined);assert.deepEqual(rows[0].attributes.winding,{lengthMeters:'500'});assert.equal(moves.length,0);
  const selected=dialog.getByRole('row').filter({has:page.getByRole('cell',{name:'1000Meter',exact:true})});await selected.getByRole('button',{name:t.select,exact:true}).click();await dialog.waitFor({state:'hidden'});
  assert.equal(await lines.getByRole('textbox',{name:t.unit,exact:true}).inputValue(),'Cone');
  await lines.locator('tbody td').nth(3).getByRole('textbox').fill('3');assert.equal(await page.locator('[data-material-conversion-amount] input').first().inputValue(),'1,000');
  await page.getByRole('button',{name:t.save,exact:true}).click();await page.getByRole('dialog').getByText(/1000Meter/).first().waitFor();
  await page.getByRole('dialog').getByRole('button',{name:a.submit,exact:true}).click();await page.getByText('Movement saved',{exact:true}).waitFor();
  assert.equal(moves.length,1);assert.equal(moves[0].variantId,writes[1].clientKey);assert.equal(moves[0].quantity,'3');assert.deepEqual(errors,[]);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await page.close();console.log('PASS winding specification select/create/retry/explicit selection and receipt',lang,width);
 }
}finally{await browser?.close();server.kill();if(existsSync(fixture))unlinkSync(fixture);}
