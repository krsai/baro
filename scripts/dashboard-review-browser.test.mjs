import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const file='frontend/dashboard-review-test.html',port=43493;
writeFileSync(file,`<div id="root"></div><script type="module">import React from 'react';import{createRoot}from'react-dom/client';import Review from '/src/components/DashboardReviewState.jsx';import Item from '/src/components/DashboardAlertItem.jsx';createRoot(document.getElementById('root')).render(React.createElement(Review,{scope:'company:admin',languageCode:'en'},React.createElement(Item,{reviewKey:'source:1:revision:2',title:'Review source',onClick:()=>window.opened=true})));</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/dashboard-review-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});const page=await browser.newPage();await page.goto(`http://127.0.0.1:${port}/dashboard-review-test.html`);
 await page.getByRole('button',{name:'Review source',exact:true}).click();assert.equal(await page.evaluate(()=>window.opened),true);
 await page.getByRole('button',{name:'Hide for now',exact:true}).click();assert.equal(await page.getByRole('button',{name:'Review source',exact:true}).count(),0);
 await page.reload();await page.getByRole('button',{name:'Show hidden',exact:true}).click();await page.getByRole('button',{name:'Review source',exact:true}).waitFor();await page.getByRole('button',{name:'Restore',exact:true}).click();await page.getByRole('button',{name:'Show review list',exact:true}).click();await page.getByRole('button',{name:'Review source',exact:true}).waitFor();
 await page.getByRole('button',{name:'Hide for now',exact:true}).click();await page.evaluate(()=>{const key='baro:dashboard-review:company:admin';localStorage.setItem(key,JSON.stringify({'source:1:revision:2':Date.now()-1}));});await page.reload();await page.getByRole('button',{name:'Review source',exact:true}).waitFor();console.log('Review detail, hide, persistence, hidden list, restore and expiry: PASS');
}finally{await browser?.close();server.kill();unlinkSync(file);}
