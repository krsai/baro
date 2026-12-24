import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {shippingEditorText} from '../frontend/src/constants/shippingEditor.js';
import {shippingText} from '../frontend/src/constants/shippingRequests.js';
import {freightText} from '../frontend/src/constants/freight.js';
const fixture='frontend/shipping-customer-role-test.html',port=43582;
assert.ok(!existsSync(fixture));
writeFileSync(fixture,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{ThemeProvider,CssBaseline}from'@mui/material';import{createAppTheme}from'/src/theme';import Editor from'/src/components/FreightJobEditor';import{shippingText}from'/src/constants/shippingRequests';import{freightText}from'/src/constants/freight';import PageDialogProvider from'/src/components/PageDialogProvider';
const q=new URLSearchParams(location.search),lang=q.get('lang'),sender={id:11,name:'Sender'},buyer={id:12,name:'Buyer'},forwarder={id:13,name:'Customer Forwarder',isForwarder:true};
const initial={clientKey:'customer-role-test',mode:'ROAD',service:'GENERAL',customerId:11,data:{cargoSchemaVersion:0,incoterms:'EXW',origin:'Factory',destination:'Buyer',cargo:'Garments',quantity:'1',weightKg:'10',cbm:'1',unit:'PKG',customerRole:'shipper',shipperId:11,consigneeId:12,shipperParty:sender,consigneeParty:buyer,notifySameAsConsignee:true,notifyId:12,notifyParty:buyer,workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'},routeLocations:{ORIGIN_DOOR:'Factory',DESTINATION_DOOR:'Buyer'}}};
if(q.has('empty'))for(const role of ['consignee','notify']){delete initial.data[role+'Id'];delete initial.data[role+'Party'];}
const editor=React.createElement(Editor,{initial,orgId:7,t:{...freightText[lang],...shippingText[lang]},options:{customers:[sender,buyer,forwarder],forwarder:{id:7,name:'Executing Forwarder'}},name:p=>p.name,prepareApproval:async()=>({status:'APPROVED'}),onClose:()=>{},onSave:async value=>{window.saved=value;}});createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,null,React.createElement(ThemeProvider,{theme:createAppTheme(q.get('theme'))},React.createElement(CssBaseline),React.createElement(PageDialogProvider,null,editor))));
</script>`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<150;i++){try{if((await fetch(`http://127.0.0.1:${port}/${fixture.split('/').at(-1)}`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const lang of ['ko','en','vi'])for(const theme of ['standard','compact']){
  const touch=theme==='compact',page=await browser.newPage({viewport:{width:touch?390:1440,height:1000},hasTouch:touch}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'const a={setUnsavedChangesGuard(){},clearUnsavedChangesGuard(){},showNotification(){}};export const useAppActions=()=>a;'}));
  await page.route('**/src/context/AuthContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:"export const useAuth=()=>({activeOrgId:7,activeOrgType:'SERVICE'});"}));
  await page.route('**/text-acronyms*',r=>r.fulfill({json:{revision:0,entries:[]},headers:{'Access-Control-Allow-Origin':'*'}}));
  await page.route('**/expense-units*',r=>r.fulfill({json:[],headers:{'Access-Control-Allow-Origin':'*'}}));
  const writes=[];
  await page.route('**/shipping-requests/presets*',r=>{
   const req=r.request(),headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
   if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
   if(req.method()==='POST'){
    const body=req.postDataJSON();writes.push(body);
    return r.fulfill({json:{...body,version:1},headers});
   }
   return r.fulfill({json:writes.map(body=>({...body,version:1})),headers});
  });
  await page.route('**/shipping-requests/parties*',r=>r.fulfill({json:[],headers:{'Access-Control-Allow-Origin':'*'}}));
  await page.goto(`http://127.0.0.1:${port}/${fixture.split('/').at(-1)}?lang=${lang}&theme=${theme}`);
  const editor=page.getByTestId('shipping-editor');await editor.waitFor().catch(async e=>{console.error(errors);throw e;});const customer=editor.getByRole('textbox',{name:freightText[lang].customer,exact:false}).first();
  const x=shippingEditorText[lang],book=page.getByTestId('shipping-party-book');
  const senderInput=editor.getByTestId('freight-party-shipper').getByRole('textbox');
  await senderInput.press('F2');
  await book.getByRole('button',{name:x.newPreset,exact:true}).click();
  const partyName=book.locator('input[name=name]'),tax=book.locator('input[name=businessNumber]');
  assert.equal(await partyName.inputValue(),'');assert.ok(await partyName.isEditable());assert.ok(await tax.isEditable());
  await partyName.fill('OTHER SENDER');await tax.fill('12345678');
  const apply=book.getByRole('button',{name:x.loadPreset,exact:true});
  assert.ok(await apply.isDisabled());
  assert.equal(await book.getByRole('button',{name:'CNEE',exact:true}).count(),0);
  await book.getByRole('button',{name:'FWDR',exact:true}).click();
  await apply.click();await book.waitFor({state:'hidden'});
  assert.equal((await senderInput.inputValue()).toUpperCase(),'OTHER SENDER');
  await editor.getByRole('button',{name:freightText[lang].save,exact:true}).click();
  await page.waitForFunction(()=>!!window.saved);
  const replacement=await page.evaluate(()=>window.saved);
  assert.equal(replacement.customerId,11);assert.equal(replacement.data.customerRole,'forwarder');
  assert.equal(replacement.data.shipperId,null);assert.equal(replacement.data.shipperParty.businessNumber,'12345678');
  assert.equal(replacement.data.consigneeId,12);assert.equal(replacement.data.notifyId,12);
  await page.reload();await editor.waitFor();
  await customer.fill('Customer Forwarder');await customer.press('Enter');
  const fwdr=editor.getByRole('button',{name:'FWDR',exact:true});assert.equal(await fwdr.getAttribute('aria-pressed'),'true');if(touch)await fwdr.tap();else await fwdr.click();assert.equal(await fwdr.getAttribute('aria-pressed'),'true');
  assert.equal(await editor.locator('[data-shipping-basics] .MuiToggleButtonGroup-root').getByRole('button',{name:'NOTIFY',exact:true}).count(),0);
  const shipper=editor.getByTestId('freight-party-shipper').getByRole('textbox');await shipper.fill('Sender');await page.waitForTimeout(350);await shipper.press('Enter');
  const save=editor.getByRole('button',{name:freightText[lang].save,exact:true});if(touch)await save.tap();else{await save.focus();await save.press('Enter');}
  await page.waitForFunction(()=>!!window.saved);const saved=await page.evaluate(()=>window.saved);
  assert.equal(saved.customerId,13);assert.equal(saved.data.customerRole,'forwarder');assert.equal(saved.data.shipperId,11);assert.equal(saved.data.consigneeId,12);assert.equal(saved.data.notifyId,12);assert.equal(saved.data.forwarderId,undefined);assert.deepEqual(errors,[]);
  await page.goto(page.url()+'&empty=1');await editor.waitFor();
  await senderInput.press('F2');
  await book.getByRole('button',{name:x.newPreset,exact:true}).click();
  await partyName.fill('NEW SHIPPER');
  assert.equal(writes.length,0);
  await book.getByRole('button',{name:x.savePreset,exact:true}).click();
  await book.getByRole('button',{name:x.updatePreset,exact:true}).waitFor();
  assert.equal(writes.length,1);assert.equal(writes[0].customerId,11);assert.equal(writes[0].partyId,null);
  assert.equal(await editor.getByTestId('freight-party-shipper').locator('input').first().inputValue(),'Sender');
  await book.getByRole('button',{name:'CNEE',exact:true}).click();
  await apply.click();await book.waitFor({state:'hidden'});
  await save.click();await page.waitForFunction(()=>!!window.saved);
  const swapped=await page.evaluate(()=>window.saved);
  assert.equal(swapped.customerId,11);assert.equal(swapped.data.customerRole,'consignee');
  assert.equal(swapped.data.consigneeId,11);assert.equal(swapped.data.notifyId,11);
  assert.equal(swapped.data.shipperId,null);assert.equal(swapped.data.shipperParty.name.toUpperCase(),'NEW SHIPPER');
  assert.deepEqual(errors,[]);
  await page.close();console.log('PASS customer forwarder role',lang,theme);
 }
}finally{await browser?.close();server.kill();if(existsSync(fixture))unlinkSync(fixture);}
