import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {documentEvidenceText} from '../frontend/src/utils/documentEvidence.mjs';
import {evidenceAttachmentText} from '../frontend/src/utils/evidenceAttachments.mjs';
const require=createRequire(import.meta.url),{build}=require('../frontend/node_modules/esbuild');

// Serve an in-memory bundle of the real shared component and themes. The API
// boundary is mocked; this check creates neither demo files nor NAS requests.
const bundle=await build({stdin:{resolveDir:path.resolve('frontend'),loader:'jsx',contents:`
import React from 'react';import {createRoot} from 'react-dom/client';
import {ThemeProvider,CssBaseline} from '@mui/material';import {createAppTheme} from './src/theme';
import Files from './src/components/DocumentEvidenceFiles';
const q=new URLSearchParams(location.search),previous=[{path:'/nas-evidence/550e8400-e29b-41d4-a716-446655440000/receipt.pdf',reference:'REF'},{path:'C:/Evidence/old.pdf',reference:'OLD'},{path:'D:/Other/second.pdf',reference:'SECOND'}];
function App(){const [files,setFiles]=React.useState(previous);window.currentFiles=files;return <ThemeProvider theme={createAppTheme(q.get('theme'))}><CssBaseline/><Files orgId={1} purpose="EXPENSE" languageCode={q.get('lang')} previous={previous} value={files} onChange={setFiles} deferUpload renderHeader={actions=><header style={{padding:16}}>{actions}</header>}/></ThemeProvider>;}
createRoot(document.getElementById('root')).render(<App/>);`},bundle:true,write:false,format:'esm',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'test-api',setup(builder){
 builder.onResolve({filter:/\/(apiClient|AppNotice)$/},args=>({path:args.path.endsWith('/apiClient')?'api':'notice',namespace:'test-api'}));
 builder.onLoad({filter:/.*/,namespace:'test-api'},args=>({loader:'js',contents:args.path==='api'?`export const buildQueryString=q=>'?'+new URLSearchParams(q);export async function requestJSON(url,options={}){window.requests.push({url,method:options.method||'GET'});return {configured:true,maxBytes:5242880};}`:`export default function Notice(){return null;}`}));
}}]});
const server=createServer((req,res)=>{if(req.url==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].text);return;}res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script>window.requests=[]</script><script type="module" src="/bundle.js"></script>');});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
const boxes=rows=>rows.map(row=>{const {x,y,width,height}=row.getBoundingClientRect();return {x,y,width,height};});
try{
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000},hasTouch:width===390}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const a=evidenceAttachmentText[lang],d=documentEvidenceText[lang];
  await page.goto(`http://127.0.0.1:${server.address().port}/?lang=${lang}&theme=${theme}`,{waitUntil:'domcontentloaded'});
  const trigger=page.locator('[data-evidence-input-action]');await trigger.click();
  const panel=page.locator('[data-evidence-popover]'),rows=panel.locator('[data-evidence-file-row]'),first=rows.first();
  await first.getByText('receipt.pdf',{exact:true}).waitFor();
  await page.waitForFunction(()=>{const paper=document.querySelector('[data-evidence-popover]')?.closest('.MuiPopover-paper');return paper&&getComputedStyle(paper).transform==='none'&&getComputedStyle(paper).opacity==='1';});
  const before=await rows.evaluateAll(boxes),panelBefore=await panel.boundingBox(),actionBefore=await first.locator('[data-evidence-file-action]').boundingBox(),labelBefore=await trigger.innerText();
  const remove=first.getByRole('button',{name:d.remove,exact:true});if(width===390)await remove.tap();else await remove.click();
  await first.locator('[data-evidence-file-action][aria-label="'+a.restore+'"]').waitFor();
  assert.equal(await first.getByText('receipt.pdf',{exact:true}).evaluate(el=>getComputedStyle(el).textDecorationLine),'line-through');
  assert.equal(await first.getByText(a.saved,{exact:false}).count(),0);
  assert.deepEqual(await rows.evaluateAll(boxes),before,`${lang}/${theme}/${width}: same row positions and sizes`);
  assert.deepEqual(await panel.boundingBox(),panelBefore,'same popover geometry');
  assert.deepEqual(await first.locator('[data-evidence-file-action]').boundingBox(),actionBefore,'undo keeps the delete icon slot');
  assert.equal(await trigger.innerText(),labelBefore,'stable header label/count');
  assert.equal(await page.evaluate(()=>window.currentFiles.length),2);
  const undo=first.getByRole('button',{name:a.restore,exact:true});await undo.focus();await undo.press('Enter');
  assert.equal(await panel.locator('[data-evidence-removed]').count(),0);
  assert.equal(await page.evaluate(()=>window.currentFiles[0].path.endsWith('/receipt.pdf')),true);
  await first.getByRole('button',{name:d.remove,exact:true}).press('Space');
  assert.equal(await panel.locator('[data-evidence-removed]').count(),1);
  await first.getByRole('button',{name:a.restore,exact:true}).press('Space');
  assert.equal(await panel.locator('[data-evidence-removed]').count(),0);
  assert.deepEqual(await rows.evaluateAll(boxes),before);
  await first.getByRole('button',{name:a.details,exact:true}).click();await first.locator('.MuiCollapse-entered').waitFor();
  const expanded=await rows.evaluateAll(boxes);
  await first.getByRole('button',{name:d.remove,exact:true}).press('Enter');
  assert.deepEqual(await rows.evaluateAll(boxes),expanded,'expanded details keep their height and controls');
  assert.equal(await first.locator('[data-evidence-split] button').isDisabled(),true);
  await first.getByRole('button',{name:a.restore,exact:true}).press('Enter');
  assert.deepEqual(await rows.evaluateAll(boxes),expanded);
  assert.equal(await first.locator('[data-evidence-split] button').isDisabled(),false);
  assert.equal(await page.evaluate(()=>window.requests.some(request=>request.method!=='GET')),false,'delete and undo only edit the local draft');
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS stable evidence deletion/undo: ko/en/vi, standard/compact, desktop/mobile, mouse/keyboard/touch; no NAS mutations.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
