import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const file='frontend/work-list-layout-test.html',port=43535;
assert.ok(!existsSync(file));
writeFileSync(file,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import{appThemes}from'/src/theme';import WorkList from'/src/pages/App/work/WorkList';
createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme:appThemes[new URLSearchParams(location.search).get('theme')||'standard']},React.createElement(CssBaseline),React.createElement(MemoryRouter,null,React.createElement('div',{'data-workspace-viewport':true,style:{height:'calc(100dvh - 106px)',marginTop:106,overflow:'auto'}},React.createElement(WorkList,{recordKind:new URLSearchParams(location.search).get('kind')||(location.search.includes('mixed')?undefined:'EMPLOYEE')})))));</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<150;i++){try{if((await fetch(`http://127.0.0.1:${port}/work-list-layout-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const theme of ['standard','compact'])for(const viewport of [{width:1718,height:1237},{width:1280,height:900},{width:390,height:844}]){
  const page=await browser.newPage({viewport});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const stub=(pattern,body)=>page.route(pattern,r=>r.fulfill({contentType:'application/javascript',body}));
  await stub('**/src/context/AuthContext.jsx*','export const useAuth=()=>({activeOrgId:1,activeFactoryId:1,user:{id:1}});');
  await stub('**/src/context/LanguageContext.jsx*',`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'ko'});export const useLanguage=()=>({languageCode:'ko'});`);
  await stub('**/src/context/AppContext.jsx*','window.moves=[];const actions={navigateToPath:path=>window.moves.push(path),showNotification:()=>{}};export const useAppActions=()=>actions;');
  await stub('**/src/components/PageDialogProvider.jsx*','export const usePageDialogs=()=>({confirm:async()=>false});');
  await stub('**/src/hooks/useWorkspaceRefreshOnEvent.js*','export default ()=>{};');
  await stub('**/src/pages/App/work/workLogImport.js*',`
    const row={key:'a',orderId:1,styleId:2,styleProcessId:3,orderNumber:'ORDER-A',styleName:'Shirt',processCode:'SEW',
      processName:'Sew',genderScope:'UNISEX',target:10,previous:5,incoming:6,total:11,difference:1};
    export const parseWorkLogImportWorkbook=async()=>[{}], extractWorkLogImportIssueRows=()=>[],
      downloadWorkLogImportIssues=()=>{}, formatWorkLogImportError=()=>'', importWorkLogRows=async()=>{
        window.importCount=(window.importCount||0)+1;
        return {requiresQuantityReview:true,quantityReviewItems:[row],quantityComparisonItems:[row]};
      };`);
  await stub('**/src/pages/App/work/workLogStorage.js*',`window.exportQueries=[];export const deleteWorkLog=async()=>{};export const loadWorkLogs=options=>{if(options.includeRecords){window.exportQueries.push(options);return Promise.resolve([{id:options.recordKind==='EMPLOYEE'?1:2,recordKind:options.recordKind,records:[]}]);}if(location.search.includes('mixed')){const external=options.recordKind==='OUTSOURCING';return Promise.resolve([{id:external?12:11,workDate:external?'2026-12-24':'2026-12-23',factoryId:1,factoryName:'HANOI',partnerCount:2,workerCount:8,itemCount:3,averageUnitPrice:3500}]);}return new Promise(resolve=>{window.resolveLogs=resolve});};`);
  await page.route('**/src/pages/App/work/workLogExport.js*',route=>route.request().url().includes('unmocked=1')?route.continue():route.fulfill({contentType:'application/javascript',body:`export {resolveWorkLogExportRange,loadMonthlyWorkLogDetails} from '/src/pages/App/work/workLogExport.js?unmocked=1';export const downloadWorkLogs=async(logs,from,to)=>{window.exported={logs,from,to};};`}));
  await page.route('**/factories?*',r=>r.fulfill({json:[{id:1,name:'HANOI'}]}));
  let baseline;
  for(const count of [0,1,100]){
   await page.goto(`http://127.0.0.1:${port}/work-list-layout-test.html?theme=${theme}`);
   await page.waitForFunction(()=>Boolean(window.resolveLogs),null,{timeout:10000}).catch(async error=>{throw Error(error.message+' '+errors.join('; ')+' '+await page.locator('body').innerText());});
   const employeeEntry=page.getByRole('button',{name:'자체 작업',exact:true});
   const outsourcedEntry=page.getByRole('button',{name:'외주 작업',exact:true});
   assert.equal(await employeeEntry.count(),1);assert.equal(await outsourcedEntry.count(),1);
   if(viewport.width>=600)assert.ok((await employeeEntry.boundingBox()).x>(await outsourcedEntry.boundingBox()).x,'in-house entry is on the right');
   assert.equal(await page.getByRole('button',{name:'파일 업로드',exact:true}).count(),1);
   await employeeEntry.click();await outsourcedEntry.click();
   assert.deepEqual(await page.evaluate(()=>window.moves),['/work-history/new?recordKind=EMPLOYEE','/work-history/new?recordKind=OUTSOURCING']);
   const selector='.app-page-content > [data-result-viewport]';await page.locator(selector).waitFor();
   const geometry=()=>page.locator(selector).evaluate(el=>{const r=el.getBoundingClientRect(),layout=el.closest('.app-page-layout'),viewport=el.closest('[data-workspace-viewport]');return {top:r.top,bottom:r.bottom,height:r.height,expectedBottom:viewport.getBoundingClientRect().bottom-parseFloat(getComputedStyle(layout).paddingBottom)};});
   await page.waitForTimeout(100);const loading=await geometry();
   assert.ok(Math.abs(loading.bottom-loading.expectedBottom)<3,JSON.stringify({theme,viewport,count,loading}));
   await page.evaluate(count=>window.resolveLogs(Array.from({length:count},(_,i)=>({id:i+1,workDate:'2026-12-01',coverageStartDate:'2026-12-01',coverageEndDate:'2026-12-01',factoryId:1,factoryName:'HANOI',workerCount:8,itemCount:20,totalCtSeconds:3600}))),count);
   await page.waitForTimeout(150);const loaded=await geometry();
   assert.ok(Math.abs(loading.height-loaded.height)<2,'loading and loaded frames stay stable');
   if(baseline)assert.ok(Math.abs(loaded.height-baseline.height)<2,'record count does not change frame height');baseline=loaded;
   if(count===100){const scroller=page.locator(viewport.width<600?`${selector} > [data-result-viewport]`:`${selector} > .MuiTableContainer-root`);assert.ok(await scroller.evaluate(el=>el.scrollHeight>el.clientHeight),'long results scroll internally');}
  }
  await page.setViewportSize({...viewport,height:viewport.height+150});await page.waitForTimeout(150);
  const resized=await page.locator('.app-page-content > [data-result-viewport]').boundingBox();assert.ok(Math.abs(resized.height-baseline.height-150)<3,'results follow viewport resize');
  await page.goto(`http://127.0.0.1:${port}/work-list-layout-test.html?theme=${theme}&kind=OUTSOURCING`);
  await page.getByRole('button',{name:'외주 작업',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'파일 업로드',exact:true}).count(),0,'outsourcing must be entered manually');
  await page.waitForFunction(()=>Boolean(window.resolveLogs));await page.evaluate(()=>window.resolveLogs([]));
  await page.getByRole('button',{name:'월별 상세 엑셀',exact:true}).click();await page.waitForFunction(()=>Boolean(window.exported));
  assert.deepEqual(await page.evaluate(()=>window.exportQueries.map(row=>row.recordKind)),['EMPLOYEE','OUTSOURCING']);
  assert.deepEqual(await page.evaluate(()=>window.exported.logs.map(row=>row.recordKind)),['EMPLOYEE','OUTSOURCING']);
  await page.goto(`http://127.0.0.1:${port}/work-list-layout-test.html?theme=${theme}&mixed`);
  const externalDate = page.getByText('2026-12-24 (목)', {exact:true}).filter({visible:true});
  await externalDate.waitFor({timeout:7000});
  assert.ok(await page.getByText('2026-12-23 (수)', {exact:true}).filter({visible:true}).isVisible());
  assert.ok(await page.getByText('전체',{exact:true}).count());
  await page.locator('input[type=file]').first().setInputFiles({name:'production.xlsx',mimeType:'application/octet-stream',buffer:Buffer.from('test')});
  const review=page.getByRole('dialog');
  await review.getByText(/ORDER-A/).waitFor({timeout:6000});
  const save=review.getByRole('button',{name:'확인 후 저장'});
  assert.ok(await save.isDisabled());
  await review.locator('tbody input[type=checkbox]').check();
  assert.ok(await save.isEnabled());
  await review.getByRole('button',{name:'닫기',exact:true}).click();
  await review.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'초과 생산 검토'}).click();
  assert.ok(await review.locator('tbody input[type=checkbox]').isChecked());
  assert.equal(await page.evaluate(()=>window.importCount),1);
  await review.getByRole('button',{name:'가져오기 취소'}).click();
  await review.waitFor({state:'hidden'});
  if (await externalDate.getAttribute('data-action-text')) await externalDate.click();
  else await externalDate.dblclick();
  await page.waitForFunction(()=>window.moves.includes('/work-history/12?recordKind=OUTSOURCING'),null,{timeout:4000});
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Work list fills remaining workspace: loading, empty, short, long, both themes, desktop/mobile and resize passed.');
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
