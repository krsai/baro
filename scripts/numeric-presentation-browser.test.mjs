import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
const require=createRequire(import.meta.url),{build}=require('../frontend/node_modules/esbuild');
const bundle=await build({stdin:{resolveDir:path.resolve('frontend'),loader:'jsx',contents:`
import React from 'react';import {createRoot} from 'react-dom/client';import {ThemeProvider,CssBaseline,Stack} from '@mui/material';import {createAppTheme} from './src/theme';
import NumericTextField from './src/components/NumericTextField';import ReadOnlyField from './src/components/ReadOnlyField';import DialogRecordList from './src/components/DialogRecordList';import {formatCurrency} from './src/utils/currencyFormat';
const q=new URLSearchParams(location.search);window.changes=[];window.blurs=[];window.keys=[];
function Demo(){const [value,setValue]=React.useState('1234567.8900'),[count,setCount]=React.useState('1234'),[text,setText]=React.useState('001234');return <ThemeProvider theme={createAppTheme(q.get('theme'))}><CssBaseline/><Stack spacing={1} sx={{p:2}}>
<NumericTextField label="Amount" name="amount" value={value} onChange={event=>{window.changes.push([event.target.name,event.target.value]);setValue(event.target.value);}} onBlur={event=>window.blurs.push(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();event.stopPropagation();window.keys.push(event.target.value);}}}/>
<NumericTextField label="Count" value={count} inputProps={{inputMode:'numeric'}} onChange={event=>setCount(event.target.value)}/>
<NumericTextField label="Code" numeric={false} value={text} onChange={event=>setText(event.target.value)}/>
<ReadOnlyField label="Saved quantity" numeric value="12345678901234567890.00100"/><ReadOnlyField label="Zero" numeric value={0}/>
<output>{formatCurrency('1234567.89',{currencyCode:'USD',languageCode:q.get('lang')})}</output>
<DialogRecordList rows={[{id:1,quantity:'12345.6789',number:'001234'}]} columns={[{key:'number',label:'Document number',value:r=>r.number},{key:'quantity',label:'Quantity',value:r=>r.quantity}]} onSelect={()=>{}} languageCode={q.get('lang')}/>
</Stack></ThemeProvider>;}createRoot(document.getElementById('root')).render(<Demo/>);`},bundle:true,write:false,format:'iife',define:{'process.env.NODE_ENV':'"production"'},logLevel:'silent'});
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url.startsWith('/bundle')?'text/javascript':'text/html');res.end(req.url.startsWith('/bundle')?bundle.outputFiles[0].contents:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script src="/bundle.js"></script>');});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
try{
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/?'+new URLSearchParams({lang,theme}));const field=page.getByRole('textbox',{name:'Amount',exact:true});await field.waitFor();const fill=async(raw,formatted)=>{await field.fill(raw);await page.waitForFunction(value=>document.querySelector('input[name="amount"]').value===value,formatted).catch(async error=>{console.error({lang,theme,width,raw,formatted,value:await field.inputValue(),changes:await page.evaluate(()=>window.changes)});throw error;});};
  assert.equal(await field.inputValue(),'1,234,567.8900');assert.equal(await field.evaluate(node=>getComputedStyle(node).textAlign),'right');assert.deepEqual(await page.evaluate(()=>window.changes),[]);
  await fill('12345.6700','12,345.6700');assert.equal(await field.inputValue(),'12,345.6700');assert.deepEqual((await page.evaluate(()=>window.changes)).at(-1),['amount','12345.6700']);
  await field.press('Tab');assert.equal((await page.evaluate(()=>window.blurs)).at(-1),'12345.6700');
  await field.press('Enter');assert.deepEqual(await page.evaluate(()=>window.keys),['12345.6700']);
  await fill('1234.','1,234.');assert.equal(await field.inputValue(),'1,234.');await fill('-1234.5000','-1,234.5000');assert.equal(await field.inputValue(),'-1,234.5000');
  await fill('','');assert.equal(await field.inputValue(),'');await fill('1234567','1,234,567');await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await field.evaluate(node=>node.setSelectionRange(2,2));await field.press('9');assert.equal(await field.inputValue(),'19,234,567');await page.waitForFunction(()=>document.querySelector('input[name="amount"]').selectionStart===2);
  const count=page.getByRole('textbox',{name:'Count',exact:true});assert.equal(await count.inputValue(),'1,234');await count.fill('1234.5');assert.equal(await count.inputValue(),'1,234');
  assert.equal(await page.getByRole('textbox',{name:'Code',exact:true}).inputValue(),'001234');assert.equal(await page.getByRole('textbox',{name:'Saved quantity',exact:true}).inputValue(),'12,345,678,901,234,567,890.00100');assert.equal(await page.getByRole('textbox',{name:'Zero',exact:true}).inputValue(),'0');
  const cell=page.locator('tbody td').last();assert.equal(await cell.innerText(),'12,345.6789');assert.equal(await cell.evaluate(node=>getComputedStyle(node).textAlign),'right');assert.equal(await page.locator('tbody td').first().innerText(),'001234');assert.equal(await page.locator('output').innerText(),'$1,234,567.89');assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS numeric inputs and saved/lookup displays: grouping, right alignment, exact precision, raw handlers, caret, blanks, identifiers; ko/en/vi, both themes, desktop/mobile.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
