import {standardUi} from '../frontend/src/theme/ui.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
const fixture=path.resolve('frontend/table-fit-acceptance.html'),entry=path.resolve('frontend/table-fit-acceptance.jsx');assert.ok(!existsSync(fixture)&&!existsSync(entry));
writeFileSync(fixture,'<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/table-fit-acceptance.jsx"></script></body></html>');
writeFileSync(entry,`import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline,Box,TableContainer,Table,TableHead,TableBody,TableRow,TableCell,TextField,Button}from'@mui/material';import {createAppTheme} from'/src/theme';const theme=createAppTheme(new URLSearchParams(location.search).get('theme'));import '/src/styles/table.css';import '/src/utils/overflowTitles.mjs';import Ledger from'/src/components/LedgerActivityTable';import FlowField from'/src/components/LedgerFlowField';import Partners from'/src/components/PartnerDirectory';import DeleteButton from'/src/components/DeleteActionButton';import{bankLedgerMessages}from'/src/constants/bankLedgerMessages';import{ledgerEntryText}from'/src/constants/ledgerEntry';
const lang=new URLSearchParams(location.search).get('lang'),huge=new URLSearchParams(location.search).has('huge'),t=bankLedgerMessages[lang],l=ledgerEntryText[lang];const rows=Array.from({length:4},(_,i)=>({id:String(i),transactionDate:'2026-11-02',accountName:'VCB / 0611037196497',currencyCode:['VND','KRW','USD','VND'][i],amount:huge?'123456789012345678901234567890123456789012345678901234567890':'2049545',direction:i===3?'OUT':'IN',evidenceType:i>=2?'ADJUSTMENT':'FILE',counterpartyName:'BARO',createdByName:i===0?'Alexandria Nguyen':'Admin',allocations:i===0?['EMBV','UTME','LHFE'].map((code,index)=>({expenseItemId:index+1,amount:String(3-index),expenseItem:{expenseRequestLine:index+1,transactionCode:{code,nameEn:'Summary',nameKo:'Summary',nameVi:'Summary'}}})):[],accountingCode:{code:'FADE',nameEn:'Funds adjustment',nameKo:'Funds adjustment',nameVi:'Funds adjustment'}}));
function Example({id,wide=false,editable=false,document=false}){return <TableContainer data-testid={id}><Table data-table-layout={document?'document':wide?'wide':undefined} size="small" sx={{minWidth:1800,tableLayout:'fixed'}}><colgroup>{[400,500,450,450].map((width,i)=><col key={i} style={{width}}/>)}</colgroup><TableHead><TableRow>{['Name','Description','Amount','Action'].map(name=><TableCell key={name}>{name}</TableCell>)}</TableRow></TableHead><TableBody><TableRow><TableCell>{editable?<TextField label="Name" value="Editable" onChange={()=>{}}/>:'Ordinary list'}</TableCell><TableCell>Readable text</TableCell><TableCell align="right">123,456,789</TableCell><TableCell><DeleteButton onClick={()=>window.deleted=true}/></TableCell></TableRow></TableBody></Table></TableContainer>}
createRoot(document.getElementById('root')).render(<ThemeProvider theme={theme}><CssBaseline/><Box sx={{ml:{xs:0,lg:'240px'},p:3,minWidth:0}}><Ledger rows={rows} text={t} labels={l} currencyLabel="Currency" languageCode={lang} onEdit={()=>window.edited=true} onEditKey={()=>{}} onDelete={()=>window.deleted=true}/><Partners embedded languageCode={lang} rows={[{id:1,code:'BARO',name:'BARO GARMENT',country:'VN',contactName:'Admin',phone:'0123456789',email:'baro@example.com',registeredAt:'2026-11-01',source:{partyKind:'CORPORATE'}}]} onOpen={()=>window.opened=true} onAdd={()=>{}} renderActions={()=><DeleteButton onClick={()=>window.deleted=true}/>}/>{['IN','OUT'].map(direction=><Box key={direction} data-testid={'adjustment-'+direction}>{['from','to'].map(side=><Box key={side} data-side={side}><FlowField side={side} row={{evidenceType:'ADJUSTMENT',direction}} account={{id:'a',displayName:'Own bank',currencyCode:'USD'}} accounts={[{id:'a',displayName:'Own bank',currencyCode:'USD'}]} languageCode={lang} onChange={()=>{}}/></Box>)}</Box>)}<Example id="ordinary"/><Example id="wide" wide/><Example id="editable" editable/><Example id="document" document/></Box></ThemeProvider>);`);
const port=43297,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/table-fit-acceptance.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const theme of ['standard','compact'])for(const lang of ['ko','en','vi'])for(const width of [1920,1718,1440,1280]){
  const page=await browser.newPage({viewport:{width,height:1000},hasTouch:true}),errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});page.setDefaultTimeout(8000);
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.goto(`http://127.0.0.1:${port}/table-fit-acceptance.html?lang=${lang}&theme=${theme}`);
  const ledger=page.getByTestId('ledger-activity-table');await ledger.waitFor();
  for(const table of [ledger,page.getByTestId('partner-directory'),page.getByTestId('ordinary').locator('table')]){
   const overflow=await table.evaluate(element=>{const container=element.closest('.MuiTableContainer-root');return {scroll:container.scrollWidth,width:container.clientWidth};});assert.ok(overflow.scroll<=overflow.width+1,`${lang} ${width}: unnecessary scroll ${JSON.stringify(overflow)}`);
  }
  const code=ledger.locator('[data-ledger-code-summary]').first(),expected=lang==='ko'?'EMBV \uC678 2\uAC74':lang==='vi'?'EMBV v\u00E0 2 m\u1EE5c kh\u00E1c':'EMBV + 2 more';assert.equal(await code.textContent(),expected);
  const codeFit=await code.evaluate(el=>{const cell=el.closest('td'),range=document.createRange();range.selectNodeContents(el);const text=range.getBoundingClientRect(),box=cell.getBoundingClientRect(),style=getComputedStyle(cell);return {full:cell.scrollWidth<=cell.clientWidth+1,left:text.left>=box.left+parseFloat(style.paddingLeft)-1,right:text.right<=box.right-parseFloat(style.paddingRight)+1,ellipsis:style.textOverflow==='ellipsis'};});assert.ok(codeFit.full&&codeFit.left&&codeFit.right&&!codeFit.ellipsis,JSON.stringify({lang,width,theme,...codeFit}));
  const currency=ledger.locator('[data-ledger-currency]');
  for(const cell of await currency.evaluateAll(nodes=>nodes.map(node=>({text:node.textContent,title:node.title,clientWidth:node.clientWidth,scrollWidth:node.scrollWidth,whiteSpace:getComputedStyle(node).whiteSpace,overflow:getComputedStyle(node).overflow,textOverflow:getComputedStyle(node).textOverflow,height:node.getBoundingClientRect().height,lineHeight:parseFloat(getComputedStyle(node).lineHeight)})))){
   assert.equal(cell.title,cell.text);assert.equal(cell.whiteSpace,'nowrap');assert.equal(cell.overflow,'hidden');assert.equal(cell.textOverflow,'ellipsis');assert.ok(cell.height<=cell.lineHeight+1,'currency heading and values never wrap vertically');
   if(/^[A-Z]{3}$/.test(cell.text))assert.ok(cell.scrollWidth<=cell.clientWidth+1,`${theme} ${lang} ${width}: currency ${cell.text} must fit fully`);
  }
  const names=ledger.locator('[data-ledger-name]');assert.equal(await names.first().getAttribute('title'),'Alexandria Nguyen');
  const nameStyle=await names.first().evaluate(el=>({whiteSpace:getComputedStyle(el).whiteSpace,overflow:getComputedStyle(el).textOverflow,client:el.clientWidth,scroll:el.scrollWidth}));assert.equal(nameStyle.whiteSpace,'nowrap');assert.equal(nameStyle.overflow,'ellipsis');
  const heights=await ledger.locator('tbody tr').evaluateAll(rows=>rows.map(row=>row.getBoundingClientRect().height));assert.ok(Math.max(...heights)-Math.min(...heights)<2,'long names do not increase row heights');
  const painted = await page.getByTestId('ordinary').locator('tbody tr').evaluate(row=>{
    const action=row.lastElementChild;
    const initial=getComputedStyle(action).backgroundColor;
    row.style.backgroundColor='rgb(244, 232, 209)';
    const tinted=getComputedStyle(action).backgroundColor;
    row.style.removeProperty('background-color');
    return {initial,tinted};
  });
  assert.notEqual(painted.initial,'rgba(0, 0, 0, 0)','pinned actions remain opaque');
  assert.equal(painted.tinted,'rgb(244, 232, 209)','pinned actions follow custom row backgrounds');
  const plainCell=page.getByTestId('ordinary').locator('tbody td').first();
  const fullSentence='Complete transaction description '.repeat(15).trim();
  await plainCell.evaluate((cell,value)=>{cell.textContent=value;},fullSentence);
  await plainCell.hover();assert.equal(await plainCell.getAttribute('title'),fullSentence);
  assert.equal(await plainCell.evaluate(cell=>getComputedStyle(cell).textOverflow),'ellipsis');
  const adjustmentIn=ledger.locator('tbody tr').nth(2),adjustmentOut=ledger.locator('tbody tr').nth(3);
  assert.equal(await adjustmentIn.locator('td').nth(1).innerText(),'\u2014');assert.match(await adjustmentIn.locator('td').nth(2).innerText(),/VCB/);
  assert.match(await adjustmentOut.locator('td').nth(1).innerText(),/VCB/);assert.equal(await adjustmentOut.locator('td').nth(2).innerText(),'\u2014');
  for(const direction of ['IN','OUT']){const form=page.getByTestId('adjustment-'+direction);assert.equal(await form.locator('[data-side="'+(direction==='IN'?'to':'from')+'"]').getByRole('textbox').count(),1);assert.equal(await form.locator('[data-side="'+(direction==='IN'?'from':'to')+'"]').getByRole('textbox').count(),0);}
  const incoming=await ledger.locator('tbody tr').first().locator('[data-ledger-amount="IN"]').boundingBox(),outgoing=await ledger.locator('tbody tr').first().locator('[data-ledger-amount="OUT"]').boundingBox();assert.ok(Math.abs(incoming.width-outgoing.width)<2,'in/out keep equal columns even with no outgoing transactions');
  for(const direction of ['IN','OUT'])assert.equal(await ledger.locator('tbody tr').first().locator('[data-ledger-amount="'+direction+'"]').evaluate(cell=>cell.scrollWidth<=cell.clientWidth+1&&getComputedStyle(cell).textOverflow!=='ellipsis'),true,'money values remain fully visible');
  assert.equal(await ledger.locator('tbody td').first().evaluate(element=>parseFloat(getComputedStyle(element).fontSize)/parseFloat(getComputedStyle(document.documentElement).fontSize)),parseFloat(standardUi.table.fontSize));
  assert.equal(await ledger.locator('[data-table-action]').first().evaluate(element=>getComputedStyle(element.closest('td')).boxShadow),'none','sticky actions do not draw a vertical separator');
  await ledger.locator('[data-table-action]').first().click();assert.equal(await page.evaluate(()=>window.deleted),true);
  await page.evaluate(()=>window.edited=false);await ledger.locator('tbody tr').first().tap();assert.equal(await page.evaluate(()=>window.edited),false);await ledger.locator('tbody tr').first().press('Enter');assert.equal(await page.evaluate(()=>window.edited),true);
  await ledger.locator('tbody tr').first().dblclick();assert.equal(await page.evaluate(()=>window.edited),true);
  for(const id of ['wide','editable','document']){
   const container=page.getByTestId(id);assert.ok(await container.evaluate(element=>element.scrollWidth>element.clientWidth),`${id} retains intentional width`);
   if(id==='document')continue;
   const bounds=await container.boundingBox(),button=await container.locator('[data-table-action]').boundingBox();assert.ok(button.x>=bounds.x&&button.x+button.width<=bounds.x+bounds.width+1,'action visible without scrolling');
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow stays inside the table');assert.deepEqual(errors,[]);await page.close();
 }
 const resize=await browser.newPage({viewport:{width:1280,height:1000}});await resize.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:"export const useLanguage=()=>({languageCode:'en'});"}));await resize.goto('http://127.0.0.1:'+port+'/table-fit-acceptance.html?lang=en');const name=resize.getByTestId('ledger-activity-table').locator('[data-ledger-name]').first();await name.waitFor();assert.ok(await name.evaluate(el=>el.scrollWidth>el.clientWidth),'narrow name uses ellipsis');await resize.setViewportSize({width:2560,height:1000});assert.ok(await name.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'wide viewport restores whole name');await resize.close();
 const page=await browser.newPage({viewport:{width:1280,height:1000}});await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:"export const useLanguage=()=>({languageCode:'en'});"}));await page.goto(`http://127.0.0.1:${port}/table-fit-acceptance.html?lang=en&huge=1`);const ledger=page.getByTestId('ledger-activity-table');await ledger.waitFor();
 assert.ok(await ledger.evaluate(element=>element.closest('.MuiTableContainer-root').scrollWidth>element.closest('.MuiTableContainer-root').clientWidth),'genuinely large amounts retain necessary scrolling');
 assert.ok(await ledger.locator('[data-ledger-amount="IN"]').first().evaluate(element=>element.scrollWidth<=element.clientWidth+1),'full large amount fits its cell');
 const bounds=await ledger.evaluate(element=>element.closest('.MuiTableContainer-root').getBoundingClientRect().toJSON()),button=await ledger.locator('[data-table-action]').first().boundingBox();assert.ok(button.x+button.width<=bounds.right+1);await page.close();
 console.log('PASS: standard/compact, full accounting code summaries, mouse/keyboard/touch, ko/en/vi 1280–1920 desktop list fitting, equal money columns, visible actions, large amounts, editable/matrix/document exceptions and interaction preservation.');
}finally{await browser?.close();server.kill();unlinkSync(fixture);unlinkSync(entry);}
