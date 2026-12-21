import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {shippingText} from '../frontend/src/constants/shippingRequests.js';
import {freightText} from '../frontend/src/constants/freight.js';
import {changeApprovalText} from '../frontend/src/constants/changeApprovals.js';
import {approvalVacancyText} from '../frontend/src/constants/approvalVacancy.js';
const fixture='frontend/shipping-write-approval-test.html',port=43581;
assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import{createAppTheme}from'/src/theme';import Editor from'/src/components/FreightJobEditor';import ChangeApprovalDialog from'/src/components/ChangeApprovalDialog';import Dialog from'/src/components/AppDialog';import{shippingText}from'/src/constants/shippingRequests';import{freightText}from'/src/constants/freight';import PageDialogProvider from'/src/components/PageDialogProvider';import'/src/styles/form.css';
const q=new URLSearchParams(location.search),lang=q.get('lang'),update=q.get('operation')==='UPDATE';
const initial={...(update?{id:'job1',number:'JOB-1',version:7}:{}),clientKey:'approval-editor-client',mode:'ROAD',service:'GENERAL',customerId:11,forwarderOrgId:9,data:{cargoSchemaVersion:0,incoterms:'EXW',origin:'Factory',destination:'Buyer',cargo:'Garments',quantity:'1',weightKg:'10',cbm:'1',unit:'PKG',customerRole:'shipper',shipperId:11,consigneeId:12,shipperParty:{name:'Sender'},consigneeParty:{name:'Buyer'},workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'},routeLocations:{ORIGIN_DOOR:'Factory',DESTINATION_DOOR:'Buyer'},remark:'Original remark'}};
window.original=JSON.parse(JSON.stringify(initial));window.commits=[];
function Root(){const[open,setOpen]=React.useState(true),approval=React.useRef(null);if(!open)return null;const editor=React.createElement(Editor,{initial,orgId:7,embedded:update,prepareApproval:value=>approval.current.prepare(value),t:{...freightText[lang],...shippingText[lang]},customerMode:q.get('customer')==='1',options:{forwarder:{id:9,name:'Forwarder'},self:{id:11,name:'Sender'},customers:[{id:11,name:'Sender'},{id:12,name:'Buyer'}]},name:p=>p.name,onClose:()=>setOpen(false),onSave:async(value,result)=>{window.commits.push({value,approval:result});setOpen(false);return result.result;}});return React.createElement(React.Fragment,null,React.createElement(ChangeApprovalDialog,{ref:approval,orgId:7,languageCode:lang}),update?React.createElement(Dialog,{open:true,fullWidth:true,maxWidth:'lg'},editor):editor);}
createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(ThemeProvider,{theme:createAppTheme(q.get('theme'))},React.createElement(CssBaseline),React.createElement(PageDialogProvider,null,React.createElement(Root)))));
</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${fixture.split('/').at(-1)}`)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const width of [1440,390]){
  if(process.argv.includes('--english-only')&&lang!=='en')continue;
  const page=await browser.newPage({viewport:{width,height:1050},hasTouch:width===390}),errors=[],previews=[],writes=[],direct=[];
  page.setDefaultTimeout(20000);page.on('pageerror',error=>errors.push(error.message));
  const operation=width===390?'UPDATE':'CREATE',customer=theme==='standard',automatic=theme==='compact',t={...freightText[lang],...shippingText[lang]},c=changeApprovalText[lang];
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  await page.route('**/src/context/LanguageContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/AuthContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:"export const useAuth=()=>({activeOrgId:7,activeOrgType:'SERVICE'});"}));
  await page.route('**/src/context/AppContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:'const noop=()=>{};export const useAppActions=()=>({showNotification:noop,setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop});'}));
  await page.route('**/text-acronyms*',route=>route.fulfill({headers,json:{revision:0,entries:[]}}));
  await page.route('**/expense-units*',route=>route.fulfill({headers,json:[]}));
  await page.route('**/approval-action-settings?*',route=>route.fulfill({headers,json:{grades:[],settings:{}}}));
  await page.route('**/change-approval-preview?*',route=>{if(route.request().method()==='OPTIONS')return route.fulfill({headers});previews.push(route.request().postDataJSON());return route.fulfill({headers,json:{complete:true,drafter:{id:10,name:'Author'},stages:automatic?[{key:'final-self',role:'ADMIN',employeeId:10,name:'Author',candidates:[{id:10,name:'Author'}]}]:[{key:'step1',role:'ADMIN',employeeId:20,name:'Approver',candidates:[{id:20,name:'Approver'}]}],policy:{menu:'SHIPPING',operation,autoApproved:automatic,resolvedStages:[{employeeId:automatic?10:20,role:'ADMIN'}]}}});});
  await page.route('**/change-approval-requests?*',route=>{if(route.request().method()==='OPTIONS')return route.fulfill({headers});writes.push(route.request().postDataJSON());return writes.length===1?route.fulfill({headers,status:503,json:{error:'TEMPORARY'}}):route.fulfill({headers,json:{id:'approval1',status:automatic?'APPROVED':'PENDING',...(automatic?{result:{id:'job1',version:operation==='UPDATE'?8:1}}:{})}});});
  await page.route('**/freight/transport-jobs*',route=>{direct.push(route.request().method());return route.fulfill({headers,status:500,json:{error:'DIRECT_WRITE_FORBIDDEN'}});});
  await page.goto(`http://127.0.0.1:${port}/${fixture.split('/').at(-1)}?lang=${lang}&theme=${theme}&operation=${operation}&customer=${customer?1:0}`);
  const editor=page.locator('[data-testid="shipping-editor"],[data-testid="shipping-detail-form"]'),remark=editor.getByRole('textbox',{name:new RegExp('^'+t.remark+'$','iu')});await remark.fill('First Proposal');
  const save=editor.getByRole('button',{name:t.save,exact:true}),activate=async target=>width===390?target.tap():theme==='compact'?(await target.focus(),target.press('Enter')):target.click();
  const approvalDialog=()=>page.getByRole('dialog').filter({has:page.getByRole('textbox',{name:c.reason,exact:false})});
  await activate(save);let dialog=approvalDialog();await dialog.waitFor();await dialog.getByRole('button',{name:c.cancel,exact:true}).click();await dialog.waitFor({state:'hidden'}).catch(async error=>{console.error(JSON.stringify({lang,theme,width,writes,errors,dialogs:await page.getByRole('dialog').allTextContents()}));throw error;});assert.equal(writes.length,0);assert.equal(await remark.inputValue(),'First Proposal');
  await remark.fill('Changed After Cancel');await activate(save);dialog=approvalDialog();await dialog.waitFor();
  if(automatic)await dialog.getByText(approvalVacancyText[lang].automatic,{exact:true}).waitFor();
  await dialog.getByRole('textbox',{name:c.reason,exact:false}).fill('Reviewed transport change');await dialog.getByRole('button',{name:c.request,exact:true}).click();
  await dialog.getByRole('button',{name:c.retry,exact:true}).waitFor();assert.equal(await dialog.getByRole('button',{name:c.cancel,exact:true}).isDisabled(),true);
  await dialog.getByRole('button',{name:c.retry,exact:true}).click();await editor.waitFor({state:'hidden'});
  assert.deepEqual(writes[0],writes[1]);assert.equal(writes[0].operation,operation);assert.equal(writes[0].payload.entry,customer?'CUSTOMER':'FORWARDER');assert.equal(writes[0].payload.input.data.remark,'Changed After Cancel');
  assert.equal(previews.at(-1).payload.input.data.remark,'Changed After Cancel');assert.equal(await page.evaluate(()=>window.commits.length),1);assert.equal(await page.evaluate(()=>window.original.data.remark),'Original remark');assert.deepEqual(direct,[]);assert.deepEqual(errors,[]);
  await page.close();console.log('PASS shipping write approval, cancellation, preserved proposal and exact retry',operation,lang,theme,width);
 }
}finally{await browser?.close();server.kill();if(existsSync(fixture))unlinkSync(fixture);}
