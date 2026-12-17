import {materialConversionText} from '../frontend/src/constants/materialConversion.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const file='frontend/material-master-settings-test.html',port=43543;
assert.ok(!existsSync(file));
writeFileSync(file,`<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import theme from'/src/theme';import Page from'/src/pages/App/AccountingCodeSettings';import{MATERIAL_SETTINGS_TEXT}from'/src/components/MaterialCodeSettings';import{EXPENSE_TEXT}from'/src/constants/expenseTypes';const lang=new URLSearchParams(location.search).get('lang');window.labels=MATERIAL_SETTINGS_TEXT[lang];window.inputs=EXPENSE_TEXT[lang];createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(Page)));
</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let n=0;n<100;n++){try{if((await fetch(`http://127.0.0.1:${port}/material-master-settings-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],writes=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const LanguageProvider=({children})=>children;export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const AppProvider=({children})=>children;export const useAppActions=()=>({showNotification:()=>{},removeNotification:()=>{}});'}));
  const roles=[{id:1,nameEn:'Distribution'}],industries=[{id:3,partnerRoleId:1,nameEn:'Garment accessories',isActive:true,materialManagement:true}],original={id:7,code:'CTN',nameEn:'Carton box',nameKo:'카톤 박스',nameVi:'Thùng carton',isActive:true,industryIds:[3],industries,industryRevision:1,materialRevision:2,attributeInputs:{},requiredFields:[],orderInput:'HIDDEN',styleInput:'HIDDEN',processInput:'HIDDEN',materialSettings:{enabled:true,stockFields:['unit'],unitInput:'REQUIRED',colorInput:'HIDDEN'}};
  let saved=original,reject=true;const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'*','Access-Control-Allow-Headers':'*'};
  await page.route('**/text-acronyms*',r=>r.fulfill({headers,json:{revision:0,entries:[]}}));
  await page.route('**/system-setting-defaults/**',r=>{
   const req=r.request(),url=new URL(req.url());if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});
   if(['PUT','POST'].includes(req.method())){const body=req.postDataJSON();writes.push(body);if(reject){reject=false;return r.fulfill({headers,status:400,json:{error:'UNAVAILABLE'}});}saved={...original,...body,id:req.method()==='POST'?8:original.id};return r.fulfill({headers,json:saved});}
   return r.fulfill({headers,json:url.pathname.endsWith('/code-bases')?[saved,{...original,id:9,code:'PTG',nameEn:'Pocketing'}]:url.pathname.endsWith('/partner-roles')?roles:url.pathname.endsWith('/expense-units')?[{id:42,code:'m',nameEn:'Meter',isActive:true,categories:['LENGTH']},{id:43,code:'yard',nameEn:'Yard',isActive:true,categories:['LENGTH']},{id:44,code:'cone',nameEn:'Cone',isActive:true,categories:['WINDING']},{id:45,code:'kg',nameEn:'Kilogram',isActive:true,categories:['WEIGHT']}]:industries});
  });
  await page.goto(`http://127.0.0.1:${port}/material-master-settings-test.html?lang=${lang}`);
  const edit={ko:'상세',en:'Details',vi:'Chi tiết'}[lang],save={ko:'저장',en:'Save',vi:'Lưu'}[lang];
  await page.getByRole('row').filter({hasText:'CTN'}).getByRole('button',{name:edit,exact:true}).click().catch(async e=>{console.error(JSON.stringify({errors,body:await page.locator('body').innerText()}));throw e;});const dialog=page.getByRole('dialog');
  const t=await page.evaluate(()=>window.labels),d=await page.evaluate(()=>window.inputs);
  const arrows=dialog.locator('[data-accounting-navigation] button'),codeInput=dialog.locator('[data-accounting-identity-row] input').first();
  assert.equal(await arrows.nth(0).isDisabled(),true);await arrows.nth(1).click();assert.equal(await codeInput.inputValue(),'PTG');assert.equal(await arrows.nth(1).isDisabled(),true);
  await arrows.nth(0).focus();await page.keyboard.press('ArrowLeft');assert.equal(await codeInput.inputValue(),'CTN');
  await arrows.nth(1).focus();await page.keyboard.press('ArrowRight');assert.equal(await codeInput.inputValue(),'PTG');
  await arrows.nth(0).click();await codeInput.focus();await page.keyboard.press('ArrowRight');assert.equal(await codeInput.inputValue(),'CTN','typing arrows do not change the record');
  await codeInput.fill('CTM');await arrows.nth(1).click();assert.equal(await codeInput.inputValue(),'CTM','navigation preserves unsaved edits');assert.equal(await dialog.getByRole('status').count(),1);assert.equal(writes.length,0);
  await codeInput.fill('CTN');

  const compactHeight=(await dialog.boundingBox()).height;
  assert.ok(compactHeight<=953);
  assert.ok(await dialog.getByRole('button',{name:save,exact:true}).isDisabled());
  assert.equal(await dialog.locator('[data-unit-category-field]').count(),0,'base codes no longer ask users to classify units');
  const unitInput=dialog.getByRole('textbox',{name:new RegExp(materialConversionText[lang].representative,'i')});
  const categoryBounds=await unitInput.locator('..').boundingBox(),codeBounds=await dialog.locator('input').first().locator('..').boundingBox();
  assert.ok(Math.abs(categoryBounds.height-codeBounds.height)<=1,'reporting unit matches the standard input height');
  if(width===1440){
   for(const input of await dialog.locator('[data-accounting-identity-row] input').all())assert.ok(Math.abs((await input.locator('..').boundingBox()).y-codeBounds.y)<=1,'code and all three names share the first row');
   const directionBounds=await dialog.locator('#accounting-cash-direction').locator('..').boundingBox();
   assert.ok(Math.abs(categoryBounds.y-directionBounds.y)<=1,'reporting unit and cash direction share the second row');
   assert.ok(categoryBounds.y>codeBounds.y,'unit follows the identity row');
  }
  const representative=dialog.getByRole('textbox',{name:new RegExp(materialConversionText[lang].representative,'i')});await representative.fill('m');await representative.press('Enter');assert.equal(writes.length,0);
  for(const kind of ['subtypes','inputs','master'])assert.ok((await dialog.locator(`[data-accounting-summary="${kind}"]`).boundingBox()).height<=(width===1440?56:140));
  await dialog.locator('#accounting-master-toggle').click();const panel=dialog.locator('#accounting-input-panel');
  assert.equal(await panel.getByRole('combobox').count(),0);assert.equal(await panel.getByRole('table').count(),0);
  assert.equal(await panel.getByRole('checkbox',{name:t.customer,exact:true}).count(),0);
  for(const key of ['type','color'])await panel.getByRole('checkbox',{name:t[key],exact:true}).check();
  assert.equal(await panel.getByRole('checkbox',{name:t.unit,exact:true}).isChecked(),true);assert.equal(await panel.getByRole('checkbox',{name:t.unit,exact:true}).isDisabled(),true);
  await panel.press('Escape');await panel.waitFor({state:'hidden'});
  await dialog.locator('#accounting-input-toggle').click();
  assert.equal(await panel.getByRole('checkbox',{name:t.owner,exact:true}).count(),0);assert.equal(await panel.getByRole('checkbox',{name:t.dimensions,exact:true}).count(),0);
  await panel.getByRole('checkbox',{name:d.transportDate,exact:true}).check();await panel.press('Escape');await panel.waitFor({state:'hidden'});
  await Promise.all([page.waitForResponse(r=>r.status()===400),dialog.getByRole('button',{name:save,exact:true}).click()]);assert.equal(writes.length,1);await dialog.locator('#accounting-master-toggle').click();assert.equal(await panel.getByRole('checkbox',{name:t.owner,exact:true}).isChecked(),true);await panel.press('Escape');await panel.waitFor({state:'hidden'});
  await dialog.getByRole('button',{name:save,exact:true}).click();await dialog.waitFor({state:'hidden'});
  assert.deepEqual(writes[0],writes[1]);assert.deepEqual(saved.attributeInputs,{});assert.deepEqual(saved.requiredFields,['transportDate']);assert.equal(saved.materialSettings.unitCategories,undefined);assert.equal(saved.materialSettings.representativeUnitId,42);assert.equal(saved.materialSettings.unitIds,undefined);assert.equal(saved.materialSettings.masterInputs.dimensions,undefined);assert.deepEqual(saved.materialSettings.stockFields,['unit']);
  await page.getByRole('row').filter({hasText:'CTN'}).getByRole('button',{name:edit,exact:true}).click().catch(async e=>{console.error(JSON.stringify({errors,body:await page.locator('body').innerText()}));throw e;});await dialog.locator('#accounting-master-toggle').click();assert.equal(await panel.getByRole('checkbox',{name:t.type,exact:true}).isChecked(),true);
  await panel.press('Escape');await panel.waitFor({state:'hidden'});await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  await page.getByTestId('hierarchy-panel').getByRole('button',{name:/Garment accessories/}).click();await page.getByRole('button',{name:{ko:'기본 코드 등록',en:'Add base code',vi:'Thêm mã gốc'}[lang],exact:true}).click();
  await dialog.getByRole('textbox',{name:{ko:'기본 코드',en:'Base code',vi:'Mã gốc'}[lang],exact:false}).fill('THR');await dialog.getByRole('textbox').nth(2).fill('Thread');
  await representative.fill('m');await representative.press('Enter');
  await dialog.getByRole('button',{name:save,exact:true}).click();await dialog.waitFor({state:'hidden'});assert.equal(writes.at(-1).materialSettings.unitCategories,undefined);assert.equal(writes.at(-1).materialSettings.unitIds,undefined);assert.equal(writes.at(-1).materialUnitId,undefined);
  assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);await page.close();console.log('PASS representative unit selection and preserved settings drafts',lang,width);
 }
}finally{await browser?.close();server.kill();unlinkSync(file);}
