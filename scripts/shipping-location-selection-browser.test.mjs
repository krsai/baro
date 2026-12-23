import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {shippingEditorText} from '../frontend/src/constants/shippingEditor.js';
import {shippingTerminalCatalogText} from '../frontend/src/constants/shippingTerminalCatalog.js';
const require=createRequire(import.meta.url),{build}=require('../frontend/node_modules/esbuild');
const mocks={
 AuthContext:`export const useAuth=()=>({activeOrgId:1,isAuthenticated:true,accessProfile:{entryType:'ORG',orgId:1,orgType:'SERVICE',orgRole:'ADMIN'}});`,
 LanguageContext:`export const useLanguage=()=>({languageCode:new URLSearchParams(location.search).get('lang')});`,
 AppContext:`const n=()=>{},actions={showNotification:n,removeNotification:n,markTabChanged:n,clearTabChanged:n,setUnsavedChangesGuard:n,clearUnsavedChangesGuard:n,navigateToPath:n};export const useAppActions=()=>actions;export const useOptionalAppActions=()=>actions;`,
 useUnsavedChanges:`export default ()=>{};`,
 PageDialogProvider:`export const usePageDialogs=()=>({confirm:async()=>window.allowDiscard!==false});`,
 AppNotice:`import React from 'react';export default function Notice({children,action}){return <div role="alert">{children}{action}</div>;}`,
 apiClient:`export const API_BASE='http://fixture';export const getRequestContext=()=>({orgId:1});export const buildQueryString=o=>'?'+new URLSearchParams(o);export async function requestJSON(url,options={}){
 const p=new URL(url,'http://fixture');window.calls.push({url,method:options.method||'GET',body:options.body?JSON.parse(options.body):null});
 if(p.pathname.includes('/terminals')){window.catalog=window.catalog||{};const rows=window.catalog[p.pathname]||(window.catalog[p.pathname]=[]);if(options.method==='POST'){const input=JSON.parse(options.body);let row=rows.find(row=>row.id===input.id);if(!row){row=input;rows.push(row);}if(window.failTerminalSave){window.failTerminalSave=false;throw Object.assign(Error('network'),{status:503});}return row;}return {rows:[...rows,...(p.pathname.includes('VNHPH')?[{name:'Green Port'},{name:'Tan Vu'}]:[])]};}
 if(p.pathname.endsWith('/presets')&&options.method==='POST'){const row={...JSON.parse(options.body),version:1};window.locations=window.locations||[];window.locations.push(row);return row;}
 if(p.pathname.endsWith('/ports'))return {rows:[{code:'VNHPH',name:'Haiphong',country:'VN'},{code:'CNDAL',name:'Dalian',country:'CN'},{code:'CNNBO',name:'Ningbo',country:'CN'}]};
 if(p.pathname.endsWith('/presets')&&p.searchParams.has('locationOwner')){const owner=JSON.parse(p.searchParams.get('locationOwner'));return [...(window.locations||[]).filter(row=>JSON.stringify(row.locationOwner)===JSON.stringify(owner)),{id:'owner-place',version:1,label:owner.name+' WAREHOUSE',data:{address:'10 CNEE Warehouse Road',country:'VN',contactName:'Warehouse Contact',phone:'1234'}}];}
 if(p.pathname.endsWith('/presets'))return p.searchParams.get('kind')==='PARTY'?[{id:'party-saved',version:3,label:'Party office',data:{name:'Party office',address:'3 Party Road',contactName:'Party Contact',phone:'1234',country:'VN'}}]:[...(window.locations||[]),{id:'the-san-duplicate',version:1,label:'THE SAN',data:{address:'26-3 Factory Road',contactName:'Kim Hyuk',country:'KR',phone:'0216000329'}},{id:'baro-duplicate',version:1,label:'BARO GARMENT',data:{address:'115 Ngoc Truc',country:'VN',phone:'855500100'}},{id:'location-saved',version:2,label:'Warehouse Two',data:{address:'2 Warehouse Road',contactName:'Warehouse Contact',phone:'2345',country:'KR'}}];
 return [];
 }`,
};
const bundle=await build({stdin:{resolveDir:path.resolve('frontend'),loader:'jsx',contents:`
import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline,Button}from'@mui/material';import{createAppTheme}from'./src/theme';import Lookup from'./src/components/ShippingLocationField';import Route from'./src/components/FreightRouteScope';
const q=new URLSearchParams(location.search);window.calls=[];window.applied=[];window.routeChanges=[];
function App(){const[open,setOpen]=React.useState(null),[scope,setScope]=React.useState({start:'ORIGIN_DOOR',end:'DESTINATION_DOOR',stops:[]}),[values,setValues]=React.useState({ORIGIN_DOOR:{value:'26-3 Factory Road',details:{label:'THE SAN',contactName:'Kim Hyuk',country:'KR',phone:'0216000329'}},DESTINATION_DOOR:{value:'115 Ngoc Truc',details:{label:'BARO GARMENT',country:'VN',phone:'855500100'}},ORIGIN_TERMINAL:{value:'Incheon (KRINC)',code:'KRINC',details:{label:'Incheon Terminal'}},DESTINATION_TERMINAL:{value:'Haiphong (VNHPH)',code:'VNHPH',details:{label:'Green Port'}}});window.setDocumentScope=setScope;window.documentScope=scope;return <><Route onNodeClick={setOpen} mode="SEA" service="GENERAL" incoterms="CIF" value={scope} languageCode={q.get('lang')} locations={Object.fromEntries(Object.entries(values).map(([key,row])=>[key,row.value]))} onChange={value=>{window.routeChanges.push(value);setScope(value);}}/><Button onClick={()=>{setValues(old=>({...old,ORIGIN_TERMINAL:{value:'',code:null,details:{}}}));setOpen('ORIGIN_TERMINAL');}}>Open new port</Button><Button onClick={()=>{setValues(old=>({...old,ORIGIN_DOOR:{value:'',details:{}}}));setOpen('ORIGIN_DOOR');}}>Open empty origin</Button><Button onClick={()=>{setValues(old=>({...old,DESTINATION_DOOR:{value:'',details:{}}}));setOpen('DESTINATION_DOOR');}}>Open empty destination</Button><Button onClick={()=>setOpen('ORIGIN_DOOR')}>Open origin</Button><Button onClick={()=>setOpen('DESTINATION_DOOR')}>Open destination</Button><Button onClick={()=>setOpen('ORIGIN_TERMINAL')}>Open origin port</Button><Button onClick={()=>setOpen('DESTINATION_TERMINAL')}>Open destination port</Button>{open&&<Lookup locationParty={q.get('partyOwner')?{name:open==='ORIGIN_DOOR'?'JUNG IL':'THAI HIEN',presetId:open==='ORIGIN_DOOR'?'shpr-saved':'cnee-saved',address:open==='ORIGIN_DOOR'?'1 SHPR Office Road':'2 CNEE Office Road',country:'VN'}:undefined} key={open} label={open} orgId={1} customerId={2} defaultParty={{name:open==='ORIGIN_DOOR'?'SHPR OFFICE':'CNEE OFFICE',address:'99 Office Road'}} value={values[open].value} details={values[open].details} portCode={values[open].code} allowPorts={open.endsWith('TERMINAL')} languageCode={q.get('lang')} onClose={()=>setOpen(null)} onChange={(value,code,details)=>{window.applied.push({node:open,value,code,details});setValues(old=>({...old,[open]:{value,code,details}}));}}/>}</>;}createRoot(document.getElementById('root')).render(<MemoryRouter><ThemeProvider theme={createAppTheme(q.get('theme'))}><CssBaseline/><App/></ThemeProvider></MemoryRouter>);`},bundle:true,write:false,format:'esm',define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'},plugins:[{name:'services',setup(builder){
 builder.onResolve({filter:/\/(AuthContext|LanguageContext|AppContext|PageDialogProvider|apiClient|useUnsavedChanges|AppNotice)(\.jsx|\.js)?$/},args=>({path:path.basename(args.path).replace(/\.(jsx|js)$/,''),namespace:'services'}));builder.onLoad({filter:/.*/,namespace:'services'},args=>({loader:'jsx',resolveDir:path.resolve('frontend'),contents:mocks[args.path]}));
}}]});
const server=createServer((req,res)=>{if(req.url==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].text);return;}res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/bundle.js"></script>');});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
try{
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const width of [1440,390]){
  if(process.argv.includes('--vi-only')&&lang!=='vi')continue;
  if(process.argv.includes('--smoke')&&(lang!=='ko'||theme!=='standard'||width!==1440))continue;
  console.log('CHECK shipping location',lang,theme,width);
  const page=await browser.newPage({viewport:{width,height:1100},hasTouch:width===390}),errors=[],t=shippingEditorText[lang];page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
  await page.goto(`http://127.0.0.1:${server.address().port}/?lang=${lang}&theme=${theme}${process.argv.includes('--party-owner-only')?'&partyOwner=1':''}`,{waitUntil:'domcontentloaded'});
  if(process.argv.includes('--party-owner-only')){
   await page.getByRole('button',{name:'Open empty destination',exact:true}).click();
   let dialog=page.getByRole('dialog'),list=dialog.locator('[data-dialog-record-list]');
   await list.getByRole('button',{name:'THAI HIEN WAREHOUSE',exact:true}).waitFor();
   assert.equal(await list.getByRole('button',{name:/JUNG IL|Party office|Warehouse Two/}).count(),0);
   assert.equal(await dialog.locator('input[name=address]').inputValue(),'');
   await list.getByRole('button',{name:'THAI HIEN WAREHOUSE',exact:true}).click();
   await dialog.getByRole('button',{name:t.applyLocation,exact:true}).click();
   assert.equal(await page.evaluate(()=>window.applied.at(-1).value),'10 CNEE Warehouse Road');
   await page.getByRole('button',{name:'Open empty destination',exact:true}).click();
   dialog=page.getByRole('dialog');await dialog.getByRole('button',{name:t.newAddress,exact:true}).click();
   await dialog.locator('[data-address-detail] input').first().fill('SECOND FACTORY');
   await dialog.locator('input[name=address]').fill('20 CNEE Factory Road');
   await dialog.getByRole('button',{name:t.addToAddressBook,exact:true}).click();
   await dialog.getByRole('button',{name:t.saveAddress,exact:true}).waitFor();
   const saves=await page.evaluate(()=>window.calls.filter(call=>call.method==='POST'));
   assert.equal(saves.length,1);assert.equal(saves[0].body.locationOwner.presetId,'cnee-saved');
   assert.equal(await page.evaluate(()=>window.applied.length),1,'saving the address is not applying it');
   await dialog.locator('[data-dialog-close]').click();
   await page.getByRole('button',{name:'Open origin',exact:true}).click();
   await page.getByRole('dialog').locator('[data-dialog-record-list]').getByRole('button',{name:'JUNG IL WAREHOUSE',exact:true}).waitFor();
   assert.equal(await page.getByRole('dialog').getByRole('button',{name:/THAI HIEN WAREHOUSE|SECOND FACTORY/}).count(),0);
   assert.equal(await page.evaluate(()=>window.calls.some(call=>call.url.includes('kind=PARTY'))),false,'facility lookup does not mix other party offices');
   assert.deepEqual(errors,[]);console.log('PASS CNEE multiple addresses, explicit new registration and SHPR isolation',lang,theme,width);await page.close();continue;
  }
  if(process.argv.includes('--outside-scope-only')){
   const scope={start:'DESTINATION_TERMINAL',end:'DESTINATION_DOOR'};
   await page.evaluate(value=>window.setDocumentScope(value),scope);
   const origin=page.locator('[data-route-node=ORIGIN_DOOR]');
   await origin.click();await page.getByTestId('route-address-dialog').waitFor();
   await page.getByRole('dialog').locator('[data-dialog-close]').click();
   await page.locator('[data-route-node=ORIGIN_TERMINAL]').click();
   const dialog=page.getByRole('dialog');
   await dialog.locator('[data-dialog-record-list]').getByRole('button',{name:'VNHPH',exact:true}).click();
   await dialog.getByRole('button',{name:t.applyLocation,exact:true}).click();
   assert.equal(await page.evaluate(()=>window.applied.at(-1).code),'VNHPH');
   assert.deepEqual(await page.evaluate(()=>window.documentScope),scope);
   assert.equal(await page.locator('[data-route-card=ORIGIN_TERMINAL]').getAttribute('data-work-included'),'false');
   assert.equal(await page.evaluate(()=>window.routeChanges.length),0);
   assert.equal(await page.evaluate(()=>window.calls.some(call=>call.method!=='GET')),false);
   assert.deepEqual(errors,[]);console.log('PASS CIF document locations outside work scope',lang,theme,width);await page.close();continue;
  }
  assert.equal(await page.locator('[data-add-stop="ORIGIN_TERMINAL"]').count(),0);assert.equal(await page.locator('[data-add-stop="ORIGIN_DOOR"]').count(),1);assert.equal(await page.locator('[data-add-stop="DESTINATION_TERMINAL"]').count(),1);
  for(const [button,current] of [['Open origin','THE SAN'],['Open destination','BARO GARMENT']]){
   await page.getByRole('button',{name:button,exact:true}).click();const dialog=page.getByRole('dialog'),list=dialog.locator('[data-dialog-record-list]');await list.getByRole('button',{name:'Warehouse Two',exact:true}).waitFor();assert.equal(await list.getByRole('button',{name:current,exact:true}).count(),1,'current snapshot and saved copy appear once');assert.equal(await dialog.getByRole('button',{name:t.saveAddress,exact:true}).isDisabled(),true,'identical saved address cannot be added again');
   assert.equal(await list.locator('[data-record-row]').first().getAttribute('data-record-ready'),'true');assert.equal(await list.locator('[data-record-row]').first().getByRole('button',{name:current,exact:true}).getAttribute('aria-pressed'),'true');
   const warehouse=list.getByRole('button',{name:'Warehouse Two',exact:true});await warehouse.hover();assert.equal(await dialog.locator('[data-address-detail] input').first().inputValue(),current);
   if(width===390)await warehouse.tap();else await warehouse.press('Enter');await page.waitForFunction(()=>document.querySelector('input[name=address]')?.value==='2 Warehouse Road');assert.equal(await dialog.locator('input[name=address]').inputValue(),'2 Warehouse Road');assert.equal(await page.evaluate(()=>window.applied.length),0);
   await list.getByRole('button',{name:'Party office',exact:true}).click();assert.equal(await dialog.locator('input[name=address]').inputValue(),'3 Party Road');await dialog.locator('[data-dialog-close]').click();await dialog.waitFor({state:'hidden'});
  }
  for(const [button,code,name,terminal] of [['Open origin port','KRINC','Incheon','Incheon Terminal'],['Open destination port','VNHPH','Haiphong','Green Port']]){
   await page.getByRole('button',{name:button,exact:true}).click();const dialog=page.getByRole('dialog'),list=dialog.locator('[data-dialog-record-list]'),field=dialog.locator('[data-dialog-detail] input').first();await list.getByRole('button',{name:'CNDAL',exact:true}).waitFor();assert.equal(await list.locator('[data-record-row]').first().getAttribute('data-record-ready'),'true');assert.equal(await field.inputValue(),terminal);await dialog.locator('[data-record-details]').getByText(name.toUpperCase(),{exact:true}).waitFor();
   await list.getByRole('button',{name:'CNDAL',exact:true}).hover();assert.equal(await field.inputValue(),terminal);await list.getByRole('button',{name:'CNDAL',exact:true}).click();assert.equal(await field.inputValue(),'');await field.fill('Dalian Only');await list.getByRole('button',{name:code,exact:true}).click();assert.equal(await field.inputValue(),terminal);assert.equal(await page.evaluate(()=>window.applied.length),0);
   if(code==='VNHPH'){await list.locator('[data-port-terminals="VNHPH"]').getByRole('button',{name:'Tan Vu',exact:true}).press('Enter');assert.equal(await field.inputValue(),'Tan Vu');await dialog.getByRole('button',{name:t.applyLocation,exact:true}).click();const applied=await page.evaluate(()=>window.applied);assert.equal(applied.length,1);assert.equal(applied[0].code,'VNHPH');assert.equal(applied[0].value,'Haiphong (VNHPH)');assert.equal(applied[0].details.label,'Tan Vu');}
   else await dialog.locator('[data-dialog-close]').click();await dialog.waitFor({state:'hidden'});
  }
  await page.getByRole('button',{name:'Open new port',exact:true}).click();
  const fresh=page.getByRole('dialog'),freshList=fresh.locator('[data-dialog-record-list]');
  await freshList.getByRole('button',{name:'VNHPH',exact:true}).click();
  await freshList.locator('[data-port-terminals="VNHPH"]').getByRole('button',{name:'Tan Vu',exact:true}).waitFor();
  const terminalInput=fresh.locator('[data-dialog-detail] input').first();
  assert.equal(await terminalInput.inputValue(),'');
  const appliedBeforeChoice=await page.evaluate(()=>window.applied.length);
  if(width===390)await terminalInput.tap();else await terminalInput.click();
  await page.getByRole('option',{name:'Tan Vu',exact:true}).waitFor();
  if(width===390)await page.getByRole('option',{name:'Tan Vu',exact:true}).tap();else{await terminalInput.press('ArrowDown');await terminalInput.press('ArrowDown');await terminalInput.press('Enter');}
  assert.equal(await terminalInput.inputValue(),'Tan Vu');assert.equal(await page.evaluate(()=>window.applied.length),appliedBeforeChoice,'choosing a terminal does not confirm the location or save a document');
  await fresh.getByRole('button',{name:t.applyLocation,exact:true}).click();
  const freshApplied=await page.evaluate(()=>window.applied.at(-1));assert.equal(freshApplied.code,'VNHPH');assert.equal(freshApplied.details.label,'Tan Vu');
  const calls=await page.evaluate(()=>window.calls);assert.equal(calls.some(call=>call.method!=='GET'),false,'preview, expansion and cancel never write a source or document');assert.ok(calls.some(call=>call.url.includes('kind=PARTY')));
  for(const [side,party,facility] of [['origin','SHPR OFFICE','ACTUAL FACTORY'],['destination','CNEE OFFICE','DELIVERY WAREHOUSE']]){
   await page.getByRole('button',{name:'Open empty '+side,exact:true}).click();const dialog=page.getByRole('dialog');
   await dialog.locator('[data-dialog-record-list]').getByRole('button',{name:party,exact:true}).waitFor();
   assert.equal(await dialog.locator('input[name=address]').inputValue(),'','document party address is never the physical facility default');
   const appliedBefore=await page.evaluate(()=>window.applied.length);
   await dialog.locator('[data-address-detail] input').first().fill(facility);await dialog.locator('input[name=address]').fill('50 Facility Road');
   await dialog.getByRole('button',{name:t.addToAddressBook,exact:true}).click();await dialog.getByRole('button',{name:t.saveAddress,exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>window.applied.length),appliedBefore,'address-book save does not apply or save the shipment');
   await dialog.locator('[data-dialog-close]').click();await dialog.waitFor({state:'detached'});
   await page.getByRole('button',{name:'Open empty '+side,exact:true}).click();const again=page.getByRole('dialog');
   await again.locator('[data-dialog-record-list]').getByRole('button',{name:facility,exact:true}).click();
   await again.getByRole('button',{name:t.applyLocation,exact:true}).click();assert.equal((await page.evaluate(()=>window.applied.at(-1))).value,'50 Facility Road');
  }
  const ct=shippingTerminalCatalogText[lang];
  await page.getByRole('button',{name:'Open new port',exact:true}).click();const terminalDialog=page.getByRole('dialog');
  await terminalDialog.locator('[data-dialog-record-list]').getByRole('button',{name:'VNHPH',exact:true}).click();
  await terminalDialog.getByRole('combobox').first().fill('New Terminal');await terminalDialog.getByRole('textbox',{name:new RegExp('^'+t.savedAddress+'$','i')}).fill('1 Terminal Road');
  await terminalDialog.getByRole('textbox',{name:new RegExp('^'+t.addressContact+'$','i')}).fill('Terminal Contact');
  await terminalDialog.getByRole('combobox').first().press('Enter');
  assert.equal(await terminalDialog.getByRole('textbox',{name:new RegExp('^'+t.savedAddress+'$','i')}).inputValue(),'1 Terminal Road','confirming a typed terminal name preserves contact drafts');
  assert.equal(await terminalDialog.getByRole('textbox',{name:new RegExp('^'+t.addressContact+'$','i')}).inputValue(),'Terminal Contact');
  await page.evaluate(()=>{window.allowDiscard=false;});await terminalDialog.locator('[data-dialog-close]').click();assert.equal(await terminalDialog.getByRole('textbox',{name:new RegExp('^'+t.savedAddress+'$','i')}).inputValue(),'1 Terminal Road');await page.evaluate(()=>{window.allowDiscard=true;});
  const terminalApplied=await page.evaluate(()=>window.applied.length);await page.evaluate(()=>{window.failTerminalSave=true;});
  await terminalDialog.getByRole('button',{name:ct.save,exact:true}).click();await terminalDialog.getByRole('button',{name:t.retry,exact:true}).waitFor();
  assert.equal(await terminalDialog.getByRole('button',{name:t.applyLocation,exact:true}).isDisabled(),true);
  assert.equal(await terminalDialog.locator('[data-dialog-close]').isDisabled(),true);
  await terminalDialog.getByRole('button',{name:t.retry,exact:true}).click();await terminalDialog.getByText(ct.saved,{exact:true}).waitFor();
  const attempts=await page.evaluate(()=>window.calls.filter(call=>call.method==='POST'&&call.url.includes('/terminals')));assert.equal(attempts.length,2);assert.deepEqual(attempts[0].body,attempts[1].body);assert.equal(await page.evaluate(()=>window.applied.length),terminalApplied);
  await terminalDialog.locator('[data-dialog-close]').click();await terminalDialog.waitFor({state:'detached'});
  await page.getByRole('button',{name:'Open new port',exact:true}).click();const reused=page.getByRole('dialog');await reused.locator('[data-dialog-record-list]').getByRole('button',{name:'VNHPH',exact:true}).click();
  await reused.getByRole('combobox').first().click();await page.getByRole('option',{name:'New Terminal - 1 Terminal Road - Terminal Contact',exact:true}).click();
  await reused.locator('[data-port-terminals]').getByRole('button',{name:'New Terminal · 1 Terminal Road · Terminal Contact',exact:true}).click();
  assert.equal(await reused.getByRole('textbox',{name:new RegExp('^'+t.savedAddress+'$','i')}).inputValue(),'1 Terminal Road');await reused.getByRole('button',{name:t.applyLocation,exact:true}).click();
  assert.equal((await page.evaluate(()=>window.applied.at(-1))).details.address,'1 Terminal Road');
  assert.equal((await page.evaluate(()=>window.applied.at(-1))).details.contactName,'Terminal Contact');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS current address/port pinning, alternatives, explicit keyboard/touch preview and apply, port-scoped terminal drafts/history and sea-leg stop constraints in all languages/themes.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
