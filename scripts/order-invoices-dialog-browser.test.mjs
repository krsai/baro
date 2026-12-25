import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
const invoiceExcelFixture=()=>({status:'ISSUED',snapshot:{documentKind:'ORDER',fields:{bankAccountId:'own',bankAccountSnapshot:{bankName:'Bank',accountNumber:'001',accountHolder:'Seller',currencyCode:'USD'},number:'INV',date:'2026-11-29',seller:{name:'Saved Seller'},buyer:{name:'Saved Buyer'}},currencyCode:'USD',total:'780',orders:[{sourceOrderId:'o1',sourceOrderNumber:'PO-1',basisAmount:'780',billingPercentage:'100'}],lines:[{orderId:'o1',quantity:'600',unitPrice:'1.3',amount:'780',description:'Saved item'}]}});
const file=path.resolve('frontend/order-invoices-dialog-test.html');assert.ok(!existsSync(file));
writeFileSync(file,`<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline,Button,TextField}from'@mui/material';import{appThemes}from'/src/theme';import Dialog from'/src/components/OrderInvoicesDialog.jsx';
const params=new URLSearchParams(location.search);function App(){const[open,setOpen]=React.useState(false);return React.createElement(React.Fragment,null,React.createElement(TextField,{'aria-label':'Draft',defaultValue:'Unsaved order'}),React.createElement(Button,{onClick:()=>setOpen(true)},'Open invoices'),open&&React.createElement(Dialog,{orgId:1,orderId:'o1',languageCode:params.get('lang'),canCreate:!params.has('no-create'),onCreate:path=>{window.additionalInvoicePath=path;setOpen(false);},onClose:()=>setOpen(false)}));}createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme:appThemes[params.get('theme')]},React.createElement(CssBaseline),React.createElement(App)));
</script></body></html>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','43521','--strictPort'],{cwd:path.resolve('frontend'),stdio:'inherit'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch('http://127.0.0.1:43521/'+path.basename(file))).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact']){
  const page=await browser.newPage({viewport:{width:1440,height:1000},hasTouch:true});const errors=[],reads=[];let failDetail=false,failList=false;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/utils/apiClient*',r=>r.fulfill({contentType:'application/javascript',body:`export const setRequestContext=()=>{};export const buildQueryString=o=>'?'+new URLSearchParams(o);export async function requestJSON(url){const r=await fetch('/mock'+url);if(!r.ok)throw Error('failed');return r.json();}`}));
  await page.route('**/src/components/AppNotice*',r=>r.fulfill({contentType:'application/javascript',body:"import React from '/node_modules/.vite/deps/react.js';export default function Notice(p){return React.createElement('div',{role:'alert'},p.children,p.action);}"}));
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({activeOrgId:1,activeProfile:{orgRole:"ADMIN"}});'}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAppActions=()=>({showNotification:()=>{}});'}));
  await page.route('**/mock/invoices/issued**',async r=>{
   assert.equal(r.request().method(),'GET');const u=new URL(r.request().url());reads.push(u);
   if(u.pathname.endsWith('/issued')){assert.equal(u.searchParams.get('orderId'),'o1');assert.equal(u.searchParams.get('orgId'),'1');if(failList)return r.fulfill({status:503,body:''});return r.fulfill({json:{orderSummary:[{currencyCode:'USD',orderAmount:'1000',billedAmount:'1050',invoices:[{id:'i1',invoiceNumber:'INV-i1',amount:'600'},{id:'i2',invoiceNumber:'INV-i2',amount:'450'}]}],rows:(u.searchParams.get('page')==='1'?['i3']:['i1','i2']).map(id=>({id,invoiceNumber:'INV-'+id,status:'ISSUED',total:'780',currencyCode:'USD'})),hasMore:u.searchParams.get('page')!=='1'}});}
   if(failDetail){failDetail=false;return r.fulfill({status:503,body:''});}
   const id=u.pathname.split('/').at(-1),invoice=invoiceExcelFixture('ORDER');invoice.id=id;invoice.issuedBankAddresses=id==='i1'?[{id:'own',bankAddress:'12 Main St, Hanoi'}]:[];invoice.invoiceNumber='INV-'+id;invoice.snapshot.fields.number='INV-'+id;invoice.snapshot.lines[0].description='Snapshot '+id;invoice.snapshot.lines=[invoice.snapshot.lines[0],...Array.from({length:40},(_,index)=>({...invoice.snapshot.lines[0],lineKey:'line-'+index,description:'Detail line '+(index+1)}))];return r.fulfill({json:invoice});
  });
  await page.goto('http://127.0.0.1:43521/'+path.basename(file)+'?lang='+lang+'&theme='+theme);
  const additional={ko:'\uCD94\uAC00 \uCCAD\uAD6C\uC11C \uC791\uC131',en:'Create additional invoice',vi:'L\u1eadp h\u00f3a \u0111\u01a1n b\u1ed5 sung'}[lang];
  const url=page.url();await page.getByRole('button',{name:'Open invoices'}).click({timeout:10000}).catch(error=>{throw Error(error.message+' PAGE '+errors.join(';'));});let dialog=page.getByRole('dialog');await dialog.getByText('Snapshot i1',{exact:true}).waitFor({timeout:10000}).catch(async error=>{throw Error(error.message+' PAGE '+errors.join(';')+' BODY '+await page.locator('body').innerText());});
  await dialog.getByText('12 Main St, Hanoi',{exact:true}).waitFor();
  const summary=dialog.locator('[data-order-invoice-summary]');await summary.waitFor();assert.match(await summary.innerText(),/1,000/);assert.match(await summary.innerText(),/1,050/);assert.match(await summary.innerText(),/50\.00/);assert.equal(await dialog.locator('[data-record-row]').first().locator('td').last().locator('[data-table-action="delete"]').count(),1);assert.equal(await dialog.locator('[data-dialog-detail] [data-table-action="delete"]').count(),0);
  const checkPane=async()=>dialog.evaluate(root=>{const content=root.querySelector('.MuiDialogContent-root'),pane=root.querySelector('[data-dialog-detail]'),body=pane.lastElementChild;return {bottom:pane.getBoundingClientRect().bottom,expectedBottom:content.getBoundingClientRect().bottom-parseFloat(getComputedStyle(content).paddingBottom),height:pane.getBoundingClientRect().height,bodyHeight:body.clientHeight,bodyScrollHeight:body.scrollHeight,contentScrollTop:content.scrollTop};});
  const tall=await checkPane();assert.ok(Math.abs(tall.bottom-tall.expectedBottom)<=3,'detail fills the modal body to its lower inset');assert.ok(tall.height>700,'document detail uses available viewport height');assert.ok(tall.bodyScrollHeight>tall.bodyHeight,'long invoice scrolls inside the detail body');
  const paginationGap=()=>dialog.evaluate(root=>Math.abs(root.querySelector('[data-list-pagination]').getBoundingClientRect().bottom-root.querySelector('[data-dialog-detail]').getBoundingClientRect().bottom));
  assert.ok(await paginationGap()<=3,'pagination stays at the bottom');
  await dialog.locator('[data-list-pagination] button').last().click();await dialog.getByText('Snapshot i3',{exact:true}).waitFor();assert.equal(await dialog.getByText('12 Main St, Hanoi').count(),0);
  assert.equal(await dialog.locator('[data-record-row]').count(),1);assert.ok(await paginationGap()<=3,'single-record pagination stays at the bottom');
  await dialog.locator('[data-list-pagination] button').first().click();await dialog.getByText('Snapshot i1',{exact:true}).waitFor();
  await page.setViewportSize({width:1440,height:560});const short=await checkPane();assert.ok(Math.abs(short.bottom-short.expectedBottom)<=3);assert.ok(short.height<tall.height-60,'pane adapts to a shorter viewport');await page.setViewportSize({width:1440,height:1000});
  await dialog.getByRole('button',{name:'INV-i1',exact:true}).click();await dialog.getByText('Snapshot i1',{exact:true}).waitFor();
  failDetail=true;await dialog.getByRole('button',{name:'INV-i2',exact:true}).click();const retry=dialog.locator('[data-dialog-detail] button');await retry.click();await dialog.getByText('Snapshot i2',{exact:true}).waitFor();
  await dialog.getByRole('button',{name:'INV-i1',exact:true}).focus();await page.keyboard.press('Enter');await dialog.getByText('Snapshot i1',{exact:true}).waitFor();
  await page.setViewportSize({width:390,height:844});await dialog.getByRole('button',{name:'INV-i2',exact:true}).tap();await dialog.getByText('Snapshot i2',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  assert.ok(await dialog.locator('input,textarea').evaluateAll(nodes=>nodes.every(n=>n.readOnly)));assert.equal(page.url(),url);
  await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});assert.equal(await page.locator('input').inputValue(),'Unsaved order');await page.getByRole('button',{name:'Open invoices'}).waitFor();
  failList=true;await page.getByRole('button',{name:'Open invoices'}).click();dialog=page.getByRole('dialog');await dialog.locator('[data-dialog-record-list] button').click({trial:true});failList=false;await dialog.locator('[data-dialog-record-list] button').click();await dialog.getByText('Snapshot i1',{exact:true}).waitFor();
  await dialog.getByRole('button',{name:additional,exact:true}).click();await dialog.waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>window.additionalInvoicePath),'/invoices/new/order/o1');assert.equal(await page.locator('input').inputValue(),'Unsaved order');
  await page.goto(url+'&no-create');await page.getByRole('button',{name:'Open invoices'}).click();await page.getByRole('dialog').getByText('Snapshot i1',{exact:true}).waitFor();assert.equal(await page.getByRole('dialog').getByRole('button',{name:additional,exact:true}).isDisabled(),true);assert.equal(await page.evaluate(()=>window.additionalInvoicePath),undefined);
  assert.deepEqual(errors,[]);assert.ok(reads.length>=5);await page.close();
 }
 const source=readFileSync('frontend/src/pages/App/order/OrderList.jsx','utf8');assert.ok(source.includes('<OrderInvoiceAction '));assert.ok(!source.includes("navigateToPath('/invoices?orderId='+encodeURIComponent(order.id))"));
 console.log('Order invoice modal: scoped snapshots, read-only, retry, keyboard/touch, themes/languages, draft preservation passed.');
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
