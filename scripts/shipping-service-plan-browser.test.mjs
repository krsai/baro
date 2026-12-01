import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync,mkdirSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {servicePlanText} from '../frontend/src/constants/shippingServicePlan.js';
const base='shipping-service-plan-test',port=43573;
for(const ext of ['html','jsx'])assert.ok(!existsSync(`frontend/${base}.${ext}`));
writeFileSync(`frontend/${base}.html`,`<html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/${base}.jsx"></script></html>`);
writeFileSync(`frontend/${base}.jsx`,`import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline,Box}from'@mui/material';import{appThemes}from'/src/theme';import{MemoryRouter}from'react-router-dom';import Editor from'/src/components/FreightJobEditor';import{jobText}from'/src/constants/freightJobs';import'/src/styles/form.css';
const p=new URLSearchParams(location.search),lang=p.get('lang'),seller={id:11,name:'VIETNAM SELLER',address:'Haiphong, Vietnam'},buyer={id:12,name:'KOREAN BUYER',address:'Incheon, Korea'},initial={id:'review-job',number:'REVIEW',version:1,customerId:11,mode:'SEA',service:'GENERAL',data:{customerRole:'shipper',shipperId:11,shipperParty:seller,consigneeId:12,consigneeParty:buyer,notifySameAsConsignee:true,workScope:{start:'ORIGIN_TERMINAL',end:'DESTINATION_TERMINAL'},origin:'Haiphong (VNHPH)',destination:'Incheon (KRINC)',originPortCode:'VNHPH',destinationPortCode:'KRINC',routeLocations:{ORIGIN_TERMINAL:'Haiphong (VNHPH)',DESTINATION_TERMINAL:'Incheon (KRINC)'},cargoSchemaVersion:1,cargo:'Fabric For Garment',quantity:'13',unit:'PKG',weightKg:'1680',cbm:'5.44',shipmentType:'FCL',containers:[{size:'20',type:'DC',count:'1'}]}};
function App(){const[saved,setSaved]=React.useState(initial),[busy,setBusy]=React.useState(false);window.setBusy=setBusy;return <ThemeProvider theme={appThemes[p.get('theme')]}><CssBaseline/><MemoryRouter><Editor t={jobText[lang]} initial={saved} options={{customers:[seller,buyer],forwarder:{id:7,name:'DEX'}}} orgId={7} name={row=>row?.name||''} busy={busy} onClose={()=>{window.closed=true}} onSave={async value=>{window.saved=JSON.parse(JSON.stringify(value));const next={...value,version:saved.version+1};setSaved(next);return next;}}/></MemoryRouter></ThemeProvider>;}createRoot(document.getElementById('root')).render(<App/>);`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${base}.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const theme of ['standard','compact'])for(const lang of ['ko','en','vi'])for(const touch of [false,true]){
  if(process.argv.includes('--review-only')&&(theme!=='standard'||lang!=='ko'))continue;
  const page=await browser.newPage({hasTouch:touch,viewport:{width:touch?390:1440,height:1100}}),errors=[],t=servicePlanText[lang];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAppActions=()=>({setUnsavedChangesGuard(){},clearUnsavedChangesGuard(){},showNotification(){}});'}));
  await page.route('**/text-acronyms*',r=>r.fulfill({json:{revision:0,entries:[]}}));
  await page.goto(`http://127.0.0.1:${port}/${base}.html?lang=${lang}&theme=${theme}`,{waitUntil:'domcontentloaded',timeout:90000});
  const panel=page.locator('[data-shipping-service-plan]');await panel.waitFor().catch(error=>{throw new Error(error.message+' '+JSON.stringify(errors));});assert.equal(await panel.locator('[data-service-plan-row]').count(),0);
  const choose=async(locator,label,value)=>{const select=locator.getByRole('combobox',{name:label,exact:true});if(touch)await select.tap();else await select.click();await page.getByRole('option',{name:value,exact:true}).click();};
  const destinationCard=page.locator('[data-route-node="DESTINATION_TERMINAL"]').locator('..');
  await destinationCard.getByRole('button',{name:/터미널 작업 · 당사 정산 구간|Terminal handling · Our settlement scope|Xử lý tại cảng · Phạm vi quyết toán/}).click();
  const fee=destinationCard.getByRole('combobox');await fee.click();await page.getByRole('option',{name:t.BUYER,exact:true}).click();
  for(const side of ['origin','destination']){
   const group=panel.locator('[data-handover-side='+side+']');assert.ok((await group.getByRole('combobox',{name:t[side],exact:true}).innerText()).includes(t.UNCONFIRMED));
   await choose(group,t[side],t.CFS);await group.getByRole('textbox',{name:t.facility,exact:true}).fill(side==='origin'?'Haiphong Logistics Center':'Incheon Logistics Center');await group.getByRole('textbox',{name:t.facilityAddress,exact:true}).fill(side==='origin'?'Haiphong, Vietnam':'Incheon, Korea');
  }
  const extra=panel.getByRole('button',{name:/추가 요청 작업|Additional requested services|Dịch vụ yêu cầu thêm/});await extra.click();
  for(const key of ['mainCarriage','destinationHandling'])await panel.getByRole('button',{name:t[key],exact:true}).click();
  await panel.getByRole('button',{name:/선택한 작업의 비용 조건|Charge terms for selected services|Điều kiện phí/}).click();
  const main=panel.locator('[data-service-plan-row=mainCarriage]');await choose(main,t.quote,t.INCLUDED);await choose(main,t.bearer,t.BUYER);
  const handling=panel.locator('[data-service-plan-row=destinationHandling]');await choose(handling,t.quote,t.EXTRA);
  await page.getByRole('button',{name:lang==='ko'?'저장':lang==='vi'?'Lưu':'Save',exact:true}).click();await page.waitForFunction(()=>!!window.saved);
  const saved=await page.evaluate(()=>window.saved);assert.equal(saved.data.servicePlan.services.destinationHandling.settlement,'INCLUDED');assert.equal(saved.data.servicePlan.originTerminal,'CFS');assert.equal(saved.data.servicePlan.destinationFacility.name,'Incheon Logistics Center');assert.deepEqual(saved.data.servicePlan.services.mainCarriage,{scope:'OUR_SCOPE',quote:'INCLUDED',bearer:'BUYER'});assert.equal(saved.data.servicePlan.services.destinationHandling.bearer,'BUYER');assert.equal(saved.data.incoterms,undefined);assert.equal(saved.data.cbm,'5.44');
  await page.evaluate(()=>window.setBusy(true));await page.waitForFunction(()=>document.querySelector('[data-shipping-service-plan] input')?.disabled);assert.equal(await main.getByRole('combobox',{name:t.quote,exact:true}).getAttribute('aria-disabled'),'true');await page.evaluate(()=>window.setBusy(false));
  await panel.getByRole('button',{name:t.trade,exact:true}).click();await page.getByRole('combobox',{name:'Incoterms',exact:true}).focus();await page.keyboard.press('Enter');await page.getByRole('option',{name:'FCA',exact:true}).click();assert.ok((await main.getByRole('combobox',{name:t.bearer,exact:true}).innerText()).includes(t.BUYER));

  assert.equal(await page.locator('.MuiDialog-paper').evaluate(n=>n.scrollWidth>n.clientWidth+1),false);assert.deepEqual(errors,[]);
  if(theme==='standard'&&lang==='ko'){
   mkdirSync('logs',{recursive:true});await page.setViewportSize({width:touch?390:1440,height:touch?4200:2400});await panel.scrollIntoViewIfNeeded();await page.getByTestId('freight-route-scope').locator('..').screenshot({path:touch?'logs/shipping-service-plan-mobile.png':'logs/shipping-service-plan-review.png'});

  }
  console.log('PASS service plan',theme,lang,touch?'touch':'mouse');await page.close();
 }
}finally{await browser?.close();server.kill();for(const ext of ['html','jsx'])if(existsSync(`frontend/${base}.${ext}`))unlinkSync(`frontend/${base}.${ext}`);}
