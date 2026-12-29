import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, writeFileSync, unlinkSync } from 'node:fs';
import { chromium } from 'playwright-core';

const html = 'frontend/completion-filter-test.html', jsx = html.replace('.html', '.jsx'), port = 43519;
assert.ok(!existsSync(html) && !existsSync(jsx));
writeFileSync(html, '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/completion-filter-test.jsx"></script>');
writeFileSync(jsx, `import React from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter} from 'react-router-dom';import {ThemeProvider,CssBaseline,Box} from '@mui/material';import {appThemes} from '/src/theme';import {LanguageProvider} from '/src/context/LanguageContext';import Report from '/src/pages/App/CustomerProductionReport';import SearchPanel from '/src/components/SearchPanel';import CompletionFilter from '/src/components/CompletionFilter';
function App(){const [include,setInclude]=React.useState(false);return <><Report/><Box sx={{p:2}}><SearchPanel title="Other completion filters" filters={<><CompletionFilter kind="billed" include={include} onChange={setInclude}/><CompletionFilter kind="paid" include={!include} onChange={value=>setInclude(!value)}/></>} onReset={()=>setInclude(false)}/><output>{String(include)}</output></Box></>}
createRoot(document.getElementById('root')).render(<MemoryRouter><ThemeProvider theme={appThemes[new URLSearchParams(location.search).get('theme')]}><CssBaseline/><LanguageProvider><App/></LanguageProvider></ThemeProvider></MemoryRouter>);`);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: 'frontend', stdio: 'ignore', windowsHide: true });
let browser;
try {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`http://127.0.0.1:${port}/completion-filter-test.html`)).ok) break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  for (const lang of ['ko', 'en', 'vi']) for (const theme of ['standard', 'compact']) for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } }), errors = [], writes = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) writes.push(request.url()); });
    await page.addInitScript(lang => localStorage.setItem('baro_language_override', lang), lang);
    await page.route('**/src/context/AuthContext.jsx*', route => route.fulfill({ contentType: 'application/javascript', body: "export const useAuth=()=>({activeOrgId:1,activeOrgRole:'ADMIN',activeOrgType:'MANUFACTURER'});" }));
    await page.route('**/src/context/AppContext.jsx*', route => route.fulfill({ contentType: 'application/javascript', body: "export const useAppActions=()=>({showNotification:()=>{},setTabEditing:()=>{},markTabChanged:()=>{},clearTabChanged:()=>{}});export const useAppState=()=>({tabs:[]});" }));
    await page.route('**/customer-production-reports?*', route => route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: {
      generatedAt: '2026-11-25T01:00:00Z', customers: [{ id: 2, name: 'Customer A' }], rows: [
        { orderId: 3, orderNumber: 'OTHER-ORDER', customerId: 3, customerName: 'Customer B', styleName: 'TKD WINDBREAK JACKET LONG STYLE NAME', orderedQuantity: 4560, orderProducedQuantity: 0, orderProgressPercent: 27, status: 'IN_PROGRESS' },
        { orderId: 1, orderProducedQuantity: 25, styleId: 3, orderNumber: 'OPEN-ORDER', customerId: 2, customerName: 'Customer A', styleName: 'Extra Style', orderedQuantity: 3, producedQuantity: 5, status: 'IN_PROGRESS' },
        { orderId: 1, orderProducedQuantity: 25, orderNumber: 'OPEN-ORDER', styleId: 1, styleName: 'Open Style', customerId: 2, customerName: 'Customer A', orderedQuantity: 100, producedQuantity: 20, status: 'IN_PROGRESS',
          dailyProducedQuantities: [{date:'2026-11-21',quantity:13}], priorCompletions: [{completedPeriod:'2026-10',quantity:7},{completedPeriod:'2026-09',quantity:91,canceledAt:'2026-10-01'}] },
        { orderId: 2, orderNumber: 'DONE-ORDER', styleId: 2, styleName: 'Done Style', customerId: 2, customerName: 'Customer A', orderedQuantity: 100, producedQuantity: 100, status: 'COMPLETED' },
      ],
    } }));
    await page.goto(`http://127.0.0.1:${port}/completion-filter-test.html?theme=${theme}`);
    await page.getByRole('cell', { name: 'OPEN-ORDER', exact: true }).waitFor();
    const report = page.locator('main'), filter = report.getByRole('combobox').first();
    const group = report.getByRole('button', { name: /Customer A.*25\/103/ });
    const columns = () => report.locator('thead th').evaluateAll(cells => cells.map(cell => {
      const { left, width } = cell.getBoundingClientRect();
      return [left, width];
    }));
    const initial = await columns();
    assert.equal(initial.length, 7);
    const otherGroup = report.getByRole('button', { name: /Customer B/ });
    await group.click();
    assert.equal(await report.getByText('OPEN-ORDER').count(), 0);
    assert.deepEqual(await columns(), initial);
    await otherGroup.click();
    assert.deepEqual(await columns(), initial);
    await otherGroup.click();
    await group.click();
    assert.deepEqual(await columns(), initial);
    await report.getByRole('row').filter({hasText: 'Customer A'}).getByRole('button').last().click();
    const preview = page.getByRole('dialog');
    await preview.getByText('Extra Style').waitFor();
    assert.match(await preview.innerText(), /Open Style/);
    assert.equal(await preview.locator('tfoot td').nth(4).textContent(), '80');
    assert.match(await preview.innerText(), /2026-10\s+7/);
    assert.match(await preview.innerText(), /2026-11-21\s+13/);
    assert.doesNotMatch(await preview.innerText(), /2026-09/);
    assert.doesNotMatch(await preview.innerText(), /OTHER-ORDER|DONE-ORDER|Customer B/);
    if (lang === 'ko' && theme === 'standard' && width === 1440) {
      await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: {
        write: async items => { window.pngBytes = (await items[0].getType('image/png')).size; }
      }}));
      await preview.getByRole('button', { name: '이미지 복사' }).click();
      await page.waitForFunction(() => window.pngBytes > 1000, null, {timeout: 8000});
    }
    await page.keyboard.press('Escape');
    await preview.waitFor({state:'hidden'});
    await report.getByRole('row').filter({hasText: 'Customer B'}).getByRole('button').last().click();
    const sheet = preview.locator('[data-customer-report]');
    await sheet.waitFor();
    assert.equal((await sheet.innerText()).match(/OTHER-ORDER/g)?.length, 1);
    assert.equal(await sheet.locator('tbody td').first().textContent(), 'OTHER-ORDER');
    assert.ok((await sheet.boundingBox()).height >= 250);
    assert.deepEqual(await sheet.locator('tbody td').allTextContents().then(values => values.slice(3)), ['4,560','0','4,560','27%']);
    assert.equal(await sheet.locator('tfoot').count(), 0);
    assert.ok(await sheet.locator('td, th').evaluateAll(cells => cells.every(cell => cell.scrollWidth <= cell.clientWidth + 1 && cell.scrollHeight <= cell.clientHeight + 1)));
    const layout = () => sheet.locator('th, h2').evaluateAll(nodes => nodes.map(node => [
      node.textContent, node.getBoundingClientRect().width, getComputedStyle(node).fontSize,
    ]));
    const customerLayout = await layout();
    await page.keyboard.press('Escape');
    await preview.waitFor({state:'hidden'});
    await report.getByRole('row').filter({hasText: 'OTHER-ORDER'}).getByRole('button').last().click();
    await sheet.waitFor();
    assert.deepEqual(await layout(), customerLayout);
    assert.equal(await sheet.locator('tbody tr').count(), 1);
    assert.equal(await sheet.locator('tfoot').count(), 0);
    assert.equal(await sheet.locator('tr[data-keyboard-context-menu]').count(), 1);
    await page.keyboard.press('Escape');
    await preview.waitFor({state:'hidden'});
    await report.getByRole('row').filter({hasText: 'OPEN-ORDER'}).getByRole('button').last().click();
    await sheet.waitFor();
    assert.equal(await sheet.locator('tbody tr').count(), 2);
    assert.equal(await sheet.locator('tbody td[rowspan="2"]').textContent(), 'OPEN-ORDER');
    assert.ok(await sheet.getByText('13', {exact:true}).count() > 0);
    assert.match(await sheet.innerText(), /Open Style · 2026-10\s+7/);
    if (lang === 'ko' && theme === 'standard' && width === 1440) {
      await page.evaluate(() => { window.pngBytes = 0; });
      await preview.getByRole('button', { name: '이미지 복사' }).click();
      await page.waitForFunction(() => window.pngBytes > 1000, null, {timeout: 8000});
    }
    await page.keyboard.press('Escape');
    await preview.waitFor({state:'hidden'});
    const words = { ko: ['제외', '포함'], en: ['Exclude', 'Include'], vi: ['Loại Trừ', 'Bao Gồm'] }[lang];
    assert.equal((await filter.textContent()).trim(), words[0]);
    assert.equal(await report.getByRole('cell', { name: 'DONE-ORDER', exact: true }).count(), 0);
    assert.equal(await report.getByRole('switch').count() + await report.getByRole('checkbox').count(), 0);
    assert.doesNotMatch(await report.innerText(), /기준 시각|As Of|As of|Thời điểm|2026.*11.*25/);
    await filter.click(); await page.getByRole('option', { name: words[1], exact: true }).click();
    await report.getByRole('cell', { name: 'DONE-ORDER', exact: true }).waitFor();
    const collapse = report.locator('button[aria-expanded]').first();
    await collapse.click(); assert.equal(await filter.isVisible(), false);
    await collapse.click(); assert.equal((await filter.textContent()).trim(), words[1]);
    await report.locator('[data-search-reset]').click();
    assert.equal(await report.getByRole('cell', { name: 'DONE-ORDER', exact: true }).count(), 0);
    // Billing and paid visibility share the same control, including reversed hidePaid state.
    const other = page.getByRole('region', { name: 'Other completion filters' });
    await other.getByRole('combobox').first().click();
    await page.getByRole('option', { name: words[1], exact: true }).click();
    assert.equal(await page.locator('output').textContent(), 'true');
    assert.equal((await other.getByRole('combobox').nth(1).textContent()).trim(), words[0]);
    await other.locator('[data-search-reset]').click();
    assert.equal(await page.locator('output').textContent(), 'false');
    const bounds = await filter.boundingBox(); assert.ok(bounds.width <= 144 && bounds.width > 100);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
    assert.deepEqual(writes, []); assert.deepEqual(errors, []);
    await page.close(); console.log('PASS completion filters/report', lang, theme, width);
  }
} finally {
  await browser?.close(); server.kill();
  for (const file of [html, jsx]) if (existsSync(file)) unlinkSync(file);
}
