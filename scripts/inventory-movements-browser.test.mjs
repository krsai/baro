import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {materialItemText} from '../frontend/src/constants/materialItems.js';

const fixture='frontend/inventory-movement-acceptance.html',port=43293;
assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<!doctype html><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter,Route,Routes} from 'react-router-dom';import {InventoryEntry,InventoryRows} from '/src/pages/App/inventory/InventoryMovements.jsx';
import {ThemeProvider,CssBaseline} from '@mui/material';import theme from '/src/theme';
createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(MemoryRouter,{initialEntries:['/inventory/movements/new']},React.createElement(Routes,null,React.createElement(Route,{path:'/inventory/movements/new',element:React.createElement(InventoryEntry)}),React.createElement(Route,{path:'/inventory/movements',element:React.createElement(InventoryRows,{view:'history'})})))));
</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore'});
let browser;
try{
 for(let i=0;i<80;i++){try{if((await fetch(`http://127.0.0.1:${port}/inventory-movement-acceptance.html`)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 const master={id:'box',data:{nameEn:'Carton Box',nameKo:'Carton Box',nameVi:'Carton Box',baseSnapshot:{code:'CTN'},unit:{id:1,code:'PCS',categories:['PACKAGING'],nameEn:'Each',nameKo:'Each',nameVi:'Each'}}};
 const people=[{id:3,employeeNo:'E003',name:'Drafter'},{id:4,employeeNo:'E004',name:'Warehouse user'}];
 const items=[{id:'own',masterId:'box',baseId:1,revision:2,master:master.data,attributes:{owner:{id:1,name:'BARO'},type:{nameEn:'10x10x10'},color:{code:'RED',nameEn:'Red'},dimensions:{}}},{id:'other',masterId:'box',baseId:1,revision:1,master:master.data,attributes:{owner:{id:2,name:'THE SAN'},type:{nameEn:'20x20x20'},color:null,dimensions:{}}}];
 const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
 const {materialItemText}=await import('../frontend/src/constants/materialItems.js');
 const {inventoryEntryText}=await import('../frontend/src/constants/inventoryEntry.js');
 const {inventoryApprovalText}=await import('../frontend/src/constants/inventoryApproval.js');
 const {EXPENSE_LOOKUP_TEXT}=await import('../frontend/src/constants/expenseLookup.js');
 for(const lang of ['ko','en','vi'])for(const width of [1440,390])for(const mode of ['other','self','issue']){
  console.log('Checking inventory movement',lang,width,mode);
  const page=await browser.newPage({viewport:{width,height:900}}),writes=[],errors=[];page.setDefaultTimeout(10000);page.on('pageerror',error=>errors.push(error.message));
  const t=materialItemText[lang],e=inventoryEntryText[lang],a=inventoryApprovalText[lang],l=EXPENSE_LOOKUP_TEXT[lang],item=items[mode==='self'?0:1];
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({activeOrgId:1});'}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'import React from "/node_modules/.vite/deps/react.js";export const LanguageContext=React.createContext(null);export const useLanguage=()=>({languageCode:'+JSON.stringify(lang)+'});'}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const noop=()=>{};const a={showNotification:noop,setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop,markTabChanged:noop,clearTabChanged:noop};export const useAppActions=()=>a;'}));
  await page.route('**/material-items/catalogue?*',r=>r.fulfill({headers,json:{codes:[{baseId:1,base:{id:1,code:'CTN',nameEn:'Carton Box',nameKo:'Carton Box',nameVi:'Carton Box'}}]}}));
  const lostResponse=width===390&&mode==='issue';
  await page.route('**/inventory-entry**',r=>{
   const req=r.request(),path=new URL(req.url()).pathname;if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});
   if(path.endsWith('/approval-preview')){const drafter={id:3,name:'Drafter',orgRole:'ADMIN',gradeId:1,grade:{id:1,name:'Director',nameEn:'Director',nameKo:'Director',nameVi:'Director'}};return r.fulfill({headers,json:{policy:{revision:1},drafter,automatic:true,stages:[{employeeId:3,name:'Drafter',role:'ADMIN',key:'final-self',candidates:[drafter]}]}});}
   if(path.endsWith('/approvals'))return r.fulfill({headers,json:[]});
   if(path.endsWith('/purchase-expenses'))return r.fulfill({headers,json:[{expenseItemId:'purchase-line',requestId:1,version:1,managementNumber:'EXP-1',requestDate:'2026-11-19',line:1,description:'Carton purchase',quantity:'100'},{expenseItemId:'second',requestId:2,version:2,managementNumber:'EXP-2',requestDate:'2026-11-20',line:1,description:'Other purchase',quantity:'200'}]});
   if(path.endsWith('/items'))return r.fulfill({headers,json:items.map(row=>({...row,materialSettings:{masterInputs:{color:mode==='other'?'REQUIRED':'HIDDEN'}}}))});
   if(path.endsWith('/options'))return r.fulfill({headers,json:{units:[master.data.unit,{id:2,code:'M',nameEn:'Meter',nameKo:'Meter',nameVi:'Meter',categories:['LENGTH']}],reportingUnit:master.data.unit,measureUnits:[master.data.unit],colors:[{id:1,code:'WHT',nameEn:'White',nameKo:'White',nameVi:'White'}]}});
   if(path.endsWith('/employees'))return r.fulfill({headers,json:{currentEmployeeId:3,employees:people}});
   if(path.endsWith('/history'))return r.fulfill({headers,json:[{id:'one',status:'PENDING',revision:1,date:'2026-11-20',quantity:mode==='issue'?'-1250.0000':'1250.0000',remark:'Remark test',master:master.data,attributes:item.attributes,userSnapshot:people[1]}]});
   if(req.method()!=='POST')throw Error('Unexpected endpoint '+path);
   writes.push(req.postDataJSON());
   if(lostResponse&&writes.length===1)return r.fulfill({headers,status:500,json:{error:'UNKNOWN_RESULT'}});
   return r.fulfill({headers,status:201,json:{id:'one'}});
  });
  await page.route('**/text-acronyms*',r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'},json:{revision:1,entries:[]}}));await page.goto('http://127.0.0.1:'+port+'/inventory-movement-acceptance.html',{timeout:60000});
  await page.getByRole('heading',{name:a.register,exact:true}).waitFor().catch(async error=>{console.error('DIAGNOSTIC',JSON.stringify({errors,body:(await page.locator('body').innerText()).slice(0,2400)}));throw error;});
  const header=page.getByTestId('document-entry-header'),lines=page.getByTestId('inventory-entry-lines');
  const initialEvidence=header.locator('[data-evidence-input-action]');
  assert.ok(await initialEvidence.isVisible()&&await initialEvidence.isEnabled());
  if(mode==='other'){
   await initialEvidence.click();
   await page.getByText(e.hint,{exact:true}).waitFor();
   await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});
  }
  assert.ok(await lines.evaluate(container=>{
   const table=container.querySelector('table'),cell=table.querySelector('tbody td:nth-last-child(2)');
   const field=cell.querySelector('.MuiFormControl-root');
   return table.offsetWidth>=container.clientWidth-1&&field.offsetWidth>=cell.offsetWidth-20;
  }),'the initial table and unit control fill their available width');
  assert.equal(await lines.getByRole('textbox',{name:e.user,exact:true}).count(),0);
  assert.deepEqual((await lines.locator('thead th').allTextContents()).slice(0,3),['#',e.direction,e.material]);
  await lines.getByRole('button',{name:e.addRow}).click();
  assert.equal(await lines.locator('tbody tr').count(),2);
  await lines.getByRole('button',{name:e.removeRow}).last().click();
  assert.equal(await lines.locator('tbody tr').count(),1);
  const user=header.getByRole('textbox',{name:e.user,exact:true});await user.fill('E004');await user.press('Enter');assert.match(await user.inputValue().catch(async error=>{console.error(JSON.stringify({lang,width,mode,errors,writes,body:await page.locator('body').innerText()}));throw error;}),/Warehouse user/);
  if(mode==='issue'){await lines.getByRole('combobox',{name:e.direction,exact:true}).click();await page.getByRole('option').nth(1).click();}
  const material=lines.getByRole('textbox',{name:e.material,exact:true});await material.fill('CTN');await material.press('Enter');
  const chooser=page.getByRole('dialog');await chooser.waitFor();
  assert.equal(writes.length,0);assert.ok((await lines.locator('input[aria-label]').evaluateAll(nodes=>nodes.map(node=>node.value))).includes('CTN'),'code alone must not select a stock item');
  const target=chooser.getByRole('row').filter({has:page.getByRole('cell',{name:mode==='self'?'BARO':'THE SAN',exact:true})});
  await target.click();await target.getByRole('button',{name:materialItemText[lang].select,exact:true}).click();await chooser.waitFor({state:'hidden'});
  assert.match(await material.inputValue(),mode==='self'?/10x10x10/:/20x20x20/);
  if(mode==='other'){const color=lines.getByRole('textbox',{name:t.color,exact:true});await color.fill('WHT');await color.press('Enter');}
  else assert.equal(await lines.getByRole('textbox',{name:t.color,exact:true}).count(),0);
  const unit=lines.getByRole('textbox',{name:t.unit,exact:true});assert.equal(await unit.inputValue(),'Each');assert.equal(await unit.isEditable(),true);
  if(mode==='self'&&lang==='ko'){
   await unit.fill('M');await unit.press('Enter');
   const modal=page.locator('[data-material-conversion-dialog]');
   await modal.locator('[data-material-conversion-amount] input').first().fill('2');
   if(process.argv.includes('--screenshots'))await modal.screenshot({path:'logs/inventory-modal-'+width+'.png'});
   await modal.getByRole('button',{name:'적용',exact:true}).click();
   await lines.locator('[data-material-conversion-rate]').filter({hasText:'1 M ≈ 2 PCS'}).waitFor();
   await modal.waitFor({state:'hidden'});
   const conversion=lines.locator('[data-inventory-conversion] button');
   const [rateBox,unitBox]=await Promise.all([conversion.boundingBox(),unit.boundingBox()]);
   assert.ok(Math.abs(rateBox.y+rateBox.height/2-unitBox.y-unitBox.height/2)<3);
   assert.equal(await lines.locator('tbody tr').count(),1);
   assert.ok(await conversion.evaluate(button=>button.getBoundingClientRect().right<=button.closest('tr').lastElementChild.getBoundingClientRect().left+1));
   if(process.argv.includes('--screenshots'))await page.screenshot({path:'logs/inventory-conversion-'+width+'.png'});
   await unit.fill('PCS');await unit.press('Enter');
   await page.waitForFunction(()=>!document.querySelector('[data-material-conversion-edit]'));
  }
  const evidence=header.locator('[data-evidence-input-action]');
  const count=mode!=='self'||lang==='vi'?0:lang==='ko'?2:1;
  if(mode==='self'){
   assert.ok(await evidence.isEnabled());
   await evidence.click();
   const dialog=page.getByRole('dialog');
   await dialog.getByRole('checkbox',{name:/EXP-1/}).check();
   if(count===2)await dialog.getByRole('checkbox',{name:/EXP-2/}).check();
   await dialog.getByRole('button',{name:e.link+' ('+(count||1)+')',exact:true}).click();
   await dialog.waitFor({state:'hidden'});
   if(!count){
    await evidence.click();await dialog.getByRole('checkbox',{name:/EXP-1/}).uncheck();
    await dialog.getByRole('button',{name:e.unlink,exact:true}).click();
    await dialog.waitFor({state:'hidden'});
   }
   if(count===2)assert.match(await evidence.innerText(),/EXP-1.*\+1/);
  }else assert.equal(await evidence.count(),1);
  await lines.locator('tbody td').nth(mode==='other'?5:4).getByRole('textbox').fill('1250');await page.getByRole('textbox',{name:new RegExp(e.remark,'i')}).fill('Remark test');
  const multi=mode==='self'&&lang==='ko';
  if(multi){
   await page.getByRole('button',{name:e.addRow,exact:true}).last().click();
   const second=lines.locator('tbody tr').nth(1);
   const next=second.getByRole('textbox',{name:e.material,exact:true});
   await next.fill('CTN');await next.press('Enter');await chooser.waitFor();
   const other=chooser.getByRole('row').filter({has:page.getByRole('cell',{name:'THE SAN',exact:true})});
   await other.click();await other.getByRole('button',{name:materialItemText[lang].select,exact:true}).click();
   await chooser.waitFor({state:'hidden'});
   await second.locator('td').nth(4).getByRole('textbox').fill('12');
   assert.equal(await header.getByRole('textbox',{name:e.user,exact:true}).count(),1);
  }
  const totals=page.locator('[data-inventory-totals]');
  assert.match(await totals.innerText(),multi?/1,262/:/1,250/);
  assert.equal(await totals.getByText('PCS',{exact:true}).count(),1);
  if(width===1440){const boxes=await lines.locator('tbody tr:first-child td').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().y));assert.ok(Math.max(...boxes)-Math.min(...boxes)<1);}
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'table scroll stays inside page');
  if(process.argv.includes('--screenshots')&&lang==='ko'&&width===1440&&mode==='other')await page.screenshot({path:'logs/inventory-entry-preview.png'});
  const saveButton=page.getByRole('button',{name:t.save,exact:true});
  const dateParts=header.getByRole('spinbutton');
  await dateParts.nth(2).click();await dateParts.nth(2).press('Delete');
  assert.ok(await saveButton.isDisabled(),'an incomplete date must block registration');
  await dateParts.nth(2).fill('01');
  await saveButton.click();assert.equal(await page.getByRole('dialog').count(),0,'server-authorized self processing skips the approval dialog');
  if(lostResponse){
   const retryButton=page.getByRole('button',{name:t.retry,exact:true});
   await retryButton.waitFor();
   assert.ok(await material.isDisabled());
   assert.ok(await lines.getByRole('button',{name:e.addRow}).isDisabled());
   await retryButton.click();
   await page.waitForFunction(()=>!document.querySelector('#inventory-entry-form'));
   assert.equal(writes.length,2);
   assert.deepEqual(writes[0],writes[1],'a retry must reuse the exact request and client key');
  }
  await page.getByRole('cell',{name:mode==='issue'?'-1,250':'1,250',exact:true}).waitFor();
  assert.equal(writes.length,lostResponse?2:1);assert.match(writes[0].date,/-01$/);if(multi){
   assert.equal(writes[0].lines.length,2);
   assert.equal(writes[0].lines[1].quantity,'12');
   assert.deepEqual(writes[0].lines[1].purchaseLinks,[]);
   Object.assign(writes[0],writes[0].lines[0]);
  }
  assert.equal(writes[0].unitId,master.data.unit.id);assert.equal(writes[0].colorId,mode==='other'?1:null);assert.equal(writes[0].masterId,'box');assert.equal(writes[0].variantId,item.id);assert.equal(writes[0].variantRevision,item.revision);assert.equal(writes[0].userEmployeeId,4);assert.equal(writes[0].quantity,mode==='issue'?'-1250':'1250');assert.equal(writes[0].remark,'Remark Test');assert.deepEqual(writes[0].purchaseLinks,[{expenseItemId:'purchase-line',expenseRequestVersion:1},{expenseItemId:'second',expenseRequestVersion:2}].slice(0,count));
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS ko/en/vi PC/mobile: date/employee/evidence header, multi-row receipt and issue, registered item picker, selectable unit FK, remark, purchase and approval flow.');
}finally{await browser?.close();server.kill();if(existsSync(fixture))unlinkSync(fixture);}
