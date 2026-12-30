import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';

const html='frontend/assignment-page-review.html',jsx=html.replace('.html','.jsx'),port=43662;
assert.ok(!existsSync(html)&&!existsSync(jsx));
writeFileSync(html,'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/assignment-page-review.jsx"></script>');
writeFileSync(jsx,`import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import{createAppTheme}from'/src/theme';import{AppProvider}from'/src/context/AppContext';import Page from'/src/pages/App/Assign';const p=new URLSearchParams(location.search);window.reviewAuth={activeOrgId:1,activeOrgRole:'ADMIN',activeOrgType:'MANUFACTURER',activeProfile:{entryType:'ORG',orgType:'MANUFACTURER',orgRole:'ADMIN',orgId:1}};const root=createRoot(document.getElementById('root'));window.render=()=>root.render(<MemoryRouter initialEntries={['/assignment']}><ThemeProvider theme={createAppTheme(p.get('theme'))}><CssBaseline/><AppProvider><Page/></AppProvider></ThemeProvider></MemoryRouter>);window.render();`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/assignment-page-review.html`)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const theme of ['standard','compact'])for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},hasTouch:true}),errors=[];page.on('pageerror',error=>errors.push(error.message));page.setDefaultNavigationTimeout(60000);
  await page.route('**/src/context/AuthContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>window.reviewAuth;'}));
  await page.route('**/src/context/LanguageContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:`import React from'/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext(null);const language={languageCode:'${lang}'};export const useLanguage=()=>language;`}));
  await page.route('**/src/utils/apiClient.js*',route=>route.fulfill({contentType:'application/javascript',body:`export const activateRequestScope=()=>{};export const deactivateRequestScope=()=>{};export const buildQueryString=o=>'?' + new URLSearchParams(Object.entries(o).filter(([,value])=>value!=null));export const createHttpError=(message,status)=>Object.assign(Error(message),{status});export async function requestJSON(url,options={}){window.calls??=[];window.writes??=[];window.unknownReads??=[];window.calls.push(url);if(options.method&&options.method!=='GET'){window.writes.push(url);throw Error('Unexpected write: '+url);}const path=url.split('?')[0];
  const populated=new URL(url,location.origin).searchParams.get('orgId')==='2';
  if(populated && path==='/assignment-board-view')return {cards:[],assignments:[{id:'job',cardId:'card',styleId:2,factoryId:7,quantity:10,startIndex:0,endIndex:1,stTotalSeconds:1000,isCompleted:false}]};
  if(populated && path==='/assignment-cards')return {cards:[{id:'card',styleId:2,label:'Review',quantity:10}],styles:[{id:2,processes:[]}]};
  if(populated && path==='/assignment-plan-progress'){
    await new Promise(resolve=>setTimeout(resolve,100));
    window.progressLoaded=true;
    return [{id:'job',progressPercent:50,remainingStTotalSeconds:500}];
  }
  if(path==='/assignment-board-revision'){await new Promise(resolve=>setTimeout(resolve,90));return {editRevision:'review-1'};}if(path==='/assignment-board-view')return {cards:[],assignments:[],editRevision:'review-1'};if(path==='/assignment-cards'){if(window.failCards)throw Error('Source unavailable');return {cards:[],styles:[]};}if(path==='/factories')return [{id:7,name:'HANOI'}];if(path==='/factory-workers')return [{factoryId:7,workerCount:12}];if(path==='/holidays')return [];if(path==='/factory-month-capacity')return {rows:[]};window.unknownReads.push(path);throw Error('Unexpected read: '+path);}`}));
  await page.goto(`http://127.0.0.1:${port}/assignment-page-review.html?theme=${theme}`);
  await page.locator('[data-assignment-history-actions]').waitFor();try{await page.waitForFunction(()=>window.calls?.some(url=>url.startsWith('/assignment-board-view'))&&window.calls?.some(url=>url.startsWith('/assignment-cards')));}catch(error){console.error({errors,data:await page.evaluate(()=>({calls:window.calls,unknown:window.unknownReads})),body:(await page.locator('body').innerText()).slice(-1500)});throw error;}await page.locator('[role=progressbar]:not([aria-valuenow])').waitFor({state:'hidden'});
  await page.waitForFunction(()=>window.calls.some(url=>url.startsWith('/factory-month-capacity')));
  const initialPaths=await page.evaluate(()=>window.calls.map(url=>url.split('?')[0]));
  for(const path of ['/assignment-board-revision','/assignment-board-view','/assignment-cards','/factory-month-capacity']){
    assert.equal(initialPaths.filter(item=>item===path).length,1,path+' should load once: '+initialPaths);
  }
  const save=page.locator('button.MuiButton-contained').first();assert.equal(await save.isDisabled(),true,'opening an empty saved board does not create a save');
  const search=page.getByRole('textbox').first();await search.fill('No matching card');assert.equal(await save.isDisabled(),true);assert.deepEqual(await page.evaluate(()=>window.writes),[]);
  await page.evaluate(()=>{window.failCards=true;window.dispatchEvent(new CustomEvent('baro:workspace-data-changed',{detail:{orgId:1,topics:['assignment-board']}}));});await page.getByRole('alert').waitFor();assert.equal(await save.isDisabled(),true,'failed card source cannot be saved');
  await page.evaluate(()=>{window.failCards=false;window.reviewAuth={...window.reviewAuth,activeOrgId:2,activeProfile:{...window.reviewAuth.activeProfile,orgId:2}};window.render();});await page.waitForFunction(()=>window.calls?.some(url=>url.startsWith('/assignment-board-view')&&new URL(url,'http://test').searchParams.get('orgId')==='2'));await page.locator('[role=progressbar]:not([aria-valuenow])').waitFor({state:'hidden'});
  await page.waitForFunction(()=>window.progressLoaded,undefined,{timeout:4000});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const reads=await page.evaluate(()=>window.calls.filter(url=>new URL(url,location.origin).searchParams.get('orgId')==='2'));
  for(const path of ['/assignment-board-view','/assignment-plan-progress','/factory-month-capacity']){
    assert.equal(reads.filter(url=>url.split('?')[0]===path).length,1,path+' after progress: '+reads);
  }
  assert.deepEqual(await page.evaluate(()=>window.writes),[]);assert.deepEqual(await page.evaluate(()=>window.unknownReads),[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);assert.deepEqual(errors,[]);await page.close();console.log('PASS assignment page empty/source failure/company change',theme,lang,width);
 }
}finally{await browser?.close();server.kill();for(const file of [html,jsx])if(existsSync(file))unlinkSync(file);}
