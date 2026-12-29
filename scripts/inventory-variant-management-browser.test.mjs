const unusedRegisteredOnly=process.argv.includes('--unused-registered-only');
const representativeOnly=process.argv.includes('--representative-only');
import {materialRegistrationText} from '../frontend/src/constants/materialRegistration.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {materialRepresentativeUnitText,materialItemText} from '../frontend/src/constants/materialItems.js';
import {materialVariantManagementText} from '../frontend/src/constants/materialVariantManagement.js';
import {ITEM_ATTRIBUTE_TEXT} from '../frontend/src/constants/itemAttributes.js';
const exactLabel=value=>new RegExp('^'+RegExp.escape(value)+'$','i');
const fixture='frontend/variant-management-acceptance.html',port=43544;assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import {ThemeProvider,CssBaseline} from '@mui/material';import {createAppTheme} from '/src/theme';const theme=createAppTheme(new URLSearchParams(location.search).get('theme')||'standard');import Master from '/src/components/MaterialMasterList';
import {MemoryRouter} from 'react-router-dom';
function Page(){const [target,setTarget]=React.useState(null);return React.createElement('div',null,React.createElement('header',{style:{display:'flex',justifyContent:'space-between',alignItems:'center'}},React.createElement('h1',null,'Material master'),React.createElement('div',{ref:setTarget})),React.createElement(Master,{actionContainer:target}));}
createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(Page))));
</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${fixture.split('/')[1]}`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const variant of ['standard','compact'])for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000},hasTouch:width===390}),errors=[],writes=[];page.setDefaultTimeout(10000);page.setDefaultNavigationTimeout(60000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  const reg=materialRegistrationText[lang],t=materialItemText[lang],m=materialVariantManagementText[lang],a=ITEM_ATTRIBUTE_TEXT[lang];
  const mock=(p,body)=>page.route(p,r=>r.fulfill({contentType:'application/javascript',body}));
  await mock('**/src/context/AuthContext.jsx*','export const useAuth=()=>({activeOrgId:1});');
  await mock('**/src/context/LanguageContext.jsx*',`export const useLanguage=()=>({languageCode:${JSON.stringify(lang)}});`);
  await mock('**/src/context/AppContext.jsx*','const noop=()=>{};export const useAppActions=()=>({showNotification:message=>{window.notice=message;},setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop,markTabChanged:noop,clearTabChanged:noop});');
  const colorUnit=process.argv.includes('--color-unit-only');
  const names=name=>({nameEn:name,nameKo:name,nameVi:name}),unit={id:1,code:'m',categories:['LENGTH'],...names('Each')},alternate={id:3,code:'yd',categories:['LENGTH'],...names('Yard')},black={id:22,code:'BLK',name:'Black',...names('Black')},owners=[{id:1,code:'BARO',name:'BARO'},{id:2,code:'TSAN',name:'THE SAN'}];
  const reportingKg={id:4,code:'kg',categories:['WEIGHT'],...names('Kilogram')};
  const code={baseId:1,base:{id:1,code:'CTN',...names('Carton Box'),materialUnitId:1,materialSettings:{representativeUnitId:representativeOnly?4:1}}},master={id:'system:1:1:1',baseId:1,unitId:1,data:{...names('Carton Box'),unit}};
  const casing=process.argv.includes('--unit-case');
  let types=casing?[{id:9,...names('35 x 25 Cm')}]:[],rows=[{id:'used-item',baseId:1,masterId:'master',revision:1,used:true,unit,ownerId:1,attributes:{owner:owners[0],type:{id:9,...names(casing?'35 x 25 Cm':'Used item')}}}],attempt=0,typeWrites=0;
  if(unusedRegisteredOnly){rows[0].canDelete=true;rows.push({...rows[0],id:'business-item',canDelete:false,attributes:{...rows[0].attributes,type:{id:10,...names('Stock-used item')}}});}
  if(representativeOnly)rows[0].unit={id:35,code:'pkg',categories:['PACKAGING'],...names('Package')};
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  await page.route(/\/(material-items|code-item-options|code-item-types)(\/|\?)/,r=>{
   const req=r.request(),url=new URL(req.url()),path=url.pathname;if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});
   if(path==='/material-items/registration-preview')return r.fulfill({headers,json:{policy:{revision:0},complete:true,stages:[]}});
   if(path==='/material-items/options')return r.fulfill({headers,json:rows.map(row=>({id:row.masterId,variantId:row.id,variantRevision:row.revision,data:{...names('Carton Box'),variantId:row.id,itemOwnerSnapshot:row.attributes.owner,itemAttributeSnapshot:{type:row.attributes.type},unit}}))});
   if(path==='/material-items/catalogue')return r.fulfill({headers,json:{codes:[code,{...code,baseId:2,base:{...code.base,id:2,code:'MPP'}}],units:[unit,reportingKg]}});
   if(path==='/material-items/variants'&&req.method()==='GET')return r.fulfill({headers,json:rows});
   if(path==='/material-items/variant-options')return r.fulfill({headers,json:{master,masters:[master,{...master,id:'yard-master',unitId:3,data:{...master.data,unit:alternate}}],units:[unit,alternate],reportingUnit:unit,fields:{type:url.searchParams.get('baseId')==='2'?'HIDDEN':'REQUIRED',color:colorUnit?'REQUIRED':'HIDDEN'},colors:colorUnit?[black]:[]}});
   if(path==='/code-item-options')return r.fulfill({headers,json:{owners,types,customers:[]}});
   if(path==='/code-item-types'){typeWrites++;const body=req.postDataJSON(),type={id:11,...body};types=[type];return r.fulfill({headers,json:type});}
   const body=req.postDataJSON();writes.push({method:req.method(),body});
   if(req.method()==='PUT'&&path.endsWith('/used-item')){if(body.unitId===3){rows[0]={...rows[0],id:'changed-unit',masterId:'yard-master',unit:alternate,revision:1,attributes:{...rows[0].attributes,color:black}};return r.fulfill({headers,json:{id:'changed-unit',revision:1,previousId:'used-item'}});}rows[0]={...rows[0],revision:2,ownerId:body.ownerId,attributes:{...rows[0].attributes,owner:owners.find(owner=>owner.id===body.ownerId),color:body.colorId===black.id?black:rows[0].attributes.color,type:types.find(type=>type.id===body.typeId)||rows[0].attributes.type}};return r.fulfill({headers,json:{id:'used-item',revision:2}});}if(req.method()==='DELETE'){rows=rows.filter(row=>row.id!==path.split('/').at(-1));return r.fulfill({headers,json:{deleted:true}});}
   if(req.method()==='POST'&&++attempt===1)return r.fulfill({headers,status:503,json:{error:'UNAVAILABLE'}});
   const row={id:'new-item',baseId:1,masterId:'master',ownerId:body.ownerId,revision:req.method()==='PUT'?2:1,managed:true,used:false,unit,attributes:{owner:owners.find(o=>o.id===body.ownerId),type:body.typeText?{id:11,...names(body.typeText)}:types.find(type=>type.id===body.typeId),color:null,dimensions:{}}};rows=[rows[0],row];return r.fulfill({headers,json:{id:row.id,revision:row.revision}});
  });
  await page.route('**/text-acronyms*',r=>r.fulfill({headers,json:{revision:1,entries:[]}}));
  await page.goto(`http://127.0.0.1:${port}/${fixture.split('/')[1]}?theme=${variant}`);
  await page.getByRole('cell',{name:'CTN',exact:true}).dblclick();
  const used=page.getByRole('row').filter({has:page.getByRole('cell',{name:casing?'35 x 25 Cm':'Used item',exact:true})});await used.waitFor();
  if(unusedRegisteredOnly){const business=page.getByRole('row').filter({has:page.getByRole('cell',{name:'Stock-used item',exact:true})});assert.equal(await business.getByRole('button',{name:exactLabel(m.remove)}).isDisabled(),true);const remove=used.getByRole('button',{name:exactLabel(m.remove)});assert.equal(await remove.isEnabled(),true);await remove.click();await used.waitFor({state:'hidden'});assert.equal(writes.length,1);assert.equal(writes[0].method,'DELETE');assert.equal(writes[0].body.revision,1);assert.equal(rows.length,1);assert.equal(rows[0].id,'business-item');assert.deepEqual(errors,[]);await page.close();console.log('PASS unused registered item deletion and actual-use protection',lang,width,variant);continue;}
  if(representativeOnly){assert.equal(await page.getByRole('columnheader',{name:materialRepresentativeUnitText[lang],exact:true}).count(),1);assert.equal(await used.getByRole('cell',{name:'Kilogram',exact:true}).count(),1);assert.equal(await used.getByRole('cell',{name:'Package',exact:true}).count(),0);assert.equal(writes.length,0);assert.deepEqual(errors,[]);await page.close();console.log('PASS reporting kg display preserves stored package source',lang,width,variant);continue;}
  assert.equal(await used.getByRole('button',{name:exactLabel(m.edit)}).isDisabled(),false);assert.equal(await used.getByRole('button',{name:exactLabel(m.remove)}).isDisabled(),true);
  await used.click();assert.equal(await page.locator('[data-material-item-form]').count(),0,'single click only selects');
  if(width===390)await used.getByRole('button',{name:exactLabel(m.edit)}).tap();else {
   await used.focus();await used.press('Enter');
   const chart=page.locator('[data-purchase-chart]');await chart.waitFor();
   assert.equal(await page.locator('[data-material-item-form]').count(),0);
   await page.keyboard.press('Escape');await chart.waitFor({state:'hidden'});
   await used.getByRole('button',{name:exactLabel(m.edit)}).click();
  }
  const readOnlyDetail=page.locator('[data-material-item-form]');
  assert.equal(await used.getByRole('button',{name:exactLabel(m.edit)}).locator('[data-testid="EditOutlinedIcon"]').count(),1);
  assert.equal(await used.locator('xpath=following-sibling::tr[1]').getAttribute('data-material-item-editor'),'true');
  assert.equal(await used.locator('xpath=following-sibling::tr[1]').locator('[data-material-item-form]').count(),1);await readOnlyDetail.getByRole('combobox',{name:exactLabel(t.variant)}).waitFor();
  if(colorUnit){const boxes=await readOnlyDetail.locator('[data-material-attribute-fields] > *').evaluateAll(nodes=>nodes.slice(0,4).map(node=>{const box=node.getBoundingClientRect();return {top:box.top,left:box.left,right:box.right,width:box.width};}));assert.equal(boxes.length,4);if(width===1440)assert.ok(boxes.every(box=>Math.abs(box.top-boxes[0].top)<2),'all four material attributes share one desktop row');assert.ok(boxes.every(box=>box.width>=170),'attribute fields retain readable widths: '+JSON.stringify(boxes));}
  assert.equal(await readOnlyDetail.getByRole('combobox',{name:exactLabel(t.variant)}).isDisabled(),false);
  assert.equal(await readOnlyDetail.getByRole('button',{name:exactLabel(t.save)}).isDisabled(),true);assert.equal(await readOnlyDetail.getByRole('textbox',{name:exactLabel(t.owner)}).isDisabled(),false);assert.equal(writes.length,0);
  if(colorUnit){
   const colorField=readOnlyDetail.getByRole('textbox',{name:exactLabel(t.color)});assert.equal(await colorField.isDisabled(),false);
   const unitField=readOnlyDetail.getByRole('textbox',{name:exactLabel(t.unit)});assert.equal(await unitField.isDisabled(),false);
   await colorField.fill('BLK');await colorField.press('Enter');await readOnlyDetail.getByRole('button',{name:exactLabel(t.save)}).click();await readOnlyDetail.waitFor({state:'hidden'});
   assert.equal(writes[0].body.colorId,22);assert.equal(writes[0].body.unitId,1);assert.equal(rows[0].attributes.color.id,22);
   await used.getByRole('button',{name:exactLabel(m.edit)}).click();const editor=page.locator('[data-material-item-form]');
   const editedUnit=editor.getByRole('textbox',{name:exactLabel(t.unit)});await editedUnit.fill('Yard');await editedUnit.press('Enter');assert.equal(await editedUnit.inputValue(),'Yard');
   await editor.getByRole('button',{name:exactLabel(t.save)}).click();await editor.waitFor({state:'hidden'});await page.getByRole('cell',{name:'Each',exact:true}).waitFor();assert.equal(await page.getByRole('cell',{name:'Yard',exact:true}).count(),0,'the list retains its reporting unit after a stored source-unit correction');assert.equal(rows[0].unit.id,3);
   assert.equal(writes.length,2);assert.equal(writes[1].body.unitId,3);assert.equal(writes[1].body.colorId,22);assert.equal(writes[1].body.revision,2);assert.equal(rows[0].id,'changed-unit');assert.equal(typeWrites,0);assert.deepEqual(errors,[]);await page.close();continue;
  }
  if(process.argv.includes('--owner-only')){
   const ownerField=readOnlyDetail.getByRole('textbox',{name:exactLabel(t.owner)});await ownerField.fill('TSAN');await ownerField.press('Enter');
   await readOnlyDetail.getByRole('button',{name:exactLabel(t.save)}).click();await readOnlyDetail.waitFor({state:'hidden'});
   assert.equal(writes.length,1);assert.equal(writes[0].body.ownerId,2);assert.equal(writes[0].body.typeId,9);assert.equal(typeWrites,0,'owner-only correction does not recreate the saved type');
   assert.equal(rows[0].attributes.owner.id,2);assert.equal(rows[0].id,'used-item');assert.equal(rows[0].revision,2);assert.deepEqual(errors,[]);await page.close();continue;
  }
  if(process.argv.includes('--used-only')||casing){
   await readOnlyDetail.getByRole('combobox',{name:exactLabel(t.variant)}).fill(casing?'35 x 25 cm':'35 x 26');
   await readOnlyDetail.getByRole('button',{name:exactLabel(t.save)}).click();await readOnlyDetail.waitFor({state:'hidden'});
   await page.getByRole('cell',{name:casing?'35 x 25 cm':'35 x 26',exact:true}).waitFor();
   if(casing){assert.equal(typeWrites,1);assert.equal(writes[0].body.typeId,11);assert.equal(rows[0].attributes.type.nameEn,'35 x 25 cm');}
   assert.equal(writes[0].method,'PUT');assert.equal(writes[0].body.ownerId,1);assert.equal(writes[0].body.revision,1);
   assert.equal(rows[0].id,'used-item');assert.equal(rows[0].used,true);assert.equal(rows[0].revision,2);
   assert.deepEqual(errors,[]);await page.close();continue;
  }
  await readOnlyDetail.getByRole('button',{name:exactLabel(t.cancel)}).click();await readOnlyDetail.waitFor({state:'hidden'});
  assert.equal(await page.getByRole('dialog').count(),1,'master detail remains open');
  await page.getByRole('button',{name:exactLabel(t.add)}).click();
  assert.equal(writes.length,0,'opening item registration never writes');
  let editor=page.locator('[data-material-item-form]');
  await editor.getByRole('textbox',{name:exactLabel(a.owner)}).fill('TSAN');await editor.getByRole('textbox',{name:exactLabel(a.owner)}).press('Enter');
  await editor.getByRole('combobox',{name:exactLabel(t.variant)}).fill('10x10x10');
  assert.equal(await page.locator('[data-list-detail-dialog]').count(),1);
  await used.click();
  assert.equal(writes.length,0,'single-clicking an existing item never saves or replaces the new draft');
  assert.equal(await editor.getByRole('combobox',{name:exactLabel(t.variant)}).inputValue(),'10x10x10');
  assert.equal(await editor.getByRole('button',{name:exactLabel(t.addVariant)}).count(),0);
  editor=page.locator('[data-material-item-form]');assert.equal(await editor.getByRole('textbox',{name:exactLabel(materialRepresentativeUnitText[lang])}).inputValue(),'Each');
  assert.equal(await editor.getByRole('textbox',{name:exactLabel(t.color)}).count(),0);
  await editor.getByRole('button',{name:exactLabel(t.save)}).click();await page.getByRole('button',{name:exactLabel(t.retry)}).waitFor();
  assert.equal(await editor.getByRole('textbox',{name:exactLabel(a.owner)}).inputValue(),'THE SAN');
  await editor.getByRole('button',{name:exactLabel(t.retry)}).click();
  await editor.waitFor({state:'hidden'});
  assert.deepEqual(writes[0].body,writes[1].body);assert.equal(typeWrites,0,'new registration submits the proposed type through approval instead of creating it separately');assert.equal(writes[1].body.typeText,'10x10x10');assert.equal(writes[1].body.quantity,undefined);
  assert.equal(await page.locator('header').getByRole('button',{name:exactLabel(reg.requests)}).count(),0);
  await page.getByRole('cell',{name:'10x10x10',exact:true}).waitFor();assert.equal(rows.length,2);assert.equal(writes.at(-1).method,'POST');assert.deepEqual(errors,[]);await page.close();

 }
 console.log(process.argv.includes('--color-unit-only')?'PASS used material required-color and unit editing in ko/en/vi desktop/mobile':process.argv.includes('--owner-only')?'PASS used material owning-company correction, preserved type and revision in ko/en/vi desktop/mobile':process.argv.includes('--used-only')?'PASS used material type correction, owner correction, same ID/revision and lowercase x ko/en/vi desktop/mobile':'PASS direct code search and material registration/retry ko/en/vi desktop/mobile');
}finally{await browser?.close();server.kill();if(existsSync(fixture))unlinkSync(fixture);}
