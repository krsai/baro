import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {quotationText} from '../frontend/src/constants/freightQuotations.js';
const fixture=path.resolve('frontend/quotations-acceptance.html'),port=43297;
assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<!doctype html><html><head><meta charset="UTF-8"></head><body><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter} from 'react-router-dom';import {ThemeProvider,CssBaseline} from '@mui/material';import {appThemes} from '/src/theme';import Board from '/src/pages/App/FreightQuotations.jsx';import Labor from '/src/pages/App/customer/CustomerPricingBoard.jsx';
const p=new URLSearchParams(location.search);createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme:appThemes[p.get('theme')||'standard']},React.createElement(CssBaseline),React.createElement(MemoryRouter,null,React.createElement(p.get('screen')==='labor'?Labor:Board))));</script></body></html>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'pipe'});let browser,serverError='';server.stderr.on('data',c=>serverError+=c);
try{
 let ready=false;for(let i=0;i<200;i++){try{if((await fetch(`http://127.0.0.1:${port}/quotations-acceptance.html`)).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,100));}assert.ok(ready,serverError);
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const language of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const touch of [false,true]){
  const page=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1440,height:1000},hasTouch:touch}),t=quotationText[language],errors=[],writes=[];
  page.on('pageerror',e=>{errors.push(e.message);process.stderr.write(e.message+'\n');});page.on('dialog',d=>d.accept());
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({activeOrgId:1});'}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${language}'});export const useLanguage=()=>({languageCode:'${language}'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const a={showNotification:(...v)=>{window.lastNotice=v;},markTabChanged:()=>{},clearTabChanged:()=>{},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{}};export const useAppActions=()=>a;'}));
  const parties=[{id:10,name:'Buyer A'},{id:11,name:'Vendor B'},{id:12,name:'Shipper C'}];
  const data={mode:'SEA',origin:'Haiphong',destination:'Busan',cargo:'Garments',service:'FCL',incoterms:'FOB',weightKg:'100',cbm:'2',validUntil:'2026-12-31',conditions:'Customer terms',internalMemo:'PRIVATE_MEMO',customerId:10,shipperId:12,consigneeId:null,notifyId:null,lines:[{id:'purchase-1',direction:'AP',partyId:11,description:'PRIVATE_PURCHASE',currency:'USD',quantity:'1',unit:'BL',unitPrice:'100',taxRate:'0',total:'100'},{id:'revenue-1',direction:'AR',partyId:10,description:'Ocean freight',currency:'USD',quantity:'1',unit:'BL',unitPrice:'150',taxRate:'0',total:'150'}],totals:{USD:{purchase:'100',sales:'150',margin:'50'}}};
  let row={id:'quote-test-1',title:'Existing quotation',status:'DRAFT',version:1,data,updatedAt:'2026-11-30T01:00:00Z'},readCount=0,failSave=false;
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  await page.route('**/text-acronyms**',r=>r.fulfill({headers,json:{revision:0,entries:[]}}));
  await page.route('**/freight-quotations**',r=>{
   if(r.request().resourceType()==='document')return r.continue();
   const req=r.request(),url=new URL(req.url());if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
   if(url.pathname.endsWith('/options'))return r.fulfill({headers,json:{parties,jobs:[{id:'shipment-test-1',number:'JOB-001'}]}});
   if(url.pathname.endsWith('/customer'))return r.fulfill({headers,json:{title:row.title,issuer:{name:'Forwarder'},recipient:parties[0],origin:'Haiphong',destination:'Busan',lines:[data.lines[1]],totals:{USD:'150'},conditions:'Customer terms'}});
   if(req.method()==='POST'){
    const body=req.postDataJSON();writes.push(body);if(failSave){failSave=false;return r.abort('failed');}
    row={...row,...body,version:row.version+1,status:body.action==='CONFIRM'?'CONFIRMED':body.action==='LINK'?'LINKED':row.status};if(row.status==='CONFIRMED')row.snapshot={parties};return r.fulfill({headers,json:row});
   }
   if(url.pathname.endsWith('/quote-test-1')){readCount++;return r.fulfill({headers,json:row});}
   return r.fulfill({headers,json:[{id:row.id,title:row.title,status:row.status,updatedAt:row.updatedAt,mode:'SEA'}]});
  });
  await page.goto(`http://127.0.0.1:${port}/quotations-acceptance.html?theme=${theme}`);
  const record=page.locator('tr[data-record-interaction="open"]');await record.waitFor({timeout:15000}).catch(async e=>{throw new Error(e.message+'\n'+await page.locator('body').innerText()+'\n'+JSON.stringify(errors));});
  await record.click();assert.equal(readCount,0,'single click only selects');await record.focus();await page.keyboard.press('Space');assert.equal(readCount,0);if(touch)await record.locator('[data-record-action=open]').tap();else await page.keyboard.press('Enter');await page.locator('input[name=quotation-title]').waitFor();assert.equal(readCount,1);
  assert.equal(await page.getByRole('textbox',{name:new RegExp('^'+t.customer+'$','i')}).inputValue(),'Buyer A');assert.equal(await page.getByRole('textbox',{name:new RegExp('^'+t.shipper+'$','i')}).inputValue(),'Shipper C');
  await page.locator('input[name=quotation-title]').fill('Edited Quotation');
  failSave=true;await page.getByRole('button',{name:t.save,exact:true}).click();await page.getByRole('button',{name:t.retry,exact:true}).waitFor();
  assert.equal(await page.locator('input[name=quotation-title]').inputValue(),'Edited Quotation');assert.equal(await page.locator('input[name=quotation-title]').isDisabled(),true);
  await page.getByRole('button',{name:t.retry,exact:true}).click();await page.locator('input[name=quotation-title]').waitFor();await page.waitForFunction(()=>Array.from(document.querySelectorAll('input')).some(i=>i.value==='Edited Quotation'&&!i.disabled),null,{timeout:6000}).catch(async e=>{throw Error(e.message+'\n'+JSON.stringify({writes,notice:await page.evaluate(()=>window.lastNotice),values:await page.locator('input').evaluateAll(ns=>ns.map(n=>({value:n.value,disabled:n.disabled})))}));});
  assert.equal(writes.length,2);assert.deepEqual(writes[0],writes[1],'uncertain saves retain the nonce and payload');
  await page.getByRole('button',{name:t.confirm,exact:true}).click();await page.waitForFunction(()=>Array.from(document.querySelectorAll('input')).some(i=>i.value==='Edited Quotation'&&i.disabled));
  assert.equal(writes.at(-1).action,'CONFIRM');assert.equal(writes.at(-1).data.lines[0].partyId,11);assert.equal(writes.at(-1).data.lines[1].partyId,10);
  const recipient=page.getByRole('textbox',{name:new RegExp('^'+t.recipient+'$','i')});await recipient.fill('Buyer A');await recipient.press('Enter');
  await page.getByRole('button',{name:t.print,exact:true}).click();const preview=page.getByRole('dialog');await preview.waitFor();assert.equal((await preview.innerText()).includes('PRIVATE'),false);await preview.getByRole('button',{name:t.close,exact:true}).click();
  const jobs=page.getByRole('textbox',{name:new RegExp('^'+t.job+'$','i')});await jobs.fill('JOB-001');await jobs.press('Enter');await page.getByRole('button',{name:t.link,exact:true}).click();await page.waitForFunction(()=>document.body.textContent.includes('JOB-001'));
  assert.equal(writes.at(-1).action,'LINK');assert.equal(writes.at(-1).jobId,'shipment-test-1');
  assert.deepEqual(errors,[],`${language}/${theme}/${touch}`);console.log(`${language}/${theme}/${touch?'touch':'mouse'} passed`);await page.close();
 }
 console.log('Quotation browser checks passed: KO/EN/VI, standard/compact, mouse/keyboard/touch, drafts, exact retries, private customer output and shipment linking.');
}finally{await browser?.close();server.kill();unlinkSync(fixture);}
