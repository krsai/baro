import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const html='frontend/record-preview-roles-test.html',jsx='frontend/record-preview-roles-test.jsx',port=43581;
for(const file of [html,jsx])assert.ok(!existsSync(file));
writeFileSync(html,'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/record-preview-roles-test.jsx"></script>');
writeFileSync(jsx,`import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline,Button}from'@mui/material';import{createAppTheme}from'/src/theme';import Lookup from'/src/components/LookupSearchDialog';import ListDetail from'/src/components/ListDetailDialog';import Records from'/src/components/DialogRecordList';import Search from'/src/components/SearchInput';import Payee from'/src/components/ExpensePayeePicker';
const params=new URLSearchParams(location.search),mode=params.get('mode'),lang=params.get('lang'),theme=createAppTheme(params.get('theme')),rows=[{id:1,code:'A',name:'Short'},{id:2,code:'B',name:'Long'},{id:3,code:'C',name:'Blocked'}];window.previews=[];window.applied=[];window.controls=0;
function App(){const[q,setQ]=React.useState(''),[active,setActive]=React.useState(null),[selected,setSelected]=React.useState([]),[dirty,setDirty]=React.useState(false),[value,setValue]=React.useState(null);const preview=row=>{setActive(row.id);window.previews.push(row.id);};const controls=row=><span><button onClick={()=>window.controls++}>Action {row.code}</button><input aria-label={'Input '+row.code}/><input type="checkbox" aria-label={'Control '+row.code}/><a href={'#'+row.code}>Link {row.code}</a><span contentEditable suppressContentEditableWarning role="textbox" aria-label={'Editable '+row.code}>Edit</span><button role="switch" aria-checked="false" onClick={()=>window.controls++}>Switch {row.code}</button></span>;const columns=[{key:'code',label:'Code',value:r=>r.code},{key:'name',label:'Name',value:r=>r.name},{key:'controls',label:'Controls',value:controls}];
return <ThemeProvider theme={theme}><CssBaseline/>{mode==='payee'?<Payee orgId={1} languageCode={lang} options={[{id:'EMP:1',employeeId:1,code:'E1',name:'Employee One',type:'EMPLOYEE',isActive:true},{id:'EMP:2',employeeId:2,code:'E2',name:'Employee Two',type:'EMPLOYEE',isActive:true}]} value={value} onChange={(row)=>{window.applied.push(row.id);setValue(row);}} onSaved={()=>{}}/>:mode==='manager'?<ListDetail open title="Manager" search={<Search value={q} onChange={e=>setQ(e.target.value)}/>} titleActions={<Button onClick={()=>setDirty(true)}>Protect draft</Button>} list={<Records rows={rows} columns={columns} selectedKey={active} onSelect={row=>{if(!dirty)preview(row);}} onPreview={preview} previewDisabled={dirty} languageCode={lang}/>} detail={<div data-testid="preview">{active||'None'}</div>} actions={<Button data-page-primary onClick={()=>window.applied.push(active)}>Apply detail</Button>}/>:<Lookup open title="Lookup" languageCode={lang} query={q} onQueryChange={setQ} options={rows} columns={columns} getOptionDisabled={r=>r.id===3} multiple={mode==='multiple'} selected={selected} onHighlight={preview} renderDetails={row=><div data-testid="preview">{row.name}</div>} onSelect={row=>{if(mode==='multiple')setSelected(current=>current.some(r=>r.id===row.id)?current.filter(r=>r.id!==row.id):[...current,row]);else window.applied.push(row.id);}} onConfirm={()=>window.applied.push(selected.map(r=>r.id))} onClose={()=>{}}/>}</ThemeProvider>};createRoot(document.getElementById('root')).render(<App/>);`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/record-preview-roles-test.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const appearance of ['standard','compact'])for(const width of [1440,390]){
  for(const mode of ['single','multiple','manager','payee']){
   const page=await browser.newPage({viewport:{width,height:width===390?600:900},hasTouch:width===390}),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAppActions=()=>({showNotification(){},removeNotification(){}});'}));
   let reads=0;
   await page.route('**/expense-payees/employees/*/bank-accounts?*',async r=>{reads++;await new Promise(resolve=>setTimeout(resolve,200));const long=new URL(r.request().url()).pathname.includes('/employees/2/');await r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{accounts:Array.from({length:long?8:1},(_,i)=>({id:'bank-'+i,bankName:long?'Long bank information '.repeat(12):'Bank',accountNumber:'001'+i,accountHolder:'Employee',currencyCode:'VND'}))}});});
   await page.goto(`http://127.0.0.1:${port}/record-preview-roles-test.html?mode=${mode}&lang=${lang}&theme=${appearance}`);
   if(mode==='payee'){
    await page.getByTestId('expense-payee-button').getByRole('button').click();const dialog=page.getByRole('dialog'),rows=dialog.locator('tbody tr');await rows.nth(1).waitFor();
    await rows.nth(1).hover();await page.waitForTimeout(250);assert.equal(reads,0,'hover does not query bank accounts');
    const initialHeight=(await dialog.boundingBox()).height;
    const stableHeight=async label=>{const height=(await dialog.boundingBox()).height;assert.ok(Math.abs(height-initialHeight)<=1,`${label} preserves dialog height (${initialHeight} -> ${height})`);};
    if(width===390)await rows.nth(1).tap();else await rows.nth(1).click();
    await dialog.getByRole('progressbar').waitFor();await stableHeight('Account loading');
    await dialog.getByTestId('payee-account').first().waitFor();assert.equal(await dialog.getByTestId('payee-account').count(),8);await stableHeight('Long account information');assert.equal(reads,1,'one explicit preview makes one bank request');
    await rows.nth(0).hover();await page.waitForTimeout(250);assert.equal(reads,1);assert.ok((await dialog.getByTestId('payee-details').textContent()).includes('Employee Two'));
    await stableHeight('Hover over another option');
    if(width===390)await rows.nth(0).tap();else await rows.nth(0).click();
    await page.waitForFunction(()=>document.querySelectorAll('[data-testid="payee-account"]').length===1);await stableHeight('Short account information');assert.equal(reads,2);
    if(width===390)await rows.nth(1).tap();else await rows.nth(1).click();
    await page.waitForFunction(()=>document.querySelectorAll('[data-testid="payee-account"]').length===8);await stableHeight('Returning to long account information');assert.equal(reads,3);assert.deepEqual(await page.evaluate(()=>window.applied),[],'previewing and loading never apply a payee');
    await dialog.locator('.MuiDialogActions-root button').click();await page.waitForFunction(()=>window.applied.length===1);assert.deepEqual(await page.evaluate(()=>window.applied),['EMP:2']);assert.equal(reads,4,'confirmation revalidates actual accounts');
   }else{
    const rows=page.locator('tbody tr');await rows.nth(1).waitFor();const initial=await page.getByTestId('preview').textContent();
    await rows.nth(1).hover();assert.equal(await page.getByTestId('preview').textContent(),initial);assert.deepEqual(await page.evaluate(()=>window.previews),[]);
    // Embedded controls never move the parent preview, including focus bubbling.
    await rows.nth(1).getByRole('button',{name:'Action B',exact:true}).dblclick();await rows.nth(1).getByRole('textbox',{name:'Input B'}).fill('draft');await rows.nth(1).getByRole('checkbox',{name:'Control B'}).check();await rows.nth(1).getByRole('link',{name:'Link B'}).focus();await rows.nth(1).getByRole('textbox',{name:'Editable B'}).press('Enter');await rows.nth(1).getByRole('switch',{name:'Switch B'}).press('Enter');
    assert.deepEqual(await page.evaluate(()=>window.previews),[]);assert.deepEqual(await page.evaluate(()=>window.applied),[]);
    const codeCell=rows.nth(1).locator('td').nth(mode==='multiple'?1:0);if(width===390)await codeCell.tap();else await codeCell.click();
    assert.equal(await page.getByTestId('preview').textContent(),mode==='manager'?'2':'Long');assert.deepEqual(await page.evaluate(()=>window.previews),[2]);assert.deepEqual(await page.evaluate(()=>window.applied),[]);
    if(mode==='single'){
     await page.locator('.MuiDialogActions-root button').click();assert.deepEqual(await page.evaluate(()=>window.applied),[2]);
     await rows.nth(0).getByRole('textbox',{name:'Input A'}).focus();await page.keyboard.press('Enter');assert.deepEqual(await page.evaluate(()=>window.applied),[2],'input Enter cannot confirm a lookup');
     await rows.nth(0).dispatchEvent('pointerdown',{pointerType:'touch'});await rows.nth(0).dispatchEvent('pointercancel',{pointerType:'touch'});await rows.nth(0).focus();assert.equal(await page.getByTestId('preview').textContent(),'Short','cancelled touch scrolling does not suppress later keyboard preview');
    }else if(mode==='multiple'){
     const check=rows.nth(1).getByRole('checkbox').first();assert.equal(await check.isChecked(),false);await rows.nth(1).locator('td').nth(1).dblclick();assert.equal(await check.isChecked(),false,'row double-click never toggles checks');
     await rows.nth(1).focus();await page.keyboard.press(' ');assert.equal(await check.isChecked(),true);assert.deepEqual(await page.evaluate(()=>window.applied),[]);
     await page.keyboard.press('Enter');assert.deepEqual(await page.evaluate(()=>window.applied),[[2]]);
    }else{
     await rows.nth(0).focus();assert.equal(await page.getByTestId('preview').textContent(),'1');assert.deepEqual(await page.evaluate(()=>window.applied),[],'detail preview never applies');
     await page.getByRole('button',{name:'Protect draft'}).click();await rows.nth(1).focus();assert.equal(await page.getByTestId('preview').textContent(),'1','focus preserves a protected draft');
    }
   }
   assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);await page.close();
  }
  console.log('PASS role-specific previews, controls, touch, draft guard and payee reads',lang,appearance,width);
 }
}finally{await browser?.close();server.kill();for(const file of [html,jsx])if(existsSync(file))unlinkSync(file);}
