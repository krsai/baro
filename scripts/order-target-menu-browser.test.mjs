const informationOnly=process.argv.includes('--information-only');
import {invoiceListDescription,invoiceListPresentationText} from '../frontend/src/utils/invoiceListPresentation.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, unlinkSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { managementTargetText } from '../frontend/src/constants/managementTargets.js';
import { invoiceMessages } from '../frontend/src/constants/invoiceMessages.js';
import { getOrderWorkflowLabel,ORDER_WORKFLOW_KEYS } from '../frontend/src/constants/orderWorkflow.mjs';
import {orderWorkflowInformation} from '../frontend/src/constants/orderWorkflowInformation.mjs';
import {rowActionsText,orderInvoiceNavigationText} from '../frontend/src/constants/rowActions.js';
import {orderShipmentText} from '../frontend/src/constants/orderShipments.js';

const filename = 'order-target-menu-test.html';
const fixture = 'frontend/' + filename;
const port = 43487;
const origin = 'http://127.0.0.1:' + port;
const apiOrigin = 'http://127.0.0.1:43489';
assert.ok(!existsSync(fixture));
writeFileSync(fixture, `<!doctype html>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<div id="root"></div><script type="module">
import React from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider, CssBaseline } from '@mui/material';
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import theme from '/src/theme';
import OrderList from '/src/pages/App/order/OrderList.jsx';
import InvoiceWorkspace from '/src/pages/App/invoice/InvoiceWorkspace.jsx';
import OrderShipments from '/src/pages/App/OrderShipments.jsx';
function Menus() {
  window.testNavigate = useNavigate();
  const { pathname } = useLocation();
  return React.createElement(React.Fragment, null,
    React.createElement('div', { hidden: pathname !== '/order' }, React.createElement(OrderList)),
    React.createElement(Routes, null,
      React.createElement(Route, { path: '/order', element: null }),
      React.createElement(Route, { path: '/order/:orderId', element: React.createElement(OrderList) }),
      React.createElement(Route, { path: '/order/:orderId/shipment-status', element: React.createElement(OrderShipments) }),
      React.createElement(Route, { path: '/order/:orderId/shipments', element: React.createElement(OrderShipments) }),
      React.createElement(Route, { path: '/invoices', element: React.createElement(InvoiceWorkspace) })
    )
  );
}
createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider, { theme },
  React.createElement(CssBaseline),
  React.createElement(MemoryRouter, { initialEntries: ['/order'] }, React.createElement(Menus))
));
</script>`);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: 'frontend', stdio: 'ignore', windowsHide: true, env: { ...process.env, VITE_API_BASE_URL: apiOrigin },
});

