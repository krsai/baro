import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const html='frontend/accounting-group-test.html',jsx='frontend/accounting-group-test.jsx',port=43491;
for(const path of [html,jsx])assert.ok(!existsSync(path));
writeFileSync(html,'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/accounting-group-test.jsx"></script>');
writeFileSync(jsx,`import React from'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline}from'@mui/material';import{createAppTheme}from'/src/theme';const theme=createAppTheme(new URLSearchParams(location.search).get('theme'));import Lookup from'/src/components/LookupSearchDialog';import Field from'/src/components/AccountingCodeField';const rows=[{id:1,code:'DEXL',name:'DEX LOGIS'},{id:2,code:'THES',name:'THE SAN'},{id:3,code:'BARO',name:'BARO'},{id:4,code:'BLOCK',name:'Unavailable'}];function Demo(){const[q,setQ]=React.useState('');window.selected=[];const first={id:20,nameEn:'Zulu',sortOrder:2,partnerRole:{id:9,sortOrder:0}},second={id:10,nameEn:'Alpha',sortOrder:0,partnerRole:{id:1,sortOrder:1}},code=(id,base,tax,industries)=>({id,isActive:true,code:base+({1:'V',2:'Z',3:'E'})[tax],taxTreatmentId:tax,base:{code:base,nameEn:base,industryLinks:industries.map(industry=>({industry}))}});if(new URLSearchParams(location.search).has('accounting'))return <ThemeProvider theme={theme}><CssBaseline/><Field codes={[code(1,'AAA',3,[second]),code(2,'ZZZ',3,[first]),code(3,'ZZZ',1,[first]),code(4,'ZZZ',2,[first]),code(5,'BBB',1,[second,first])]} value={null} languageCode={new URLSearchParams(location.search).get('lang')} onSelect={row=>window.selected.push(row.id)}/></ThemeProvider>;return <ThemeProvider theme={theme}><CssBaseline/><Lookup open title='Forwarder' query={q} onQueryChange={setQ} options={Array.from({length:65},(_,i)=>({id:i+1,code:'C'+String(i+1).padStart(3,'0'),name:i<40?'Air':'Bank',category:i<40?'air':'bank'}))} getOptionGroups={row=>[{key:row.category,label:row.name}]}  renderDetails={row=><div data-testid="preview">{row.code} details</div>} getOptionDisabled={()=>false} languageCode={new URLSearchParams(location.search).get('lang')} columns={[{key:'code',label:'Code',value:r=>r.code},{key:'name',label:'Name',value:r=>r.name}]} onConfirm={()=>{window.unexpectedConfirm=(window.unexpectedConfirm||0)+1;}} onSelect={row=>window.selected.push(row.id)} onClose={()=>{}}/></ThemeProvider>;}createRoot(document.getElementById('root')).render(<Demo/>);`);
const vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/accounting-group-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});

 const page=await browser.newPage({viewport:{width:1280,height:900}});
 await page.goto('http://127.0.0.1:43491/accounting-group-test.html?lang=en');
 const rows=page.locator('tbody tr');await rows.nth(64).waitFor();assert.equal(await rows.count(),65);
 assert.equal(await page.getByRole('button',{name:'Next',exact:true}).count(),0);
 const nav=page.getByRole('navigation',{name:'Category'});await nav.getByRole('button',{name:'Air'}).click();assert.equal(await rows.count(),40);
 const boxes=await Promise.all([nav.boundingBox(),page.locator('table').boundingBox()]);assert.ok(boxes[0].x+boxes[0].width<=boxes[1].x);
 await rows.nth(39).focus();await page.keyboard.press('Enter');assert.deepEqual(await page.evaluate(()=>window.selected),[40]);
 await nav.getByRole('button',{name:'Bank'}).click();assert.equal(await rows.count(),25);await rows.nth(24).dblclick();assert.deepEqual(await page.evaluate(()=>window.selected),[40,65]);
 await page.getByRole('textbox').fill('C065');assert.equal(await rows.count(),1);
 await page.getByRole('textbox').fill('missing');assert.equal(await page.locator('[data-record-interaction=lookup]').count(),0);
 await page.getByRole('textbox').fill('');await page.setViewportSize({width:390,height:850});assert.ok((await nav.boundingBox()).width<390);
 await page.close();
 for(const lang of ['ko','en','vi'])for(const width of [1280,390]){
  const localized=await browser.newPage({viewport:{width,height:900}});
  await localized.goto(`http://127.0.0.1:${port}/accounting-group-test.html?lang=${lang}`);
  const category={ko:'분류',en:'Category',vi:'Phân loại'}[lang],all={ko:'전체',en:'All',vi:'Tất cả'}[lang];
  const navigation=localized.getByRole('navigation',{name:category,exact:true});
  await navigation.getByText(category,{exact:true}).waitFor();
  await navigation.getByRole('button',{name:all+' 65',exact:true}).waitFor();
  assert.equal((await navigation.innerText()).includes('?'),false);
  await navigation.getByRole('button',{name:'Air 40',exact:true}).click();
  assert.equal(await localized.locator('tbody tr').count(),40);
  await navigation.getByRole('button',{name:all+' 65',exact:true}).click();
  assert.equal(await localized.locator('tbody tr').count(),65);
  await localized.close();
 }
 for(const lang of ['ko','en','vi'])for(const width of [1280,390]){
  const ordered=await browser.newPage({viewport:{width,height:900}}),errors=[];ordered.on('pageerror',error=>errors.push(error.message));
  await ordered.goto(`http://127.0.0.1:${port}/accounting-group-test.html?lang=${lang}&accounting`);
  await ordered.getByRole('button').first().click();
  const dialog=ordered.getByRole('dialog'),category={ko:'분류',en:'Category',vi:'Phân loại'}[lang],navigation=dialog.getByRole('navigation',{name:category,exact:true});
  await navigation.getByRole('button',{name:'Zulu 4',exact:true}).waitFor();
  assert.deepEqual(await navigation.getByRole('button').allTextContents(),[{ko:'전체5',en:'All5',vi:'Tất cả5'}[lang],'Zulu4','Alpha2']);
  const codes=()=>dialog.locator('tbody tr td:first-child').allTextContents();
  assert.deepEqual(await codes(),['BBBV','ZZZV','ZZZZ','ZZZE','AAAE']);
  await navigation.getByRole('button',{name:'Alpha 2',exact:true}).click();assert.deepEqual(await codes(),['AAAE','BBBV']);
  await dialog.getByRole('textbox').fill('ZZZ');assert.deepEqual(await codes(),['ZZZV','ZZZZ','ZZZE']);
  await dialog.locator('tbody tr').first().dblclick();assert.deepEqual(await ordered.evaluate(()=>window.selected),[3]);
  assert.deepEqual(errors,[]);await ordered.close();
 }
 console.log('PASS SYSTEM accounting order for categories, codes, filtered secondary memberships and tax IDs in ko/en/vi desktop/mobile');
 console.log('PASS accounting categories: all 65 rows, filtering, explicit selection and intact ko/en/vi category labels on desktop/mobile');
}finally{await browser?.close();vite.kill();for(const path of [html,jsx])if(existsSync(path))unlinkSync(path);}
