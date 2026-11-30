import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const fixture='frontend/stored-text-consumption-test.html',jsx='frontend/stored-text-consumption-test.jsx',port=43536;
assert.ok(!existsSync(fixture)&&!existsSync(jsx));
writeFileSync(fixture,'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/stored-text-consumption-test.jsx"></script>');
writeFileSync(jsx,`
import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,Stack,TextField,Button}from'@mui/material';import theme from'/src/theme';
import RecordDetails from'/src/components/RecordDetails';import DialogRecordList from'/src/components/DialogRecordList';import LookupSearchDialog from'/src/components/LookupSearchDialog';import InvoicePaymentAccount from'/src/components/InvoicePaymentAccount';import{setTextAcronyms}from'/src/utils/humanTextCase.mjs';
const source=Object.freeze({id:7,name:'At Mai iOS',address:'12 RAW Street',contactName:'EXACT Contact'});window.source=source;
function App(){const[open,setOpen]=React.useState(false),[selected,setSelected]=React.useState(null),[description,setDescription]=React.useState('Stored bom saas');window.selected=selected;window.description=description;
const columns=[{key:'employeeName',label:'Employee name',textCase:'title',value:row=>row.name},{key:'address',label:'Address',value:row=>row.address}];
return <ThemeProvider theme={theme}><Stack spacing={2}><section data-testid="details"><RecordDetails fields={[{key:'employeeName',label:'Employee name',value:source.name,textCase:'title'},{key:'address',label:'Address',value:source.address}]}/></section><section data-testid="list"><DialogRecordList rows={[source]} columns={columns} getKey={row=>row.id} selectedKey={7} onSelect={()=>{}} languageCode="en"/></section><section data-testid="invoice-accounts"><InvoicePaymentAccount readOnly languageCode="en" fields={{bankAccounts:[{id:"bank",snapshot:{bankName:"Mb iOS Bank",accountNumber:"001",accountHolder:"Saved Holder",currencyCode:"USD"}}]}}/></section><TextField name="description" label="Description" value={description} onChange={e=>setDescription(e.target.value)}/><Button onClick={()=>setOpen(true)}>Lookup</Button><Button onClick={()=>setTextAcronyms([{acronym:'MAI',expansion:'',meaning:''},{acronym:'BOM',expansion:'',meaning:''},{acronym:'SaaS',expansion:'',meaning:''}])}>Change Dictionary</Button><LookupSearchDialog open={open} onClose={()=>setOpen(false)} title="Choose" languageCode="en" options={[source]} columns={columns} getOptionKey={row=>row.id} onSelect={row=>{setSelected(row);setOpen(false);}}/></Stack></ThemeProvider>}
createRoot(document.getElementById('root')).render(<App/>);`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/stored-text-consumption-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${port}/stored-text-consumption-test.html`);
  for(const area of ['details','list'])assert.ok((await page.getByTestId(area).textContent()).includes('At Mai iOS'));
  assert.ok((await page.getByTestId('invoice-accounts').textContent()).includes('Mb iOS Bank'));
  const description=page.getByRole('textbox',{name:'Description',exact:true});assert.equal(await description.inputValue(),'Stored bom saas');
  await page.getByRole('button',{name:'Change Dictionary',exact:true}).click();
  assert.equal(await description.inputValue(),'Stored bom saas');
  for(const area of ['details','list'])assert.ok((await page.getByTestId(area).textContent()).includes('At Mai iOS'));
  assert.ok((await page.getByTestId('invoice-accounts').textContent()).includes('Mb iOS Bank'));
  await page.getByRole('button',{name:'Lookup',exact:true}).click();
  const dialog=page.getByRole('dialog');await dialog.getByRole('cell',{name:'At Mai iOS',exact:true}).dblclick();await dialog.waitFor({state:'hidden'});
  assert.deepEqual(await page.evaluate(()=>window.selected),{id:7,name:'At Mai iOS',address:'12 RAW Street',contactName:'EXACT Contact'});
  await description.fill('new bom saas');await description.press('Tab');assert.equal(await description.inputValue(),'New BOM SaaS');
  assert.deepEqual(errors,[]);await page.close();console.log('PASS stored list/detail/lookup/input values survive dictionary changes; new edits normalize',width);
 }
}finally{await browser?.close();server.kill();for(const file of [fixture,jsx])if(existsSync(file))unlinkSync(file);}
