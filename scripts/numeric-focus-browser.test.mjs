import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const base='numeric-focus-test',port=43571;
writeFileSync(`frontend/${base}.html`,`<html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/${base}.jsx"></script></html>`);
writeFileSync(`frontend/${base}.jsx`,`import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider}from'@mui/material';import{appThemes}from'/src/theme';import Decimal from'/src/components/DecimalAmountField';import Volume from'/src/components/VolumeInput';
const params=new URLSearchParams(location.search);function App(){const [amount,setAmount]=React.useState('0'),[volume,setVolume]=React.useState({cbm:'',cbmFormula:''});window.values={amount,...volume};return <ThemeProvider theme={appThemes[params.get('theme')]}><button>Before</button><Decimal label="Amount" value={amount} onValueChange={setAmount}/><Volume label="Volume" languageCode={params.get('lang')} value={volume.cbm} formula={volume.cbmFormula} onChange={setVolume}/><button>After</button></ThemeProvider>;}createRoot(document.getElementById('root')).render(<App/>);`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${base}.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const theme of ['standard','compact'])for(const lang of ['ko','en','vi'])for(const touch of [false,true]){
  const page=await browser.newPage({hasTouch:touch,viewport:{width:touch?390:1200,height:900}});
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAppActions=()=>({showNotification(){}});'}));
  await page.goto(`http://127.0.0.1:${port}/${base}.html?theme=${theme}&lang=${lang}`);
  for(const label of ['Amount','Volume']){
   const input=page.getByRole('textbox',{name:label,exact:true});
   await page.getByRole('button',{name:'Before'}).click();
   if(touch)await input.tap();else await input.click({position:{x:8,y:12}});
   await page.keyboard.type('150');await page.getByRole('button',{name:'After'}).click();assert.equal(await input.inputValue(),'150',`${theme}/${lang}/${touch}/${label}`);
   await page.getByRole('button',{name:'Before'}).click();await page.keyboard.press('Tab');if(label==='Volume')await page.keyboard.press('Tab');
   await page.keyboard.type('12345.25');await page.keyboard.press('Tab');assert.equal(await input.inputValue(),'12,345.25');
   const saved=await page.evaluate(()=>window.values);assert.equal(label==='Amount'?saved.amount:saved.cbm,'12345.25');
  }
  const volume=page.getByRole('textbox',{name:'Volume',exact:true});await volume.fill('=1+2');await volume.press('Tab');assert.equal(await volume.inputValue(),'3');await volume.click();assert.equal(await volume.inputValue(),'=1+2');await page.keyboard.type('150');await volume.press('Tab');assert.equal(await volume.inputValue(),'150');
  await page.close();console.log('PASS numeric focus',theme,lang,touch?'touch':'mouse');
 }
}finally{await browser?.close();server.kill();for(const ext of ['html','jsx'])unlinkSync(`frontend/${base}.${ext}`);}
