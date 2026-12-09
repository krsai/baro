import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const fixture='frontend/approval-financial-preview-test.html',port=43628;
writeFileSync(fixture,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import{createAppTheme}from'/src/theme';import Preview from '/src/components/ApprovalDocumentPreview';
const root=createRoot(document.getElementById('root'));window.renderPreview=(menu,languageCode,theme)=>{const lines=[{id:1,description:'First saved item',currency:'USD',currencyCode:'USD',quantity:'1',unitPrice:'0.1',amount:'0.1',entryKind:'BANK',direction:'OUT',purpose:'First saved item'},{id:2,description:'Second saved item',currency:'USD',currencyCode:'USD',quantity:'1',unitPrice:'0.2',amount:'0.2',entryKind:'BANK',direction:'OUT',purpose:'Second saved item'}];const source=menu==='EXPENSE'?{document:{currencyTotals:[{currency:'USD',amount:'0.3'}]},costs:lines}:menu==='INVOICE'?{invoice:{snapshot:{currencyCode:'USD',total:'0.3',lines}}}:{account:{currencyCode:'USD'},rows:[...lines,{id:3,entryKind:'BANK',direction:'IN',amount:'5',account:{currencyCode:'VND'}},{id:4,entryKind:'FEE',amount:'999'}]};root.render(React.createElement(ThemeProvider,{theme:createAppTheme(theme)},React.createElement(CssBaseline),React.createElement(Preview,{detail:{menu,operation:'CREATE'},source,languageCode},React.createElement('div',{'data-original':true},menu+' saved original'))));};</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${fixture.split('/')[1]}`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const language of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},hasTouch:width===390});
  await page.goto(`http://127.0.0.1:${port}/${fixture.split('/')[1]}`);
  for(const menu of ['EXPENSE','INVOICE','BANK_LEDGER']){
   await page.evaluate(({menu,language,theme})=>window.renderPreview(menu,language,theme),{menu,language,theme});
   const table=page.locator('[data-approval-items]');await table.waitFor();assert.equal(await table.locator('tbody tr').count(),menu==='BANK_LEDGER'?3:2);
   assert.match(await table.locator('tfoot').textContent(),/\$0\.30/);assert.doesNotMatch(await table.textContent(),/999|0\.300000/);
   if(menu==='BANK_LEDGER')assert.match(await table.locator('tfoot').textContent(),/5/);
   const row=table.locator('tbody tr').first(),cells=row.locator('td');assert.equal(await cells.count(),3);assert.equal((await cells.nth(0).boundingBox()).y,(await cells.nth(2).boundingBox()).y);
   const details=page.locator('[data-approval-full-source]');if(await details.getAttribute('open')!==null)await details.locator('summary').click();assert.equal(await page.locator('[data-original]').isVisible(),false);
   if(width===390)await details.locator('summary').tap();else{await details.locator('summary').focus();await page.keyboard.press('Enter');}
   assert.equal(await page.locator('[data-original]').textContent(),menu+' saved original');assert.equal(await page.locator('[data-original]').isVisible(),true);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  }
  await page.close();
 }
 console.log('PASS all financial approval previews: shared horizontal rows, exact currency/direction totals and original details; three languages, two themes, desktop/touch');
}finally{await browser?.close();server.kill();unlinkSync(fixture);}
