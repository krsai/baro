import assert from 'node:assert/strict';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright-core';
const html='frontend/partner-lookup-test.html',jsx='frontend/partner-lookup-test.jsx',port=43519;
assert.ok(!existsSync(html)&&!existsSync(jsx));
writeFileSync(html,'<html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/partner-lookup-test.jsx"></script></html>');
writeFileSync(jsx,`import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import{MemoryRouter}from'react-router-dom';import theme from'/src/theme';import Lookup from'/src/components/BusinessPartnerLookupField';
function App(){const[org,setOrg]=React.useState(1),[rows,setRows]=React.useState([{id:12,code:'TEST',name:'Test customer'}]);window.switchOrg=()=>setOrg(2);return <Lookup orgId={org} languageCode="ko" label="Customer" options={rows} value={null} onChange={row=>window.selected=row.id} getOptionLabel={row=>row.name} columns={[{key:'code',label:'Code',value:row=>row.code},{key:'name',label:'Name',value:row=>row.name}]} renderDetails={row=><span>{row.name}</span>} loadOptions={async()=>rows} onOptionsLoaded={setRows}/>;}createRoot(document.getElementById('root')).render(<ThemeProvider theme={theme}><CssBaseline/><MemoryRouter><App/></MemoryRouter></ThemeProvider>);`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/partner-lookup-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
 await page.route('**/src/utils/apiClient*',r=>r.fulfill({contentType:'application/javascript',body:'export const API_BASE="";export const buildQueryString=()=>"";export const requestJSON=async(path)=>(path.includes("classification")||path.includes("handled-items"))?{roles:[],industries:[]}:[];export const getAuthToken=()=>null;export const activateRequestScope=()=>{};export const deactivateRequestScope=()=>{};export const setRequestContext=()=>{};export const getRequestContext=()=>({});export const cancelAllTrackedRequests=()=>{};export const subscribeNetworkLoading=()=>()=>{};export const clearGetResponseCache=()=>{};export const fetchWorkspaceEvents=async()=>[];export const createHttpError=(message)=>new Error(message);'}));
 await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const a={setUnsavedChangesGuard(){},clearUnsavedChangesGuard(){},showNotification(){}};export const useAppActions=()=>a;'}));
 await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({activeOrgId:1,activeProfile:{orgRole:"ADMIN",orgType:"SERVICE"}});'}));
 await page.goto(`http://127.0.0.1:${port}/partner-lookup-test.html`);
 await page.getByRole('button',{name:'Customer · 검색',exact:true}).click();
 const lookup=page.locator('[data-lookup-dialog] > .MuiDialog-container > .MuiDialog-paper');await lookup.waitFor();
 assert.ok(Math.abs((await lookup.boundingBox()).height-520)<2);
 const help=lookup.locator('[data-information-button]');await help.click();const guide=page.locator('[data-information-dialog]').filter({has:page.getByRole('heading',{name:'검색·선택 안내',exact:true})});await guide.waitFor();await guide.locator('[data-information-summary]').waitFor();assert.equal(await guide.locator('[data-information-summary] p').evaluate(node=>getComputedStyle(node).fontSize),'14px');assert.equal(await page.evaluate(()=>window.selected),undefined);await page.setViewportSize({width:390,height:900});assert.equal(await guide.locator('.MuiDialogContent-root').evaluate(node=>node.scrollWidth<=node.clientWidth),true);await page.keyboard.press('Escape');await guide.waitFor({state:'hidden'});await page.waitForFunction(()=>document.activeElement?.hasAttribute('data-information-button'));await page.setViewportSize({width:1440,height:900});await help.click();await guide.waitFor();await guide.locator('[data-dialog-close]').click();await guide.waitFor({state:'hidden'});await lookup.waitFor();
 assert.equal(await lookup.getByText('클릭·방향키: 미리보기 · 선택 버튼/더블클릭/Enter: 선택',{exact:true}).count(),0);
 await lookup.getByRole('button',{name:'거래처 등록',exact:true}).click();
 const registration=page.getByRole('dialog').filter({has:page.getByRole('heading',{name:'거래처 등록',exact:true})});await registration.waitFor();
 assert.equal(await page.evaluate(()=>window.selected),undefined);
 await registration.locator('[data-dialog-close]').click();await registration.waitFor({state:'hidden'});
 await lookup.getByRole('textbox').fill('missing');assert.ok(Math.abs((await lookup.boundingBox()).height-520)<2);
 await lookup.getByRole('textbox').fill('TEST');await lookup.getByRole('button',{name:'선택',exact:true}).click();
 assert.equal(await page.evaluate(()=>window.selected),12);
 await page.getByRole('button',{name:'Customer · 검색',exact:true}).click();await lookup.getByRole('button',{name:'거래처 등록',exact:true}).click();await registration.waitFor();
 await page.evaluate(()=>window.switchOrg());await registration.waitFor({state:'hidden'});
 assert.deepEqual(errors,[]);console.log('PASS shared partner registration, explicit selection, compact lookup, title help and company isolation');
}finally{await browser?.close();server.kill();for(const file of [html,jsx])if(existsSync(file))unlinkSync(file);}
