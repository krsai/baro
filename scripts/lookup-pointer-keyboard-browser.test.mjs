import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const html='frontend/lookup-pointer-test.html',jsx='frontend/lookup-pointer-test.jsx',port=43489;
for(const path of [html,jsx])assert.ok(!existsSync(path));
writeFileSync(html,'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/lookup-pointer-test.jsx"></script>');
writeFileSync(jsx,`import React from'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import{createAppTheme}from'/src/theme';const theme=createAppTheme(new URLSearchParams(location.search).get('theme'));import Lookup from'/src/components/LookupSearchDialog';const rows=[{id:1,code:'DEXL',name:'DEX LOGIS'},{id:2,code:'THES',name:'THE SAN'},{id:3,code:'BARO',name:'BARO'},{id:4,code:'BLOCK',name:'Unavailable'}];function Demo(){const[q,setQ]=React.useState('');window.selected=[];return <ThemeProvider theme={theme}><CssBaseline/><Lookup open title='Forwarder' query={q} onQueryChange={setQ} options={rows} renderDetails={row=><div data-testid="preview">{row.code} details</div>} getOptionDisabled={row=>row.id===4} languageCode={new URLSearchParams(location.search).get('lang')} columns={[{key:'code',label:'Code',value:r=>r.code},{key:'name',label:'Name',value:r=>r.name}]} onConfirm={()=>{window.unexpectedConfirm=(window.unexpectedConfirm||0)+1;}} onSelect={row=>window.selected.push(row.id)} onClose={()=>{}}/></ThemeProvider>;}createRoot(document.getElementById('root')).render(<Demo/>);`);
const vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/lookup-pointer-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const appearance of ['standard','compact'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},hasTouch:width===390}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${port}/lookup-pointer-test.html?lang=${lang}&theme=${appearance}`);const rows=page.locator('tbody tr'),first=rows.nth(0);await first.waitFor();
  await rows.nth(1).hover();assert.equal(await page.getByTestId('preview').textContent(),'DEXL details','hover leaves preview unchanged');assert.deepEqual(await page.evaluate(()=>window.selected),[],'hover never commits');await rows.nth(1).click();assert.equal(await page.getByTestId('preview').textContent(),'THES details');await rows.nth(2).focus();await page.waitForFunction(()=>document.querySelector('[data-testid=preview]')?.textContent==='BARO details');await page.keyboard.press('ArrowUp');await page.waitForFunction(()=>document.querySelector('[data-testid=preview]')?.textContent==='THES details');assert.deepEqual(await page.evaluate(()=>window.selected),[],'keyboard preview does not commit');
  await first.locator('td').nth(1).click();assert.deepEqual(await page.evaluate(()=>window.selected),[]);await page.keyboard.press('Enter');assert.deepEqual(await page.evaluate(()=>window.selected),[1],'mouse-highlighted option confirms with Enter');
  await rows.nth(1).locator('td').first().click();await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');assert.equal((await page.evaluate(()=>window.selected)).at(-1),3);
  await first.locator('td').first().click();assert.equal(await page.locator('tbody button').count(),0);assert.equal(await page.locator('.MuiDialogActions-root button').count(),1);assert.equal(await page.getByRole('columnheader').count(),2);await page.getByRole('heading').hover();
  const colors=await first.evaluate(row=>{const background=getComputedStyle(row).backgroundColor;return [...row.cells].map(cell=>{const color=getComputedStyle(cell).backgroundColor;return color==='rgba(0, 0, 0, 0)'?background:color;});});assert.ok(colors.every(color=>color===colors[0]),'selected action cell keeps the selected row background without hover');
  const before=(await page.evaluate(()=>window.selected)).length;
  await rows.nth(1).dblclick();assert.equal((await page.evaluate(()=>window.selected)).length,before+1,'double click selects exactly once');
  await rows.nth(1).focus();await page.keyboard.press('Enter');assert.equal((await page.evaluate(()=>window.selected)).length,before+2,'row Enter selects once');
  await rows.nth(3).dblclick({force:true});await rows.nth(3).focus();await page.keyboard.press('Enter');assert.equal((await page.evaluate(()=>window.selected)).length,before+2,'disabled rows cannot select');
  if(width===390){await first.tap();assert.equal((await page.evaluate(()=>window.selected)).length,before+2,'first tap previews');await page.locator('.MuiDialogActions-root button').tap();assert.equal((await page.evaluate(()=>window.selected)).length,before+3,'visible Select button applies once on touch');}

  assert.equal(await page.evaluate(()=>window.unexpectedConfirm||0),0);assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS lookup pointer/keyboard: ko/en/vi desktop/mobile, row click then Enter, arrow handoff, stable selected action background, explicit preview, double-click/Enter and visible touch selection and disabled choices.');
}finally{await browser?.close();vite.kill();for(const path of [html,jsx])if(existsSync(path))unlinkSync(path);}
