import assert from 'node:assert/strict';
import {writeFileSync,unlinkSync,existsSync} from 'node:fs';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {expensePaymentText} from '../frontend/src/constants/expensePaymentSchedule.js';
const html='frontend/expense-payment-schedule-test.html',jsx='frontend/expense-payment-schedule-test.jsx';
writeFileSync(html,'<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/expense-payment-schedule-test.jsx"></script>');
writeFileSync(jsx,`import React from 'react';import {createRoot} from 'react-dom/client';import {ThemeProvider,CssBaseline,Stack,Button} from '@mui/material';import theme from '/src/theme';import Line from '/src/components/ExpenseRequestLine';import {ExpensePaymentScheduleView} from '/src/components/ExpensePaymentSchedule';import Grid from '/src/components/LedgerEntryGrid';import {syncSingleExpenseAllocations} from '/src/utils/ledgerExpenseAllocation.mjs';import {EXPENSE_REQUEST_TEXT} from '/src/constants/expenseRequest';import {newExpenseLine,expenseLinePayload} from '/src/utils/expenseRequest.mjs';import {paymentScheduleError} from '/src/utils/expensePaymentSchedule.mjs';
const lang=new URLSearchParams(location.search).get('lang');
function App(){const[items,setItems]=React.useState([1,2].map(index=>({...newExpenseLine(),key:'line'+index,currency:'VND',quantity:'1',unitPrice:'100000000',vatRate:'0'})));const[locked,setLocked]=React.useState(false);const[bank,setBank]=React.useState([{clientKey:'bank1',entryKind:'BANK',accountId:'account1',direction:'OUT',amount:'',purpose:'',accountingCodeId:'',evidenceType:'EXPENSE',expenseItems:[],document:{id:1,reference:'EXP-1',paymentSchedule:[{id:'advance3',expenseItemId:'cost3',label:'Advance',scheduledDate:'2026-11-30',currency:'VND',remaining:'69120'},{id:'advance4',expenseItemId:'cost4',label:'Advance',scheduledDate:'2026-11-30',currency:'VND',remaining:'1195648'},{id:'balance1',expenseItemId:'cost1',label:'Balance',scheduledDate:'2026-12-30',currency:'VND',remaining:'60000000'},{id:'advance1',expenseItemId:'cost1',label:'Advance',scheduledDate:'2026-11-30',currency:'VND',remaining:'40000000'}],items:[{id:'cost3',line:3,description:'Parts',remaining:'138240'},{id:'cost4',line:4,description:'Box',remaining:'2391444'},{id:'cost1',line:1,description:'Machine',remaining:'100000000'},{id:'cost2',line:2,description:'Rent',remaining:'5000000'}]}}]);const mutate=fn=>setBank(current=>syncSingleExpenseAllocations(fn(current)));window.bank=bank;window.items=items;window.serialized=items.map(expenseLinePayload);return <ThemeProvider theme={theme}><CssBaseline/><Stack spacing={2} sx={{p:2}}><table><tbody>{items.map((line,index)=><Line key={line.key} line={line} index={index} codes={[]} orders={[]} units={[]} settings={{}} orgId={1} labels={EXPENSE_REQUEST_TEXT[lang]} languageCode={lang} disabled={locked} onStatus={()=>{}} onChange={(key,patch)=>setItems(current=>current.map(item=>item.key===key?{...item,...patch}:item))}/>)}</tbody></table><Button onClick={()=>{window.errors=items.map(item=>paymentScheduleError(item.paymentSchedule,[{currency:item.currency,amount:'100000000'}]));}}>Validate</Button><Button onClick={()=>setLocked(value=>!value)}>Lock</Button><Grid headerFields documentEvidence documentRemark onAddRow={()=>{}} rows={bank} accounts={[{id:'account1',currencyCode:'VND'}]} codes={[]} languageCode={lang} orgId={1} locked={locked} edit={(key,patch)=>mutate(current=>current.map(row=>row.clientKey===key?{...row,...patch}:row))} mutate={mutate}/><ExpensePaymentScheduleView languageCode={lang} rows={items[0].paymentSchedule.map(row=>({...row,paid:'0',remaining:row.amount}))}/></Stack></ThemeProvider>};createRoot(document.getElementById('root')).render(<App/>);`);
const port=43291,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:path.resolve('frontend'),stdio:'ignore'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${path.basename(html)}`)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAppActions=()=>({showNotification:()=>{}});'}));
  await page.route('**/api/**',route=>route.fulfill({contentType:'application/json',body:'[]'}));
  await page.goto(`http://127.0.0.1:${port}/${path.basename(html)}?lang=${lang}`,{timeout:45000});
  const t=expensePaymentText[lang],lines=page.getByTestId('expense-line'),editors=page.getByTestId('expense-payment-schedule');
  const toggle=lines.first().locator('input[type=checkbox][aria-label="'+t.toggle+'"]');
  const schedule=page.getByRole('dialog');
  await toggle.click();
  await editors.first().waitFor();
  assert.equal(await page.evaluate(()=>window.items[0].paymentSchedule.length),0);
  await page.keyboard.press('Escape');
  await schedule.waitFor({state:'hidden'});
  assert.equal(await toggle.isChecked(),false);
  await toggle.click();
  await editors.first().waitFor();
  assert.equal(await schedule.locator('input[type=number]').count(),0);
  const centers=await Promise.all([schedule.getByRole('textbox',{name:t.amount}).first(),...([t.add,t.remove].map(name=>schedule.getByRole('button',{name,exact:true}).first()))].map(async field=>{
    const box=await field.boundingBox();return box.y+box.height/2;
  }));
  assert.ok(Math.max(...centers)-Math.min(...centers)<5,centers.join(','));
  await schedule.getByRole('textbox',{name:t.amount}).first().fill('100');
  await page.keyboard.press('Escape');
  await schedule.waitFor({state:'hidden'});
  assert.equal(await toggle.isChecked(),true);
  const reopen=lines.first().getByRole('button',{name:t.times(2),exact:true});
  await reopen.click();
  assert.equal(await schedule.getByRole('textbox',{name:t.amount}).first().inputValue(),'100');
  await page.keyboard.press('Escape');
  await schedule.waitFor({state:'hidden'});
  page.once('dialog',dialog=>dialog.dismiss());
  await toggle.click();
  assert.equal(await toggle.isChecked(),true);
  page.once('dialog',dialog=>dialog.accept());
  await toggle.click();
  await reopen.waitFor({state:'hidden'});
  assert.equal(await toggle.isChecked(),false);
  await toggle.click();
  const stages=schedule.getByRole('combobox',{name:new RegExp('^'+t.label,'i')});
  await stages.first().waitFor({timeout:4000});
  assert.deepEqual(await stages.allTextContents(),[t.advance,t.balance]);
  await stages.first().click();await page.getByRole('option',{name:t.installment,exact:true}).click();
  assert.equal(await page.evaluate(()=>window.items[0].paymentSchedule[0].label),'PAYMENT:INTERIM');
  await stages.first().click();await page.getByRole('option',{name:t.advance,exact:true}).click();
  assert.equal(await page.evaluate(()=>window.items[1].paymentSchedule.length),0);
  for(const [index,value]of ['2026-11-30','2026-12-10'].entries()){const field=editors.nth(0).locator('.compact-date-picker').nth(index),parts=value.split('-');for(const [partIndex,part]of parts.entries())await field.getByRole('spinbutton').nth(partIndex).fill(part);await field.getByRole('spinbutton').last().press('Tab');}
  await editors.nth(0).getByRole('textbox',{name:new RegExp(t.amount,'i'),exact:true}).nth(0).fill('40000000');await editors.nth(0).getByRole('textbox',{name:new RegExp(t.amount,'i'),exact:true}).nth(1).fill('60000000');
  const originalIds=await page.evaluate(()=>window.items[0].paymentSchedule.map(row=>row.id));await editors.nth(0).getByRole('button',{name:new RegExp(t.add,'i'),exact:true}).first().click();
  assert.deepEqual(await stages.allTextContents(),[t.advance,t.installment,t.balance]);
  assert.equal(await page.evaluate(()=>window.items[0].paymentSchedule.length),3);assert.equal(await page.evaluate(()=>window.items[0].paymentSchedule[2].id),originalIds[1]);await editors.nth(0).getByRole('button',{name:new RegExp(t.remove,'i'),exact:true}).nth(1).click();assert.deepEqual(await page.evaluate(()=>window.items[0].paymentSchedule.map(row=>row.id)),originalIds);assert.equal(await editors.nth(0).getByRole('button',{name:new RegExp(t.remove,'i'),exact:true}).first().isDisabled(),true);
  await page.keyboard.press('Escape');await schedule.waitFor({state:'hidden'});await page.getByRole('button',{name:'Validate',exact:true}).click();assert.deepEqual(await page.evaluate(()=>window.errors),[null,null]);
  assert.equal(await page.evaluate(()=>window.serialized[0].paymentSchedule.length),2);assert.deepEqual(await page.evaluate(()=>window.serialized[0].paymentSchedule.map(row=>row.label)),['PAYMENT:ADVANCE','PAYMENT:BALANCE']);assert.equal(await page.evaluate(()=>window.serialized[1].paymentSchedule.length),0);
  const grid=page.locator('table').filter({has:page.locator('[data-ledger-installment]')});
  assert.equal(await grid.locator('tbody tr').count(),1);
  if(width===1440)assert.ok(await grid.evaluate(table=>table.scrollWidth<=table.parentElement.clientWidth+1));
  await page.getByRole('combobox',{name:new RegExp('^'+t.select,'i')}).click();await page.getByRole('option',{name:/#1.*Advance/}).click();
  await page.getByRole('option',{name:/#1.*Balance/}).click();
  await page.getByRole('option',{name:new RegExp('#2.*'+t.single)}).click();
  await page.getByRole('option',{name:new RegExp('#2.*'+t.single)}).click();
  await page.getByRole('option',{name:/#1.*Balance/}).click();
  await page.getByRole('option',{name:/#3.*Advance/}).click();
  await page.getByRole('option',{name:/#4.*Advance/}).click();
  assert.ok(await page.getByRole('listbox').evaluate(list=>list.scrollWidth<=list.clientWidth+1));
  await page.keyboard.press('Tab');
  await page.getByRole('listbox').waitFor({state:'hidden'});
  assert.deepEqual(await page.evaluate(()=>window.bank.map(row=>[row.paymentScheduleId,row.expenseItems[0].itemId,row.amount])),[['advance1','cost1','40000000'],['advance3','cost3','69120'],['advance4','cost4','1195648']]);
  assert.equal(await grid.locator('tbody tr').count(),3);
  assert.equal(await grid.locator('tr[data-ledger-entry-row] [data-ledger-installment]').count(),3);
  assert.ok(await grid.locator('tbody tr').evaluateAll(rows=>rows.every(row=>{
   const picker=row.querySelector('[data-ledger-installment]').getBoundingClientRect();
   const amount=row.querySelector('[data-ledger-installment]').closest('td').nextElementSibling.querySelector('input').getBoundingClientRect();
   return Math.abs(picker.y+picker.height/2-amount.y-amount.height/2)<3;
  })));
  assert.equal(await page.evaluate(()=>new Set(window.bank.map(row=>row.clientKey)).size),3);

  await page.getByRole('button',{name:'Lock',exact:true}).click();assert.equal(await lines.nth(0).getByRole('button',{name:new RegExp(t.times(2),'i'),exact:true}).isDisabled(),true);
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Expense item payment schedules: ko/en/vi, desktop/mobile, independent modes, exact totals, payload and read-only state passed.');
}finally{await browser?.close();server.kill();for(const file of [html,jsx])if(existsSync(file))unlinkSync(file);}
