import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';

const html='frontend/modal-ux-acceptance.html',jsx=html.replace('.html','.jsx'),port=43583;
assert.ok(!existsSync(html)&&!existsSync(jsx));
writeFileSync(html,'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/modal-ux-acceptance.jsx"></script>');
writeFileSync(jsx,`import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline,Button}from'@mui/material';import{createAppTheme}from'/src/theme';import Lookup from'/src/components/LookupSearchDialog';import Stage from'/src/components/ShippingStagePartnerField';import Preview from'/src/components/DocumentPreviewDialog';import PageDialogs,{usePageDialogs}from'/src/components/PageDialogProvider';
const p=new URLSearchParams(location.search),languageCode=p.get('lang'),rows=[{id:1,code:'A',name:'Alpha',type:'One'},{id:2,code:'B',name:'Beta',type:'Two'}];
function Confirm(){const dialogs=usePageDialogs();return <Button onClick={async()=>{window.answer=await dialogs.confirm('Remove this record?',{title:'Remove record',confirmLabel:'Remove',cancelLabel:'Keep'});}}>Ask</Button>}
function App(){const[query,setQuery]=React.useState(''),[loading,setLoading]=React.useState(false),[open,setOpen]=React.useState(true),[value,setValue]=React.useState([]);window.setLoading=setLoading;return <ThemeProvider theme={createAppTheme(p.get('theme'))}><CssBaseline/>{p.get('mode')==='document'?<Preview open={open} title="Saved document" html="<p>Stored source</p>" languageCode={languageCode} onClose={()=>setOpen(false)} onPrint={()=>window.prints=(window.prints||0)+1} printLabel="Print"/>:p.get('mode')==='stage'?<Stage orgId="one" stage="mainCarriage" mode="SEA" label="Partners" languageCode={languageCode} options={rows.map(row=>({...row,logisticsIndustries:[{id:'shipping',nameEn:'Shipping',stageKeys:['mainCarriage:SEA']}]}))} value={value} onChange={next=>{setValue(next);window.applied=next.map(row=>row.id);window.commits=(window.commits||0)+1;}}/>:p.get('mode')==='confirm'?<PageDialogs><Confirm/></PageDialogs>:<Lookup open={open} onClose={()=>setOpen(false)} title="Records" languageCode={languageCode} query={query} onQueryChange={setQuery} options={rows} loading={loading} columns={['code','name','type'].map(key=>({key,label:key,value:row=>row[key]}))} renderDetails={p.get('mode')==='detail'?row=><p>{row.name} details</p>:undefined} onSelect={row=>{window.applied=row.id;setOpen(false);}}/>}</ThemeProvider>}createRoot(document.getElementById('root')).render(<App/>);`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/modal-ux-acceptance.html`)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const theme of ['standard','compact'])for(const lang of ['ko','en','vi'])for(const touch of [false,true]){
  const page=await browser.newPage({viewport:{width:touch?390:1920,height:900},hasTouch:touch}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/context/LanguageContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:`export const useLanguage=()=>({languageCode:'${lang}'});`}));
  const go=mode=>page.goto(`http://127.0.0.1:${port}/modal-ux-acceptance.html?theme=${theme}&lang=${lang}&mode=${mode}`);
  for(const mode of ['plain','detail']){
   await go(mode);const dialog=page.getByRole('dialog');await dialog.waitFor();const initial=await dialog.boundingBox();
   assert.equal(await dialog.locator('[data-lookup-preview]').count(),mode==='detail'?1:0);
   if(!touch)assert.ok(Math.abs(initial.width-(mode==='detail'?1360:960))<2);
   const search=dialog.getByRole('textbox');await search.fill('missing');await page.waitForTimeout(100);
   assert.ok(Math.abs((await dialog.boundingBox()).width-initial.width)<2,'empty result preserves declared width');
   await page.evaluate(()=>window.setLoading(true));await page.waitForTimeout(100);assert.ok(Math.abs((await dialog.boundingBox()).width-initial.width)<2,'loading preserves declared width');
   await page.evaluate(()=>window.setLoading(false));await search.fill('');
   const row=dialog.locator('tbody tr').first();if(touch)await row.tap();else await row.click();assert.equal(await page.evaluate(()=>window.applied),undefined,'preview does not apply');
   if(touch)await dialog.locator('[data-record-actions] button').tap();else await row.press('Enter');await dialog.waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>window.applied),1);
  }
  await go('stage');const input=page.getByRole('textbox',{name:'Partners',exact:true});if(touch)await input.tap();else await input.press('F2');const dialog=page.getByRole('dialog');await dialog.waitFor();
  const companies=dialog.locator('[data-stage-companies]'),first=companies.locator('tbody tr').first();
  if(touch)await first.tap();else await first.click();assert.equal(await first.getByRole('checkbox').isChecked(),false,'browsing is not selection');
  if(touch)await first.getByRole('checkbox').tap();else {await first.focus();await first.press(' ');}assert.equal(await first.getByRole('checkbox').isChecked(),true);assert.equal(await page.evaluate(()=>window.commits),undefined);
  if(touch)await dialog.locator('[data-record-actions] button').last().tap();else await first.press('Enter');await dialog.waitFor({state:'hidden'});assert.deepEqual(await page.evaluate(()=>window.applied),[1]);assert.equal(await page.evaluate(()=>window.commits),1);
  if(touch)await input.tap();else await input.press('F2');await dialog.waitFor();await companies.locator('tbody tr').last().getByRole('checkbox').check();await dialog.locator('[data-dialog-close]').click();await dialog.waitFor({state:'hidden'});assert.deepEqual(await page.evaluate(()=>window.applied),[1],'closing discards selection draft');
  await go('document');const preview=page.getByRole('dialog');await preview.waitFor();assert.equal(await preview.locator('iframe').getAttribute('sandbox'),'');assert.equal(await preview.locator('iframe').getAttribute('srcdoc'),'<p>Stored source</p>');if(touch)await preview.getByRole('button',{name:'Print',exact:true}).tap();else await preview.getByRole('button',{name:'Print',exact:true}).dblclick();assert.equal(await page.evaluate(()=>window.prints),1);await preview.locator('[data-dialog-close]').click();await preview.waitFor({state:'hidden'});
  await go('confirm');await page.getByRole('button',{name:'Ask',exact:true}).click();await page.getByText('Remove record',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Keep',exact:true}).count(),1);await page.getByRole('button',{name:'Remove',exact:true}).click();assert.equal(await page.evaluate(()=>window.answer),true);
  assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);await page.close();
  console.log('PASS modal UX',theme,lang,touch?'touch':'mouse/keyboard');
 }
}finally{await browser?.close();server.kill();for(const file of [html,jsx])if(existsSync(file))unlinkSync(file);}
