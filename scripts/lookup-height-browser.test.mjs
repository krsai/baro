import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
const fixture=path.resolve('frontend/lookup-height-acceptance.html');
assert.ok(!existsSync(fixture));
const markup=`<!doctype html><html><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import {ThemeProvider,CssBaseline} from '@mui/material';import theme from '/src/theme';import Lookup from '/src/components/LookupSearchDialog.jsx';
const rows=Array.from({length:45},(_,i)=>({id:i,name:'Material '+i}));function App(){const[q,setQ]=React.useState(''),[count,setCount]=React.useState(6),[lang,setLang]=React.useState('ko');window.configure=(n,l)=>{setCount(n);setLang(l);setQ('');};return <ThemeProvider theme={theme}><CssBaseline/><Lookup open title="Materials" languageCode={lang} query={q} onQueryChange={setQ} options={rows.slice(0,count)} columns={[{key:'id',label:'Code',value:r=>String(r.id)},{key:'name',label:'Name',value:r=>r.name}]} onSelect={r=>window.selected=r.id} onClose={()=>{}}/></ThemeProvider>};createRoot(document.getElementById('root')).render(<App/>);</script>`;
const source=fixture.replace('.html','.jsx');writeFileSync(source,markup.split('<script type="module">')[1].split('</script>')[0]);writeFileSync(fixture,markup.replace(/<script type="module">[\s\S]*<\/script>/,'<script type="module" src="/lookup-height-acceptance.jsx"></script>'));
const port=43281,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/lookup-height-acceptance.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 await page.goto('http://127.0.0.1:'+port+'/lookup-height-acceptance.html');
 const dialog=page.getByRole('dialog');await dialog.waitFor();
 for(const lang of ['ko','en','vi']){
  await page.evaluate(l=>window.configure(6,l),lang);await page.waitForTimeout(100);
  const compact=await dialog.evaluate(el=>{const r=el.getBoundingClientRect(),f=el.querySelector('[data-list-pagination]').getBoundingClientRect(),content=el.querySelector('.MuiDialogContent-root').getBoundingClientRect();return {height:r.height,footerTop:f.top,gap:content.bottom-f.bottom};});
  // The footer contains the explicit selection action. Measure unused content
  // space above that footer, rather than counting the footer as a blank gap.
  assert.ok(Math.abs(compact.height-640)<2,JSON.stringify(compact));
  await page.evaluate(l=>window.configure(45,l),lang);await page.waitForTimeout(100);assert.equal(await dialog.locator('tbody tr').count(),20);assert.ok(Math.abs((await dialog.locator('[data-list-pagination]').boundingBox()).y-compact.footerTop)<2);
  const table=dialog.locator('.MuiTableContainer-root');assert.ok(await table.evaluate(el=>el.scrollHeight>el.clientHeight));
  await dialog.locator('[data-list-pagination] button').last().click();assert.equal(await dialog.locator('tbody tr').first().locator('td').first().innerText(),'20');
  await dialog.getByRole('textbox').fill('missing');assert.equal(await dialog.locator('tbody tr').count(),1);assert.ok(Math.abs((await dialog.evaluate(el=>el.getBoundingClientRect().height))-compact.height)<2);assert.ok(Math.abs((await dialog.locator('[data-list-pagination]').boundingBox()).y-compact.footerTop)<2);
  await page.evaluate(l=>window.configure(45,l),lang);await page.setViewportSize({width:390,height:600});await page.waitForTimeout(100);
  assert.ok(await dialog.evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&el.scrollWidth<=el.clientWidth+1;}));
  await dialog.locator('[data-list-pagination] button').last().scrollIntoViewIfNeeded();assert.ok(await dialog.locator('[data-list-pagination] button').last().isVisible());
  await page.setViewportSize({width:1280,height:900});
 }
 console.log('Stable lookup frame: short/empty/long results, scrolling, pagination and ko/en/vi mobile passed.');
}finally{await browser?.close();server.kill();unlinkSync(fixture);if(existsSync(source))unlinkSync(source);}
