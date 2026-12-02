import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {ORG_ROLE_KEYS,getOrgRoleLabel} from '../frontend/src/constants/organizationAccess.js';
import {workTimeText} from '../frontend/src/constants/workTime.js';
import {approvalBandText} from '../frontend/src/constants/approvalBands.js';
import {dashboardRecipientText} from '../frontend/src/constants/dashboardRecipientSettings.js';
for(const lang of ['ko','en','vi'])for(const role of Object.values(ORG_ROLE_KEYS)){
 assert.equal(workTimeText[lang][role],getOrgRoleLabel(role,'',lang));
 for(const labels of [approvalBandText,dashboardRecipientText])if(role in labels[lang])assert.equal(labels[lang][role],getOrgRoleLabel(role,'',lang));
}
const file='frontend/approval-person-select-test.html',port=43588;
assert.ok(!existsSync(file));
writeFileSync(file,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import{createAppTheme}from'/src/theme';import Editor from'/src/components/WorkTimeApprovalSettings';
const managers=[{id:1,name:'정동원',employeeNo:'BARO001',orgRole:'ADMIN'},{id:2,name:'Trương Yến Ly',employeeNo:'BARO017',orgRole:'ACCOUNTANT'},{id:3,name:'Trương Yến Ly',employeeNo:'BARO028',orgRole:'ACCOUNTANT'}];
function App(){const[form,setForm]=React.useState({drafterRoles:['ADMIN'],proxyRoles:['ADMIN'],approverIds:[1,null]}),[disabled,setDisabled]=React.useState(false);window.form=form;window.lockPicker=()=>setDisabled(true);return React.createElement(Editor,{form,managers,disabled,languageCode:new URLSearchParams(location.search).get('lang'),onChange:patch=>{window.changed=(window.changed||0)+1;setForm(current=>({...current,...patch}));}});}
createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,{theme:createAppTheme('standard')},React.createElement(CssBaseline),React.createElement(App)));
</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/approval-person-select-test.html`)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000},hasTouch:width===390}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${port}/approval-person-select-test.html?lang=${lang}`);
  const first=page.locator('[data-work-time-stage="0"]').getByRole('combobox'),second=page.locator('[data-work-time-stage="1"]').getByRole('combobox');
  await second.fill(getOrgRoleLabel('ACCOUNTANT','',lang));await page.getByRole('option').first().waitFor();
  assert.equal(await page.getByRole('option').count(),2);assert.ok((await page.getByRole('option').first().innerText()).includes(getOrgRoleLabel('ACCOUNTANT','',lang)));
  await second.fill('truong');await page.getByRole('option').first().waitFor();
  assert.equal(await page.getByRole('dialog').count(),0);assert.equal(await page.getByRole('option').count(),2);
  await page.getByRole('option',{name:/BARO017/}).click();
  assert.deepEqual(await page.evaluate(()=>window.form.approverIds),[1,2]);assert.equal(await page.evaluate(()=>window.changed),1);
  await first.fill('BARO017');await page.getByRole('option').waitFor();assert.equal(await page.getByRole('option').getAttribute('aria-disabled'),'true');
  await first.fill('BARO028');await page.getByRole('option').waitFor();assert.equal(await page.evaluate(()=>window.changed),1);
  await first.press('ArrowDown');await first.press('Enter');assert.deepEqual(await page.evaluate(()=>window.form.approverIds),[3,2]);
  await first.fill('no such approver');await first.press('Escape');await first.blur();assert.equal(await first.inputValue(),'Trương Yến Ly');assert.equal(await page.evaluate(()=>window.changed),2);
  await first.focus();await first.locator('xpath=ancestor::*[contains(@class,"MuiAutocomplete-root")]').locator('.MuiAutocomplete-clearIndicator').click();
  assert.deepEqual(await page.evaluate(()=>window.form.approverIds),[null,2]);
  await page.evaluate(()=>window.lockPicker());assert.equal(await first.isDisabled(),true);assert.equal(await second.isDisabled(),true);
  assert.equal(await page.getByRole('dialog').count(),0);assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Inline approver picker: ko/en/vi desktop/mobile, accented names, employee IDs, duplicate guard, keyboard selection, Escape, clear and disabled state passed.');
}finally{await browser?.close();server.kill();if(existsSync(file))unlinkSync(file);}