async function configurePage(page, language, orgType, orgRole) {
  const reads = [], writes = [], shipmentReads = [], orderReads = [],invoiceReads=[],orderQueries=[],editorReads=[];
  const saved = { INVOICE: { excluded: false, revision: 0 }, SHIPPING: { excluded: false, revision: 0 } };
  const stub = (name, body) => page.route('**/src/context/' + name + '.jsx*', route => route.fulfill({ contentType: 'application/javascript', body }));
  await stub('AuthContext', 'const auth=' + JSON.stringify({ isAuthenticated:true,activeOrgId: 1, activeOrgType: orgType, activeProfile: { entryType: 'ORG', orgType, orgRole },accessProfile:{entryType:'ORG',orgType,orgRole} }) + ';export const useAuth=()=>auth;');
  await stub('LanguageContext', "import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:"+JSON.stringify(language)+"});export const useLanguage=()=>({languageCode:" + JSON.stringify(language) + '});');
  await page.route('**/src/pages/App/invoice/InvoiceIssuedForm.jsx*',route=>route.fulfill({contentType:'application/javascript',body:"import React from '/node_modules/.vite/deps/react.js';export default function Form({invoice}){return React.createElement('div',{'data-testid':'issued-preview'},invoice.invoiceNumber);}"}));
  await stub('AppContext', 'const noop=()=>{};const actions={navigateToPath:path=>window.testNavigate(path),showNotification:noop,markTabChanged:noop,clearTabChanged:noop,setUnsavedChangesGuard:noop,clearUnsavedChangesGuard:noop};export const useAppActions=()=>actions;export const useAppState=()=>({});');
  await page.route(url => url.origin === apiOrigin, async route => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS',
      'Access-Control-Allow-Headers': request.headers()['access-control-request-headers'] || '*',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if(['/styles','/attributes','/order-parties'].includes(url.pathname))editorReads.push(url.pathname);
    const kind = url.pathname.match(/^\/management-targets\/(INVOICE|SHIPPING)$/)?.[1];
    if (kind) {
      assert.equal(url.searchParams.get('orgId'), '1');
      if (request.method() === 'PUT') {
        const input = request.postDataJSON();
        writes.push({ kind, input });
        saved[kind] = { excluded: input.rows[0].excluded, revision: saved[kind].revision + 1 };
        return route.fulfill({ headers, json: { ok: true } });
      }
      reads.push(kind);
      const side = url.searchParams.get('excluded') === 'true';
      return route.fulfill({ headers, json: {
        rows: side === saved[kind].excluded ? [{ id: 17, title: 'ORDER-001', subtitle: 'Partner', ...saved[kind] }] : [],
        hasMore: false,
      } });
    }
    if (url.pathname === '/text-acronyms') return route.fulfill({headers,json:{revision:1,entries:[]}});
    if(url.pathname==='/orders/17/production-control'){
      assert.equal(orgRole,'ADMIN');
      if(request.method()==='POST'){
        saved.control=request.postDataJSON();
        return route.fulfill({headers,json:{ok:true}});
      }
      return route.fulfill({headers,json:{today:'2026-12-25',version:'v1',unassigned:[],plans:[
        {id:1,version:'p1',style:'Jacket',factory:'Hanoi',planned:10,ordered:10,recorded:0,percent:0,action:'COMPLETE',history:[]}
      ]}});
    }
    if (url.pathname === '/orders') {
      const workflowStatus = (saved.INVOICE.excluded || saved.receiptClosed) ? 'COMPLETED' : 'RECEIVED';
      orderReads.push(workflowStatus);orderQueries.push(Object.fromEntries(url.searchParams));
      return route.fulfill({ headers, json: [{ id: 'order-001', dbId: 17, orderNumber: 'ORDER-001', productionProgressPercent:42, createdAt:'2019-01-01T00:00:00Z', productionFinished:workflowStatus==='COMPLETED', sellerOrgId:1,shippingManagementExcluded:false,issuedInvoiceCount:1,items: [], workflowStatus },{id:'empty-order',dbId:18,orderNumber:'EMPTY-ORDER',sellerOrgId:1,shippingManagementExcluded:true,issuedInvoiceCount:0,items:[],workflowStatus:'RECEIVED'}].filter(row=>!url.searchParams.has('orderId')||row.id===url.searchParams.get('orderId')).filter(row=>url.searchParams.get('excludeClosed')!=='true'||row.workflowStatus!=='COMPLETED') });
    }
    if (url.pathname === '/invoices/issued/scope-invoice') return route.fulfill({headers,json:{id:'scope-invoice',invoiceNumber:'INV-SCOPED'}});
    if (url.pathname === '/orders/17/shipments') return route.fulfill({headers,json:{order:{id:17,orderNumber:'ORDER-001'},cells:[],shipments:[],totals:{ordered:20,shipped:8,remaining:12,excess:0}}});
    if (url.pathname === '/invoices/issued') {invoiceReads.push(Object.fromEntries(url.searchParams));return route.fulfill({ headers, json: { rows: [{id:'scope-invoice',invoiceNumber:'INV-SCOPED',status:'ISSUED',buyerName:'Frozen Buyer',buyerDisplayNames:{name:'BUYER EN',nameKo:'BUYER KO',nameVi:'BUYER VI'},currencyCode:'USD',total:'30',receivedAmount:'0',familyBalanceAmount:'30',familyBalanceKind:'DUE',issuedAt:'2020-01-02',orders:[{sourceOrderNumber:'26AW2'}],accountingCodes:['CMTE','PBGE'],descriptions:['TKD Crew Tee','Other'],itemSummary:{firstDescription:'TKD Crew Tee',additionalCount:2,quantities:[{unit:'GARMENT',quantity:'600.0000'}]}}], hasMore: false,orderScope:url.searchParams.has('orderId')?{orderId:url.searchParams.get('orderId'),orderNumber:'ORDER-001'}:null } });}
    if (url.pathname === '/orders/shipments') {
      const mode = url.searchParams.get('mode');
      const { excluded } = saved.SHIPPING;
      shipmentReads.push(mode);
      const rows = mode === 'ALL' || (mode === 'EXCLUDED') === excluded
        ? [{ id: 17, orderNumber: 'SHIP-LIST-ORDER', customer: 'Partner', ordered: 20, shipped: 5, excluded }]
        : [];
      return route.fulfill({ headers, json: { rows, page: 0, total: rows.length } });
    }
    return route.fulfill({ headers, json: [] });
  });
  return { reads, writes, saved, shipmentReads, orderReads,invoiceReads,orderQueries,editorReads };
}

