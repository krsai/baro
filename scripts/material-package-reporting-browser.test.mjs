import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {materialItemText} from '../frontend/src/constants/materialItems.js';
import {materialConversionText} from '../frontend/src/constants/materialConversion.js';
const fixture='frontend/material-package-reporting-test.html',port=43617;
assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import{createAppTheme}from'/src/theme';import MaterialVariantForm from'/src/components/MaterialVariantForm';
const q=new URLSearchParams(location.search);function Page(){const[done,setDone]=React.useState(false);return done?React.createElement('p',null,'Saved'):React.createElement(MaterialVariantForm,{orgId:1,baseId:52,languageCode:q.get('lang'),onSaved:()=>setDone(true),onCancel:()=>{}});}createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(ThemeProvider,{theme:createAppTheme(q.get('theme'))},React.createElement(CssBaseline),React.createElement(Page))));
</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${fixture.split('/')[1]}`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact','touch']){
  const page=await browser.newPage({viewport:{width:theme==='touch'?390:1440,height:1000},hasTouch:theme==='touch'}),writes=[],errors=[];page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const noop=()=>{};export const useAppActions=()=>({setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop,markTabChanged:noop,clearTabChanged:noop});'}));
  const t=materialItemText[lang],c=materialConversionText[lang],names=name=>({nameEn:name,nameKo:name,nameVi:name});
  const cone={id:20,code:'cone',categories:['PACKAGING'],...names('Cone')},bundle={id:35,code:'bundle',categories:['PACKAGING'],...names('Bundle')},m={id:2,code:'m',categories:['LENGTH'],...names('Meter')},kg={id:4,code:'kg',categories:['WEIGHT'],...names('Kilogram')};
  const mm={id:6,code:'mm',categories:['LENGTH'],...names('Millimeter')};
  let reportingUnit=m;
  const masters=[cone,bundle,m,kg,mm].map(unit=>({id:`system:52:${unit.id}:9`,unitId:unit.id,data:{unit}}));
  await page.route(/\/(material-items|code-item-options|text-acronyms)(\/|\?|$)/,r=>{
   const req=r.request(),url=new URL(req.url()),headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
   if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});let json;
   if(url.pathname==='/material-items/variant-options')json={master:masters[0],masters,units:[cone,bundle,m,kg,mm],reportingUnit,measureUnits:[m,kg,mm],fields:{type:'REQUIRED',color:'HIDDEN'},colors:[]};
   else if(url.pathname==='/material-items/registration-preview')json={complete:true,stages:[],policy:{revision:1}};
   else if(url.pathname==='/code-item-options')json={owners:[{id:1,name:'Vendor',nameKo:'Vendor',nameVi:'Vendor'}],types:[{id:111,...names('10mm')}],sharedTypes:[names('7mm')]};
   else if(url.pathname==='/text-acronyms')json={revision:0,entries:[]};
   else if(url.pathname==='/material-items/variants'&&req.method()==='POST'){writes.push(req.postDataJSON());json={id:'saved'};}
   else throw Error('Unexpected request '+url.pathname);
   return r.fulfill({headers,json});
  });
  for(const [name,quantity,unitId]of [['Cone','100',20],['Bundle','10.5',35],['Kilogram','3',4],['Millimeter','0.002',6]]){
   reportingUnit=unitId===6?kg:m;
   await page.goto(`http://127.0.0.1:${port}/${fixture.split('/')[1]}?lang=${lang}&theme=${theme}`);
   const owner=page.getByRole('textbox',{name:new RegExp(t.owner)});await owner.fill('Vendor').catch(async e=>{console.error(JSON.stringify({errors,body:await page.locator('body').innerText()}));throw e;});await owner.press('Enter');
   const type=page.getByRole('combobox',{name:new RegExp(t.variant,'i')});
   if(unitId===20){await type.fill('7');const option=page.getByRole('option',{name:'7mm',exact:true});if(theme==='touch')await option.tap();else await option.click();}else await type.fill('8mm');
   const unit=page.getByRole('textbox',{name:t.unit,exact:true});await unit.fill(name);await unit.press('Enter');
   const amount=unitId===4||unitId===6?page.locator('[data-material-measure-fields] input').first():page.getByRole('combobox',{name:new RegExp(c.bundleQuantity,'i')});await amount.fill(quantity).catch(async e=>{console.error(JSON.stringify({errors,body:await page.locator('body').innerText()}));throw e;});
   if(unitId===4||unitId===6){
    const direction=page.locator('[data-material-measure-fields] .MuiToggleButton-root');
    await direction.nth(1).click();
    assert.equal(await direction.nth(1).getAttribute('aria-pressed'),'true');
    assert.equal(await amount.inputValue(),quantity,'changing direction preserves the entered number');
   }
   const contentUnit=page.getByRole('textbox',{name:new RegExp(c.bundleUnit,'i')});assert.equal(await contentUnit.inputValue(),unitId===6?'Kilogram':'Meter');
   const save=page.getByRole('button',{name:t.save,exact:true});await save.waitFor();assert.equal(await save.isEnabled(),true);
   if(theme==='touch')await save.tap();else if(theme==='compact')await save.press('Enter');else await save.click();
   await page.getByText('Saved',{exact:true}).waitFor().catch(async e=>{console.error(JSON.stringify({errors,writes,body:await page.locator('body').innerText()}));throw e;});const body=writes.at(-1);assert.equal(body.masterId,`system:52:${unitId}:9`);assert.equal(body.bundle.quantity,quantity);assert.equal(body.bundle.unitId,unitId===6?4:2);assert.equal(body.bundle.direction,unitId===4||unitId===6?'INVERSE':undefined);assert.equal(body.winding,undefined);assert.equal(body.typeText,unitId===20?'7mm':'8mm');assert.equal(body.typeId,null,'shared suggestions never supply another company type ID');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  }
  assert.deepEqual(errors,[]);await page.close();console.log('PASS common package registration',lang,theme);
 }
}finally{await browser?.close();server.kill();unlinkSync(fixture);}
