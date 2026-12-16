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
   return r.fulfill({headers,json:url.pathname.endsWith('/code-bases')?[saved]:url.pathname.endsWith('/partner-roles')?roles:url.pathname.endsWith('/expense-units')?[{id:42,code:'m',nameEn:'Meter',isActive:true,categories:['LENGTH']},{id:43,code:'yard',nameEn:'Yard',isActive:true,categories:['LENGTH']},{id:44,code:'cone',nameEn:'Cone',isActive:true,categories:['WINDING']},{id:45,code:'kg',nameEn:'Kilogram',isActive:true,categories:['WEIGHT']}]:industries});
  });
  await page.goto(`http://127.0.0.1:${port}/material-master-settings-test.html?lang=${lang}`);
  const edit={ko:'상세',en:'Details',vi:'Chi tiết'}[lang],save={ko:'저장',en:'Save',vi:'Lưu'}[lang];
  await page.getByRole('row').filter({hasText:'CTN'}).getByRole('button',{name:edit,exact:true}).click().catch(async e=>{console.error(JSON.stringify({errors,body:await page.locator('body').innerText()}));throw e;});const dialog=page.getByRole('dialog');
  const t=await page.evaluate(()=>window.labels),d=await page.evaluate(()=>window.inputs);
  const compactHeight=(await dialog.boundingBox()).height;
  assert.ok(compactHeight<=953);
  assert.ok(await dialog.getByRole('button',{name:save,exact:true}).isDisabled());
  const categoryLabel={ko:'단위 속성',en:'Unit categories',vi:'Thuộc tính đơn vị'}[lang],lengthLabel={ko:'길이',en:'Length',vi:'Chiều dài'}[lang],windingLabel={ko:'권취',en:'Winding',vi:'Cuộn sợi'}[lang],applyLabel={ko:'적용',en:'Apply',vi:'Áp dụng'}[lang],cancelLabel={ko:'취소',en:'Cancel',vi:'Hủy'}[lang];
  const unitField=dialog.locator('[data-unit-category-field]');
  const categoryBounds=await unitField.locator('.MuiInputBase-root').boundingBox(),codeBounds=await dialog.locator('input').first().locator('..').boundingBox();
  assert.ok(Math.abs(categoryBounds.height-codeBounds.height)<=1,'unit categories match the standard input height');
  if(width===1440)assert.ok(Math.abs(categoryBounds.y-codeBounds.y)<=1,'unit categories align with the code field');
  const unit=unitField.getByRole('button');await unit.click();let picker=page.getByRole('dialog').last();
  await picker.locator('[data-record-key="WINDING"]').click();await picker.getByRole('cell',{name:'cone',exact:true}).waitFor();assert.equal(await picker.getByRole('checkbox',{name:windingLabel,exact:true}).isChecked(),false,'previewing member units never selects the category');
  await picker.locator('[data-record-key="LENGTH"]').click();await picker.getByRole('cell',{name:'yard',exact:true}).waitFor();assert.equal(await picker.getByRole('cell',{name:'cone',exact:true}).count(),0);
  const panes=picker.locator('[data-list-detail]');if(width===1440){const left=await panes.locator('[data-list-detail-list]').boundingBox(),right=await panes.locator('[data-list-detail-content]').boundingBox();assert.ok(left.x+left.width<=right.x+1,'categories and units use a left/right layout');}
  assert.equal(await picker.locator('[data-list-detail-content]').getByRole('checkbox').count(),0,'units are read-only members, not individually selectable');
  await picker.getByRole('checkbox',{name:lengthLabel,exact:true}).check();await picker.getByRole('button',{name:cancelLabel,exact:true}).click();assert.equal(await dialog.locator('[data-unit-category-field] .MuiChip-root').count(),0);assert.equal(writes.length,0);
  await unit.click();picker=page.getByRole('dialog').last();await picker.getByRole('checkbox',{name:lengthLabel,exact:true}).check();await picker.getByRole('button',{name:applyLabel,exact:true}).click();assert.equal(await dialog.locator('[data-unit-category-field] .MuiChip-root').innerText(),lengthLabel);assert.equal(writes.length,0,'applying the selection only changes the code draft');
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
  assert.deepEqual(writes[0],writes[1]);assert.deepEqual(saved.attributeInputs,{});assert.deepEqual(saved.requiredFields,['transportDate']);assert.deepEqual(saved.materialSettings.unitCategories,['LENGTH']);assert.equal(saved.materialSettings.representativeUnitId,42);assert.equal(saved.materialSettings.unitIds,undefined);assert.equal(saved.materialSettings.masterInputs.dimensions,undefined);assert.deepEqual(saved.materialSettings.stockFields,['unit']);
  await page.getByRole('row').filter({hasText:'CTN'}).getByRole('button',{name:edit,exact:true}).click().catch(async e=>{console.error(JSON.stringify({errors,body:await page.locator('body').innerText()}));throw e;});await dialog.locator('#accounting-master-toggle').click();assert.equal(await panel.getByRole('checkbox',{name:t.type,exact:true}).isChecked(),true);
  await panel.press('Escape');await panel.waitFor({state:'hidden'});await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  await page.getByTestId('hierarchy-panel').getByRole('button',{name:/Garment accessories/}).click();await page.getByRole('button',{name:{ko:'기본 코드 등록',en:'Add base code',vi:'Thêm mã gốc'}[lang],exact:true}).click();
  await dialog.getByRole('textbox',{name:{ko:'기본 코드',en:'Base code',vi:'Mã gốc'}[lang],exact:false}).fill('THR');await dialog.getByRole('textbox').nth(2).fill('Thread');
  await unit.click();picker=page.getByRole('dialog').last();await picker.getByRole('checkbox',{name:windingLabel,exact:true}).check();await picker.getByRole('cell',{name:'cone',exact:true}).waitFor();await picker.getByRole('button',{name:applyLabel,exact:true}).click();
  await representative.fill('m');await representative.press('Enter');
  await dialog.getByRole('button',{name:save,exact:true}).click();await dialog.waitFor({state:'hidden'});assert.deepEqual(writes.at(-1).materialSettings.unitCategories,['WINDING']);assert.equal(writes.at(-1).materialSettings.unitIds,undefined);assert.equal(writes.at(-1).materialUnitId,undefined);
  assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);await page.close();console.log('PASS representative unit selection and preserved settings drafts',lang,width);
 }
}finally{await browser?.close();server.kill();unlinkSync(file);}
