import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {evidenceAttachmentText} from '../frontend/src/utils/evidenceAttachments.mjs';
const fixture='frontend/approval-evidence-preview-test.html',port=43627;
writeFileSync(fixture,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import{createAppTheme}from'/src/theme';import Evidence from '/src/components/DocumentEvidenceFiles';
const q=new URLSearchParams(location.search);createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme:createAppTheme(q.get('theme'))},React.createElement(CssBaseline),React.createElement(Evidence,{orgId:7,languageCode:q.get('lang'),value:[{path:'/nas-evidence/00000000-0000-4000-8000-000000000001/proof.pdf'}],renderHeader:actions=>actions})));</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${fixture.split('/')[1]}`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},hasTouch:width===390});let downloads=0;page.on('download',()=>downloads++);
  await page.route('**/evidence-attachments/*/content?**',r=>{assert.equal(new URL(r.request().url()).searchParams.get('orgId'),'7');return r.fulfill({json:{fileName:'proof.pdf',contentType:'application/pdf',contentBase64:Buffer.from('%PDF-1.7\nPreview').toString('base64')}});});
  await page.goto(`http://127.0.0.1:${port}/${fixture.split('/')[1]}?lang=${lang}&theme=${theme}`);
  await page.getByRole('button').click();
  const button=page.getByRole('button',{name:`${evidenceAttachmentText[lang].openFile}: proof.pdf`,exact:true});
  await button.waitFor();
  if(width!==390)await button.focus();
  const [popup]=await Promise.all([page.waitForEvent('popup'),width===390?button.tap():button.press('Enter')]);await popup.waitForURL('blob:**');assert.equal(downloads,0);await popup.close();await page.close();
 }
 console.log('PASS approval evidence: new-tab preview without download, three languages, two themes, keyboard and touch');
}finally{await browser?.close();server.kill();unlinkSync(fixture);}
