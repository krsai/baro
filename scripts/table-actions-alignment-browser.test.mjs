import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {build} from '../frontend/node_modules/vite/dist/node/index.js';
import path from 'node:path';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const production=!process.argv.includes('--development');
const html='frontend/table-actions-alignment.html',jsx='frontend/table-actions-alignment.jsx',port=43512;
for(const file of [html,jsx])assert.ok(!existsSync(file));
writeFileSync(html,'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/table-actions-alignment.jsx"></script>');
writeFileSync(jsx,`import React from'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline,Table,TableBody,TableHead,TableRow,TableCell,Button,Stack,Box}from'@mui/material';import{createAppTheme}from'/src/theme';import{TableActionsCell,TableActionsHeader}from'/src/components/TableActions';import DeleteActionButton from'/src/components/DeleteActionButton';import Materials from'/src/components/MaterialVariantRows';import DialogRecordList from'/src/components/DialogRecordList';import'/src/styles/table.css';
const q=new URLSearchParams(location.search),lang=q.get('lang');window.counts={open:0,deleted:0};
function Buttons(){return <><Button disabled>Disabled</Button><Button onClick={()=>window.counts.open++}>Open</Button><DeleteActionButton aria-label="Delete" onClick={()=>window.counts.deleted++}/></>}
function Demo(){return <ThemeProvider theme={createAppTheme(q.get('theme'))}><CssBaseline/><Box sx={{p:2}}><DialogRecordList languageCode={lang} rows={[{id:1,name:'Packing tape'},{id:2,name:'Carton box'}]} columns={[{key:'name',label:'Material name',value:row=>row.name}]} selectedKey={1} onSelect={row=>window.selectedMaterial=row.id}/><Table data-table-kind="records"><TableHead><TableRow><TableCell>Name</TableCell><TableActionsHeader languageCode={lang} align="center" sx={{textAlign:'center',width:'60%'}}/></TableRow></TableHead><TableBody><TableRow><TableCell>Shared</TableCell><TableActionsCell showOpen={false} align="center" sx={{textAlign:'center'}}><><DeleteActionButton aria-label="Delete" onClick={()=>window.counts.deleted++}/><Button disabled>Disabled</Button><Button onClick={()=>window.counts.open++}>Open</Button></></TableActionsCell></TableRow><TableRow><TableCell>Nested</TableCell><TableActionsCell showOpen={false}><Stack direction="row"><Buttons/></Stack></TableActionsCell></TableRow><TableRow><TableCell>Legacy</TableCell><TableCell><Button onClick={()=>window.counts.open++}>Legacy action</Button></TableCell></TableRow></TableBody></Table><table className="data-table" data-table-kind="records"><thead><tr><th>Name</th><TableActionsHeader as="th" languageCode={lang}/></tr></thead><tbody><tr><td>Native</td><TableActionsCell as="td" showOpen={false}><Buttons/></TableActionsCell></tr></tbody></table><Materials languageCode={lang} rows={[{id:'unused',attributes:{owner:{name:'Owner'}},unit:{nameEn:'Each'}},{id:'used',used:true,attributes:{owner:{name:'Owner'}},unit:{nameEn:'Each'}}]} onEdit={()=>window.counts.open++} onDelete={()=>window.counts.deleted++}/></Box></ThemeProvider>};createRoot(document.getElementById('root')).render(<Demo/>);`);
const output=path.resolve('.cache/table-actions-production');
if(production)await build({configFile:false,root:path.resolve('frontend'),logLevel:'error',build:{outDir:output,emptyOutDir:true,minify:'esbuild',rollupOptions:{input:path.resolve(html)}}});
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js',...(production?['preview','--outDir',output]:[]),'--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/table-actions-alignment.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const theme of ['standard','compact'])for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},hasTouch:width===390}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${port}/table-actions-alignment.html?theme=${theme}&lang=${lang}`);await page.getByRole('button',{name:'Legacy action',exact:true}).waitFor();
  for(const cell of await page.locator('tbody tr > td:last-child:not([data-table-content])').all()){
   const metrics=await cell.evaluate(el=>{const style=getComputedStyle(el),right=el.getBoundingClientRect().right-parseFloat(style.paddingRight),buttons=[...el.querySelectorAll('button')];return {align:style.textAlign,gap:right-Math.max(...buttons.map(b=>b.getBoundingClientRect().right))};});
   assert.equal(metrics.align,'right');assert.ok(Math.abs(metrics.gap)<=1,JSON.stringify({theme,lang,width,...metrics}));
  }
  for(const cell of await page.locator('table[data-table-kind="summary"] tbody [data-table-actions]').all()){
   const buttons=cell.getByRole('button');assert.equal(await buttons.count(),2);
   const geometry=await buttons.evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return {y:r.y+r.height/2,height:r.height,width:r.width,delete:node.dataset.tableAction==='delete'};}));
   assert.ok(Math.abs(geometry[0].y-geometry[1].y)<1,JSON.stringify(geometry));
   assert.equal(geometry[0].height,geometry[1].height);assert.equal(geometry[0].width,geometry[1].width);assert.equal(geometry.at(-1).delete,true);
  }
  for(const cell of await page.locator('[data-row-actions]').all()){const buttons=await cell.locator('button').evaluateAll(nodes=>nodes.map(node=>node.dataset.tableAction));if(buttons.includes('delete'))assert.equal(buttons.at(-1),'delete');}
  for(const header of await page.locator('thead tr > th:last-child:not([data-table-content])').all())assert.equal(await header.evaluate(el=>getComputedStyle(el).textAlign),'right');
  const lookup=page.locator('[data-dialog-record-list]');for(const cell of await lookup.locator('th,td').all()){assert.equal(await cell.evaluate(el=>getComputedStyle(el).textAlign),'left');if(await cell.evaluate(el=>el.tagName==='TD'))assert.notEqual(await cell.evaluate(el=>getComputedStyle(el).position),'sticky');}const name=lookup.getByRole('button',{name:'Carton box',exact:true});if(width===390)await name.tap();else{await name.focus();await page.keyboard.press('Enter');}assert.equal(await page.evaluate(()=>window.selectedMaterial),2);const shared=page.locator('table[data-table-kind=records] tbody tr').first();assert.equal(await shared.getByRole('button',{name:'Disabled',exact:true}).isDisabled(),true);
  await shared.getByRole('button',{name:'Open',exact:true}).click();await shared.getByRole('button',{name:'Delete',exact:true}).click();assert.deepEqual(await page.evaluate(()=>window.counts),{open:1,deleted:1});
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Action headers and buttons align right across shared, nested, legacy and native cells; disabled states and callbacks remain intact.');
}finally{await browser?.close();server.kill();for(const file of [html,jsx])if(existsSync(file))unlinkSync(file);}
