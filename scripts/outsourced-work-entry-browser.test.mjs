import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, writeFileSync, unlinkSync } from 'node:fs';
import { chromium } from 'playwright-core';

const html = 'frontend/outsourced-work-entry-test.html', port = 43543;
assert.ok(!existsSync(html));
writeFileSync(html, `<meta charset="utf-8"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import theme from'/src/theme';import Work from'/src/pages/App/work/WorkDetail';
const factory={id:1,name:'HANOI',wagePerSecond:0};
const plan={id:10,dbId:10,styleId:1,styleRefId:1,styleCode:'STYLE-A',styleName:'STYLE-A',factoryId:1,assignmentQuantity:100,assignmentCtSnapshot:{quantity:100,pieceCtTotalSeconds:10,assignmentCtTotalSeconds:1000,processes:[{styleProcessId:20,processCode:'SEW',name:'Partial sewing',pieceCtSeconds:10}]}};
const log={id:50,recordKind:'OUTSOURCING',factoryId:1,factoryName:'HANOI',workDate:'2026-12-21',coverageStartDate:'2026-12-21',coverageEndDate:'2026-12-21',records:[{id:60,isOutsourced:true,outsourcingPartnerId:7,outsourceVendorName:'Vendor A',outsourceUnitPrice:2500,styleId:1,styleCode:'STYLE-A',styleProcessId:20,processCode:'SEW',processName:'Partial sewing',quantity:12,assignmentPlanId:10}]};
if(new URLSearchParams(location.search).has('fractional'))log.records[0].outsourceUnitPrice=2500.1;
const context={factory,workers:[{id:'partner:7',partnerId:7,name:'Vendor A',vendorName:'Vendor A',isOutsourced:true}],assignments:[plan,{...plan,id:11,dbId:11,factoryId:2,styleCode:'OTHER-FACTORY',styleName:'OTHER-FACTORY'}],styleOverview:[{workOrderId:2,styleId:2,styleCode:'UNASSIGNED',styleName:'UNASSIGNED',isAssigned:false,assignmentIds:[],orderedQuantity:100}]};window.fixtureContext=context;
createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme},React.createElement(CssBaseline),React.createElement(MemoryRouter,null,React.createElement(Work,{recordKind:'OUTSOURCING',initialLog:new URLSearchParams(location.search).has('new')?null:log,initialContext:context,onSave:async payload=>{window.savedPayload=payload;return{id:50};}}))));
</script>`);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: 'frontend', stdio: 'ignore', windowsHide: true });
let browser;
try {
  for (let i=0;i<100;i++) { try { if ((await fetch(`http://127.0.0.1:${port}/outsourced-work-entry-test.html`)).ok) break; } catch {} await new Promise(r=>setTimeout(r,100)); }
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  for (const width of [1440,390]) {
    const page=await browser.newPage({viewport:{width,height:1000}}), errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const stub=(pattern,body)=>page.route(pattern,r=>r.fulfill({contentType:'application/javascript',body}));
    await stub('**/src/context/AuthContext.jsx*','export const useAuth=()=>({activeOrgId:1,activeFactoryId:1,activeOrgRole:"ADMIN"});');
    await stub('**/src/context/LanguageContext.jsx*','export const useLanguage=()=>({languageCode:"en"});');
    await stub('**/src/context/AppContext.jsx*','window.notices=[];const actions={showNotification:message=>window.notices.push(String(message)),removeNotification:()=>{},setUnsavedChangesGuard:()=>{},clearUnsavedChangesGuard:()=>{},markTabChanged:()=>{},clearTabChanged:()=>{}};export const useAppActions=()=>actions;');
    await stub('**/src/utils/attributeApi.js*','export const fetchProcessAttributes=async()=>[];');
    await stub('**/src/pages/App/work/workLogStorage.js*','export const loadWorkLogContext=async options=>{window.requestedFactoryId=options.factoryId;return {...window.fixtureContext,factory:{...window.fixtureContext.factory,id:options.factoryId}};};');
    let twoFactories=false;
    await page.route('**/factories?*',r=>r.fulfill({json:[{id:1,name:'HANOI',wagePerSecond:0},...(twoFactories?[{id:2,name:'DANANG',wagePerSecond:0}]:[])]}));
    await page.route('**/business-partners?*',r=>r.fulfill({json:[{id:7,name:'Vendor A'}]}));
    await page.goto(`http://127.0.0.1:${port}/outsourced-work-entry-test.html`);
    await page.waitForFunction(()=>document.body.innerText.includes('30,000'),null,{timeout:10000}).catch(async e=>{throw Error(e.message+' '+errors.join('; ')+' '+await page.locator('body').innerText());});
    assert.equal(await page.getByText('Vendor A',{exact:true}).count()>0 || await page.locator('input[value="Vendor A"]').count()>0,true);
    assert.equal(await page.getByText(/30,000/).count()>0,true,'saved vendor price × quantity is displayed');
    assert.equal(await page.getByText('CT (sec/pcs)',{exact:true}).count(),0);
    const note=page.getByTestId('work-note').locator('textarea').first();await note.fill('CHECK');
    await page.getByRole('button',{name:'Save',exact:true}).click();
    await page.waitForFunction(()=>Boolean(window.savedPayload));
    const payload=await page.evaluate(()=>window.savedPayload);
    assert.equal(payload.recordKind,'OUTSOURCING');assert.equal(payload.totalCtSeconds,0);
    assert.equal(payload.records.length,1);
    const row=payload.records[0];assert.equal(row.workerId,null);assert.equal(row.outsourcingPartnerId,7);
    assert.equal(row.outsourceUnitPrice,2500);assert.equal(row.quantity,12);assert.equal(row.ctSeconds,0);
    assert.equal(row.assignmentPlanId,10);assert.equal(row.styleProcessId,20);
    if(width===1440)await page.locator('tbody tr').first().locator('[data-work-edit-activator="true"]').first().click();
    const price=page.getByLabel('Outsource Unit Price',{exact:true});await price.fill('3000');await price.press('Tab');
    assert.equal(await page.getByText(/36,000/).count()>0,true);
    await page.evaluate(()=>{delete window.savedPayload;});await page.getByRole('button',{name:'Save',exact:true}).click();
    await page.waitForFunction(()=>Boolean(window.savedPayload));assert.equal((await page.evaluate(()=>window.savedPayload.records[0])).outsourceUnitPrice,3000);
    if(width===1440)await page.locator('tbody tr').first().locator('[data-work-edit-activator="true"]').first().click();
    await price.fill('');await price.press('Tab');await page.evaluate(()=>{delete window.savedPayload;});
    await page.getByRole('button',{name:'Save',exact:true}).click();
    await page.waitForFunction(()=>window.notices.some(text=>text.includes('Enter an outsourcing unit price of 0 or more.')));
    assert.equal(await page.evaluate(()=>window.savedPayload===undefined),true,'a blank vendor price must not be silently saved as zero');
    await page.goto(`http://127.0.0.1:${port}/outsourced-work-entry-test.html?fractional=1`);
    const fractionalSave=page.getByRole('button',{name:'Save',exact:true});
    await page.waitForFunction(()=>document.body.innerText.includes('30,001'));
    assert.equal(await fractionalSave.isDisabled(),true,'loaded record starts unchanged');
    if(width===1440)await page.locator('tbody tr').first().locator('[data-work-edit-activator="true"]').first().click();
    await page.getByLabel('Outsource Unit Price',{exact:true}).fill('2500.2');await page.getByTestId('work-note').click();
    assert.equal(await fractionalSave.isDisabled(),false,'fractional price changes must mark the record dirty');
    await fractionalSave.click();await page.waitForFunction(()=>Boolean(window.savedPayload));
    assert.equal(await page.evaluate(()=>window.savedPayload.records[0].outsourceUnitPrice),2500.2);
    if(width===390){
      await page.goto(`http://127.0.0.1:${port}/outsourced-work-entry-test.html?new=1`);
      const vendor=page.getByRole('textbox',{name:'Outsourcing Partner',exact:true});await vendor.fill('Vendor A');await vendor.press('Enter');
      const style=page.getByRole('textbox',{name:'Style',exact:true});await style.press('F2');
      const lookup=page.getByRole('dialog');await lookup.waitFor();
      assert.equal(await lookup.getByText('OTHER-FACTORY',{exact:true}).count(),0,'another factory assignment cannot be selected');
      const unassigned=lookup.getByRole('row').filter({hasText:'UNASSIGNED'});assert.equal(await unassigned.getAttribute('aria-disabled'),'true');
      await unassigned.dispatchEvent('dblclick');assert.equal(await lookup.isVisible(),true,'unassigned style cannot be confirmed');
      await page.keyboard.press('Escape');await lookup.waitFor({state:'hidden'});
      for(const [label,value] of [['Outsourcing Partner','Vendor A'],['Style','STYLE-A'],['Process','SEW']]){
        const input=page.getByRole('textbox',{name:label,exact:true});await input.fill(value);await input.press('Enter');
      }
      await page.getByLabel(/Production.*pcs/i).first().fill('12');
      await page.getByLabel('Outsource Unit Price',{exact:true}).fill('2500');
      await page.getByRole('button',{name:'Save',exact:true}).click();
      await page.waitForFunction(()=>Boolean(window.savedPayload));
      const created=await page.evaluate(()=>window.savedPayload);
      assert.equal(created.recordKind,'OUTSOURCING');assert.equal(created.totalCtSeconds,0);
      assert.equal(created.records[0].outsourcingPartnerId,7);assert.equal(created.records[0].outsourceUnitPrice,2500);
      assert.equal(created.records[0].quantity,12);assert.equal(created.records[0].styleProcessId,20);
      console.log('PASS new outsourced entry: explicit vendor/style/process selection and save');
      twoFactories=true;
      await page.goto(`http://127.0.0.1:${port}/outsourced-work-entry-test.html?new=1`);
      const factoryField=page.getByRole('textbox',{name:'Factory',exact:true});
      await factoryField.fill('HANOI');await factoryField.press('Enter');
      const vendorField=page.getByRole('textbox',{name:'Outsourcing Partner',exact:true});await vendorField.fill('Vendor A');await vendorField.press('Enter');
      const styleField=page.getByRole('textbox',{name:'Style',exact:true});await styleField.press('F2');await lookup.waitFor();
      assert.equal(await lookup.getByText('OTHER-FACTORY',{exact:true}).count(),0);
      await page.keyboard.press('Escape');await lookup.waitFor({state:'hidden'});
      await factoryField.fill('DANANG');await factoryField.press('Enter');
      await vendorField.fill('Vendor A');await vendorField.press('Enter');
      await styleField.press('F2');await lookup.waitFor();
      assert.equal(await lookup.getByText('STYLE-A',{exact:true}).count(),0,'the first factory assignment is unavailable in the second factory');
      await page.keyboard.press('Escape');await lookup.waitFor({state:'hidden'});
      await styleField.fill('OTHER-FACTORY');await styleField.press('Enter');
      const processField=page.getByRole('textbox',{name:'Process',exact:true});await processField.fill('SEW');await processField.press('Enter');
      await page.getByLabel(/Production.*pcs/i).first().fill('5');await page.getByLabel('Outsource Unit Price',{exact:true}).fill('2500');
      await page.getByRole('button',{name:'Save',exact:true}).click();await page.waitForFunction(()=>Boolean(window.savedPayload));
      const secondFactory=await page.evaluate(()=>window.savedPayload);
      assert.equal(secondFactory.factoryId,2);assert.equal(secondFactory.records[0].assignmentPlanId,11);
      assert.equal(secondFactory.records[0].quantity,5);assert.equal(secondFactory.totalCtSeconds,0);
      assert.equal(await page.evaluate(()=>window.requestedFactoryId),2);
      console.log('PASS two factories: factory selection restricts assignment and saves that factory allocation');
    }
    assert.deepEqual(errors,[]);await page.close();console.log('PASS actual outsourced form, price, quantity and save payload',width);
  }
} finally { await browser?.close();server.kill();if(existsSync(html))unlinkSync(html); }
