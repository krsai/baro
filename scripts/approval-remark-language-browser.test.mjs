import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
const require=createRequire(import.meta.url),{build}=require('../frontend/node_modules/esbuild');
const bundle=await build({stdin:{resolveDir:path.resolve('frontend'),loader:'jsx',contents:String.raw`
import React from 'react';import {createRoot} from 'react-dom/client';import {ThemeProvider,CssBaseline} from '@mui/material';import {createAppTheme} from './src/theme';import Field from './src/components/ApprovalRemarkField';
const q=new URLSearchParams(location.search);window.orgId=1;window.status='READY';window.source='Phi CODE-1\nPhi CODE-2';window.translations={ko:'KO charge CODE-1\nKO charge CODE-2',en:'EN charge CODE-1\nEN charge CODE-2',vi:'VI charge CODE-1\nVI charge CODE-2'};window.reads=[];
function Demo(){const [state,setState]=React.useState({mode:'approval',languageCode:q.get('lang'),source:window.source,revision:0,reset:0});window.configure=patch=>setState(old=>({...old,...patch,revision:old.revision+1}));const approval=state.mode==='approval'?{kind:'CHANGE_APPROVAL',id:'draft',sourceVersion:{remark:state.source,revision:state.revision}}:undefined;return <ThemeProvider theme={createAppTheme(q.get('theme'))}><CssBaseline/><Field key={state.mode+':'+state.reset} multiline label="Remark" value={state.source} languageCode={state.languageCode} approval={approval} remarkTranslation={state.mode==='saved'?{kind:'BANK_ENTRY',id:'bank'}:undefined}/></ThemeProvider>;}createRoot(document.getElementById('root')).render(<Demo/>);`},bundle:true,write:false,format:'esm',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture',setup(builder){
 builder.onResolve({filter:/\/(AuthContext|apiClient)(?:\.jsx|\.js)?$/},args=>({path:path.basename(args.path).replace(/\.(jsx|js)$/,''),namespace:'fixture'}));
 builder.onLoad({filter:/.*/,namespace:'fixture'},args=>({loader:'js',contents:args.path==='AuthContext'?'export const useAuth=()=>({activeOrgId:window.orgId});':`export const buildQueryString=value=>'?'+new URLSearchParams(value);export async function requestJSON(url,options={}){if(options.method&&options.method!=='GET')throw Error('A remark view must never write');window.reads.push(url);return {rows:[{sourceText:window.source,status:window.status,translations:window.translations}]};}`}));
}}],logLevel:'silent'});
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/bundle.js'?'text/javascript':'text/html; charset=utf-8');res.end(req.url==='/bundle.js'?bundle.outputFiles[0].contents:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/bundle.js"></script>');});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
try{
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/?'+new URLSearchParams({lang,theme}));
  const field=page.getByRole('textbox',{name:'Remark',exact:true}),original=await page.evaluate(()=>window.source);
  for(const mode of ['approval','saved']){
   await page.evaluate(mode=>{window.status='READY';window.configure({mode});},mode);
   for(const languageCode of ['ko','en','vi']){
    await page.evaluate(languageCode=>window.configure({languageCode}),languageCode);
    const expected=await page.evaluate(languageCode=>window.translations[languageCode],languageCode);await page.waitForFunction(value=>document.querySelector('textarea')?.value===value,expected);
    assert.equal(await field.count(),1);assert.equal(await field.evaluate(node=>node.readOnly),true);assert.equal(await field.inputValue(),expected);assert.equal(await page.locator('[data-approval-remark] p').count(),0,'do not append the original or other languages');
    assert.equal((await field.inputValue()).split('\n').length,2,'retain the two distinct saved remark lines');
   }
   for(const status of ['PENDING','FAILED']){
    await page.evaluate(status=>{window.status=status;window.configure({reset:status});},status);await page.waitForFunction(value=>document.querySelector('textarea')?.value===value,original);assert.equal(await field.count(),1);assert.equal(await page.locator('[data-approval-remark] textarea:not([aria-hidden="true"])').count(),1);
   }
  }
  await page.evaluate(()=>{window.status='READY';window.configure({source:'Changed draft'});});await page.waitForFunction(()=>document.querySelector('textarea')?.value==='Changed draft');assert.equal(await field.count(),1);assert.equal(await page.evaluate(()=>window.source),original);assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS single selected-language remark: approval/saved sources, live language switches, two original lines retained, pending/failure and unsaved-source isolation; ko/en/vi, both themes, desktop/mobile.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
