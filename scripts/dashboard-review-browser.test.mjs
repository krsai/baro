import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const file='frontend/dashboard-review-test.html',port=43493;
writeFileSync(file,`<div id="root"></div><script type="module">import React from 'react';import{createRoot}from'react-dom/client';import Review from '/src/components/DashboardReviewState.jsx';import Card from '/src/components/DashboardAlertsCard.jsx';createRoot(document.getElementById('root')).render(React.createElement(Review,{scope:'company:admin',languageCode:'en'},React.createElement(Card,{title:'Review required',languageCode:'en',text:{empty:'No review items'},items:[{key:'source:1:revision:2',text:'Review source'}],onSelect:()=>window.opened=true})));</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/dashboard-review-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});const page=await browser.newPage();await page.goto(`http://127.0.0.1:${port}/dashboard-review-test.html`);
 await page.getByRole('button',{name:'Review source',exact:true}).click();assert.equal(await page.evaluate(()=>window.opened),true);
 const filter=page.getByRole('combobox',{name:'Status'});
 const select=async label=>{await filter.click();await page.getByRole('option',{name:label,exact:true}).click();};
 await page.getByRole('button',{name:'Confirm',exact:true}).click();assert.equal(await page.getByRole('button',{name:'Review source',exact:true}).count(),0);
 await page.reload();await select('Confirmed');await page.getByRole('button',{name:'Review source',exact:true}).waitFor();
 await select('All');await page.getByRole('button',{name:'Review source',exact:true}).waitFor();
 await page.getByRole('button',{name:'Mark unconfirmed',exact:true}).click();await select('Unconfirmed');await page.getByRole('button',{name:'Review source',exact:true}).waitFor();
 await page.getByRole('button',{name:'Confirm',exact:true}).click();await page.clock.install();await page.clock.fastForward(7*86400000);await select('Confirmed');await page.getByRole('button',{name:'Review source',exact:true}).waitFor();
 assert.equal(await page.locator('body').innerText().then(text=>text.includes('24 hours')),false);
 console.log('Review detail, confirmation, persisted status, all filters, reopen and no timed expiry: PASS');
}finally{await browser?.close();server.kill();unlinkSync(file);}
