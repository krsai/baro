import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const html='frontend/shipping-list-cargo-test.html',jsx='frontend/shipping-list-cargo-test.jsx',port=43584;
assert.ok(!existsSync(html));
writeFileSync(html,'<html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/shipping-list-cargo-test.jsx"></script></html>');
writeFileSync(jsx,`
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import{appThemes}from'/src/theme';import Page from'/src/pages/App/FreightJobs';import Operations from'/src/components/ShippingOperations';import List from'/src/components/ShippingListPage';import'/src/styles/form.css';
const params=new URLSearchParams(location.search);function Trucks(){const[job,setJob]=React.useState({id:'road',mode:'ROAD',service:'GENERAL',receiptStatus:'ACCEPTED',status:'DRAFT',version:1,bills:[],customerId:1,data:{incoterms:'FCA',customer:{id:1,name:'Customer'},shipper:'Sender',consignee:'Buyer',origin:'Origin',destination:'Destination',quantity:'1',cbm:'1',weightKg:'1'}});return <><Operations job={job} employees={[]} customers={[]} languageCode={params.get('lang')} formId="truck-form" onSave={async input=>{window.saved=input;const next={...job,version:job.version+1,data:{...job.data,workDetails:input.fields}};setJob(next);return next;}}/><button type="submit" form="truck-form">Save trucks</button></>};createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={['/shipping']}><ThemeProvider theme={appThemes[params.get('theme')]}><CssBaseline/>{params.has('trucks')?<Trucks/>:params.has('customer')?<List languageCode={params.get('lang')} list={{customerView:true,rows:[{id:'customer-job',number:'SR-123',mode:'SEA',status:'DRAFT',receiptStatus:'ACCEPTED',company:'Forwarder',data:{},financialSummary:{totals:[{currencyCode:'USD',sales:'1',purchase:'1',profit:'0',marginPercent:'0'}]}}],total:1,offset:0,source:'',status:'',search:'',sort:'createdAt',sortDirection:'desc',onOffset(){},onSortMode(){},onQuery(){},onReset(){},onOpen(){},canDelete:()=>false}}/>:<Page/>}</ThemeProvider></MemoryRouter>);
`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${html.split('/')[1]}`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact']){
  const page=await browser.newPage({viewport:{width:1630,height:1000},hasTouch:true}),errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({activeOrgId:7,activeProfile:{employeeId:77},activeOrgType:"SERVICE"});'}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const a={navigateToPath:path=>window.opened=path,openTab(){},closeTab(){},markTabChanged(){},clearTabChanged(){},showNotification(){},setUnsavedChangesGuard(){},clearUnsavedChangesGuard(){}};export const useAppActions=()=>a;'}));
  await page.route('**/text-acronyms',r=>r.fulfill({json:{revision:0,entries:[]}}));
  const jobs=[{mode:'SEA',data:{shipmentType:'FCL',containers:[{size:'20',type:'DC',count:'5'},{size:'40',type:'HQ',count:'2'}]}},{mode:'SEA',data:{shipmentType:'LCL',cbm:'12.5'}},{mode:'AIR',data:{chargeableWeightKg:'150'}},{mode:'AIR',service:'EXPRESS',data:{chargeableWeightKg:'25'}},{mode:'ROAD',data:{trucks:[{tonnage:'10',count:'5'},{tonnage:'5',count:'2'}]}}].map((job,i)=>({...job,id:'job'+i,number:'DEXL-JOB-261200'+i,orgId:7,createdAt:'2026-12-01T01:00:00Z',receiptStatus:'ACCEPTED',status:'DRAFT',requestCreatedByOrgId:7,data:{...job.data,customer:{name:'Customer'},origin:'THE SAN',destination:'BARO GARMENT'}}));
  jobs[0].financialSummary={incomplete:false,totals:[{currencyCode:'USD',sales:'1000.0000',purchase:'600.0000',profit:'400.0000',marginPercent:'40.00'},{currencyCode:'VND',sales:'3000000.0000',purchase:'4000000.0000',profit:'-1000000.0000',marginPercent:'-33.33'}]};
  const countries=[['KR','VN'],['VN','KR'],['VN','VN'],['CN','KR'],['','VN']];
  jobs.forEach((job,i)=>{const [origin,destination]=countries[i];job.data.routeLocationDetails={ORIGIN_DOOR:{country:origin},DESTINATION_DOOR:{country:destination}};});
  await page.route('**/freight/**',r=>{const key=new URL(r.request().url()).pathname.split('/freight/')[1],headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};return r.fulfill({headers,json:key==='transport-jobs'?{rows:jobs,total:5}:key==='options'?[]:{employees:[],forwarder:{id:7,country:'VN'}}});});
  await page.goto(`http://127.0.0.1:${port}/shipping-list-cargo-test.html?lang=${lang}&theme=${theme}`);
  const rows=page.locator('[data-shipping-row]');await rows.first().waitFor();assert.equal(await rows.count(),5);
  for(const text of ['12.5 CBM','150 CWT','25 CWT','5x10ton',"5x20'DC"])assert.ok((await rows.allTextContents()).some(row=>row.includes(text)));
  await page.locator('[data-shipping-trade-direction=IMPORT]').waitFor();
  assert.deepEqual(await rows.locator('[data-shipping-trade-direction]').evaluateAll(nodes=>nodes.map(n=>n.dataset.shippingTradeDirection)),['IMPORT','EXPORT','DOMESTIC','CROSS_TRADE','UNCONFIRMED']);
  const widths=await page.locator('thead th').evaluateAll(cells=>cells.map(c=>c.getBoundingClientRect().width));assert.equal(widths.length,14);assert.ok(Math.abs(widths[7]-widths[8])<2);assert.ok(widths[7]<300);assert.ok(widths[0]<60,JSON.stringify(widths));
  const firstCells=rows.first().locator('td');assert.equal(await firstCells.nth(0).locator('[data-shipping-trade-direction=IMPORT]').count(),1);assert.equal(await firstCells.nth(3).innerText(),'2612000');assert.equal(await firstCells.nth(3).locator('[title=\"DEXL-JOB-2612000\"]').count(),1);assert.equal(await firstCells.nth(4).locator('[data-shipping-trade-direction]').count(),0);
  assert.ok((await rows.first().locator('[data-shipping-financial=sales]').innerText()).includes('USD 1,000'));assert.ok((await rows.first().locator('[data-shipping-financial=profit]').innerText()).includes('VND -1,000,000'));assert.ok((await rows.first().locator('[data-shipping-financial=marginPercent]').innerText()).includes('-33.33%'));
  const scrolling=page.locator('[data-shipping-list]').locator('..');assert.ok(await scrolling.evaluate(node=>node.scrollWidth>node.clientWidth));
  await rows.first().click();assert.equal(await page.evaluate(()=>window.opened),undefined);await rows.first().press('Space');assert.equal(await page.evaluate(()=>window.opened),undefined);await rows.first().press('Enter');assert.ok(await page.evaluate(()=>window.opened));
  await page.evaluate(()=>window.opened=null);await rows.first().dblclick();assert.ok(await page.evaluate(()=>window.opened));
  await page.evaluate(()=>window.opened=null);await rows.first().tap();assert.equal(await page.evaluate(()=>window.opened),null);
  await page.setViewportSize({width:390,height:900});assert.ok(await scrolling.evaluate(node=>node.scrollWidth>node.clientWidth));assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.setViewportSize({width:1630,height:1000});
  if(lang==='en'&&theme==='standard'){
   const firstDate=await rows.first().locator('td').nth(2).innerText();
   const edit=page.locator('thead [data-table-actions]').getByRole('button',{name:'Edit columns',exact:true});
   await edit.locator('[data-testid=SwapHorizIcon]').waitFor();
   await edit.click();
   assert.equal(await page.getByRole('dialog').count(),0);
   const head=page.locator('thead');
   assert.equal(await head.getByRole('checkbox').count(),13);
   assert.ok(await head.locator('[data-column=number] input').isDisabled());
   await page.setViewportSize({width:1440,height:900});
   await scrolling.evaluate(node=>node.scrollLeft=0);
   await head.locator('[data-column=status] button').dragTo(head.locator('[data-column=srDate] button'));
   assert.equal(await head.locator('th').nth(1).getAttribute('data-column'),'srDate');
   assert.equal(await rows.first().locator('td').nth(1).innerText(),firstDate);
   await head.locator('[data-column=profit] input').uncheck();
   await head.locator('[data-column=profit] button').press('ArrowLeft');
   assert.equal(await rows.first().locator('td').nth(10).getAttribute('data-shipping-financial'),'profit');
   await head.locator('[data-column=profit] [role=separator]').press('ArrowRight');
   await page.getByRole('button',{name:'Save',exact:true}).click();
   assert.equal(await rows.first().locator('[data-shipping-financial=profit]').count(),0);
   assert.equal(await page.locator('thead th').count(),13);
   await edit.click();
   assert.equal(await head.locator('[data-column=profit] [role=separator]').getAttribute('aria-valuenow'),'158');
   await page.getByRole('button',{name:'Reset columns',exact:true}).click();
   await page.getByRole('button',{name:'Cancel',exact:true}).click();
   assert.equal(await page.locator('thead th').count(),13);
  }
  await page.goto(`http://127.0.0.1:${port}/shipping-list-cargo-test.html?customer&lang=${lang}&theme=${theme}`);await page.locator('[data-shipping-row]').waitFor();assert.equal(await page.locator('[data-shipping-financial]').count(),0);assert.equal(await page.locator('thead th').count(),10);
  if(lang==='en'&&theme==='standard'){
   await page.getByRole('button',{name:'Edit columns'}).click();
   assert.equal(await page.locator('thead').getByRole('checkbox').count(),9);
   await page.getByRole('button',{name:'Cancel',exact:true}).click();
  }
  await page.goto(`http://127.0.0.1:${port}/shipping-list-cargo-test.html?trucks&lang=${lang}&theme=${theme}`);
  const truck=page.locator('[data-shipping-trucks]');await truck.getByRole('button').first().click();const inputs=truck.locator('input');await inputs.nth(0).fill('10');await inputs.nth(1).fill('5');await page.getByRole('button',{name:'Save trucks',exact:true}).click();await page.waitForFunction(()=>window.saved);assert.deepEqual(await page.evaluate(()=>window.saved.fields.trucks),[{tonnage:'10',count:'5'}]);
  assert.deepEqual(errors,[]);console.log('PASS shipping cargo, balanced widths, mouse/keyboard/touch and truck save',lang,theme);await page.close();
 }
}finally{await browser?.close();server.kill();unlinkSync(html);unlinkSync(jsx);}