let browser;
try {
  for (let attempt = 0; attempt < 100; attempt++) {
    try { if ((await fetch(origin + '/' + filename)).ok) break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({
    executablePath: ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/chromium'].find(existsSync),
    headless: true,
  });
  for (const language of ['ko', 'en', 'vi']) for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on('pageerror', error => {errors.push(error.message);console.error(error.message);});
    const { reads, writes, saved, shipmentReads, orderReads,invoiceReads,orderQueries,editorReads } = await configurePage(page, language, 'MANUFACTURER', 'ADMIN');
    const labels = managementTargetText[language];
    const button = kind => page.getByRole('button', { name: labels[kind], exact: true });
    const settingsButton=()=>button('targets');
    const orderStatus = status => page.getByRole('row', { name: /ORDER-001/ })
      .getByText(getOrderWorkflowLabel(status, language), { exact: true });
    await page.goto(origin + '/' + filename);
    await page.getByRole('heading', { level: 1 }).waitFor();
    assert.equal(await button('SHIPPING').count(), 0);
    assert.equal(await button('INVOICE').count(), 0);
    assert.equal(await settingsButton().count(),1);
    await orderStatus('RECEIVED').waitFor();
    assert.equal(orderQueries[0].productionIncomplete,'true');
    assert.equal(orderQueries[0].from,undefined);
    assert.equal(orderQueries[0].to,undefined);
    assert.equal(await page.getByRole('button',{name:'M-',exact:true}).count(),0);
    assert.equal(orderQueries[0].excludeClosed,'true');assert.deepEqual(editorReads,[],'list does not preload editor catalogs');
    async function filter(value){await page.getByRole('combobox').click();
      await page.getByRole('listbox').waitFor();
      assert.deepEqual(await page.getByRole('option').evaluateAll(rows=>rows.map(row=>row.dataset.value)),['PRODUCTION_INCOMPLETE','EXCLUDE_CLOSED','ALL',...ORDER_WORKFLOW_KEYS]);
      await page.locator('[role=option][data-value="'+value+'"]').click();}
    const shippingText=orderShipmentText[language];
    if(!informationOnly){
    await filter('ASSIGNED');
    await page.getByRole('row',{name:/ORDER-001/}).waitFor({state:'hidden'});
    await filter('ALL');
    if (language === 'ko' && width === 1440) {
      const current = page.getByRole('row', {name:/ORDER-001/});
      await current.waitFor();
      const previous=orderQueries.at(-1).to;
      await Promise.all([
        page.waitForResponse(res=>new URL(res.url()).pathname==='/orders' && new URL(res.url()).searchParams.get('to')!==previous),
        page.getByRole('button',{name:'M-',exact:true}).click(),
      ]);
      await current.waitFor({timeout:5000});
      await page.getByRole('button',{name:'M+',exact:true}).click();
      await current.waitFor({timeout:5000});
    }
    if(language==='ko'){
      await page.getByRole('row',{name:/ORDER-001/}).getByRole('button',{name:/42/}).click();
      const control=page.getByRole('dialog',{name:/생산 관리/});
      await control.getByRole('checkbox',{name:/Jacket/}).check();
      await control.getByLabel(/실제 완성 Jacket/).fill('9');
      await control.locator('input[type=date]').fill('2026-12-24');
      await control.getByLabel(/처리 사유/).fill('작업 기록 누락');
      await control.getByRole('button',{name:'생산 완료',exact:true}).last().click();
      assert.ok(!saved.control);
      await control.getByRole('button',{name:'확인',exact:true}).click();
      await control.waitFor({state:'hidden',timeout:5000});
      assert.deepEqual(saved.control.items,[{id:1,version:'p1',quantity:9}]);
      assert.equal(saved.control.completedDate,'2026-12-24');
    }
    const table=page.getByRole('table').first();
    assert.ok(await table.locator('thead').evaluate(head=>head.getBoundingClientRect().height<head.closest('.MuiTableContainer-root').clientHeight),'the sticky header must leave room for actionable rows on mobile');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'wide order columns scroll inside the table');
    assert.equal(await page.getByRole('columnheader',{name:rowActionsText[language],exact:true}).count(),1);
    const createInvoice=page.getByRole('row',{name:/EMPTY-ORDER/}).getByRole('button',{name:orderInvoiceNavigationText[language].create,exact:true});
    assert.equal(await createInvoice.isEnabled(),true,'an unbilled order owned by this company permits invoice creation');
    assert.ok((await createInvoice.textContent()).includes('+'));
    const excludedShipping=page.getByRole('row',{name:/EMPTY-ORDER/}).getByRole('button',{name:shippingText.title,exact:true});
    assert.equal(await excludedShipping.isDisabled(),true);
    assert.equal(await excludedShipping.textContent(),'📦');
    const invoiceButton=page.getByRole('row',{name:/ORDER-001/}).getByRole('button',{name:orderInvoiceNavigationText[language].view,exact:true});
    assert.equal(await invoiceButton.textContent(),'🧾');await invoiceButton.hover().catch(async error=>{
      console.error('Order invoice pointer diagnostic',language,width,await invoiceButton.evaluate(el=>{
        const rect=el.getBoundingClientRect();return {button:{x:rect.x,y:rect.y,width:rect.width,height:rect.height},hit:document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)?.outerHTML,ancestors:Array.from((function*(node){while(node){yield node;node=node.parentElement;}})(el)).map(node=>({tag:node.tagName,class:node.className,scrollTop:node.scrollTop,scrollLeft:node.scrollLeft,clientHeight:node.clientHeight,scrollHeight:node.scrollHeight,rect:{x:node.getBoundingClientRect().x,y:node.getBoundingClientRect().y,height:node.getBoundingClientRect().height}}))};
      }));throw error;
    });await page.getByRole('tooltip',{name:orderInvoiceNavigationText[language].view,exact:true}).waitFor();
    const activeShipping=page.getByRole('row',{name:/ORDER-001/}).getByRole('button',{name:shippingText.title,exact:true});
    assert.equal(await activeShipping.isEnabled(),true);await activeShipping.hover();await page.getByRole('tooltip',{name:shippingText.title,exact:true}).waitFor();
    }
    const tableTone=await orderStatus('RECEIVED').evaluate(el=>getComputedStyle(el.closest('.MuiChip-root')).backgroundColor);
    const information=page.getByRole('button',{name:new RegExp('^'+orderWorkflowInformation[language].title+' ·')});
    await information.focus();await page.keyboard.press('Enter');
    const explanation=page.getByRole('dialog',{name:orderWorkflowInformation[language].title,exact:true});await explanation.waitFor();
    assert.equal(await explanation.locator('[data-order-workflow-explanation]').count(),ORDER_WORKFLOW_KEYS.length);
    for(const status of ORDER_WORKFLOW_KEYS){
      const row=explanation.locator('[data-order-workflow-explanation="'+status+'"]');
      assert.equal(await row.locator('.MuiChip-root').innerText(),getOrderWorkflowLabel(status,language));
      assert.equal((await row.locator('p').innerText()).startsWith(getOrderWorkflowLabel(status,language)+':'),false);
    }
    const explanationTone=await explanation.locator('[data-order-workflow-explanation="RECEIVED"] .MuiChip-root').evaluate(el=>getComputedStyle(el).backgroundColor);assert.equal(explanationTone,tableTone);

    await page.keyboard.press('Escape');await explanation.waitFor({state:'hidden'});assert.equal(await information.evaluate(el=>document.activeElement===el),true);
    if(informationOnly){assert.equal(await explanation.count(),0);assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);await page.close();console.log('PASS order information labels and focus return',language,width);continue;}
    async function changeTarget(kind, excluded = true) {
      const gear = settingsButton();
      assert.equal((await gear.textContent()).trim(), '', 'settings trigger displays only the gear');
      assert.equal(await gear.locator('svg').count(), 1);
      assert.equal(await gear.getAttribute('aria-haspopup'), 'dialog');
      if (width === 1440) {
        await gear.hover();
        await page.getByRole('tooltip', { name: labels.targets, exact: true }).waitFor();
      }
      await gear.focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: labels.targets, exact: true });
      await dialog.waitFor();
      assert.equal(await dialog.getByRole('tab').count(), 2);
      await dialog.getByRole('tab',{name:labels[kind+'Tab'],exact:true}).click();
      const row = group => dialog.getByRole('tabpanel').locator('[data-target-group="' + group + '"]').getByRole('button', { name: /ORDER-001/ });
      await row(!excluded).click();
      const save = dialog.getByRole('button', { name: labels.save, exact: true });
      const savedResponse = page.waitForResponse(response => response.request().method() === 'PUT' && new URL(response.url()).pathname === '/management-targets/' + kind);
      await save.click();
      assert.equal((await savedResponse).status(), 200);
      await row(excluded).waitFor();
      await page.waitForFunction(target => {
        const card = document.querySelector('[role=dialog] [role=tabpanel]:not([hidden]) [data-target-group="' + target + '"] [data-rfd-draggable-id="17"]');
        return card && card.getAttribute('aria-disabled') !== 'true' && !card.classList.contains('Mui-disabled') &&
          !document.querySelector('[role=dialog] [aria-busy=true]');
      }, excluded);
      await dialog.getByRole('tabpanel').getByPlaceholder(labels.search).focus();
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
    }

    const previousReadCount = reads.length;

    await page.evaluate(() => window.testNavigate('/invoices'));
    await page.getByRole('button', { name: invoiceMessages[language].newInvoice, exact: true }).waitFor();
    assert.equal(await button('INVOICE').count(), 0);
    assert.equal(await button('SHIPPING').count(), 0);
    assert.equal(await page.getByRole('button', { name: invoiceMessages[language].newInvoice, exact: true }).count(), 1);
    assert.equal(reads.length, previousReadCount);
    await page.evaluate(() => window.testNavigate('/order'));
    await settingsButton().waitFor();
    await filter('ALL');
    const initialOrderReads = orderReads.length;
    await changeTarget('INVOICE');
    await orderStatus('COMPLETED').waitFor();
    await filter('EXCLUDE_CLOSED');await page.getByRole('row',{name:/ORDER-001/}).waitFor({state:'hidden'});assert.equal(orderQueries.at(-1).excludeClosed,'true');
    await filter('ALL');await orderStatus('COMPLETED').waitFor();
    assert.ok(orderReads.length > initialOrderReads, 'the active order list reloads after saving invoice targets');
    assert.equal(orderReads.at(-1), 'COMPLETED');
    await changeTarget('INVOICE', false);
    await orderStatus('RECEIVED').waitFor();
    assert.equal(orderReads.at(-1), 'RECEIVED');
    saved.receiptClosed=true;
    await page.evaluate(async()=>{const {emitWorkspaceDataChanged}=await import('/src/utils/workspaceDataEvents.js');emitWorkspaceDataChanged({orgId:1,topics:['bank-ledger'],source:'posted-receipt'});});
    await orderStatus('COMPLETED').waitFor();
    saved.receiptClosed=false;
    await page.evaluate(async()=>{const {emitWorkspaceDataChanged}=await import('/src/utils/workspaceDataEvents.js');emitWorkspaceDataChanged({orgId:1,topics:['bank-ledger'],source:'voided-receipt'});});
    await orderStatus('RECEIVED').waitFor();
    assert.ok(reads.slice(previousReadCount).length > 0 && reads.slice(previousReadCount).every(kind => kind === 'INVOICE'));
    assert.deepEqual(writes.map(({ kind, input }) => ({ kind, id: input.rows[0].id, excluded: input.rows[0].excluded, revision: input.rows[0].revision, reason: Object.hasOwn(input, 'reason') })), [
      { kind: 'INVOICE', id: 17, excluded: true, revision: 0, reason: false },
      { kind: 'INVOICE', id: 17, excluded: false, revision: 1, reason: false },
    ]);
    await changeTarget('SHIPPING', true);
    await changeTarget('SHIPPING', false);
    assert.deepEqual(writes.filter(r=>r.kind==='SHIPPING').map(r=>r.input.rows[0].excluded),[true,false]);
    await page.getByRole('row',{name:/ORDER-001/}).getByRole('button',{name:orderInvoiceNavigationText[language].view,exact:true}).click();
    const invoiceDialog=page.getByRole('dialog');await invoiceDialog.getByTestId('issued-preview').waitFor();assert.equal(invoiceReads.at(-1).orderId,'order-001');await page.keyboard.press('Escape');await invoiceDialog.waitFor({state:'hidden'});
    saved.receiptClosed=true;
    await page.evaluate(()=>window.testNavigate('/order/order-001'));
    await page.locator('input[value="ORDER-001"]').waitFor();
    assert.equal(orderQueries.at(-1).excludeClosed,undefined,'detail loads closed orders');assert.equal(orderQueries.at(-1).orderId,'order-001','detail requests only its order');
    assert.ok(editorReads.includes('/styles')&&editorReads.includes('/attributes')&&editorReads.includes('/order-parties'),'editor catalogs load on entering detail');
    await page.getByRole('button',{name:shippingText.summary,exact:true}).filter({visible:true}).click();await page.getByTestId('order-shipment-summary').waitFor();await page.getByTestId('order-shipment-summary').getByText('12',{exact:true}).waitFor();assert.equal(await page.getByRole('dialog').count(),0);assert.equal(await page.getByRole('button',{name:shippingText.title,exact:true}).isEnabled(),true);
    assert.deepEqual(errors, []);
    await page.close();
  }

  for (const [orgType, orgRole] of (informationOnly?[]:[['MANUFACTURER', 'OPERATOR'], ['SERVICE', 'ADMIN']])) {
    const page = await browser.newPage();
    const { reads, writes } = await configurePage(page, 'en', orgType, orgRole);
    await page.goto(origin + '/' + filename);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await page.getByRole('row',{name:/ORDER-001/}).waitFor();
    assert.equal(await page.getByRole('button',{name:/42/}).count(),0);
    assert.equal(await page.getByRole('button', { name: managementTargetText.en.SHIPPING, exact: true }).count(), 0);
    assert.equal(await page.getByRole('button', { name: managementTargetText.en.INVOICE, exact: true }).count(), 0);
    assert.equal(await page.getByRole('button', { name: managementTargetText.en.targets, exact: true }).count(), 0);
    await page.evaluate(() => window.testNavigate('/invoices'));
    await page.getByRole('button', { name: invoiceMessages.en.newInvoice, exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: managementTargetText.en.INVOICE, exact: true }).count(), 0);
    assert.deepEqual(reads, []);
    assert.deepEqual(writes, []);
    await page.close();
  }
  if(!informationOnly)console.log('PASS order target settings and shipment/invoice menus: ko/en/vi desktop/mobile, scoped saves, refreshed order status and manufacturer admin access.');
} finally {
  await browser?.close();
  server.kill();
  unlinkSync(fixture);
}
