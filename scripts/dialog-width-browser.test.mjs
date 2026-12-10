import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';

const html='frontend/dialog-width-check.html',jsx=html.replace('.html','.jsx'),port=43579;
assert.ok(!existsSync(html)&&!existsSync(jsx));
writeFileSync(html,'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/dialog-width-check.jsx"></script>');
writeFileSync(jsx,`import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline,Box,Button,DialogTitle,DialogContent,TextField}from'@mui/material';import{createAppTheme}from'/src/theme';import Dialog from'/src/components/AppDialog';import ListDetailDialog from'/src/components/ListDetailDialog';
const p=new URLSearchParams(location.search),mode=p.get('mode'),columns=mode==='three'?3:2;
function Pane({index}){return <Box data-pane sx={{minWidth:0}}><TextField fullWidth label={'Name '+index} defaultValue="Detailed material / employee / approval information"/><p>Additional details and long names remain readable.</p></Box>}
function App(){const[open,setOpen]=React.useState(true);return <ThemeProvider theme={createAppTheme(p.get('theme'))}><CssBaseline/>{mode==='lookup'?<ListDetailDialog open={open} onClose={()=>setOpen(false)} title="Lookup" list={<Pane index={1}/>} detail={<Pane index={2}/>} actions={<Button onClick={()=>setOpen(false)}>Close</Button>}/>:<Dialog open={open} onClose={()=>setOpen(false)} fullWidth maxWidth={mode==='confirm'?'sm':mode==='three'?'lg':'md'}><DialogTitle>{mode}</DialogTitle><DialogContent>{mode==='confirm'?<Button onClick={()=>setOpen(false)}>Confirm</Button>:<Box sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',md:'repeat('+columns+',minmax(0,1fr))'},gap:2}}>{Array.from({length:columns},(_,i)=><Pane key={i} index={i}/>)}</Box>}</DialogContent></Dialog>}</ThemeProvider>}createRoot(document.getElementById('root')).render(<App/>);`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${html.split('/').at(-1)}`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const theme of ['standard','compact'])for(const width of [1920,1280,768,390])for(const mode of ['two','three','lookup','confirm']){
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${port}/${html.split('/').at(-1)}?theme=${theme}&mode=${mode}`);
  const dialog=page.getByRole('dialog');await dialog.waitFor();const box=await dialog.boundingBox();
  assert.ok(box.x>=0&&box.x+box.width<=width+1,`${mode} fits ${width}`);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  if(mode==='confirm')assert.ok(box.width<=600,'small confirmation remains compact');
  if(width===1920&&mode!=='confirm'){
   const panes=await dialog.locator('[data-pane]').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().width));
   assert.ok(panes.every(size=>size>=(mode==='three'?380:500)),`${mode} readable columns: ${panes}`);
  }
  if(width===390&&mode!=='confirm'){
   const panes=await dialog.locator('[data-pane]').evaluateAll(nodes=>nodes.map(node=>({x:node.getBoundingClientRect().x,y:node.getBoundingClientRect().y})));
   assert.ok(panes.every((pane,i)=>!i||pane.y>panes[i-1].y),'narrow layouts stack');
  }
  await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS: readable two/three-column and lookup dialogs; small confirmations preserved; desktop/tablet/mobile in standard/compact themes.');
}finally{await browser?.close();server.kill();for(const file of [html,jsx])if(existsSync(file))unlinkSync(file);}
