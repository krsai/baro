import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
const fixture=path.resolve('frontend/hierarchy-scroll-acceptance.html'),source=fixture.replace('.html','.jsx');
assert.ok(!existsSync(fixture)&&!existsSync(source));
writeFileSync(fixture,'<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/hierarchy-scroll-acceptance.jsx"></script>');
writeFileSync(source,`
import React from 'react';import {createRoot} from 'react-dom/client';import {ThemeProvider,CssBaseline,Button} from '@mui/material';import {appThemes} from '/src/theme';import HierarchyPanel from '/src/components/HierarchyPanel';
function App(){const [state,set]=React.useState({variant:'standard',lang:'ko',long:false});const [selected,select]=React.useState(0);window.configure=v=>set(s=>({...s,...v}));return <ThemeProvider theme={appThemes[state.variant]}><CssBaseline/><div data-workspace style={{height:'100dvh',overflowY:'auto',padding:24}}><h1>Categories</h1><HierarchyPanel label={state.lang} items={Array.from({length:80},(_,id)=>({id,label:state.lang+' Category '+id}))} selectedId={selected} onSelect={select}><div data-detail-top>{selected}</div>{state.long&&Array.from({length:100},(_,i)=><p key={i}>Detail {i}</p>)}</HierarchyPanel></div></ThemeProvider>};createRoot(document.getElementById('root')).render(<App/>);
`);
const port=43283,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/hierarchy-scroll-acceptance.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const variant of ['standard','compact'])for(const lang of ['ko','en','vi'])for(const viewport of [{width:1280,height:900},{width:390,height:600}]){
  const page=await browser.newPage({viewport,hasTouch:viewport.width<600});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(`http://127.0.0.1:${port}/hierarchy-scroll-acceptance.html`);await page.locator('[data-list-detail-list]').waitFor();
  await page.evaluate(s=>window.configure(s),{variant,lang});await page.waitForTimeout(100);
  const list=page.locator('[data-list-detail-list]');
  assert.ok(await list.evaluate(el=>el.scrollHeight>el.clientHeight));
  const last=page.getByRole('button',{name:lang+' Category 79',exact:true});
  await last.scrollIntoViewIfNeeded();if(viewport.width<600)await last.tap();else await last.click();
  await page.waitForTimeout(50);assert.equal(await page.locator('[data-detail-top]').textContent(),'79');
  assert.equal(await page.locator('[data-workspace]').evaluate(el=>el.scrollTop),0);
  await page.getByRole('button',{name:lang+' Category 78',exact:true}).focus();await page.keyboard.press('Enter');assert.equal(await page.locator('[data-detail-top]').textContent(),'78');
  await page.evaluate(()=>window.configure({long:true}));await page.waitForTimeout(80);
  if(viewport.width>600){assert.ok(await page.locator('[data-list-detail-content]').evaluate(el=>el.scrollHeight>el.clientHeight));assert.ok((await page.locator('[data-detail-top]').boundingBox()).y<180);assert.equal(await page.locator('[data-workspace]').evaluate(el=>el.scrollTop),0);}
  else assert.ok(await page.locator('[data-list-detail-content]').evaluate(el=>el.getBoundingClientRect().width-el.clientWidth<=1),'unbounded mobile details retain their full available width without an empty scrollbar gutter');
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Independent category/detail scrolling, selection by mouse/keyboard/touch; both themes and ko/en/vi passed.');
}finally{await browser?.close();server.kill();for(const file of [fixture,source])if(existsSync(file))unlinkSync(file);}
