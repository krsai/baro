import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, writeFileSync, unlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
const require = createRequire(import.meta.url);
const { calculateAssignmentAtProgress } = require('../backend/dist/production/assignmentAtProgress.js');
const { displayProductionProgress } = require('../backend/dist/services/productionProgress.js');
const predictions = new Map([[1, { styleId: 7, prediction: { version: 'shared-at-v1', a: 10, b: 0 } }],
  [2, { styleId: 7, prediction: { version: 'shared-at-v1', a: 90, b: 0 } }]]);
const cases = [[100, 0, false, 10], [0, 100, false, 90], [100, 50, false, 55],
  [100, 100, false, 99], [100, 100, true, 100], [100, 0, false, null]];
const rows = cases.map(([fast, slow, completed, expected], index) => {
  const result = calculateAssignmentAtProgress({ styleId: 7, plannedQuantity: 100,
    processes: [{ styleProcessId: 1 }, { styleProcessId: 2 }],
    processTotalsByKey: new Map([['style-process:1', fast], ['style-process:2', slow]]),
    predictions: expected == null ? new Map() : predictions });
  const percent = displayProductionProgress(result.atProgressRatio == null ? null : result.atProgressRatio * 100, completed);
  assert.equal(percent, expected);
  return { id: index, percent };
});
const file = 'frontend/assignment-at-progress-test.html', port = 43665;
assert.ok(!existsSync(file));
writeFileSync(file, `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import{DndContext}from'@dnd-kit/core';import{appThemes}from'/src/theme';import Card from'/src/pages/App/assign/components/CompactBoardCard';
const rows=${JSON.stringify(rows)},languageCode=new URLSearchParams(location.search).get('lang');
createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme:appThemes.standard},React.createElement(CssBaseline),React.createElement(DndContext,null,rows.map(row=>React.createElement('div',{'data-case':row.id,key:row.id,style:{padding:8}},React.createElement(Card,{draggableId:'at-'+row.id,languageCode,styleName:'AT progress',quantity:100,progressPercent:row.percent,disabled:true}))))));</script>`);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: 'frontend', stdio: 'ignore', windowsHide: true });
let browser;
try {
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/assignment-at-progress-test.html`)).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
  browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  for (const lang of ['ko', 'en', 'vi']) for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } }), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${port}/assignment-at-progress-test.html?lang=${lang}`);
    for (const row of rows) {
      const card = page.locator(`[data-case="${row.id}"]`);
      await card.getByText(row.percent == null ? '—' : `${row.percent}%`, { exact: true }).waitFor();
      assert.equal(await card.getByRole('progressbar').getAttribute('aria-valuenow'), String(row.percent ?? 0));
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
    assert.deepEqual(errors, []); await page.close();
    console.log('PASS actual AT weighted progress cards, missing AT and completion', lang, width);
  }
} finally { await browser?.close(); server.kill(); if (existsSync(file)) unlinkSync(file); }
