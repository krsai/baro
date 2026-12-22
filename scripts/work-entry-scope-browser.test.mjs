import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const html='frontend/work-entry-scope-test.html',jsx='frontend/work-entry-scope-test.jsx',port=43544;
for(const file of [html,jsx])assert.ok(!existsSync(file));
writeFileSync(html,'<div id="root"></div><script type="module" src="/work-entry-scope-test.jsx"></script>');
writeFileSync(jsx,`import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter,Routes,Route}from'react-router-dom';import Entry from'/src/pages/App/work/WorkEntry';createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={['/work-history/50']}><Routes><Route path="/work-history/:workLogId" element={<Entry/>}/></Routes></MemoryRouter>);`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/work-entry-scope-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const stub=(pattern,body)=>page.route(pattern,r=>r.fulfill({contentType:'application/javascript',body}));
 await stub('**/src/context/AuthContext.jsx*',`import React from '/node_modules/.vite/deps/react.js';let org=1;const listeners=new Set();window.setOrg=value=>{org=value;listeners.forEach(fn=>fn());};export function useAuth(){const activeOrgId=React.useSyncExternalStore(fn=>{listeners.add(fn);return()=>listeners.delete(fn);},()=>org);return {activeOrgId};}`);
 await stub('**/src/context/LanguageContext.jsx*','export const useLanguage=()=>({languageCode:"en"});');
 await stub('**/src/context/AppContext.jsx*','window.moves=[];window.notices=[];const actions={navigateToPath:path=>window.moves.push(path),showNotification:message=>window.notices.push(message)};export const useAppActions=()=>actions;');
 await stub('**/src/pages/App/work/workLogStorage.js*',`window.loads=[];export const findWorkLogById=(id,options)=>new Promise(resolve=>window.loads.push({orgId:options.orgId,resolve}));export const updateWorkLog=()=>new Promise(resolve=>window.finishSave=resolve);export const appendWorkLog=()=>new Promise(resolve=>window.finishSave=resolve);`);
 await stub('**/src/pages/App/work/WorkDetail.jsx*',`import React from '/node_modules/.vite/deps/react.js';export default function Detail({initialLog,onSave}){return React.createElement('div',{},React.createElement('span',{'data-testid':'source'},initialLog?.note||'empty'),React.createElement('button',{onClick:()=>onSave({note:'changed'})},'Save'));}`);
 await page.goto(`http://127.0.0.1:${port}/work-entry-scope-test.html`);
 await page.waitForFunction(()=>window.loads.some(row=>row.orgId===1));
 await page.evaluate(()=>window.loads.find(row=>row.orgId===1).resolve({id:50,recordKind:'EMPLOYEE',note:'Company one source'}));
 await page.getByTestId('source').filter({hasText:'Company one source'}).waitFor();
 await page.getByRole('button',{name:'Save',exact:true}).click();await page.waitForFunction(()=>Boolean(window.finishSave));
 await page.evaluate(()=>window.setOrg(2));await page.waitForFunction(()=>window.loads.some(row=>row.orgId===2));
 assert.equal(await page.getByText('Company one source',{exact:true}).count(),0,'old source must disappear before the new response');
 await page.evaluate(()=>window.loads.find(row=>row.orgId===2).resolve({id:50,recordKind:'EMPLOYEE',note:'Company two source'}));
 await page.getByTestId('source').filter({hasText:'Company two source'}).waitFor();
 await page.evaluate(()=>window.finishSave({id:50,recordKind:'EMPLOYEE',note:'Late company one response'}));
 await page.waitForTimeout(100);
 assert.equal(await page.getByTestId('source').textContent(),'Company two source');
 assert.deepEqual(await page.evaluate(()=>window.moves),[]);assert.deepEqual(await page.evaluate(()=>window.notices),[]);
 assert.deepEqual(errors,[]);console.log('PASS company switch clears saved sources and ignores late save responses');
}finally{await browser?.close();server.kill();for(const file of [html,jsx])if(existsSync(file))unlinkSync(file);}
