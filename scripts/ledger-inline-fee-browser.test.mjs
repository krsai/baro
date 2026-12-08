import {ledgerEvidenceText} from '../frontend/src/constants/ledgerEvidence.js';
import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {existsSync,writeFileSync,readFileSync,unlinkSync} from 'node:fs';import {chromium} from 'playwright-core';
import {ledgerEntryText} from '../frontend/src/constants/ledgerEntry.js';import {ACCOUNTING_CODE_TEXT} from '../frontend/src/constants/accountingCode.js';import {ledgerWorkspaceText} from '../frontend/src/constants/ledgerWorkspace.js';import {bankLedgerMessages} from '../frontend/src/constants/bankLedgerMessages.js';
const file='frontend/ledger-inline-fee-acceptance.html',port=43426;assert.ok(!existsSync(file));
writeFileSync(file,`<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">
import{MemoryRouter}from'react-router-dom';import React from'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import theme from'/src/theme';import Grid from'/src/components/LedgerEntryGrid';
const params=new URLSearchParams(location.search),fx=params.has('fx');function App(){const [documentMode,setDocumentMode]=React.useState(false);window.setDocumentMode=setDocumentMode;const base={entryKind:'BANK',accountId:'account',transactionDate:'2026-11-10',direction:'OUT',amount:'100',accountingCodeId:1,purpose:'Payment',evidenceType:'FILE',evidenceNumber:'receipt.pdf',expenseItems:[],counterparty:fx?{kind:'ACCOUNT',id:'target',name:'Target bank',currencyCode:'VND'}:{kind:'PARTNER',id:1,name:'Vendor'},...(fx?{transferAmount:'2580000',transferCurrencyCode:'VND'}:{})};const [rows,setRows]=React.useState([{...base,clientKey:'main'},{...base,clientKey:'fee',evidenceType:'BANK_FEE',counterparty:null,evidenceNumber:'',accountingCodeId:2,amount:'2',feeForClientKey:'main'},{...base,clientKey:'other'}]);window.rows=rows;window.setRows=setRows;return <ThemeProvider theme={theme}><CssBaseline/><Grid documentEvidence={documentMode} headerFields documentRemark rows={rows} accounts={[{id:'account',currencyCode:'USD',displayName:'Bank'}]} codes={[{id:1,code:'GENE',nameEn:'General',isActive:true},{id:2,code:'BNFE',nameKo:'은행 수수료',nameEn:'Bank fee',nameVi:'Phí ngân hàng',isActive:true}]} parties={[]} languageCode={params.get('lang')} locked={false} edit={(key,patch)=>setRows(current=>current.map(row=>row.clientKey===key?{...row,...patch}:row))} mutate={fn=>setRows(fn)} onAddFee={()=>{}}/></ThemeProvider>}createRoot(document.getElementById('root')).render(<MemoryRouter><App/></MemoryRouter>);
</script></body></html>`);
const entry='frontend/acceptance/ledgerInlineFeeFixture.jsx';assert.ok(!existsSync(entry));const fixtureSource=readFileSync(file,'utf8');writeFileSync(entry,fixtureSource.match(/<script type="module">([\s\S]*?)<\/script>/)[1]);writeFileSync(file,'<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/acceptance/ledgerInlineFeeFixture.jsx"></script></body></html>');
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch('http://127.0.0.1:'+port+'/ledger-inline-fee-acceptance.html')).ok)break}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1440,430])for(const fx of [false,true]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAppActions=()=>({showNotification:()=>{}});'}));
  await page.goto('http://127.0.0.1:'+port+'/ledger-inline-fee-acceptance.html?lang='+lang+(fx?'&fx=1':''));
  const parent=page.locator('[data-ledger-entry-row="0"]'),fee=page.locator('[data-ledger-inline-fee="fee"]');await fee.waitFor({timeout:10000}).catch(error=>{throw Error(error.message+' PAGE '+errors.join(';'))});
  if(!fx){
   await parent.locator('button[title="receipt.pdf"]').click();
   const dialog=page.getByRole('dialog'),path=dialog.getByRole('textbox',{name:ledgerEvidenceText[lang].reference,exact:true}),confirm=dialog.getByRole('button',{name:ledgerEntryText[lang].confirm,exact:true});
   assert.equal(await path.getAttribute('readonly'),'');
   assert.equal(await path.inputValue(),'receipt.pdf');
   await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
   assert.equal(await page.evaluate(()=>window.rows[0].evidenceNumber),'receipt.pdf');
  }
  assert.equal(await page.locator('[data-ledger-entry-row]').count(),2);assert.deepEqual(await page.locator('[data-ledger-entry-row] > td:first-child').allTextContents(),['1','2']);
  const code=parent.getByRole('textbox',{name:ACCOUNTING_CODE_TEXT[lang].code+' · '+ledgerEntryText[lang].bankFeeLabel,exact:true});assert.equal(await code.inputValue(),'BNFE');assert.equal(await code.getAttribute('readonly'),'');
  const description=parent.getByRole('textbox',{name:ledgerEntryText[lang].codeDescription+' · '+ledgerEntryText[lang].bankFeeLabel,exact:true});assert.equal(await description.inputValue(),{ko:'은행 수수료',en:'Bank fee',vi:'Phí ngân hàng'}[lang]);
  const input=fee.getByRole('textbox');const y=await input.evaluate(el=>el.getBoundingClientRect().y);
  for(const field of [code,description])assert.ok(Math.abs(await field.evaluate(el=>el.getBoundingClientRect().y)-y)<3,'fee code, description and amount align below main amounts');
  await input.fill('3.25');assert.equal(await page.evaluate(()=>window.rows[0].amount),'100');assert.equal(await page.evaluate(()=>window.rows[1].amount),'3.25');
  assert.equal(await parent.getByRole('button',{name:ledgerEntryText[lang].bankFeeLabel,exact:true}).isDisabled(),true);
  await parent.getByRole('button',{name:ledgerWorkspaceText[lang].remove+' · '+ledgerEntryText[lang].bankFeeLabel,exact:true}).click();assert.equal(await fee.count(),0);assert.equal(await page.evaluate(()=>window.rows.length),2);assert.equal(await page.evaluate(()=>window.rows[0].amount),'100');if(!fx){
   await page.route('**/bank-ledger/evidence/search*',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({documents:[]})}));
   await page.evaluate(()=>window.setRows(current=>current.map(row=>({...row,evidenceType:'EXPENSE',document:null}))));
   assert.equal(await parent.getByRole('combobox',{name:ledgerEntryText[lang].evidenceKind,exact:true}).count(),0);
   await parent.getByRole('button',{name:ledgerEntryText[lang].unlinked,exact:true}).click();
   await page.getByRole('dialog').waitFor();
   await page.keyboard.press('Escape');
   await page.getByRole('dialog').waitFor({state:'hidden'});
  }
  const headerCount=await page.locator('thead th').count();
  await page.evaluate(()=>window.setDocumentMode(true));
  assert.equal(await page.locator('thead th').count(),headerCount-1,'document input omits duplicate evidence column');
  assert.equal(await parent.getByRole('button',{name:ledgerEntryText[lang].unlinked,exact:true}).count(),0);
  assert.equal(await page.locator('colgroup col').count(),await page.locator('thead th').count());
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS inline BNFE fee code/description/amount, shared numbering, alignment, FX and removal; ko/en/vi desktop/mobile.');
}finally{await browser?.close();server.kill();unlinkSync(file);unlinkSync(entry);}
