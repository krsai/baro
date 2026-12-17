import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {EXPENSE_REQUEST_TEXT} from '../frontend/src/constants/expenseRequest.js';
const fixture='frontend/material-document-units-test.html',port=43621;
assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline,Table,TableBody}from'@mui/material';import{createAppTheme}from'/src/theme';import Line from'/src/components/ExpenseRequestLine';import{newExpenseLine,expenseLinePayload}from'/src/utils/expenseRequest.mjs';import{EXPENSE_REQUEST_TEXT}from'/src/constants/expenseRequest';import{materialExpenseLineSelection}from'/src/utils/materialLineSelection.mjs';
const q=new URLSearchParams(location.search),lang=q.get('lang'),names=name=>({nameEn:name,nameKo:name,nameVi:name});
const units=[{id:1,code:'m',categories:['LENGTH'],...names('Meter')},{id:2,code:'yd',categories:['LENGTH'],...names('Yard')},{id:3,code:'kg',categories:['WEIGHT'],...names('Kilogram')},{id:4,code:'bundle',categories:['PACKAGING'],...names('Bundle')},{id:5,code:'mm',categories:['LENGTH'],...names('Millimeter')},{id:6,code:'pcs',categories:['COUNT'],...names('Piece')},{id:7,code:'cone',categories:['WINDING'],...names('Cone')}].map(unit=>({...unit,isActive:true}));
const codes=[{id:1,baseId:8,code:'PTGE',vatEnabled:false,isActive:true,base:{id:8,entryMode:'GENERAL',requiredFields:[],attributeInputs:{},materialSettings:{enabled:true,representativeUnitId:1},orderInput:'HIDDEN',styleInput:'HIDDEN',processInput:'HIDDEN'}}];
function Page(){const[line,setLine]=React.useState(()=>({...newExpenseLine(),transactionCodeId:1,...materialExpenseLineSelection({details:{}},{id:'master',unitId:2,data:{variantId:'source',variantRevision:1,unitId:2,unit:units[1]}},units[0]),...(q.has('restored')?{unitId:2,unit:units[1],materialMeasure:{bundle:null,winding:null}}:{}),quantity:'5',unitPrice:'10',currency:'USD',...(q.has('legacy')?{unitId:7,unit:units[6],materialMeasure:undefined,materialItemSnapshot:{variantId:'legacy-cone',unitId:7,unit:units[6],winding:{lengthMeters:'10'}}}:{})}));const change=React.useCallback((key,patch)=>setLine(value=>({...value,...patch})),[]),status=React.useCallback((key,value)=>{window.validLine=value;},[]);window.line=line;window.payload=expenseLinePayload(line);return React.createElement(Table,null,React.createElement(TableBody,null,React.createElement(Line,{line,index:0,codes,units,orders:[],orgId:1,languageCode:lang,labels:EXPENSE_REQUEST_TEXT[lang],settings:{defaultVatRate:0},onChange:change,onStatus:status,onAdd:()=>{},onRemove:()=>{}})));}createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(ThemeProvider,{theme:createAppTheme('standard')},React.createElement(CssBaseline),React.createElement(Page))));</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${fixture.split('/')[1]}`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of (process.argv.includes('--vi-only')?['vi']:['ko','en','vi']))for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const noop=()=>{};export const useAppActions=()=>({setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop,markTabChanged:noop,clearTabChanged:noop});'}));
  await page.goto(`http://127.0.0.1:${port}/${fixture.split('/')[1]}?lang=${lang}`);
  const t=EXPENSE_REQUEST_TEXT[lang],unit=page.getByTestId('expense-line').getByRole('combobox',{name:new RegExp(t.unit,'i')});
  assert.equal(await page.evaluate(()=>window.line.unitId),1,'the selected code defaults to meters even when the material uses yards');
  const choose=async name=>{await unit.click().catch(async error=>{console.error(JSON.stringify({errors,body:await page.locator('body').innerText()}));throw error;});await page.getByRole('option',{name,exact:true}).click();};
  await choose('Yard');await page.locator('[data-material-reporting-total]').filter({hasText:'4.572 m'}).waitFor();assert.equal(await page.locator('[data-material-conversion-row]').count(),0);
  const applyLabel={ko:'적용',en:'Apply',vi:'Áp dụng'}[lang],cancelLabel={ko:'취소',en:'Cancel',vi:'Hủy'}[lang];
  await choose('Kilogram');const modal=page.getByRole('dialog');await modal.waitFor();await page.waitForFunction(()=>window.validLine===false);
  assert.equal(await page.evaluate(()=>window.line.unitId),2,'unit selection stays unchanged until the conversion is applied');
  assert.equal(await modal.getByRole('button',{name:applyLabel,exact:true}).isDisabled(),true);
  const question={ko:'1 kg당 몇 m인가요?',en:'How many m per 1 kg?',vi:'1 kg tương đương bao nhiêu m?'}[lang];await modal.getByText(question,{exact:true}).waitFor();
  const amount=modal.locator('[data-material-measure-fields] input').first();assert.ok((await amount.boundingBox()).width>=180,'the conversion input has readable width');
  await amount.fill('4');await modal.getByRole('button',{name:cancelLabel,exact:true}).click();await modal.waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>window.line.unitId),2,'cancel preserves the previous unit and document input');
  await choose('Kilogram');await amount.fill('3');await amount.press('Enter');assert.equal(await modal.isVisible(),true);assert.equal(await page.evaluate(()=>window.line.unitId),2,'Enter in the conversion field does not submit the document');await page.waitForFunction(()=>window.validLine===false);await modal.getByRole('button',{name:applyLabel,exact:true}).click();await modal.waitFor({state:'hidden'});await page.waitForFunction(()=>window.validLine===true);
  await page.locator('[data-material-reporting-total]').filter({hasText:'15 m'}).waitFor();
  await page.locator('[data-material-conversion-rate]').filter({hasText:'1 kg ≈ 3 m'}).waitFor();
  await page.locator('[data-material-conversion-edit]').click();assert.equal(await amount.inputValue(),'3');
  await modal.locator('.MuiToggleButton-root').nth(1).click();await amount.fill('2');await modal.getByRole('button',{name:cancelLabel,exact:true}).click();await modal.waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>window.payload.materialMeasure.bundle.quantity),'3','cancelling rate edits preserves the applied conversion');
  await page.locator('[data-material-conversion-edit]').click();assert.equal(await amount.inputValue(),'3');await modal.locator('.MuiToggleButton-root').nth(1).click();await amount.fill('2');
  await modal.getByRole('button',{name:applyLabel,exact:true}).click();await modal.waitFor({state:'hidden'});await page.locator('[data-material-reporting-total]').filter({hasText:'2.5 m'}).waitFor();
  assert.deepEqual(await page.evaluate(()=>[window.payload.unitId,window.payload.materialMeasure.bundle.quantity,window.payload.materialMeasure.bundle.direction,window.line.quantity,window.line.unitPrice]),[3,'2','INVERSE','5','10']);
  await choose('Bundle');await page.waitForFunction(()=>window.validLine===false);await amount.fill('100');await modal.getByRole('button',{name:applyLabel,exact:true}).click();await modal.waitFor({state:'hidden'});await page.waitForFunction(()=>window.validLine===true);await page.locator('[data-material-reporting-total]').filter({hasText:'500 m'}).waitFor();
  await choose('Millimeter');assert.equal(await page.locator('[data-material-conversion-row]').count(),0);await page.locator('[data-material-reporting-total]').filter({hasText:'0.005 m'}).waitFor();
  await choose('Piece');await modal.waitFor();await modal.locator('.MuiToggleButton-root').nth(1).click();await amount.fill('0.5');assert.equal(await amount.inputValue(),'0.5','inverse count rates retain fractional pieces per reporting unit');await modal.getByRole('button',{name:applyLabel,exact:true}).click();await modal.waitFor({state:'hidden'});await page.locator('[data-material-reporting-total]').filter({hasText:'10 m'}).waitFor();assert.equal(await page.evaluate(()=>window.payload.materialMeasure.bundle.quantity),'0.5');
  await page.goto(`http://127.0.0.1:${port}/${fixture.split('/')[1]}?lang=${lang}&restored`);
  await page.locator('[data-material-reporting-total]').filter({hasText:'4.572 m'}).waitFor();assert.equal(await page.evaluate(()=>window.line.unitId),2,'restoring a draft preserves the selected yard unit');
  await page.goto(`http://127.0.0.1:${port}/${fixture.split('/')[1]}?lang=${lang}&legacy`);await page.locator('[data-material-reporting-total]').filter({hasText:'50 m'}).waitFor();await page.locator('[data-material-conversion-edit]').click();await modal.waitFor();await amount.fill('3');await modal.getByRole('button',{name:applyLabel,exact:true}).click();await modal.waitFor({state:'hidden'});await page.locator('[data-material-reporting-total]').filter({hasText:'15 m'}).waitFor();
  assert.deepEqual(errors,[]);await page.close();console.log('PASS expense unit choice and automatic/manual stock totals',lang,width);
 }
}finally{await browser?.close();server.kill();unlinkSync(fixture);}
