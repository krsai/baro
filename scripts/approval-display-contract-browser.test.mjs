import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const html='frontend/approval-display-contract-test.html',jsx=html.replace('.html','.jsx'),port=43519;
assert.ok(!existsSync(html)&&!existsSync(jsx));
writeFileSync(html,'<html><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/approval-display-contract-test.jsx"></script></html>');
writeFileSync(jsx,`import React from'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline,Stack}from'@mui/material';import{createAppTheme}from'/src/theme';const theme=createAppTheme(new URLSearchParams(location.search).get('theme'));import Flow from'/src/components/ApprovalStageFlow';import Summary from'/src/components/ApprovalLineSummary';const lang=new URLSearchParams(location.search).get('lang');const stages=[{key:'first',name:'Reviewer',employeeId:2,candidates:[{id:2,name:'Reviewer'}],decision:'APPROVED'},{key:'final',name:'Manager',employeeId:3,candidates:[{id:3,name:'Manager'},{id:4,name:'Other'}],state:'REQUESTED'}];function App(){return <ThemeProvider theme={theme}><CssBaseline/><Stack spacing={2} sx={{p:2}}><section data-view><Flow readOnly drafter={{id:1,name:'Author'}} stages={stages} languageCode={lang}/></section><section data-select><Flow drafter={{id:1,name:'Author'}} stages={stages} languageCode={lang} onChange={(key,id)=>window.selection={key,id}}/></section><section data-empty-summary><Flow readOnly drafter={{id:1,name:'Author'}} stages={[]} languageCode={lang}/></section><section data-empty-select><Flow compact drafter={{id:1,name:'Author'}} stages={[]} languageCode={lang} onChange={()=>{}}/></section><section data-summary><Summary cells={[{key:'a',label:'Author',name:'Author',status:'drafter'}]} languageCode={lang}/></section></Stack></ThemeProvider>;}createRoot(document.getElementById('root')).render(<App/>);`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/approval-display-contract-test.html`)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const theme of ['standard','compact'])for(const lang of ['ko','en','vi'])for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${port}/approval-display-contract-test.html?lang=${lang}&theme=${theme}`);
  const view=page.locator('[data-view]'),select=page.locator('[data-select]');await view.getByText('Author',{exact:true}).waitFor();
  assert.equal(await view.locator('input,button,[role=combobox]').count(),0);
  assert.equal(await view.locator('[data-approval-summary-cell]').count(),3);
  assert.equal(await view.locator('[data-approval-state=approved]').count(),1);
  assert.equal(await view.locator('[data-approval-state=pending]').count(),1);
  assert.equal(await page.locator('[data-summary] button').count(),0);
  await select.getByRole('combobox').last().click();await page.getByRole('option',{name:'Other',exact:true}).click();
  assert.deepEqual(await page.evaluate(()=>window.selection),{key:'final',id:4});
  const empty=page.locator('[data-empty-summary]'),notice=empty.locator('[data-approval-empty-state]');
  assert.equal(await notice.count(),1);assert.equal(await empty.locator('input,button,[role=combobox]').count(),0);
  const author=await empty.locator('[data-approval-state=drafter]').boundingBox(),state=await notice.boundingBox();
  assert.ok(Math.abs(author.y-state.y)<1,'author and no-approval state share a baseline');
  assert.ok(Math.abs(author.height-state.height)<1,'author and no-approval state share a height');
  assert.ok(state.x>author.x+author.width,'no-approval state follows the author');
  assert.equal(await notice.evaluate(node=>node.scrollWidth<=node.clientWidth+1),true);
  assert.equal(await page.locator('[data-empty-select] [data-approval-empty-state]').count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS approval display/selection contract: ko/en/vi desktop/mobile standard/compact, aligned no-approval cards, no display inputs, exact saved person, state colors and selectable target.');
}finally{await browser?.close();server.kill();for(const file of [html,jsx])if(existsSync(file))unlinkSync(file);}
