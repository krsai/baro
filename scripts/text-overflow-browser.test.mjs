import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const file='frontend/text-overflow-test.html',port=43621;
writeFileSync(file,`<meta charset="utf-8"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline,Stack,TextField,Button,Tab,ToggleButton}from'@mui/material';import AddIcon from'@mui/icons-material/Add';import{appThemes}from'/src/theme';import{RecordText}from'/src/components/RecordInteraction.jsx';
const h=React.createElement,text='Long company address and document name '.repeat(8);window.clicks=0;
createRoot(document.getElementById('root')).render(h(ThemeProvider,{theme:appThemes[new URLSearchParams(location.search).get('theme')]},h(CssBaseline),h(Stack,{sx:{width:160,p:1},spacing:2},h(TextField,{defaultValue:text,inputProps:{'data-text-case':'preserve'},label:'Address'}),h(TextField,{multiline:true,defaultValue:text,label:'Notes'}),h(Button,{startIcon:h(AddIcon),onClick:()=>window.clicks++},text),h(Button,{disabled:true,onClick:()=>window.clicks++},'Disabled'),h(Button,{href:'#linked'},text),h(Tab,{label:text}),h(ToggleButton,{value:'one'},text),h(RecordText,null,text))));
</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/text-overflow-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const theme of ['standard','compact'])for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${port}/text-overflow-test.html?theme=${theme}`);
  const input=page.getByLabel('Address'),before=await input.inputValue();
  assert.equal(await input.evaluate(el=>getComputedStyle(el).textOverflow),'ellipsis');
  await input.focus();assert.equal(await input.evaluate(el=>getComputedStyle(el).textOverflow),'clip');await input.blur();assert.equal(await input.inputValue(),before);
  assert.equal(await page.getByLabel('Notes').inputValue(),before);assert.notEqual(await page.getByLabel('Notes').evaluate(el=>getComputedStyle(el).whiteSpace),'nowrap');
  for(const text of await page.locator('[data-action-text]').filter({hasText:'Long company'}).all()){
   assert.equal(await text.evaluate(el=>getComputedStyle(el).textOverflow),'ellipsis');
   assert.ok(await text.evaluate(el=>el.scrollWidth>el.clientWidth),'long labels must shrink');
  }
  await page.locator('button.MuiButton-root').first().click();assert.equal(await page.evaluate(()=>window.clicks),1);
  assert.equal(await page.getByRole('button',{name:'Disabled',exact:true}).isDisabled(),true);assert.equal(await page.locator('button.MuiButton-root').first().getAttribute('type'),'button');
  assert.equal(await page.locator('a.MuiButton-root').getAttribute('href'),'#linked');
  assert.equal(await page.locator('.MuiButton-startIcon').evaluate(el=>getComputedStyle(el).flexShrink),'0');
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Global ellipsis in standard/compact themes, desktop/mobile, editing, multiline, action icons and links: PASS');
}finally{await browser?.close();server.kill();unlinkSync(file);}
