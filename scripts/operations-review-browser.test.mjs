import assert from 'node:assert/strict';
import {writeFileSync,rmSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright-core';
const port=43853, name='ops-review-'+process.pid;
const html='frontend/'+name+'.html',jsx='frontend/'+name+'.jsx';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore'});
let browser;
try{
 writeFileSync(html,'<meta charset="utf-8"><div id="root"></div><script type="module" src="/'+name+'.jsx"></script>');
 writeFileSync(jsx,`import React from 'react';
 import {createRoot} from 'react-dom/client';
 import OperationsReview from './src/components/OperationsReview';
 const root=createRoot(document.getElementById('root'));
 window.render=(orgId,lang)=>root.render(<OperationsReview key={orgId} languageCode={lang} orgId={orgId} onNavigate={p=>window.path=p}/>);
 window.render(1,'ko');`);
 const url='http://127.0.0.1:'+port+'/'+name+'.html';
 for(let n=0;n<100;n++){
  try{if((await fetch(url)).ok)break;}catch{}
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const page=await browser.newPage({viewport:{width:360,height:640}});
 page.setDefaultTimeout(12000);
 await page.route('**/src/utils/apiClient.js*',route=>route.fulfill({contentType:'application/javascript',body:`
 export const buildQueryString=({orgId})=>'?orgId='+orgId;
 export const requestJSON=(path,opts)=>{window.request=path;window.signal=opts.signal;return new Promise((resolve,reject)=>{window.respond=resolve;window.fail=reject})};`}));
 await page.route('**/src/context/AppContext.jsx*',route=>route.fulfill({contentType:'application/javascript',
  body:'export const useAppActions=()=>({showNotification:message=>{window.notice=message;}});'}));
 await page.goto(url);
 const click=name=>page.getByRole('button',{name,exact:true}).click();
 await click('점검 실행');
 await page.waitForFunction(()=>window.request?.endsWith('orgId=1'));
 await page.evaluate(()=>{window.previous=window.respond;window.render(2,'en')});
 await page.waitForFunction(()=>window.signal.aborted);
 await page.evaluate(()=>window.previous({areas:['production'],rows:[{source:'wrong',reason:'OVER',total:1}]}));
 await click('Run checks');
 await page.waitForFunction(()=>window.request?.endsWith('orgId=2'));
 await page.evaluate(()=>window.fail());
 await page.waitForFunction(()=>window.notice==='Check failed. Try again.');
 await click('Run checks');
 await page.waitForFunction(()=>!window.signal.aborted);
 await page.evaluate(()=>window.respond({areas:['production'],rows:[{source:'A/B',reason:'OVER',total:1}]}));
 await click('A/B');
 assert.equal(await page.evaluate(()=>window.path),'/order/A%2FB');
 assert.equal(await page.getByText('wrong').count(),0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.evaluate(()=>window.render(3,'vi'));
 await click('Kiểm tra');
 await page.waitForFunction(()=>window.request?.endsWith('orgId=3'));
 await page.evaluate(()=>window.respond({areas:['shipping'],rows:[]}));
 await page.getByText('Không có mục cần xem trong phạm vi kiểm tra.').waitFor();
 console.log('Operations review browser passed');
}finally{
 await browser?.close();server.kill();
 for(const file of [html,jsx])rmSync(file,{force:true});
}
