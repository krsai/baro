import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {noEvidenceText} from '../frontend/src/utils/ledgerNoEvidence.mjs';
const fixture=path.resolve('frontend/ledger-no-evidence-test.html');assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">
import React,{useState} from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import{createAppTheme}from'/src/theme';import Grid from'/src/components/LedgerEntryGrid.jsx';
const q=new URLSearchParams(location.search),language=q.get('lang');const party={id:2,kind:'PARTNER',name:'Customer',classification:{industryIds:[3],industries:[{id:99,isActive:true,noEvidenceAllowed:false}]}};const accounts=[{id:'a',entityAccountId:'own',currencyCode:'USD',displayName:'Account'}],codes=[{id:7,code:'LNCE',isActive:true,base:{code:'LNC',nameEn:'Loan collection',isActive:true,cashDirection:'IN',industryLinks:[{systemIndustryId:3,industry:{id:3,isActive:true,noEvidenceAllowed:!q.has('denied')}}]}}];
function App(){const[rows,setRows]=useState([{clientKey:'r',entryKind:'BANK',accountId:'a',direction:'IN',counterparty:{kind:'PARTNER',id:2,name:'Customer'},evidenceType:'INVOICE',evidenceNumber:'',amount:'10',accountingCodeId:7,expenseItems:[]}]);const edit=(key,patch)=>setRows(rs=>rs.map(r=>r.clientKey===key?{...r,...patch}:r));return <><Grid documentEvidence documentRemark rows={rows} accounts={accounts} codes={codes} parties={[party]} languageCode={language} orgId={11} edit={edit} resetEvidence={edit} mutate={setRows} locked={q.has('locked')} selectDocument={()=>{}} addChild={()=>{}}/><output data-testid="state">{JSON.stringify(rows)}</output></>}
createRoot(document.getElementById('root')).render(<ThemeProvider theme={createAppTheme(q.get('theme'))}><CssBaseline/><MemoryRouter><App/></MemoryRouter></ThemeProvider>);
</script></body></html>`);
const jsxFixture=path.resolve('frontend/ledger-no-evidence-test.jsx'),html=readFileSync(fixture,'utf8'),script=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];assert.ok(!existsSync(jsxFixture));writeFileSync(jsxFixture,script);writeFileSync(fixture,html.replace(/<script type="module">[\s\S]*?<\/script>/,'<script type="module" src="/ledger-no-evidence-test.jsx"></script>'));
const port=43387,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});let browser;
try{
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch('http://127.0.0.1:'+port+'/ledger-no-evidence-test.html')).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,100));}assert.ok(ready);
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const width of [1440,430]){
 const page=await browser.newPage({viewport:{width,height:900},hasTouch:width===430}),errors=[];page.on('pageerror',e=>errors.push(e.message));const labels=noEvidenceText[lang],url='http://127.0.0.1:'+port+'/ledger-no-evidence-test.html?lang='+lang+'&theme='+theme;
 await page.goto(url);const button=page.getByRole('button',{name:labels.select,exact:true});await button.waitFor();
 if(width===430)await button.tap();else{await button.focus();await button.press('Enter');}
 const reason=page.getByLabel(labels.reason,{exact:false});await reason.fill('Loan collection');const state=()=>page.getByTestId('state').textContent();assert.equal(JSON.parse(await state())[0].evidenceType,'NONE');assert.equal(JSON.parse(await state())[0].evidenceNumber,'Loan collection');assert.equal(JSON.parse(await state())[0].amount,'10');
 await page.getByRole('button',{name:labels.cancel,exact:true}).click();assert.equal(JSON.parse(await state())[0].evidenceType,'INVOICE');
 await page.goto(url+'&denied=1');assert.equal(await page.getByRole('button',{name:labels.select,exact:true}).count(),0);
 await page.goto(url+'&locked=1');await page.getByRole('button',{name:labels.select,exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:labels.select,exact:true}).isDisabled(),true);assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS: no evidence explicit selection, reason, cancellation, permission and save lock; ko/en/vi, standard/compact, keyboard/mouse/touch.');
}finally{await browser?.close();server.kill();unlinkSync(fixture);unlinkSync(jsxFixture);}
