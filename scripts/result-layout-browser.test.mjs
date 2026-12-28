import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
const fixture=path.resolve('frontend/result-layout-acceptance.html'),source=fixture.replace('.html','.jsx');
assert.ok(!existsSync(fixture)&&!existsSync(source));
writeFileSync(fixture,'<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/result-layout-acceptance.jsx"></script>');
writeFileSync(source,`
import React from 'react';import {createRoot} from 'react-dom/client';import {ThemeProvider,CssBaseline,Table,TableHead,TableBody,TableRow,TableCell,TableContainer,Button,TextField} from '@mui/material';import {appThemes} from '/src/theme';import ResultViewport,{PageResultTable} from '/src/components/ResultViewport';import AppDialog from '/src/components/AppDialog';import Lookup from '/src/components/LookupSearchDialog';
const rows=Array.from({length:100},(_,id)=>({id,name:'Record '+id}));
function App(){const [state,set]=React.useState({count:1,variant:'standard',lang:'ko',open:false,loading:false});window.configure=value=>set(s=>({...s,...value}));const {count,variant,lang,open,loading}=state;const table=<Table data-table-kind="records"><TableHead><TableRow><TableCell>ID</TableCell><TableCell>Name</TableCell></TableRow></TableHead><TableBody>{loading?<TableRow><TableCell>Loading</TableCell></TableRow>:rows.slice(0,count).map(r=><TableRow key={r.id}><TableCell>{r.id}</TableCell><TableCell>{r.name}</TableCell></TableRow>)}</TableBody></Table>;return <ThemeProvider theme={appThemes[variant]}><CssBaseline/><main><div data-workspace-viewport style={{height:'100dvh',overflow:'auto'}}><div className="app-page-layout" style={{paddingBottom:24}}><div><TextField data-search size="small"/></div><div style={{border:'1px solid'}}><PageResultTable data-results>{table}</PageResultTable><div><Button data-footer>Next page</Button></div></div></div></div><ResultViewport data-native><table><tbody>{rows.slice(0,count).map(r=><tr key={r.id}><td>{r.name}</td></tr>)}</tbody></table></ResultViewport></main><Lookup open={open} title="Records" languageCode={lang} options={rows.slice(0,count)} columns={[{key:'id',label:'ID',value:r=>r.id},{key:'name',label:'Name',value:r=>r.name}]} onSelect={()=>{}} onClose={()=>{}}/></ThemeProvider>};createRoot(document.getElementById('root')).render(<App/>);
`);
const port=43282,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/result-layout-acceptance.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const variant of ['standard','compact'])for(const lang of ['ko','en','vi'])for(const viewport of [{width:1280,height:900},{width:390,height:600}]){
  const page=await browser.newPage({viewport,hasTouch:viewport.width<600});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(`http://127.0.0.1:${port}/result-layout-acceptance.html`);await page.locator('[data-results]').waitFor();
  let baseline;
  for(const count of [0,1,100])for(const loading of [true,false]){
   await page.evaluate(s=>window.configure(s),{variant,lang,count,loading});await page.waitForTimeout(80);
   const geometry=await page.evaluate(()=>['[data-search]','[data-results]','[data-footer]','[data-native]'].map(selector=>{const r=document.querySelector(selector).getBoundingClientRect();return [r.top,r.height,r.width];}));
   if(!baseline)baseline=geometry;else geometry.forEach((r,i)=>r.forEach((n,j)=>assert.ok(Math.abs(n-baseline[i][j])<2,`${variant}/${lang}/${viewport.width}: ${JSON.stringify(geometry)}`)));
  }
  assert.ok(await page.locator('[data-results]').evaluate(el=>el.scrollHeight>el.clientHeight));
  const checkBottom=async()=>page.waitForFunction(()=>{
   const root=document.querySelector('[data-workspace-viewport]');
   const bottom=document.querySelector('[data-footer]').parentElement.getBoundingClientRect().bottom;
   return root.scrollHeight<=root.clientHeight+1&&Math.abs(root.getBoundingClientRect().bottom-bottom-25)<2;
  },null,{timeout:3000});
  await checkBottom();
  await page.setViewportSize({...viewport,height:1200});await checkBottom();
  await page.setViewportSize(viewport);await checkBottom();
  let modalBaseline;
  for(const count of [0,1,100]){await page.evaluate(s=>window.configure(s),{open:true,count});await page.getByRole('dialog').waitFor();await page.waitForTimeout(80);const r=await page.getByRole('dialog').boundingBox();if(!modalBaseline)modalBaseline=r;else for(const key of ['x','y','height','width'])assert.ok(Math.abs(r[key]-modalBaseline[key])<2);assert.ok(r.y>=0&&r.y+r.height<=viewport.height);}
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Stable result frames: loading/empty/short/long, native and MUI tables, lookup dialogs; both themes, ko/en/vi, desktop and touch passed.');
}finally{await browser?.close();server.kill();for(const file of [fixture,source])if(existsSync(file))unlinkSync(file);}
