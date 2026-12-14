import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {evidenceInputText} from '../frontend/src/constants/evidenceInput.js';
import {documentEvidenceText} from '../frontend/src/utils/documentEvidence.mjs';
import {evidenceAttachmentText} from '../frontend/src/utils/evidenceAttachments.mjs';
import {linkedEvidenceText} from '../frontend/src/utils/linkedLedgerEvidence.mjs';

const fixture='frontend/linked-ledger-evidence-acceptance.html',port=43469;
assert.ok(!existsSync(fixture));
const path='/nas-evidence/550e8400-e29b-41d4-a716-446655440000/receipt.pdf';
writeFileSync(fixture,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import {ThemeProvider,Button} from '@mui/material';import theme from '/src/theme';import Review from '/src/components/LedgerEvidenceReview';import DocumentEvidenceFiles from '/src/components/DocumentEvidenceFiles';import LedgerAppEvidencePicker from '/src/components/LedgerAppEvidencePicker';import {uploadDeferredEvidence} from '/src/utils/deferredEvidence.mjs';import {requestJSON,setRequestContext} from '/src/utils/apiClient';setRequestContext({accessToken:'test',userEmail:'test@example.test',orgId:1});
const lang=new URLSearchParams(location.search).get('lang'),file={path:${JSON.stringify(path)},reference:'REF'};
function App(){const [mode,setMode]=React.useState('expense'),[files,setFiles]=React.useState(null),[pickerMode,setPickerMode]=React.useState(null),[readOnly,setReadOnly]=React.useState(false);const modal=new URLSearchParams(location.search).has('modal');const rows=mode==='expense'?[{entryKind:'BANK',evidenceType:'EXPENSE',expenseItems:[{itemId:'cost-a'}]}]:mode==='invoice'?[{entryKind:'BANK',evidenceType:'INVOICE',document:{id:'invoice-a'}}]:[];return React.createElement(ThemeProvider,{theme},pickerMode&&React.createElement(LedgerAppEvidencePicker,{orgId:1,languageCode:lang,editingEntryId:pickerMode==='detail'?'ledger-a':undefined,linkedRows:rows,directFiles:[file],onClose:()=>setPickerMode(null),onSelectMany:()=>{}}),React.createElement(Button,{onClick:()=>setPickerMode('detail')},'Existing app documents'),React.createElement(Button,{onClick:()=>setPickerMode('new')},'New app documents'),React.createElement(Button,{onClick:()=>setReadOnly(true)},'Read only'),React.createElement(Button,{onClick:()=>setMode('invoice')},'Invoice mode'),React.createElement(Button,{onClick:()=>setMode('empty')},'Unlink'),React.createElement(Button,{onClick:()=>setMode('expense')},'Expense mode'),React.createElement(Button,{onClick:async()=>{setFiles(await uploadDeferredEvidence(files||[],body=>requestJSON('/evidence-attachments?orgId=1&purpose=EXPENSE',{method:'POST',body:JSON.stringify(body)})));}},'Save files'),React.createElement(DocumentEvidenceFiles,{deferUpload:modal,disabled:readOnly,orgId:1,purpose:new URLSearchParams(location.search).has('modal')?'EXPENSE':'BANK_LEDGER',value:modal&&files!==null?files:mode==='expense'?[file,{path:'C:/Evidence/old.pdf',reference:'OLD'},{path:'D:/Other/second.pdf',reference:'SECOND'}]:[],previous:[file,{path:'C:/Evidence/old.pdf',reference:'OLD'},{path:'D:/Other/second.pdf',reference:'SECOND'}],onChange:setFiles,languageCode:lang,renderHeader:actions=>React.createElement('header',null,actions),reviewAction:React.createElement(Review,{orgId:1,rows,directFiles:mode==='expense'?[file]:[],languageCode:lang})}));}createRoot(document.getElementById('root')).render(React.createElement(App));</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/linked-ledger-evidence-acceptance.html`)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),t=linkedEvidenceText[lang],errors=[];page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(10000);page.setDefaultNavigationTimeout(60000);
  await page.route('**/src/components/AppNotice.jsx*',route=>route.fulfill({contentType:'application/javascript',body:"import React from '/node_modules/.vite/deps/react.js';export default function Notice({children,action}){return React.createElement('div',{role:'alert'},React.createElement('span',null,children),action);}"}));
  await page.route('**/src/context/AppContext.jsx*',route=>route.fulfill({contentType:'application/javascript',body:'export const useAppActions=()=>({navigateToPath:path=>{window.destination=path;}});'}));
  const json=(route,value,status=200)=>route.fulfill({status,headers:{'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS'},body:JSON.stringify(value)});
  await page.route('**/text-acronyms*',route=>json(route,{revision:0,entries:[]}));
  let fail=false,downloads=0;
  await page.route('**/bank-ledger/evidence/linked*',route=>{
   if(fail)return json(route,{error:'FAILED'},500);
   const url=new URL(route.request().url());assert.equal(url.searchParams.get('orgId'),'1');
   const invoice=JSON.parse(url.searchParams.get('invoiceIds'));
   if(invoice.length)return json(route,{documents:[{kind:'INVOICE',id:'invoice-a',number:'INV-A',appDocument:true,status:'ISSUED',sourcePath:'/invoices/invoice-a',files:[]}]});
   assert.deepEqual(JSON.parse(url.searchParams.get('expenseItemIds')),['cost-a']);
   return json(route,{documents:[{kind:'EXPENSE',id:1,number:'EXP-A',status:'APPROVED',sourcePath:'/outsourcing-record/edit/request/1',files:[{path,reference:'REF'}]}]});
  });
  await page.route('**/evidence-attachments/status*',route=>json(route,{configured:true}));
  await page.route('**/evidence-attachments/*/content*',route=>{downloads++;return json(route,{fileName:'receipt.pdf',contentType:'application/pdf',contentBase64:'JVBERi0xLjcK'});});
  await page.goto(`http://127.0.0.1:${port}/linked-ledger-evidence-acceptance.html?lang=${lang}`);
  await page.getByRole('button',{name:t.view+' (1)',exact:true}).click();let dialog=page.getByRole('dialog');
  assert.equal(await dialog.getByText('receipt.pdf',{exact:true}).count(),1,'same direct/inherited file appears once');
  assert.equal(await dialog.getByText(t.direct,{exact:true}).count(),1);await dialog.locator('[data-linked-expense-document]').getByText(t.EXPENSE+' · EXP-A',{exact:false}).waitFor();
  const download=page.waitForEvent('download');await dialog.getByRole('button',{name:t.download,exact:true}).click();await download;assert.equal(downloads,1);
  await page.keyboard.press('Escape');await page.getByRole('button',{name:'Invoice mode',exact:true}).click();
  await page.getByRole('button',{name:t.view+' (1)',exact:true}).click();dialog=page.getByRole('dialog');await dialog.getByText(t.INVOICE+' · INV-A',{exact:true}).waitFor();assert.equal(await dialog.getByText(t.empty,{exact:true}).count(),0);
  await dialog.getByRole('button',{name:t.open,exact:true}).click();assert.equal(await page.evaluate(()=>window.destination),'/invoices/invoice-a');
  await page.getByRole('button',{name:'Unlink',exact:true}).click();await page.getByRole('button',{name:t.view+' (0)',exact:true}).click();dialog=page.getByRole('dialog');await dialog.getByText(t.empty,{exact:true}).waitFor();await page.keyboard.press('Escape');
  fail=true;await page.getByRole('button',{name:'Expense mode',exact:true}).click();await page.getByRole('button',{name:t.view,exact:true}).click();dialog=page.getByRole('dialog');await dialog.getByText(t.failed,{exact:true}).waitFor();assert.equal(await dialog.getByText(t.empty,{exact:true}).count(),0);
  fail=false;await dialog.getByRole('button',{name:t.retry,exact:true}).click();await dialog.getByText('receipt.pdf',{exact:true}).waitFor();
  await page.route('**/bank-ledger/evidence/search*',route=>json(route,{documents:[...Array.from({length:21},(_,i)=>({id:i+100,reference:'OTHER-'+i,payee:'Other',amount:'1',remaining:'1',currencyCode:'USD'})),{id:1,selectionKey:'EXPENSE:1:USD',reference:'EXP-A',payee:'Supplier',amount:'10',remaining:'10',currencyCode:'USD',items:[{id:'cost-a',description:'Original expense',amount:'10',remaining:'10'}]}]}));
  await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});await page.getByRole('button',{name:'Existing app documents',exact:true}).click();
  const finder=page.locator('[data-lookup-dialog]');await finder.getByText('receipt.pdf',{exact:true}).waitFor();
  assert.equal(await finder.getByRole('button',{name:new RegExp('^'+t.view)}).count(),0);
  assert.equal(await finder.getByText('receipt.pdf',{exact:true}).count(),1);
  const popupEvent=page.waitForEvent('popup');await finder.getByRole('button',{name:t.openFile,exact:true}).click();const popup=await popupEvent;await popup.waitForURL(url=>url.protocol==='blob:');await popup.close();
  await finder.locator('tbody tr[data-lookup-active="true"]').waitFor();
  await page.keyboard.press('Escape');await finder.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'New app documents',exact:true}).click();await finder.waitFor();assert.equal(await finder.locator('[data-ledger-evidence-review]').count(),0);await page.keyboard.press('Escape');await finder.waitFor({state:'hidden'});
  await page.goto(`http://127.0.0.1:${port}/linked-ledger-evidence-acceptance.html?lang=${lang}&modal=1`);
  const u=evidenceInputText[lang],d=documentEvidenceText[lang],a=evidenceAttachmentText[lang];
  assert.equal(await page.locator('[data-document-evidence]').count(),0);
  await page.locator('[data-evidence-input-action]').click();
  const evidencePanel=page.locator('[data-evidence-popover]');await evidencePanel.waitFor();
  assert.equal(await page.locator('.MuiDialog-paper').count(),0,'main button opens a compact anchored list without an intermediate modal');
  assert.equal(await evidencePanel.getByRole('button',{name:d.add,exact:true}).count(),0);
  await evidencePanel.getByText('receipt.pdf',{exact:true}).waitFor();
  assert.equal(await evidencePanel.getByText(a.saved,{exact:true}).count(),0,'saved files do not add a status row');
  const receiptRow=evidencePanel.locator('[data-evidence-file-row]').filter({hasText:'receipt.pdf'});
  await receiptRow.getByRole('button',{name:a.details,exact:true}).click();
  assert.equal(await receiptRow.getByRole('textbox',{name:d.reference,exact:true}).count(),0,'file details do not expose reference input');
  assert.equal(await receiptRow.locator('[data-evidence-split]').count(),1,'split settings remain available');
  await receiptRow.getByRole('button',{name:a.details,exact:true}).click();
  assert.equal(await evidencePanel.locator('[data-evidence-file-row]').filter({hasText:'C:/Evidence/old.pdf'}).getByRole('button',{name:a.details,exact:true}).count(),0,'legacy file without split settings has no empty details');
  assert.equal(await evidencePanel.getByText('C:/Evidence/old.pdf',{exact:true}).count(),1);
  assert.equal(await evidencePanel.getByRole('menuitem',{name:u.localAction,exact:true}).count(),0);assert.equal(await evidencePanel.getByRole('menuitem',{name:u.appAction,exact:true}).count(),0);assert.equal(await evidencePanel.getByRole('menuitem').count(),1);
  await evidencePanel.locator('[data-evidence-file-row]').filter({hasText:'receipt.pdf'}).getByRole('button',{name:d.remove,exact:true}).click();
  assert.equal(await evidencePanel.locator('[data-evidence-removed]').count(),1);await evidencePanel.getByRole('button',{name:a.restore,exact:true}).click();assert.equal(await evidencePanel.locator('[data-evidence-removed]').count(),0);assert.ok((await evidencePanel.locator('[data-evidence-file-row]').first().innerText()).includes('receipt.pdf'),'undo restores the saved order and avoids a false evidence change');
  let uploads=0;await page.route('**/evidence-attachments?**',route=>{if(route.request().method()==='OPTIONS')return json(route,{});uploads++;const body=route.request().postDataJSON();return json(route,{path:'/nas-evidence/'+body.clientKey+'/'+encodeURIComponent(body.fileName),reference:''});});
  const uploadChoice=page.waitForEvent('filechooser');await evidencePanel.getByRole('menuitem',{name:u.nasAction,exact:true}).click();await (await uploadChoice).setFiles([{name:'staged.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7')},{name:'discarded.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7')}]);
  await evidencePanel.getByText('staged.pdf',{exact:true}).waitFor();assert.equal(uploads,0);
  await evidencePanel.locator('[data-evidence-file-row]').filter({hasText:'discarded.pdf'}).getByRole('button',{name:d.remove,exact:true}).click();assert.equal(await evidencePanel.getByText('discarded.pdf',{exact:true}).count(),0);assert.equal(uploads,0);
  const bounds=await evidencePanel.boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  await evidencePanel.getByRole('button',{name:u.confirm,exact:true}).click();await evidencePanel.waitFor({state:'hidden'});assert.equal(await page.locator('[data-document-evidence]').count(),0);assert.equal(uploads,0,'confirm closes the selection without uploading');
  const savedUpload=page.waitForResponse(response=>response.url().includes('/evidence-attachments?')&&response.request().method()==='POST');await page.getByRole('button',{name:'Save files',exact:true}).click();await savedUpload;await page.waitForFunction(()=>document.querySelector('[data-evidence-input-action]')?.textContent.includes('(4)'));assert.equal(uploads,1);
  await page.getByRole('button',{name:'Read only',exact:true}).click();await page.locator('[data-evidence-input-action]').click();await evidencePanel.waitFor();
  assert.equal(await evidencePanel.getByRole('menuitem',{name:u.nasAction,exact:true}).getAttribute('aria-disabled'),'true');assert.equal(await evidencePanel.getByRole('button',{name:d.remove,exact:true}).first().isDisabled(),true);await page.keyboard.press('Escape');await evidencePanel.waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS merged evidence, NAS download, app invoice, unlink, error/retry ko/en/vi desktop/mobile');
}finally{await browser?.close();server.kill();unlinkSync(fixture);}
