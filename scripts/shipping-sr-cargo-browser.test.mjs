import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,readFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {shippingEditorText} from '../frontend/src/constants/shippingEditor.js';
import {freightJobEditorText} from '../frontend/src/constants/freightJobEditor.js';
import {jobText} from '../frontend/src/constants/freightJobs.js';
import {shippingEnglishText} from '../frontend/src/utils/shippingEnglish.mjs';
const file='frontend/shipping-sr-cargo-test.html',port=43469;assert.ok(!existsSync(file));
writeFileSync(file,`<html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import{MemoryRouter}from'react-router-dom';import{appThemes}from'/src/theme';import'/src/styles/form.css';import Editor from'/src/components/FreightJobEditor';import{jobText}from'/src/constants/freightJobs';
const params=new URLSearchParams(location.search),lang=params.get('lang'),mode=params.get('mode'),customer={id:11,name:'CUSTOMER ENGLISH',nameKo:'고객',code:'CUST',country:'VN',phone:'00123'},receiver={id:12,name:'RECEIVER',country:'KR'};
function App(){const[busy,setBusy]=React.useState(false);window.setBusy=setBusy;return <Editor busy={busy} prepareApproval={async()=>({status:'APPROVED'})} t={jobText[lang]} options={{customers:[customer,receiver,{id:20,isShippingGeneralCustomer:true,name:"General",code:"EXGC"}],forwarder:{id:7,name:'DEX'}}} initial={{id:'saved-job',number:'SR-1',version:1,customerId:20,mode:mode==='EXPRESS'?'AIR':mode==='SEA'?'SEA':'ROAD',service:mode==='EXPRESS'?'EXPRESS':'GENERAL',data:{incoterms:'CIP',unit:params.get('unit')||'PKG',shipmentType:mode==='SEA'?'FCL':undefined,customerRole:'shipper',shipperId:11,shipperParty:customer,consigneeId:12,consigneeParty:receiver,notifySameAsConsignee:true,notifyId:12,notifyParty:receiver,transportService:mode==='EXPRESS'?'EXPRESS':'GENERAL',workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'},origin:'PICKUP',destination:'DELIVERY',routeLocations:{ORIGIN_DOOR:'PICKUP',DESTINATION_DOOR:'DELIVERY'},cargo:'Goods',dangerousGoods:true,dgClass:'3',unNumber:'1993',hsCode:'610910',plannedDate:'2026-11-25',packages:[{quantity:'2',lengthM:'1',widthM:'2',heightM:'3'}],generalCustomer:true,actualRequesterName:'Lee Sejin',actualRequesterPhone:'0388569432',actualRequesterCountry:'VN',actualRequesterAddress:'Hanoi',actualRequesterRole:params.get('role')||null,customerRole:null,...(params.get('role')?{[params.get('role')+'Id']:null,[params.get('role')+'Party']:{name:'Lee Sejin',phone:'0388569432',country:'VN',address:'Hanoi'},notifySameAsConsignee:false}:{} )}}} name={row=>row?.nameKo||row?.name||''} orgId={7} onClose={()=>{}} onSave={async value=>{window.saved=value;window.saveCount=(window.saveCount||0)+1;}}/>;}
createRoot(document.getElementById('root')).render(<ThemeProvider theme={appThemes[params.get('theme')||'standard']}><CssBaseline/><MemoryRouter><App/></MemoryRouter></ThemeProvider>);</script></html>`);
const jsx=file.replace('.html','.jsx');assert.ok(!existsSync(jsx));const source=readFileSync(file,'utf8');writeFileSync(jsx,source.match(/<script type="module">([\s\S]*)<\/script>/)[1]);writeFileSync(file,'<html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/shipping-sr-cargo-test.jsx"></script></html>');
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/shipping-sr-cargo-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
 if(process.argv.some(arg=>arg.startsWith('--lang='))&&!process.argv.includes('--lang='+lang)||process.argv.some(arg=>arg.startsWith('--width='))&&!process.argv.includes('--width='+width))continue;
 const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],x=shippingEditorText[lang],e=freightJobEditorText[lang];page.on('pageerror',err=>errors.push(err.message));
 await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useLanguage=()=>({languageCode:'${lang}'});`}));
 await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const a={setUnsavedChangesGuard(){},clearUnsavedChangesGuard(){},showNotification(message,severity){window.notices=[...(window.notices||[]),{message,severity}];}};export const useAppActions=()=>a;'}));
 await page.route('**/text-acronyms',r=>r.fulfill({json:{revision:0,entries:[]}}));
 await page.route('**/shipping-requests/presets*',r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:[]}));
 await page.route('**/shipping-requests/parties*',r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:[]}));
 await page.route(/\/expense-units(?:\?|$)/,r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:[{code:'PKG'},{code:'CTN'},{code:'bAg'}]}));

 if(process.argv.includes('--packaging-unit-only')){
  await page.goto(`http://127.0.0.1:${port}/shipping-sr-cargo-test.html?lang=${lang}&mode=EXPRESS&role=shipper&unit=LegacyPkg`);
  const editor=page.getByTestId('shipping-editor'),summary=editor.locator('[data-sr-cargo-summary]'),unit=summary.getByRole('combobox',{name:e.unit,exact:true});
  assert.equal(await unit.inputValue(),'LegacyPkg');await unit.focus();await unit.press('Tab');assert.equal(await unit.inputValue(),'LegacyPkg');
  await unit.fill('ct');await page.getByRole('option',{name:'CTN',exact:true}).waitFor();assert.equal(await page.getByRole('option',{name:'PKG',exact:true}).count(),0);
  await unit.press('Enter');assert.equal(await unit.inputValue(),'CTN');
  await unit.fill('unmatched');await unit.press('Tab');assert.equal(await unit.inputValue(),'CTN');
  await unit.fill('bag');await page.getByRole('option',{name:'bAg',exact:true}).click();await unit.press('Tab');assert.equal(await unit.inputValue(),'bAg');
  await page.evaluate(()=>window.setBusy(true));await page.waitForFunction(()=>document.querySelector('[data-sr-cargo-summary] input[role=combobox]')?.disabled);assert.equal(await unit.isDisabled(),true);await page.evaluate(()=>window.setBusy(false));await page.waitForFunction(()=>!document.querySelector('[data-sr-cargo-summary] input[role=combobox]')?.disabled);
  await unit.fill('ct');await page.getByRole('option',{name:'CTN',exact:true}).click();
  await summary.locator('input[name=quantity]').fill('7');await summary.locator('input[name=weightKg]').fill('10');await summary.getByRole('textbox',{name:x.cbm,exact:true}).fill('2');await editor.locator('input[name=chargeableWeightKg]').fill('10');
  await editor.getByRole('button',{name:jobText[lang].save,exact:true}).click();await page.waitForFunction(()=>window.saved?.data.unit==='CTN');
  assert.deepEqual(errors,[]);console.log('PASS packaging autocomplete: typing, Enter, pointer, case, legacy, lock and saved unit',lang,width);await page.close();continue;
 }
 for(const key of ['Enter','Tab','F2']){
  await page.goto(`http://127.0.0.1:${port}/shipping-sr-cargo-test.html?lang=${lang}&mode=EXPRESS`);
  const input=page.getByTestId('shipping-editor').locator('[data-shipping-basics]').getByRole('textbox',{name:jobText[lang].customer,exact:true});await input.fill('');await input.press(key);
  await page.locator('[data-lookup-dialog=true]').waitFor();await page.keyboard.press('Escape');await page.locator('[data-lookup-dialog=true]').waitFor({state:'hidden'});
 }
 await page.goto(`http://127.0.0.1:${port}/shipping-sr-cargo-test.html?lang=${lang}&mode=EXPRESS&role=shipper`);
 const editor=page.getByTestId('shipping-editor'),summary=editor.locator('[data-sr-cargo-summary]');await editor.waitFor();
 const emptyParty=editor.getByTestId('freight-party-consignee').getByRole('textbox');await emptyParty.fill('');await emptyParty.press('Tab');await page.getByTestId('shipping-party-book').waitFor();await page.keyboard.press('Escape');await page.getByTestId('shipping-party-book').waitFor({state:'hidden'});
 await page.reload();await editor.waitFor();
 assert.equal(await editor.locator('[data-door-locations] button').count(),2);
 assert.equal(await editor.locator('[data-testid=freight-party-notify]').count(),0);
 await editor.locator('[name=carrier]').fill('DHL');
 await editor.locator('[name=trackingNumber]').fill('00123Ab');
 assert.equal(await editor.getByRole('textbox',{name:x.hsCode,exact:true}).count(),0);assert.equal(await editor.getByText(x.cargoSchedule,{exact:true}).count(),0);assert.equal(await editor.locator('input[type=date]').count(),0);assert.equal(await editor.locator('[data-package-row]').count(),0);
 assert.equal(await summary.getByRole('textbox',{name:x.cbm,exact:true}).inputValue(),'0');
 assert.equal(await summary.locator(':scope > *').count(),6);assert.equal(await summary.getByRole('combobox',{name:e.unit,exact:true}).count(),1);assert.equal(await editor.getByRole('checkbox',{name:'DG',exact:true}).count(),0);
 if(width===1440){const positions=await summary.locator(':scope > *').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().y));assert.ok(Math.max(...positions)-Math.min(...positions)<2);}
 await summary.getByRole('textbox',{name:e.cargo,exact:true}).fill('Garment');await summary.locator('input[name=quantity]').fill('7');await summary.getByRole('combobox',{name:e.unit,exact:true}).click();await page.getByRole('option',{name:'CTN',exact:true}).click();await summary.locator('input[name=weightKg]').fill('1040');await summary.getByRole('textbox',{name:x.cbm,exact:true}).fill('5.44');
 assert.equal(await editor.getByRole('combobox',{name:x.dgClass,exact:true}).count(),0);assert.ok(!x.chargeableWeightKg.includes('?'));await editor.locator('input[name=chargeableWeightKg]').fill('1100');
 await editor.getByRole('button',{name:jobText[lang].save,exact:true}).click();await page.waitForFunction(()=>!!window.saved);const saved=await page.evaluate(()=>window.saved);assert.deepEqual(saved.data.courierRefs,[{carrier:'DHL',trackingNumber:'00123Ab'}]);assert.equal(saved.data.cargo,'Garment');assert.equal(saved.data.quantity,'7');assert.equal(saved.data.unit,'CTN');assert.equal(saved.data.weightKg,'1040');assert.equal(saved.data.cbm,'5.44');assert.equal(saved.data.dangerousGoods,true);assert.equal(saved.data.dgClass,'3');assert.equal(saved.data.unNumber,'1993');assert.equal(saved.data.chargeableWeightKg,'1100');assert.equal(saved.data.hsCode,'610910');assert.equal(saved.data.plannedDate,'2026-11-25');assert.deepEqual(saved.data.packages,[{quantity:'2',lengthM:'1',widthM:'2',heightM:'3'}]);
 const volume=summary.getByRole('textbox',{name:x.cbm,exact:true});await summary.locator('input[name=quantity]').fill('2');await volume.fill('=0.5*0.5*0.3');await volume.press('Tab');assert.equal(await volume.inputValue(),'0.075');assert.equal(await volume.getAttribute('title'),'=0.5*0.5*0.3');await page.waitForFunction(text=>window.notices?.some(n=>n.severity==='warning'&&n.message===text),x.volumeCountWarning.replace('{quantity}','2').replace('{terms}','1'));await volume.hover();await volume.click();assert.equal(await volume.inputValue(),'=0.5*0.5*0.3');await volume.press('Tab');await editor.getByRole('button',{name:jobText[lang].save,exact:true}).click();await page.waitForFunction(()=>window.saved.data.cbmFormula==='=0.5*0.5*0.3');assert.equal(await page.evaluate(()=>window.saved.data.cbm),'0.075');assert.equal(await page.evaluate(()=>window.saved.data.quantity),'2');
 const warnings=await page.evaluate(()=>window.notices.filter(n=>n.severity==='warning').length);assert.equal(warnings,1,'refocusing the same formula must not repeat the warning');const sum='=0.5*0.5*0.1 + 0.5*0.5*0.2';await volume.fill(sum);await volume.press('Tab');assert.equal(await volume.inputValue(),'0.075');assert.equal(await page.evaluate(()=>window.notices.filter(n=>n.severity==='warning').length),warnings);await editor.getByRole('button',{name:jobText[lang].save,exact:true}).click();await page.waitForFunction(text=>window.saved.data.cbmFormula===text,sum);
 await summary.locator('input[name=quantity]').fill('3');await page.waitForFunction(text=>window.notices?.some(n=>n.message===text),x.volumeCountWarning.replace('{quantity}','3').replace('{terms}','2'));await summary.locator('input[name=quantity]').fill('2');
 await volume.fill('=1/0');await volume.press('Tab');assert.equal(await volume.getAttribute('aria-invalid'),'true');const count=await page.evaluate(()=>window.saveCount);await editor.getByRole('button',{name:jobText[lang].save,exact:true}).click();assert.equal(await page.evaluate(()=>window.saveCount),count);await volume.fill('0.15');await volume.press('Tab');assert.equal(await volume.getAttribute('title'),'');await editor.getByRole('button',{name:jobText[lang].save,exact:true}).click();await page.waitForFunction(()=>window.saved.data.cbm==='0.15'&&window.saved.data.cbmFormula==='');
 assert.equal(await editor.locator('.MuiDialog-paper').evaluate(n=>n.scrollWidth>n.clientWidth+1),false);assert.deepEqual(errors,[]);await page.close();console.log('PASS SR summary and empty lookup keys',lang,width);
 }
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);if(existsSync(jsx))unlinkSync(jsx);}
