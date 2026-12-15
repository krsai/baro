import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
const file=path.resolve('frontend/invoice-party-layout-test.html');assert.ok(!existsSync(file));
writeFileSync(file,`<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">
import React from'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import{appThemes}from'/src/theme';import Header from'/src/components/InvoiceFormHeader.jsx';import Sheet from'/src/components/InvoiceSheet.jsx';
const p=new URLSearchParams(location.search);function App(){const[f,set]=React.useState({number:'INV-1',date:'2026-11-29',seller:{name:'Saved Supplier',address:'Supplier Address'},buyer:{name:'Saved Buyer',address:'Buyer Address'}});window.currentFields=f;return React.createElement(Sheet,{readOnly:p.get('mode')==='read'},React.createElement(Header,{fields:f,languageCode:p.get('lang'),compactParties:p.get('mode')==='compact',readOnly:p.get('mode')==='read',onChange:(key,value)=>set(x=>({...x,[key]:value}))}));}createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme:appThemes[p.get('theme')]},React.createElement(CssBaseline),React.createElement(App)));
</script></body></html>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','43523','--strictPort'],{cwd:path.resolve('frontend'),stdio:'inherit'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch('http://127.0.0.1:43523/'+path.basename(file))).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const mode of ['read','edit','compact']){
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:43523/'+path.basename(file)+'?lang='+lang+'&theme='+theme+'&mode='+mode);
  if(mode==='compact'){
   const toggle=page.locator('[data-invoice-party-toggle]'),summary=page.locator('[data-invoice-party-summary]');await summary.waitFor();assert.equal(await toggle.getAttribute('aria-expanded'),'false');assert.equal(await page.locator('[data-invoice-party-fields] input').count(),0);assert.ok((await summary.boundingBox()).height<70);
   assert.match(await summary.innerText(),/Saved Supplier/);assert.match(await summary.innerText(),/Saved Buyer/);
   const before=await page.evaluate(()=>JSON.stringify(window.currentFields));await toggle.press('Enter');await page.locator('[data-invoice-party-fields] input').first().waitFor();assert.equal(await page.evaluate(()=>JSON.stringify(window.currentFields)),before,'disclosure does not edit document data');
  }
  const supplier=page.locator('[data-invoice-form-header] input[name=companyName]').nth(0),buyer=page.locator('[data-invoice-form-header] input[name=companyName]').nth(1);await supplier.waitFor();
  const a=await supplier.boundingBox(),b=await buyer.boundingBox();assert.ok(a.x<b.x);assert.ok(Math.abs(a.y-b.y)<1);
  const inset=await supplier.evaluate(node=>{const style=getComputedStyle(node),value=getComputedStyle(node.closest('.invoice-cell-value'));return {left:parseFloat(style.paddingLeft),right:parseFloat(style.paddingRight),bottom:value.borderBottomWidth};});
  if(mode!=='read'){assert.ok(inset.left>=10&&inset.right>=10,JSON.stringify({lang,theme,inset}));assert.equal(inset.bottom,'0px');}
  else assert.equal(inset.left,0);
  await page.setViewportSize({width:390,height:844});const c=await supplier.boundingBox(),d=await buyer.boundingBox();assert.ok(c.y<d.y);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  if(mode!=='read'){await supplier.fill('Changed Supplier');await buyer.fill('Changed Buyer');assert.deepEqual(await page.evaluate(()=>[window.currentFields.seller.name,window.currentFields.buyer.name]),['Changed Supplier','Changed Buyer']);}
  else assert.ok(await page.locator('input,textarea').evaluateAll(nodes=>nodes.every(n=>n.readOnly)));
  if(mode==='compact'){
   const toggle=page.locator('[data-invoice-party-toggle]');await toggle.click();await supplier.waitFor({state:'hidden'});assert.equal(await toggle.getAttribute('aria-expanded'),'false');await toggle.click();await supplier.waitFor();assert.equal(await supplier.inputValue(),'Changed Supplier');assert.equal(await buyer.inputValue(),'Changed Buyer');
  }
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Supplier left/above Bill To: editing/readonly, ko/en/vi, both themes, desktop/mobile and party edit binding passed.');
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
