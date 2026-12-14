import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {writeFileSync,unlinkSync,existsSync} from 'node:fs';
import {chromium} from 'playwright-core';
const file='frontend/bl-independent-import-test.html',port=43579;
assert.ok(!existsSync(file));
writeFileSync(file,`<html><meta charset="utf-8"><div id="root"></div><script type="module">
import React,{useState} from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider}from'@mui/material';import{appThemes}from'/src/theme';import Documents from '/src/components/ShippingWorkDocuments';import Bills from '/src/components/ShippingBills';
const job={id:'job1',version:1,mode:'SEA',service:'GENERAL',receiptStatus:'ACCEPTED',status:'DRAFT',bills:[],data:{shipper:'SENDER',consignee:'BUYER',cargo:'Original cargo'}};
import {MemoryRouter} from 'react-router-dom';
function App(){const[editor,setEditor]=useState(null);return React.createElement(MemoryRouter,null,React.createElement(ThemeProvider,{theme:appThemes.standard},React.createElement(Documents,{job,orgId:7,languageCode:'ko',toolbar:true,onCreate:(kind,master)=>setEditor({kind,master})}),editor&&React.createElement(Bills,{key:editor.kind,job,orgId:7,languageCode:'ko',documentOnly:true,initialKind:editor.kind,initialMasterId:editor.master,onBillSaved:()=>setEditor(null)})))};createRoot(document.getElementById('root')).render(React.createElement(App));
</script></html>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});
let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/bl-independent-import-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],writes=[],queue=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});page.on('dialog',d=>d.accept());
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({activeOrgId:7,activeOrgType:"SERVICE"});'}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'ko'});export const useLanguage=()=>({languageCode:'ko'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const a={showNotification(){},setUnsavedChangesGuard(){},clearUnsavedChangesGuard(){},markTabChanged(){},clearTabChanged(){},navigateToPath(){}};export const useAppActions=()=>a;'}));
  await page.route('**/text-acronyms',r=>r.fulfill({json:{revision:0,entries:[]}}));
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  await page.route('**/freight/**',async route=>{
   const req=route.request(),path=new URL(req.url()).pathname;
   if(req.method()==='OPTIONS')return route.fulfill({headers});
   if(path.endsWith('/bl-imports')){
    if(req.method()==='POST'){const body=req.postDataJSON();queue.push({...body,status:'PENDING'});return route.fulfill({headers,json:{id:body.id,status:'PENDING'}});}
    return route.fulfill({headers,json:{rows:queue}});
   }
   if(path.endsWith('/bills')&&req.method()==='POST'){const body=req.postDataJSON();writes.push(body);return route.fulfill({headers,json:{...body,version:1}});}
   return route.fulfill({headers,json:{rows:[]}});
  });
  await page.goto(`http://127.0.0.1:${port}/bl-independent-import-test.html`);
  await page.getByRole('button',{name:'Master BL 추가',exact:true}).click();
  await page.locator('[name=billNumber]').waitFor();assert.equal(await page.getByRole('dialog').count(),0);
  assert.equal(await page.getByText('등록 방식 다시 선택',{exact:true}).count(),0);assert.equal(writes.length,0);
  await page.getByRole('button',{name:'House BL 추가',exact:true}).click();
  await page.getByRole('button',{name:'외부 BL · AI 분석',exact:true}).click();
  await page.locator('input[type=file]').setInputFiles({name:'received.txt',mimeType:'text/plain',buffer:Buffer.from('HBL EXTERNAL-123 Fabric')});
  await page.getByText('received.txt · 분석 대기',{exact:true}).waitFor();assert.equal(writes.length,0);
  queue[0].status='READY';queue[0].result={number:'EXTERNAL-123',issuer:'Received issuer',data:{cargo:'Received Fabric',quantity:'13',weightKg:'168.5'}};
  await page.getByRole('button',{name:'입력에 적용',exact:true}).waitFor({timeout:12000});
  await page.getByRole('button',{name:'입력에 적용',exact:true}).click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  assert.equal(await page.locator('[name=billNumber]').inputValue(),'EXTERNAL-123');
  assert.equal(await page.locator('[name=cargo]').inputValue(),'Received Fabric');assert.equal(writes.length,0);
  await page.getByRole('button',{name:'저장',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('[data-shipping-bills]'));
  assert.equal(writes.length,1);assert.equal(writes[0].kind,'HOUSE');assert.equal(writes[0].number,'EXTERNAL-123');assert.equal(writes[0].masterId,null);assert.equal(writes[0].data.sourceImportId,queue[0].id);
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Independent Master/House creation and queued import review passed on desktop/mobile.');
}finally{await browser?.close();server.kill();unlinkSync(file);}
