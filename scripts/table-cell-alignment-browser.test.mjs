import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {existsSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
const require=createRequire(import.meta.url),{build}=require('../frontend/node_modules/esbuild');
const bundle=await build({stdin:{resolveDir:path.resolve('frontend'),loader:'jsx',contents:String.raw`
import React from 'react';import {createRoot} from 'react-dom/client';import {ThemeProvider,CssBaseline,Box,Table,TableHead,TableBody,TableRow,TableCell,Button,IconButton,Checkbox} from '@mui/material';import {createAppTheme} from './src/theme';
import ExpenseEntryTable from './src/components/ExpenseEntryTable';import ExpenseSourceLine from './src/components/ExpenseSourceLine';import ExpenseRequestLine from './src/components/ExpenseRequestLine';import GeneralInvoiceLineTable from './src/components/GeneralInvoiceLineTable';import NumericTextField from './src/components/NumericTextField';import ReadOnlyField from './src/components/ReadOnlyField';import {EXPENSE_REQUEST_TEXT} from './src/constants/expenseRequest';import {newExpenseLine} from './src/utils/expenseRequest.mjs';
import LedgerEntryGrid from './src/components/LedgerEntryGrid';import {ledgerApprovalSource} from './src/utils/approvalFinancialSource.mjs';
const q=new URLSearchParams(location.search),lang=q.get('lang'),labels=EXPENSE_REQUEST_TEXT[lang],noop=()=>{};
const saved={id:'saved',description:'Saved line',currency:'VND',quantity:'1260',unitPrice:'4079',vatRate:'8',subtotal:'5139540',vatAmount:'411163',amount:'5550703',details:{quantityUnit:'EA'}};
const line={...newExpenseLine(),...saved,key:'edit',itemId:'saved'};
const account={id:1,currencyCode:'VND',bankName:'Bank'},ledger=ledgerApprovalSource({entry:{id:'bank',transactionDate:'2026-11-26',accountId:1,account,counterpartyOrgId:9,counterpartyName:'Party',direction:'OUT',amount:'1000',accountingCode:{id:1,code:'CODE'},expenseItems:[],bankFeeLinks:[{fee:{id:'fee',transactionDate:'2026-11-26',accountId:1,account,direction:'OUT',amount:'50',accountingCode:{id:2,code:'BNFE'}}}]}});
function Demo(){return <ThemeProvider theme={createAppTheme(q.get('theme'))}><CssBaseline/><Box sx={{p:2,display:'grid',gap:2,minWidth:0}}>
<Box data-fixture="source" sx={{overflowX:'auto'}}><ExpenseEntryTable labels={labels} languageCode={lang}><TableBody><ExpenseSourceLine line={saved} index={0} labels={labels} languageCode={lang}/><ExpenseSourceLine line={{...saved,id:'long',description:'Saved line\nLong second line\nThird line'}} index={1} labels={labels} languageCode={lang} review/></TableBody></ExpenseEntryTable></Box>
<Box data-fixture="edit" sx={{overflowX:'auto'}}><ExpenseEntryTable labels={labels} languageCode={lang}><TableBody><ExpenseRequestLine line={line} index={0} labels={labels} languageCode={lang} codes={[]} orders={[]} units={[]} settings={{defaultVatRate:'8'}} orgId={1} onChange={noop} onRemove={noop} onStatus={noop}/></TableBody></ExpenseEntryTable></Box>
<Box data-fixture="invoice"><GeneralInvoiceLineTable lines={[{key:'invoice',description:'Saved invoice',currencyCode:'VND',quantity:'1260',unit:'EA',unitPrice:'4079',vatRate:'8',vatAmount:'411163',amount:'5550703'}]} currencyCode="VND" languageCode={lang} renderers={{description:row=><ReadOnlyField hideLabel label="Description" value={row.description}/>,quantity:row=><NumericTextField value={row.quantity} onChange={noop}/>,price:row=><NumericTextField value={row.unitPrice} onChange={noop}/>}}/></Box>
<Box data-fixture="ledger"><LedgerEntryGrid rows={ledger.rows} codes={ledger.codes} accounts={ledger.accounts} parties={ledger.parties} languageCode={lang} orgId={1} locked headerFields documentRemark documentEvidence edit={noop} resetEvidence={noop} selectDocument={noop} addChild={noop} mutate={noop} onAddRow={noop} onAddFee={noop}/></Box>
{["medium","small"].map(size=><Table key={size} size={size} data-density={size}><TableBody>{[null,<Checkbox/>,<IconButton>+</IconButton>,<Button>Open</Button>,<span><Button disabled>Save</Button></span>,<Box data-row-actions sx={{display:"flex"}}><Button>View</Button></Box>].map((action,i)=><TableRow key={i}><TableCell>Text</TableCell><TableCell>{action}</TableCell></TableRow>)}</TableBody></Table>)}
<Box data-fixture="ordinary"><Table data-table-kind="entry"><TableHead><TableRow><TableCell align="right">Quantity</TableCell><TableCell align="right">Amount</TableCell><TableCell align="center">Actions</TableCell></TableRow></TableHead><TableBody><TableRow><TableCell align="right"><NumericTextField value="1260" onChange={noop}/></TableCell><TableCell align="right">5,139,540</TableCell><TableCell align="center"><Button>Action</Button></TableCell></TableRow></TableBody></Table></Box>
<Box data-fixture="native"><table className="data-table" data-table-kind="entry"><thead><tr><th align="right">Quantity</th><th align="right">Amount</th><th align="center">Actions</th></tr></thead><tbody><tr><td align="right"><NumericTextField value="1260" onChange={noop}/></td><td align="right">5,139,540</td><td align="center"><Button>Action</Button></td></tr></tbody></table></Box>
</Box></ThemeProvider>;}createRoot(document.getElementById('root')).render(<Demo/>);`},bundle:true,write:false,format:'esm',define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'},plugins:[{name:'app-context',setup(builder){
 builder.onResolve({filter:/\/AppContext(?:\.jsx)?$/},()=>({path:'app',namespace:'fixture'}));
 builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({loader:'js',contents:'const noop=()=>{};const actions={showNotification:noop,markTabChanged:noop,clearTabChanged:noop,setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop};export const useAppActions=()=>actions;export const useOptionalAppActions=()=>actions;'}));
}}],logLevel:'silent'});
const css=readFileSync('frontend/src/styles/table.css','utf8');
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/bundle.js'?'text/javascript':'text/html; charset=utf-8');res.end(req.url==='/bundle.js'?bundle.outputFiles[0].contents:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><div id="root"></div><script type="module" src="/bundle.js"></script>');});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
try{
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000},hasTouch:width===390}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/?'+new URLSearchParams({lang,theme}));await page.locator('[data-fixture="source"] input').first().waitFor();
  for(const fixture of ['source','edit','invoice','ordinary','native']){
   const rows=page.locator('[data-fixture="'+fixture+'"] tbody > tr');
   for(const row of await rows.all()){
    const result=await row.evaluate(node=>{
     const cells=[...node.cells],input=node.querySelector('[data-numeric-input] input,input[aria-label]'),r=input.getBoundingClientRect(),center=r.top+r.height/2;
     const measure=cell=>{const range=document.createRange();range.selectNodeContents(cell);const b=range.getBoundingClientRect();return {text:cell.textContent,delta:b.top+b.height/2-center,align:getComputedStyle(cell).textAlign,vertical:getComputedStyle(cell).verticalAlign};};
     return {center,cells:cells.filter(cell=>!cell.querySelector('*')&&cell.textContent.trim()).map(measure),inputs:[...node.querySelectorAll('[data-numeric-input] input,input[aria-label]')].filter(input=>!input.closest('.MuiInputBase-multiline')).map(input=>{const b=input.getBoundingClientRect();return {label:input.getAttribute('aria-label'),delta:b.top+b.height/2-center};})};
    });
    for(const cell of result.cells){assert.equal(cell.vertical,'middle',JSON.stringify({fixture,cell}));assert.ok(Math.abs(cell.delta)<=2,JSON.stringify({lang,theme,width,fixture,cell}));}
    for(const input of result.inputs)assert.ok(Math.abs(input.delta)<=1,JSON.stringify({lang,theme,width,fixture,input}));
   }
  }
  for(const table of await page.locator("[data-density]").all()){
   const rows=await table.locator("tr").evaluateAll(nodes=>nodes.map(row=>({height:row.getBoundingClientRect().height,font:getComputedStyle(row.cells[0]).fontSize,padding:getComputedStyle(row.cells[1]).paddingBlock})));
   assert.equal(rows[0].font,"12px");
   const small=await table.getAttribute("data-density")==="small";
   const expected=width===390?52:theme==="standard"?40:36;
   assert.ok(Math.abs(rows[0].height-(expected-(small?4:0)))<=1,JSON.stringify({width,theme,rows}));
   for(const row of rows.slice(1))assert.deepEqual(row,rows[0],JSON.stringify({width,theme,rows}));
  }
  const native=page.locator('[data-fixture="native"]');assert.equal(await native.locator('th').nth(1).evaluate(node=>getComputedStyle(node).textAlign),'right');assert.equal(await native.locator('td').nth(1).evaluate(node=>getComputedStyle(node).textAlign),'right');assert.equal(await native.locator('th').last().evaluate(node=>getComputedStyle(node).textAlign),'center');
  const ledgerGeometry=await page.locator('[data-fixture="ledger"] [data-ledger-entry-row]').first().evaluate(row=>{
   const center=node=>{const rect=node.getBoundingClientRect();return rect.top+rect.height/2;};
   const codes=[...row.cells[3].querySelectorAll('input:not([type="hidden"])')],amounts=[...row.cells[5].querySelectorAll('input')],actions=[...row.lastElementChild.querySelectorAll('button')];
   return {main:[center(codes[0]),center(amounts[1]),center(actions[0])],fee:[center(row.querySelector('[data-ledger-inline-fee] input')),center(amounts[1]),center(actions.at(-1))]};
  });
  for(const [part,centers] of Object.entries(ledgerGeometry))assert.ok(Math.max(...centers)-Math.min(...centers)<=1,JSON.stringify({lang,theme,width,part,centers}));
  for(const fixture of ['source','edit'])for(const index of [4,6,7,8,9,10])assert.equal(await page.locator('[data-fixture="'+fixture+'"] thead th').nth(index).evaluate(node=>getComputedStyle(node).textAlign),'right');
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS table cell geometry: saved/editable expenses, long descriptions, invoice controls/text, inline ledger fee, ordinary/native tables, numeric headers, ko/en/vi, both themes, desktop/touch.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
