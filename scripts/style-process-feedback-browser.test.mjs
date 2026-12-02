import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const file='frontend/style-process-feedback.html',port=43519;
assert.ok(!existsSync(file));
writeFileSync(file,`<meta charset="utf-8"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider}from'@mui/material';import theme from'/src/theme';import Process from'/src/pages/App/style/styleDetail/StyleProcess.jsx';window.notices=[];function Demo(){const[rows,setRows]=React.useState([]);return <ThemeProvider theme={theme}><Process processes={rows} onProcessesChange={setRows} notify={(message,level)=>window.notices.push({message,level})}/></ThemeProvider>}createRoot(document.getElementById('root')).render(<Demo/>);
</script>` .replace('type="module"','type="module"'));
// Use a JSX entry so Vite applies its normal React transform.
const jsx='frontend/style-process-feedback.jsx';
assert.ok(!existsSync(jsx));
const {readFileSync}=await import('node:fs');const html=readFileSync(file,'utf8');
writeFileSync(jsx,html.split('<script type="module">')[1].split('</script>')[0]);
writeFileSync(file,'<meta charset="utf-8"><div id="root"></div><script type="module" src="/style-process-feedback.jsx"></script>');
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/style-process-feedback.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useLanguage=()=>({languageCode:"en"});'}));
 await page.route('**/src/utils/attributeApi*',r=>r.fulfill({contentType:'application/javascript',body:'export const fetchProcessMasterOptions=async()=>({});'}));
 await page.route('**/src/hooks/useUnsavedChanges*',r=>r.fulfill({contentType:'application/javascript',body:'export default()=>{};'}));
 await page.goto(`http://127.0.0.1:${port}/style-process-feedback.html`);
 await page.getByRole('button',{name:'Add Process',exact:true}).click();
 assert.equal(await page.getByRole('button',{name:'Add',exact:true}).isDisabled(),true);
 assert.deepEqual(await page.evaluate(()=>window.notices),[]);
 await page.getByLabel('Process Code',{exact:false}).fill('TT03');
 await page.getByLabel('Process Text',{exact:false}).fill('Pocket folding');
 await page.getByRole('button',{name:'Add',exact:true}).click();
 await page.waitForFunction(()=>window.notices.length===1);
 assert.match((await page.evaluate(()=>window.notices[0])).message,/Use Save at the top/);
 assert.equal(await page.getByLabel('Process Code',{exact:false}).count(),0);
 const cell=page.locator('tbody [data-table-actions]').first();await cell.waitFor();
 const gap=await cell.evaluate(el=>{const bounds=el.getBoundingClientRect(),style=getComputedStyle(el),buttons=[...el.querySelectorAll('button')];return bounds.right-parseFloat(style.paddingRight)-Math.max(...buttons.map(b=>b.getBoundingClientRect().right));});
 assert.ok(Math.abs(gap)<=1,`Action right gap: ${gap}`);
 await page.getByRole('button',{name:'Add Process',exact:true}).click();
 assert.equal(await page.getByLabel('Process Code',{exact:false}).inputValue(),'');
 assert.deepEqual(errors,[]);console.log('Process addition closes input, reports unsaved draft, preserves validation and aligns nested actions.');
}finally{await browser?.close();server.kill();for(const f of [file,jsx])unlinkSync(f);}
