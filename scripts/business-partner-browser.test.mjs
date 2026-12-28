import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, writeFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import {recordDetailsText} from '../frontend/src/constants/rowActions.js';
const executablePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium'].find(existsSync);
assert.ok(executablePath);
const fixture = path.resolve('frontend/business-partner-acceptance.html');
assert.ok(!existsSync(fixture));
writeFileSync(fixture, `<!doctype html><html><head><meta charset="UTF-8"></head><body><div id="root"></div><script type="module">import React from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter} from 'react-router-dom';import {AppProvider} from '/src/context/AppContext.jsx';import Partners from '/src/pages/App/BusinessPartners.jsx';import Costs from '/src/pages/App/PartnerTransactionCosts.jsx';import {setRequestContext}from'/src/utils/apiClient';setRequestContext({accessToken:'isolated-review-token',userEmail:'review@example.test',orgId:1});createRoot(document.getElementById('root')).render(React.createElement(AppProvider,null,React.createElement(MemoryRouter,null,React.createElement('div',{id:'partners'},React.createElement(Partners,{type:'PROCESS_OUTSOURCING'})),React.createElement('div',{id:'costs'},React.createElement(Costs)))));</script></body></html>`);
const port = 43188, vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: path.resolve('frontend'), stdio: 'ignore' });
let browser;
try {
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/business-partner-acceptance.html`)).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
  browser = await chromium.launch({ executablePath, headless: true });
  const page = await browser.newPage(); const errors = []; let deletes = 0;
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.install({ time: new Date('2026-10-13T12:00:00+07:00') });
  await page.route('**/src/context/AuthContext.jsx*', route => route.fulfill({ contentType: 'application/javascript', body: 'const auth={activeOrgId:1,activeOrgRole:"ADMIN",accessProfile:{systemRole:"USER"}};export const useAuth=()=>auth;' }));
  await page.route('**/src/context/LanguageContext.jsx*', route => route.fulfill({ contentType: 'application/javascript', body: 'import React from "/node_modules/.vite/deps/react.js";export const LanguageContext=React.createContext(null);export const useLanguage=()=>({languageCode:"ko"});' }));
  const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
  let partners = [{ id: 11, name: 'Used Partner', type: 'PROCESS_OUTSOURCING', isActive: true, hasUsageHistory: true }, { id: 12, name: 'Unused Partner', type: 'PROCESS_OUTSOURCING', isActive: true, hasUsageHistory: false }, { id: 13, name: 'Concurrent Partner', type: 'PROCESS_OUTSOURCING', isActive: true, hasUsageHistory: false }];
  const role={id:1,code:'PROCESS_OUTSOURCING',nameKo:'Process',nameEn:'Process',isActive:true},industry={id:10,code:'SEWING',nameKo:'Sewing',nameEn:'Sewing',partnerRoleId:1,isActive:true};
  partners=partners.map((row,index)=>({...row,partyKind:'CORPORATE',code:['USED','UNUS','CONC'][index],businessNumber:'TAX-'+(index+1),country:'VN',sourceKind:'BUSINESS',canEditProfile:true,classification:{revision:0,roleIds:[1],industryIds:[10],industries:[industry]}}));
  await page.route('**/partner-editor/entity/*?*',route=>route.fulfill({headers,json:partners.find(row=>row.id===Number(new URL(route.request().url()).pathname.split('/').at(-1)))}));
  await page.route('**/partner-classifications/options?*',route=>route.fulfill({headers,json:{roles:[role],industries:[industry]}}));
  await page.route('**/partner-handled-items/options?*',route=>route.fulfill({headers,json:{industries:[],bases:[]}}));
  let historyReads=0;
  await page.route('**/business-partners**', async route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers, status: 204 });
    if (new URL(route.request().url()).pathname.endsWith('/history')) { historyReads++; return route.fulfill({headers,json:{records:[],costs:[]}}); }
    if (route.request().method() === 'PUT') { partners[0] = { ...partners[0], ...route.request().postDataJSON() }; return route.fulfill({ headers, json: partners[0] }); }
    if (route.request().method() === 'DELETE') {
      if (new URL(route.request().url()).pathname.endsWith('/13')) { partners.find(row => row.id === 13).hasUsageHistory = true; return route.fulfill({ headers, status: 409, json: { error: 'PARTNER_HAS_TRANSACTION_HISTORY' } }); }
      deletes++; partners = partners.filter(row => row.id !== 12); return route.fulfill({ headers, json: { ok: true } });
    }
    return route.fulfill({ headers, json: partners });
  });
  await page.route('**/outsourcing-service-types?*', route => route.fulfill({ headers, json: [] }));
  await page.route('**/expense-approval-settings?*',route=>route.fulfill({headers,json:{canDraft:true}}));
  await page.route('**/shipping-financial-documents/expenses?*',route=>route.fulfill({headers,json:[]}));
  await page.route('**/expense-requests?*',route=>route.fulfill({headers,json:[]}));
  await page.route('**/expense-types', route => route.fulfill({ headers, json: [{ id: 1, nameKo: '제작 외주', entryMode: 'PROCESS', isActive: true }] }));
  await page.route('**/outsourcing-requests?*', route => route.fulfill({ headers, json: [{ id: 1, partner: { id: 11, name: partners[0].name }, transactionDate: '2026-10-10', description: 'Existing cost', amount: '100', currency: 'VND' }] }));
  await page.route('**/text-acronyms',route=>route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{revision:1,entries:[]}}));
  await page.route('**/company-connections?*',route=>route.fulfill({headers,json:[]}));
  await page.route('**/entities/*/bank-accounts?*',route=>route.fulfill({headers,json:{accounts:[],currencies:[{id:1,code:'VND'}]}}));
  await page.goto(`http://127.0.0.1:${port}/business-partner-acceptance.html`);
  const used = page.locator('#partners tbody tr').filter({ has: page.getByText('Used Partner', { exact: true }) });
  const unused = page.locator('#partners tbody tr').filter({ hasText: 'Unused Partner' });
  try{await used.waitFor();}catch(error){console.error({errors,body:await page.locator('body').innerText()});throw error;}
  assert.deepEqual(await page.locator('#partners thead th').allTextContents(), ['상태','거래처 유형','코드','거래처명','국가','담당자','연락처','이메일','등록일','작업']);
  await used.getByText('Used Partner', { exact: true }).click();
  assert.equal(await page.getByText('외주 작업 내역', { exact: true }).count(), 0);
  assert.equal(await page.getByRole('dialog').count(),0);assert.equal(await used.getAttribute('data-record-selected'),'true');
  await used.getByRole('button', { name: recordDetailsText.ko, exact: true }).click();
  await page.getByRole('dialog').waitFor();
  assert.equal(await page.getByText('거래 내역',{exact:true}).count(),0);
  assert.equal(await page.getByText('외주 작업 내역',{exact:true}).count(),0);
  assert.equal(historyReads,0);
  assert.equal(await page.getByText('거래 비용', { exact: true }).count(), 0);
  assert.equal(await page.getByText('비용 신청 내역', { exact: true }).count(), 0);
  await page.keyboard.press('Escape');
  assert.equal(await used.getByRole('button', { name: '삭제', exact: true }).isDisabled(), true);
  assert.equal(await used.getByRole('button', { name: recordDetailsText.ko, exact: true }).isEnabled(), true);
  await unused.getByRole('button', { name: '삭제', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '삭제', exact: true }).click();
  await unused.waitFor({ state: 'detached' }); assert.equal(deletes, 1);
  const concurrent = page.locator('#partners tbody tr').filter({ hasText: 'Concurrent Partner' });
  await concurrent.getByRole('button', { name: '삭제', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '삭제', exact: true }).click();
  try{await page.getByRole('alert').filter({ hasText: '사용 이력이 있는 거래처는 삭제할 수 없습니다.' }).waitFor();}catch(error){console.error({errors,partners,body:(await page.locator('body').innerText()).slice(-2800)});throw error;}
  assert.equal(await concurrent.getByRole('button', { name: '삭제', exact: true }).isDisabled(), true);
  await used.getByRole('button', { name: recordDetailsText.ko, exact: true }).click();
  const taxNumber=page.getByRole('dialog').locator('input[name=businessNumber]');
  assert.equal(await taxNumber.getAttribute('required'),null);
  await taxNumber.fill('');
  await page.getByRole('dialog').locator('input[name=name]').fill('Renamed Partner');
  await page.getByRole('dialog').getByRole('button', { name: '저장', exact: true }).click();
  await page.locator('#costs').getByText('RENAMED PARTNER', { exact: true }).waitFor();
  assert.equal(partners[0].id, 11);assert.equal(partners[0].name,'RENAMED PARTNER');assert.ok(!partners[0].businessNumber);assert.deepEqual(errors, []);
  console.log('Partner browser checks passed: used deletion disabled, unused deletion confirmed, used partner editable, existing costs refresh with current FK name.');
} finally { await browser?.close(); vite.kill(); unlinkSync(fixture); }
