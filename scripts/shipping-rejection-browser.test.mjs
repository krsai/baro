import {changeApprovalText} from '../frontend/src/constants/changeApprovals.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {shippingText} from '../frontend/src/constants/shippingRequests.js';
import {approvalVacancyText} from '../frontend/src/constants/approvalVacancy.js';
const file='frontend/shipping-rejection-test.html',port=43573;
assert.ok(!existsSync(file));
writeFileSync(file,`<html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter,Routes,Route,useNavigate}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import{createAppTheme}from'/src/theme';const theme=createAppTheme(new URLSearchParams(location.search).get('theme')||'standard');import Page from'/src/pages/App/ShippingRequests';import PageDialogProvider from'/src/components/PageDialogProvider';import'/src/styles/form.css';
function Root(){window.nav=useNavigate();return React.createElement(PageDialogProvider,null,React.createElement('button',{onClick:()=>window.nav('/shipping')},'List'),React.createElement(Routes,null,React.createElement(Route,{path:'/shipping',element:React.createElement(Page)}),React.createElement(Route,{path:'/shipping/:jobId',element:React.createElement(Page)})));}createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,{initialEntries:['/shipping']},React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(Root))));
</script></html>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/shipping-rejection-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact'])for(const width of [1440,390])for(const orgType of ['SERVICE','BRAND']){
  const page=await browser.newPage({viewport:{width,height:1050},hasTouch:width===390}),errors=[],writes=[],t=shippingText[lang];page.setDefaultTimeout(20000);page.setDefaultNavigationTimeout(60000);page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useAuth=()=>({activeOrgId:7,activeOrgType:'${orgType}'});`}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const a={showNotification(){},setUnsavedChangesGuard(){},clearUnsavedChangesGuard(){},markTabChanged(){},clearTabChanged(){},navigateToPath(path){window.nav(path);},closeTab(id){window.closedTab=id;}};export const useAppActions=()=>a;'}));
  await page.route('**/text-acronyms',r=>r.fulfill({json:{revision:0,entries:[]}}));
  const job={id:'job1',number:'JOB-000001',orgId:7,requestCreatedByOrgId:7,mode:'ROAD',receiptStatus:'ACCEPTED',status:'DRAFT',version:1,bills:[],documents:[],data:{customer:{id:11,name:'CUSTOMER'},origin:'Hanoi',destination:'Seoul',shipper:'Sender',consignee:'Buyer',cargo:'Garment'}};
  let deleted=false,failDelete=true,automatic=false;const c=changeApprovalText[lang];
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,DELETE,OPTIONS','Access-Control-Allow-Headers':'*'};
  await page.route('**/freight/**',async r=>{const req=r.request();if(req.method()==='OPTIONS')return r.fulfill({headers});const p=new URL(req.url()).pathname.split('/freight/')[1];let json;
   if(p==='options')json=[];else if(p==='transport-jobs/options')json={forwarder:{id:7,name:'DEX'},employees:[],currencies:[]};else if(p==='transport-jobs')json={rows:deleted?[]:[job],total:deleted?0:1};else if(p==='transport-jobs/job1')json=job;else throw Error('Unexpected '+p);return r.fulfill({headers,json});});
  await page.route('**/shipping-requests/job1*',async r=>{const req=r.request();if(req.method()==='OPTIONS')return r.fulfill({headers});const body=req.postDataJSON();writes.push({method:req.method(),body});
   assert.fail('The transport list must not call the direct DELETE endpoint');
   if(failDelete){failDelete=false;return r.fulfill({headers,status:503,json:{error:'TEMPORARY'}});}deleted=true;return r.fulfill({headers,json:{id:job.id,deleted:true}});});
  if(orgType==='BRAND')await page.route('**/shipping-requests**',async r=>{
   const req=r.request(),path=new URL(req.url()).pathname;if(req.method()==='OPTIONS')return r.fulfill({headers});
   if(req.method()==='DELETE'){writes.push({method:'DELETE',body:req.postDataJSON()});if(failDelete){failDelete=false;return r.fulfill({headers,status:503,json:{error:'TEMPORARY'}});}deleted=true;return r.fulfill({headers,json:{id:job.id,deleted:true}});}
   return r.fulfill({headers,json:path.endsWith('/options')?{self:{id:7,name:'BRAND'},customers:[],forwarders:[]}:[...(deleted?[]:[{...job,company:'DEX',receiptStatus:'ACCEPTED',request:{mode:'ROAD',status:'DRAFT',data:job.data}}])]});
  });
  await page.route('**/approval-action-settings?**',r=>r.fulfill({headers,json:{grades:[],settings:{}}}));
  await page.route('**/change-approval-preview?**',r=>r.fulfill({headers,json:{complete:true,drafter:{id:8,name:'Requester'},stages:automatic?[]:[{key:'step1',role:'ADMIN',gradeId:null,employeeId:9,name:'Approver',candidates:[{id:9,name:'Approver'}]}],policy:{menu:'SHIPPING',operation:'DELETE',resolvedStages:[{employeeId:automatic?8:9,role:'ADMIN',gradeId:null}],autoApproved:automatic,exemptionReason:automatic?'FINAL_DRAFTER':undefined}}}));
  await page.route('**/change-approval-requests?**',r=>{const req=r.request();writes.push({method:req.method(),body:req.postDataJSON()});if(failDelete){failDelete=false;return r.fulfill({headers,status:503,json:{error:'TEMPORARY'}});}if(automatic)deleted=true;return r.fulfill({headers,json:{id:'approval-1',status:automatic?'APPROVED':'PENDING',...(automatic?{result:{id:job.id,deleted:true}}:{})}});});
  await page.goto(`http://127.0.0.1:${port}/shipping-rejection-test.html?theme=${theme}`);
  const row=page.locator('[data-shipping-row=job1]');await row.waitFor();assert.ok((await row.locator('td').first().textContent()).includes(t.ACCEPTED));
  const remove=row.getByRole('button',{name:t.deleteUnused+' '+job.number,exact:true});
  assert.equal(await remove.isDisabled(),false);assert.equal(await page.locator('[data-shipping-reject]').count(),0);
  const activate=async target=>{if(width===390)await target.tap();else if(theme==='compact'){await target.focus();await target.press('Enter');}else await target.click();};
  await activate(remove);let dialog=page.getByRole('dialog');await dialog.getByRole('button',{name:c.cancel,exact:true}).click();assert.equal(writes.length,0);
  await activate(remove);dialog=page.getByRole('dialog');await dialog.getByRole('textbox',{name:c.reason,exact:false}).fill('Duplicate transport');
  await dialog.getByRole('button',{name:c.request,exact:true}).click();await dialog.getByRole('button',{name:c.retry,exact:true}).waitFor();assert.equal(deleted,false);assert.ok(await row.isVisible());
  await dialog.getByRole('button',{name:c.retry,exact:true}).click();await dialog.waitFor({state:'hidden'});assert.ok(await row.isVisible(),'a pending deletion request does not remove the transport');assert.equal(deleted,false);
  assert.deepEqual(writes[0],writes[1]);assert.ok(writes.every(write=>write.method==='POST'&&write.body.menu==='SHIPPING'&&write.body.operation==='DELETE'));assert.equal(job.receiptStatus,'ACCEPTED');assert.deepEqual(errors,[]);
  automatic=true;await activate(remove);dialog=page.getByRole('dialog');
  await dialog.getByText(approvalVacancyText[lang].automatic,{exact:true}).waitFor();
  assert.equal(await dialog.getByRole('combobox').count(),0,'final drafter never needs to find another approver');
  await dialog.getByRole('textbox',{name:c.reason,exact:false}).fill('Final drafter deletion');
  await dialog.getByRole('button',{name:c.request,exact:true}).click();await dialog.waitFor({state:'hidden'});
  await row.waitFor({state:'hidden'});assert.equal(deleted,true);assert.deepEqual(errors,[]);
  await page.reload();await row.waitFor({state:'hidden'});
  await page.close();console.log('PASS transport deletion approval, final drafter, cancel, pending-source preservation and exact retry',lang,theme,width,orgType);

 }
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
