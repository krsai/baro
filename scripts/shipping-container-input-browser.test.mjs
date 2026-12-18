import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
const require=createRequire(import.meta.url),{build}=require('../frontend/node_modules/esbuild');
const bundle=await build({stdin:{resolveDir:path.resolve('frontend'),loader:'jsx',contents:`
import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline,Button}from'@mui/material';import{createAppTheme}from'./src/theme';import Cargo from'./src/components/ShippingCargoRows';import{shippingEditorText}from'./src/constants/shippingEditor';
const q=new URLSearchParams(location.search);function App(){const[rows,setRows]=React.useState([{size:'',type:'',count:'2'}]),[disabled,setDisabled]=React.useState(false);window.rows=rows;window.replaceRows=setRows;return <div style={{padding:16}}><Cargo rows={rows} onChange={setRows} containers disabled={disabled} t={{...shippingEditorText[q.get('lang')],reorder:'Reorder'}}/><Button onClick={()=>setDisabled(v=>!v)}>Lock inputs</Button></div>;}createRoot(document.getElementById('root')).render(<ThemeProvider theme={createAppTheme(q.get('theme'))}><CssBaseline/><App/></ThemeProvider>);`},bundle:true,write:false,format:'esm',define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'},plugins:[{name:'context',setup(builder){builder.onResolve({filter:/\/(LanguageContext|AppContext)(\.jsx|\.js)?$/},args=>({path:path.basename(args.path).replace(/\.(jsx|js)$/,''),namespace:'context'}));builder.onLoad({filter:/.*/,namespace:'context'},args=>({loader:'jsx',contents:args.path==='LanguageContext'?`export const useLanguage=()=>({languageCode:new URLSearchParams(location.search).get('lang')});`:`const noop=()=>{};export const useAppActions=()=>({showNotification:noop,setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop});`}));}}]});
const server=createServer((req,res)=>{if(req.url==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].text);}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/bundle.js"></script>');}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
try{
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},hasTouch:width===390}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/?lang=${lang}&theme=${theme}`);
  const row=page.locator('[data-container-row]').first(),size=row.getByRole('combobox').nth(0),type=row.getByRole('combobox').nth(1);
  assert.equal(await type.isDisabled(),true);
  await size.focus();await size.press('Tab');assert.deepEqual(await page.evaluate(()=>window.rows),[{size:'',type:'',count:'2'}],'focus alone must not select a container length');
  await size.fill('40');await size.press('Enter');await type.fill('HQ');await type.press('Enter');
  assert.deepEqual(await page.evaluate(()=>window.rows),[{size:'40',type:'HQ',count:'2'}]);
  await size.fill('20');await size.press('Enter');assert.equal(await page.evaluate(()=>window.rows[0].type),'');
  if(width===390)await type.tap();else await type.click();const dc=page.getByRole('option',{name:'DC',exact:true});if(width===390)await dc.tap();else await dc.click();
  await size.fill('40');await size.press('Tab');assert.deepEqual(await page.evaluate(()=>window.rows),[{size:'40',type:'DC',count:'2'}]);
  await size.fill('99');await size.press('Tab');assert.equal(await page.evaluate(()=>window.rows[0].size),'40');assert.equal(await size.inputValue(),"40'");
  await size.fill('45');await size.press('Enter');assert.equal(await page.evaluate(()=>window.rows[0].type),'');await type.fill('HQ');await type.press('Enter');
  assert.deepEqual(await page.evaluate(()=>window.rows),[{size:'45',type:'HQ',count:'2'}]);
  await page.getByRole('button',{name:'Lock inputs',exact:true}).click();assert.equal(await size.isDisabled(),true);assert.equal(await type.isDisabled(),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);assert.deepEqual(errors,[]);await page.close();console.log('PASS typed container length/type',lang,theme,width);
 }
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
