import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {materialItemText} from '../frontend/src/constants/materialItems.js';
const fixture='frontend/material-variants-test.html',port=43543;
assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter} from 'react-router-dom';import {ThemeProvider,CssBaseline} from '@mui/material';import theme from '/src/theme';import Master from '/src/components/MaterialMasterList';
window.testReact=React;
function App(){const [keyword,setKeyword]=React.useState('');return React.createElement(React.Fragment,null,React.createElement('input',{'aria-label':'Search',value:keyword,onChange:e=>setKeyword(e.target.value)}),React.createElement(Master,{keyword}));}
createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(App))));
</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});
let browser;
const names=name=>({nameEn:name,nameKo:name,nameVi:name});
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/material-variants-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium'].find(existsSync),headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],writes=[];
  page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({activeOrgId:1});'}));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext(null);export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const noop=()=>{};const a={showNotification:noop,setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop,markTabChanged:noop,clearTabChanged:noop};export const useAppActions=()=>a;'}));
  await page.route('**/src/components/AppNotice.jsx*',r=>r.fulfill({contentType:'application/javascript',body:"export default function Notice({children,action}){return window.testReact.createElement('div',{role:'alert'},children,action);}"}));
  const unit={id:1,...names('Each')},codes=[{baseId:1,base:{id:1,code:'CTN',...names('Carton Box'),materialUnitId:1}},{baseId:2,base:{id:2,code:'LBL',...names('Label'),materialUnitId:1}}];
  const variants=[{id:'san10',stockBalances:[],baseId:1,ownerId:2,attributes:{owner:{id:2,name:'THE SAN'},type:names('10x10x10'),color:{code:'RED',...names('Red')}},unit},{id:'baro20',stockBalances:[{quantity:'1234.5000',unit}],purchasePrices:[{price:'10499.5',suppliers:[{id:11,nameEn:'Alpha',price:'10000',history:[{date:'2026-01-01',price:'10000'}]},{id:12,nameEn:'Beta',price:'10999',history:[{date:'2026-02-01',price:'10999'}]}],currency:'VND',unit,history:[{date:'2026-01-01',price:'10000'},{date:'2026-02-01',price:'10999'}]},{price:'0.4356',currency:'USD',unit}],baseId:1,ownerId:1,attributes:{owner:{id:1,name:'BARO'},type:names('58.7 x 38.5 x 29.7 cm')},unit},{id:'san-old',stockBalances:[{quantity:'-2.0000',unit:{id:999,nameEn:'Pack'}}],baseId:1,ownerId:2,attributes:{owner:{id:2,name:'THE SAN'},dimensions:{length:'30',width:'40',height:'50'}},unit}];
  let fail=lang==='ko'&&width===1440;
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
  await page.route('**/material-items**',r=>{
   const req=r.request(),url=new URL(req.url());
   assert.equal(url.searchParams.get('orgId'),'1');
   if(req.method()==='OPTIONS')return r.fulfill({headers,status:204});
   if(req.method()!=='GET')writes.push(req.method());
   if(url.pathname.endsWith('/catalogue'))return r.fulfill({headers,json:{codes,units:[unit]}});
   if(url.pathname.endsWith('/variants'))return r.fulfill({headers,status:fail?503:200,json:fail?{error:'UNAVAILABLE'}:variants});
   return r.fulfill({headers,json:[]});
  });
  await page.goto(`http://127.0.0.1:${port}/material-variants-test.html`);
  const t=materialItemText[lang],mainTable=page.locator('table').first();
  await mainTable.getByRole('cell',{name:'CTN',exact:true}).waitFor();assert.equal(await mainTable.locator('tbody tr').count(),2,'master list contains registered base names, including names without items');
  await mainTable.getByRole('cell',{name:'Carton Box',exact:true}).click();assert.equal(await page.getByRole('dialog').count(),0,'single click only selects the master');
  await mainTable.getByRole('cell',{name:'Carton Box',exact:true}).dblclick();const dialog=page.getByRole('dialog');await dialog.waitFor();
  if(fail){await dialog.getByRole('alert').first().waitFor();fail=false;await dialog.getByRole('button',{name:t.retry,exact:true}).first().click();}
  await dialog.getByRole('cell',{name:'10x10x10',exact:true}).waitFor();
  const items=dialog.locator('table').last();assert.equal(await items.getAttribute('data-table-layout'),'fixed');
  assert.equal(await items.locator('tbody tr').count(),3);assert.equal(await items.getByRole('cell',{name:'THE SAN',exact:true}).count(),2);
  await items.getByRole('cell',{name:'30 \u00d7 40 \u00d7 50',exact:true}).waitFor();
  if(width===1440){
   const layout=await items.evaluate(table=>{
    const container=table.parentElement;
    container.style.maxWidth='890px';
    const cells=table.tHead.rows[0].cells;
    const range=document.createRange();
    range.selectNodeContents(table.tBodies[0].rows[1].cells[2]);
    return {lines:range.getClientRects().length,overflow:container.scrollWidth-container.clientWidth,overlap:cells[5].getBoundingClientRect().right-cells[6].getBoundingClientRect().left};
   });
   assert.equal(layout.lines,1);
   assert.equal(layout.overflow,0);
   assert.ok(layout.overlap<=1);
  }
  const balances=await items.locator('[data-stock-quantity]').allInnerTexts();
  assert.equal(balances[0],'0');assert.match(balances[1],/^1,234[.]5( Each)?$/);assert.equal(balances[2],'-2 Pack');
  const price=items.locator('tbody tr').nth(1).locator('td').nth(-2);
  assert.match(await items.locator('thead').innerText(),lang==='ko'?/부가세 포함/:/VAT/);
  assert.ok((await price.innerText()).includes((10500).toLocaleString(lang)+' VND / Each'));
  assert.ok((await price.innerText()).includes((0.4356).toLocaleString(lang,{maximumFractionDigits:4})+' USD / Each'));
  assert.equal(await items.locator('tbody tr').first().locator('td').nth(-2).innerText(),'—');
  await price.dblclick();
  const chart=page.locator('[data-purchase-chart]');
  await chart.waitFor();
  assert.equal(await chart.getAttribute('data-app-dialog'),'true');
  assert.equal(await chart.locator('circle').count(),2);
  await chart.getByRole('button',{name:/Alpha/}).click();
  assert.equal(await chart.locator('circle').count(),1);
  assert.match(await chart.locator('circle title').textContent(),/2026-01-01/);
  await chart.getByRole('button',{name:/Beta/}).click();
  assert.match(await chart.locator('circle title').textContent(),/2026-02-01/);
  assert.equal(await items.locator('[data-material-item-editor]').count(),0);
  await page.keyboard.press('Escape');await chart.waitFor({state:'hidden'});
  await items.locator('tbody tr').first().locator('td').first().dblclick();
  await chart.waitFor();assert.equal(await chart.locator('polyline').count(),0);
  await chart.getByRole('button').click();await chart.waitFor({state:'hidden'});
  const action=items.locator('tbody tr').first().locator('td').last();assert.equal(await action.evaluate(cell=>getComputedStyle(cell).position),'sticky');
  await page.keyboard.press('ArrowDown');
  await items.locator('tbody tr').first().focus();
  await action.evaluate(cell=>{
   const row=cell.parentElement,style=getComputedStyle(cell),color=getComputedStyle(row).outlineColor;
   if(!row.matches(':focus-visible')||style.borderBottomColor!==color||!style.boxShadow.includes(color))throw Error('Sticky actions must continue the focused row outline');
  });
  const search=dialog.getByRole('textbox').first();await search.fill('THE SAN');assert.equal(await items.locator('tbody tr').count(),2);assert.equal(await items.getByRole('cell',{name:'BARO',exact:true}).count(),0);
  await search.fill('10x10x10');assert.equal(await items.locator('tbody tr').count(),1);await search.fill('Missing material');await items.locator('[data-table-status="empty"]').waitFor();
  assert.deepEqual(writes,[]);await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  await page.getByRole('textbox',{name:'Search',exact:true}).fill('LBL');assert.equal(await mainTable.locator('tbody tr').count(),1);assert.equal(await mainTable.getByRole('cell',{name:'Label',exact:true}).count(),1);
  assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await page.close();
 }
 console.log('PASS current master-to-item dialog, explicit opening, owner/type search, legacy dimensions, empty state, fixed actions and retry; ko/en/vi desktop/mobile; no writes');
}finally{await browser?.close();server.kill();if(existsSync(fixture))unlinkSync(fixture);}
