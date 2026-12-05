import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {approvalParticipationText} from '../frontend/src/constants/approvalParticipation.js';
import {managementTargetText} from '../frontend/src/constants/managementTargets.js';
const require=createRequire(import.meta.url),{build}=require('../frontend/node_modules/esbuild');
const mocks={
 AuthContext:`export const useAuth=()=>({activeOrgId:1,isAuthenticated:true,accessProfile:{entryType:'ORG',orgId:1,orgType:'MANUFACTURER',orgRole:'ADMIN'},activeProfile:{entryType:'ORG',orgId:1,orgType:'MANUFACTURER',orgRole:'ADMIN'}});`,
 LanguageContext:`export const useLanguage=()=>({languageCode:new URLSearchParams(location.search).get('lang')});`,
 AppContext:`const n=()=>{},actions={showNotification:n,removeNotification:n,markTabChanged:n,clearTabChanged:n,setUnsavedChangesGuard:n,clearUnsavedChangesGuard:n,navigateToPath:n};export const useAppActions=()=>actions;export const useOptionalAppActions=()=>actions;`,
 PageDialogProvider:`export const usePageDialogs=()=>({confirm:async()=>{window.discards++;return window.allowDiscard;}});`,
 useUnsavedChanges:`export default ()=>{};`,
 AppNotice:`import React from 'react';export default function Notice({children,action}){return <div role="alert">{children}{action}</div>;}`,
 apiClient:`export const API_BASE='http://fixture';export const getRequestContext=()=>({orgId:1});export const buildQueryString=o=>'?'+new URLSearchParams(o);export async function requestJSON(url,options={}){
 const p=new URL(url,'http://fixture');window.reads.push(p.pathname+p.search);
 if(p.pathname==='/approval-participation'){
  if(options.method==='PUT'){const body=JSON.parse(options.body);window.writes.push(body);if(window.writes.length===1)throw Error('APPROVAL_PARTICIPATION_CHANGED');window.people=window.people.map(row=>{const change=body.changes.find(c=>c.id===row.id);return change?{...row,excluded:change.excluded,revision:row.revision+1}:row;});}
  return {employees:window.people};
 }
 if(p.pathname.startsWith('/management-targets/')){
  if(options.method==='PUT'){const body=JSON.parse(options.body);window.apWrites.push(body);window.ap=window.ap.map(row=>{const change=body.rows.find(c=>c.id===row.id);return change?{...row,excluded:change.excluded}:row;});return {};}
  const q=(p.searchParams.get('q')||'').toLowerCase(),excluded=p.searchParams.get('excluded')==='true';return {rows:window.ap.filter(row=>row.excluded===excluded&&[row.title,row.subtitle,row.reference].join(' ').toLowerCase().includes(q)),hasMore:false};
 }
 return [];
 }`,
};
const bundle=await build({stdin:{resolveDir:path.resolve('frontend'),loader:'jsx',contents:`
import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline,Button}from'@mui/material';import{createAppTheme}from'./src/theme';import Approval from './src/components/ApprovalParticipationSettings';import Payroll from './src/pages/App/payroll/PayrollTargetSettings';
const q=new URLSearchParams(location.search);window.writes=[];window.apWrites=[];window.reads=[];window.discards=0;window.allowDiscard=false;window.people=Array.from({length:28},(_,index)=>({id:index+1,name:index===0?'Uyên':index===1?'Nguyễn Đạt':'Employee '+(index+1),employeeNo:'E'+String(index+1).padStart(3,'0'),status:index===2?'TERMINATED':'ACTIVE',excluded:index===27,revision:0}));window.ap=[{id:'ap1',title:'2026-10',subtitle:'Hanoi',reference:'PAY-001',excluded:false,revision:1,snapshotRevision:4},{id:'ap2',title:'2026-09',subtitle:'Hanoi',reference:'PAY-002',excluded:true,revision:2,snapshotRevision:5}];
function App(){const[org,setOrg]=React.useState(1);return <><Button onClick={()=>setOrg(2)}>Switch company</Button><Approval orgId={org} languageCode={q.get('lang')}/><Payroll orgId={org} languageCode={q.get('lang')}/></>;}createRoot(document.getElementById('root')).render(<MemoryRouter><ThemeProvider theme={createAppTheme(q.get('theme'))}><CssBaseline/><App/></ThemeProvider></MemoryRouter>);`},bundle:true,write:false,format:'esm',define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'},plugins:[{name:'services',setup(builder){
 builder.onResolve({filter:/\/(AuthContext|LanguageContext|AppContext|PageDialogProvider|apiClient|useUnsavedChanges|AppNotice)(\.jsx|\.js)?$/},args=>({path:path.basename(args.path).replace(/\.(jsx|js)$/,''),namespace:'services'}));builder.onLoad({filter:/.*/,namespace:'services'},args=>({loader:'jsx',resolveDir:path.resolve('frontend'),contents:mocks[args.path]}));
}}]});
const server=createServer((req,res)=>{if(req.url==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].text);return;}res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/bundle.js"></script>');});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
try{
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const width of [1440,390]){
  if(process.argv.includes('--smoke')&&(lang!=='ko'||theme!=='standard'||width!==1440))continue;
  console.log('CHECK target settings',lang,theme,width);
  const page=await browser.newPage({viewport:{width,height:1100},hasTouch:width===390}),errors=[],t=approvalParticipationText[lang],m=managementTargetText[lang];page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
  await page.goto(`http://127.0.0.1:${server.address().port}/?lang=${lang}&theme=${theme}`,{waitUntil:'domcontentloaded'});
  const open=page.getByRole('button',{name:t.title,exact:true});await open.click();const dialog=page.getByRole('dialog');await dialog.getByRole('heading',{name:t.title,exact:true}).waitFor();assert.equal(await dialog.getByRole('tab').count(),0);
  const included=dialog.locator('[data-target-group="false"]'),excluded=dialog.locator('[data-target-group="true"]');await included.getByText('Uyên',{exact:true}).waitFor();
  assert.equal(await included.getByRole('button',{name:m.next,exact:true}).isDisabled(),false);await included.getByRole('button',{name:m.next,exact:true}).click();await included.getByText('Employee 26',{exact:true}).waitFor();
  const search=dialog.getByRole('textbox',{name:t.search,exact:true});await search.fill('nguyen dat');await included.getByText('Nguyễn Đạt',{exact:true}).waitFor();assert.equal(await included.getByText('Uyên',{exact:true}).count(),0);
  await search.fill('E001');const transfer=included.getByRole('button',{name:'Uyên '+m.excluded,exact:true});await transfer.waitFor();if(lang==='ko'&&theme==='standard'&&width===1440){await transfer.press('Space');await page.waitForTimeout(150);await transfer.press('ArrowRight');await page.waitForTimeout(150);await page.keyboard.press('Space');await excluded.getByText('Uy\u00ean',{exact:true}).waitFor();await excluded.getByRole('button',{name:'Uy\u00ean '+m.included,exact:true}).press('Enter');await transfer.waitFor();}if(width===390)await transfer.tap();else await transfer.press('Enter');await excluded.getByText('Uyên',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.writes.length),0);
  await search.fill('E002');await included.getByText('Nguyễn Đạt',{exact:true}).waitFor();await search.fill('uyen');await excluded.getByText('Uyên',{exact:true}).waitFor();
  const save=dialog.getByRole('button',{name:t.save,exact:true});await save.click();await dialog.getByRole('alert').waitFor();await excluded.getByText('Uyên',{exact:true}).waitFor();await dialog.getByRole('button',{name:t.retry,exact:true}).click();await dialog.getByRole('alert').waitFor({state:'hidden'});await save.click();await page.waitForFunction(()=>window.writes.length===2);assert.deepEqual(await page.evaluate(()=>window.writes[1]),{changes:[{id:1,revision:0,excluded:true}]});assert.equal(await page.evaluate(()=>window.apWrites.length),0);
  await dialog.getByRole('button',{name:t.close,exact:true}).click();await open.click();await dialog.locator('[data-target-group="true"]').getByText('Uyên',{exact:true}).waitFor();
  await dialog.getByRole('textbox',{name:t.search,exact:true}).fill('E001');await dialog.locator('[data-target-group="true"]').getByRole('button',{name:'Uyên '+m.included,exact:true}).click();await dialog.getByRole('button',{name:t.close,exact:true}).click();assert.equal(await dialog.isVisible(),true);assert.equal(await page.evaluate(()=>window.discards),1);await page.evaluate(()=>window.allowDiscard=true);await dialog.getByRole('button',{name:t.close,exact:true}).click();await dialog.waitFor({state:'hidden'});
  const payrollTitle=lang==='ko'?'급여 AP 대상 설정':lang==='vi'?'Thiết lập khoản phải trả lương':'Payroll AP settings';await page.getByRole('button',{name:payrollTitle,exact:true}).click();const ap=page.getByRole('dialog'),apSearch=ap.getByRole('textbox',{name:m.search,exact:true});await ap.locator('[data-target-group="true"]').getByText('2026-09',{exact:true}).waitFor();await apSearch.fill('PAY-002');await page.waitForFunction(()=>window.reads.some(url=>url.includes('q=PAY-002')));await ap.locator('[data-target-group="false"]').getByText('2026-10',{exact:true}).waitFor({state:'hidden'});await ap.locator('[data-target-group="true"]').getByRole('button',{name:'2026-09 '+m.included,exact:true}).click();await apSearch.fill('');await ap.locator('[data-target-group="false"]').getByText('2026-09',{exact:true}).waitFor();await ap.getByRole('button',{name:m.save,exact:true}).click();await page.waitForFunction(()=>window.apWrites.length===1);assert.deepEqual((await page.evaluate(()=>window.apWrites[0].rows)).map(({id,revision,snapshotRevision,excluded})=>({id,revision,snapshotRevision,excluded})),[{id:'ap2',revision:2,snapshotRevision:5,excluded:false}]);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS common approval/payroll target panels, name/employee/reference search, pagination, keyboard/touch, explicit save/retry/discard, ko/en/vi and both themes.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
