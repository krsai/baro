import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const base='shipping-service-plan-test',port=43573;
for(const ext of ['html','jsx'])assert.ok(!existsSync(`frontend/${base}.${ext}`));
writeFileSync(`frontend/${base}.html`,`<html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/${base}.jsx"></script></html>`);
writeFileSync(`frontend/${base}.jsx`,`import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline,Box}from'@mui/material';import{appThemes}from'/src/theme';import{MemoryRouter}from'react-router-dom';import Editor from'/src/components/FreightJobEditor';import{jobText}from'/src/constants/freightJobs';import'/src/styles/form.css';
const p=new URLSearchParams(location.search),lang=p.get('lang'),seller={id:11,name:'VIETNAM SELLER',address:'Haiphong, Vietnam'},buyer={id:12,name:'KOREAN BUYER',address:'Incheon, Korea'},initial={id:'review-job',number:'REVIEW',version:1,customerId:11,mode:'SEA',service:'GENERAL',data:{customerRole:'shipper',shipperId:11,shipperParty:seller,consigneeId:12,consigneeParty:buyer,notifySameAsConsignee:true,workScope:{start:'ORIGIN_TERMINAL',end:'DESTINATION_TERMINAL',...(p.get('theme')==='compact'?{packing:true,packingPlace:'Legacy Packing Address'}:{})},origin:'Haiphong (VNHPH)',destination:'Incheon (KRINC)',originPortCode:'VNHPH',destinationPortCode:'KRINC',routeLocations:{ORIGIN_DOOR:'Haiphong Factory',ORIGIN_TERMINAL:'Haiphong (VNHPH)',DESTINATION_TERMINAL:'Incheon (KRINC)'},cargoSchemaVersion:1,cargo:'Fabric For Garment',quantity:'13',unit:'PKG',weightKg:'1680',cbm:'5.44',shipmentType:'FCL',containers:[{size:'20',type:'DC',count:'1'}]}};
if(p.get('variant')){const variant=p.get('variant');initial.mode=['FCL','LCL'].includes(variant)?'SEA':variant==='EXPRESS'?'AIR':variant;initial.service=variant==='EXPRESS'?'EXPRESS':'GENERAL';Object.assign(initial.data,{shipmentType:variant==='EXPRESS'?'AIR':variant,transportService:initial.service,chargeableWeightKg:'1680',incoterms:['ROAD','EXPRESS'].includes(variant)?undefined:'CIP',workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'},origin:'Origin Warehouse',destination:'Delivery Warehouse',routeLocations:{ORIGIN_DOOR:'Origin Warehouse',DESTINATION_DOOR:'Delivery Warehouse',ORIGIN_TERMINAL:'Origin Terminal',DESTINATION_TERMINAL:'Destination Terminal'}});}
else if(p.get('theme')==='compact')delete initial.data.routeLocations.ORIGIN_DOOR;
function App(){const[saved,setSaved]=React.useState(initial),[busy,setBusy]=React.useState(false);window.setBusy=setBusy;return <ThemeProvider theme={appThemes[p.get('theme')]}><CssBaseline/><MemoryRouter><Editor prepareApproval={async()=>({status:'APPROVED'})} t={jobText[lang]} customerMode={p.get('theme')==='compact'} initial={{...saved,forwarderOrgId:7}} options={{forwarders:[{id:7,name:'DEX'}],customers:[seller,buyer],forwarder:{id:7,name:'DEX'}}} orgId={7} name={row=>row?.name||''} busy={busy} onClose={()=>{window.closed=true}} onSave={async value=>{window.saved=JSON.parse(JSON.stringify(value));const next={...value,version:saved.version+1};setSaved(next);return next;}}/></MemoryRouter></ThemeProvider>;}createRoot(document.getElementById('root')).render(<App/>);`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${base}.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const theme of ['standard','compact'])for(const lang of ['ko','en','vi'])for(const touch of [false,true]){
  if(process.argv.includes('--review-only')&&(theme!=='standard'||lang!=='ko'))continue;
  const page=await browser.newPage({hasTouch:touch,viewport:{width:touch?390:1440,height:1100}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';export const LanguageContext=React.createContext({languageCode:'${lang}'});export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAppActions=()=>({setUnsavedChangesGuard(){},clearUnsavedChangesGuard(){},showNotification(message){window.notices=[...(window.notices||[]),message];}});'}));
  await page.route('**/text-acronyms*',r=>r.fulfill({json:{revision:0,entries:[]}}));
  await page.goto(`http://127.0.0.1:${port}/${base}.html?lang=${lang}&theme=${theme}`,{waitUntil:'domcontentloaded',timeout:90000});
  const panel=page.getByTestId('freight-route-scope');await panel.waitFor();
  const slider=panel.locator('.MuiSlider-root');
  const terms=page.getByRole('combobox',{name:'Incoterms',exact:true});
  const chooseTerm=async code=>{
   await terms.click();
   await page.getByRole('option',{name:code,exact:true}).click();
   await page.locator('.MuiMenu-root').waitFor({state:'detached'});
  };
  if(process.argv.includes('--sea-drop-only')){
   await chooseTerm('CIF');
   const left=panel.getByRole('slider').first(),right=panel.getByRole('slider').last();
   await panel.locator('[data-main-carriage-drop-point]').waitFor();
   await right.press('ArrowLeft');assert.equal(await right.inputValue(),'2');
   assert.equal(await panel.locator('[data-route-card=DESTINATION_TERMINAL]').getAttribute('data-work-included'),'false');
   assert.equal(await panel.locator('[data-route-card=ORIGIN_TERMINAL]').getAttribute('data-work-included'),'true');
   await left.press('ArrowRight');assert.ok(Number(await left.inputValue())<2);assert.ok(Number(await right.inputValue())>2);
   assert.equal(await panel.locator('[data-route-caption]').count(),1);
   const dragMark=async(fromMark,toMark)=>{
    await panel.evaluate(root=>{for(const node of root.querySelectorAll('div'))if(getComputedStyle(node).overflowX==='auto'&&node.scrollWidth>node.clientWidth)node.scrollLeft=(node.scrollWidth-node.clientWidth)/2;});
    const rail=await slider.locator('.MuiSlider-rail').boundingBox(),y=rail.y+rail.height/2,from=rail.x+rail.width*fromMark/4,to=rail.x+rail.width*toMark/4;
    if(touch){const client=await page.context().newCDPSession(page);await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:from,y}]});for(let i=1;i<=8;i++)await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:from+(to-from)*i/8,y}]});await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await client.detach();}
    else{await page.mouse.move(from,y);await page.mouse.down();await page.mouse.move(to,y,{steps:8});await page.mouse.up();}
   };
   await dragMark(2.125,3);assert.equal(await right.inputValue(),'3','end handle can leave the shared ocean point');
   await right.press('ArrowLeft');await dragMark(1.875,1);assert.equal(await left.inputValue(),'1','start handle can leave the shared ocean point');
   await right.press('ArrowRight');await dragMark(3,2);
   assert.equal(await right.inputValue(),'2','drag stops at the ocean card');
   await chooseTerm('FOB');assert.equal(await right.inputValue(),'2');assert.equal(await left.inputValue(),'1');await chooseTerm('CIF');
   await page.getByRole('button',{name:({ko:'저장',en:'Save',vi:'Lưu'})[lang],exact:true}).click();await page.waitForFunction(()=>window.saved);
   const saved=await page.evaluate(()=>window.saved);assert.equal(saved.data.incoterms,'CIF');assert.equal(saved.data.workScope.endPoint,'MAIN_CARRIAGE');assert.equal(saved.data.workScope.startPoint,undefined);
   assert.equal(saved.data.workScope.end,'DESTINATION_TERMINAL');assert.equal(await right.inputValue(),'2');
   assert.deepEqual(errors,[]);console.log('PASS sea snap point, mouse/touch, keyboard, independent terms and saved scope',theme,lang,touch);await page.close();continue;
  }
  const leg=panel.locator('[data-main-carriage]');
  const checkFreight=async(mode,scope,payer)=>{
   assert.equal(await leg.getAttribute('data-main-carriage'),mode);
   const freight=leg.locator('[data-freight-payer]');
   assert.equal(await leg.locator('[data-settlement-scope], [data-confirmed-settlement], [data-internal-settlement]').count(),0);
   if(payer===null){
    assert.equal(await freight.count(),0);
    assert.equal(await terms.count(),0);
   }else{
   assert.equal(await freight.getAttribute('data-freight-payer'),payer);
   assert.ok(await freight.isVisible());
   const partyNames={ko:{SELLER:/매도인|판매자/,BUYER:/매수인|구매자/},en:{SELLER:/seller/i,BUYER:/buyer/i},vi:{SELLER:/bán/i,BUYER:/mua/i}};
   if(payer!=='REQUIRED')assert.match(await freight.innerText(),partyNames[lang][payer]);
   }
   const carriage=panel.locator('[data-main-carriage-card]');
   assert.equal(await carriage.count(),1);
   const card=await carriage.boundingBox();
   const cards=await panel.locator('[data-route-card]').all();
   const first=cards.length===4?1:0,last=cards.length===4?2:1;
   const origin=await cards[first].boundingBox(),destination=await cards[last].boundingBox();
   assert.ok(origin.x+origin.width<=card.x&&card.x+card.width<=destination.x,'Transport card must be between the two endpoints');
   assert.ok(Math.abs(card.y-origin.y)<2&&Math.abs(card.y-destination.y)<2,'Transport card must share the location card row');
   assert.ok(Math.abs(card.height-origin.height)<2,'Transport and location cards must have equal height');
   assert.equal(await carriage.getByRole('button').count(),0);
   assert.equal(await carriage.locator('input,select,textarea').count(),0);
   assert.equal(await panel.locator('[data-main-carriage-lane], [data-main-carriage-marker]').count(),0);
   assert.equal(await panel.locator('[data-route-summary], [data-request-options], [data-terminal-options]').count(),0);
  };
  await slider.scrollIntoViewIfNeeded();
  const checkAlignment=async()=>{
   const {rail,cards,carriage}=await panel.evaluate(el=>{
    const rect=node=>node.getBoundingClientRect().toJSON();
    return {carriage:rect(el.querySelector('[data-main-carriage-card]')),rail:rect(el.querySelector('.MuiSlider-rail')),cards:[...el.querySelectorAll('[data-route-card]')].map(card=>{
     const node=card.dataset.routeCard,button=el.querySelector('[data-add-stop="'+node+'"]');
     return {node,box:rect(card),title:rect(card.querySelector('[data-card-title]')),address:rect(card.querySelector('[data-card-address]')),add:button&&rect(button)};
    })};
   });
   assert.equal(cards.length,4);
   const titles=[],addresses=[];
   for(const [index,{node,box,title,address,add}] of cards.entries()){
    assert.ok(title.height&&address.height,'Missing title or location: '+node);
    if(touch)assert.ok(box.width>=56,'Route card too narrow to read: '+node+' '+box.width);
    assert.ok(Math.abs(box.x+box.width/2-(rail.x+rail.width*[0,1,3,4][index]/4))<=2,'Track and card centers differ: '+node);
    titles.push(title.y);addresses.push(address.y);
    assert.ok(Math.abs(address.x-title.x)<=2,'Title and address left edges differ: '+node);
    if(!add)continue;
    const next=index===1?carriage:cards[index+1].box;
    const gapCenter=(box.right+next.left)/2;
    assert.ok(Math.abs(add.left+add.width/2-gapCenter)<=2,'Add button is not centered between cards: '+node);
    if(touch){
     assert.ok(add.top>=Math.max(box.bottom,next.bottom)-.6&&add.bottom<=rail.y+.6,'Add button overlaps a card or the range slider: '+node);
     assert.ok(add.width>=36&&add.height>=36,'Touch target too small: '+node);
    }else{
     assert.ok(add.left>=box.right-.6&&add.right<=next.left+.6,'Add button overlaps adjacent cards: '+node);
    }
   }
   assert.ok(Math.max(...titles)-Math.min(...titles)<=2,'Card titles are not aligned');
   assert.ok(Math.max(...addresses)-Math.min(...addresses)<=2,'Address rows are not aligned');
  };
  await checkAlignment();
  const termsRequired=await terms.evaluate(el=>el.closest('.MuiFormControl-root').querySelector('input').required);
  assert.equal(termsRequired,true);
  const heading=terms.locator('xpath=ancestor::*[@data-section-heading]');
  assert.equal(await heading.count(),1);
  if(!touch){const h=await heading.boundingBox(),b=await terms.boundingBox();assert.ok(b.y<h.y+h.height&&b.y+b.height>h.y);}
  for(const title of await panel.locator('[data-card-title]').all())assert.equal(await title.evaluate(el=>getComputedStyle(el).textAlign),'center');
  for(const text of await panel.locator('[data-card-title], [data-card-address], [data-freight-payer]').all())assert.equal(await text.evaluate(el=>getComputedStyle(el).whiteSpace),'nowrap');
  await checkFreight('SEA','INCLUDED','REQUIRED');
  const saveButton=page.getByRole('button',{name:lang==='ko'?'\uC800\uC7A5':lang==='vi'?'L\u01b0u':'Save',exact:true});
  await page.locator('[data-sr-cargo-summary] input').first().fill('Required Incoterms Check');
  await saveButton.click();
  assert.equal(await page.evaluate(()=>window.saved),undefined,'Missing Incoterms must block submission');
  await page.waitForFunction(()=>window.notices?.some(message=>message.includes('Incoterms')));
  const activate=async control=>{
   await control.scrollIntoViewIfNeeded();
   await control.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
   if(touch)await control.tap();else await control.click();
  };
  if(!process.argv.includes('--cards-only')){
  await chooseTerm('FOB');
  assert.equal(await saveButton.isEnabled(),true,'Choosing a valid Incoterm enables the valid draft');
  await checkFreight('SEA','INCLUDED','BUYER');
  await panel.getByRole('slider').first().press('ArrowLeft');
  await panel.getByRole('slider').last().press('ArrowLeft');
  await checkFreight('SEA','EXCLUDED','BUYER');
  await chooseTerm('CIF');
  await checkFreight('SEA','EXCLUDED','SELLER');
  await panel.getByRole('slider').last().press('ArrowRight');
  await panel.getByRole('slider').first().press('ArrowRight');
  await checkFreight('SEA','INCLUDED','SELLER');
  const thumbs=slider.locator('.MuiSlider-thumb');
  assert.equal(await thumbs.count(),2);
  for(const [index,thumb] of (await thumbs.all()).entries()){
   const label=panel.locator('[data-route-caption]').nth(index);
   assert.equal(await label.isVisible(),true);
   assert.equal(await label.innerText(),await thumb.getByRole('slider').getAttribute('aria-label'));
   assert.ok((await thumb.boundingBox()).width>=28);
   const bounds=await label.boundingBox();assert.ok(bounds.y>=(await thumb.boundingBox()).y+(await thumb.boundingBox()).height-1);
  }
  const drag=async(from,to)=>{
   await slider.evaluate(el=>new Promise(done=>{
    el.scrollIntoView({block:'center',behavior:'instant'});
    el.closest('[data-testid=freight-route-scope]').querySelector(':scope > div:last-child').scrollLeft=0;
    requestAnimationFrame(()=>requestAnimationFrame(done));
   }));
   const rail=await slider.locator('.MuiSlider-rail').boundingBox();
   const y=rail.y+rail.height/2;
   const x=i=>{
    const positions=[0,1,3,4],lo=Math.floor(i),hi=Math.ceil(i);
    return rail.x+rail.width*(positions[lo]+(positions[hi]-positions[lo])*(i-lo))/4;
   };
   if(touch){
    const client=await page.context().newCDPSession(page);
    await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x(from),y}]});
    for(let i=1;i<=6;i++){
     await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x(from+(to-from)*i/6),y}]});
    }
    await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await client.detach();
   }else{await page.mouse.move(x(from),y);await page.mouse.down();await page.mouse.move(x(to),y,{steps:6});await page.mouse.up();}
  };
  await drag(1,0);assert.equal(await panel.getByRole('slider').first().inputValue(),'0');
  await drag(0,1);assert.equal(await panel.getByRole('slider').first().inputValue(),'1');
  await panel.getByRole('slider').last().press('ArrowRight');
  assert.equal(await panel.getByRole('slider').last().inputValue(),'4');
  await panel.getByRole('slider').last().press('ArrowLeft');
  await panel.getByRole('slider').first().press('ArrowLeft');
  const add=panel.locator('[data-add-stop=ORIGIN_DOOR]');
  const stopForm=page.locator('[data-stop-form]');

  const writeStop=async(trigger,kind,place,pickup=false)=>{
   await activate(trigger);
   await activate(stopForm.locator('[data-stop-kind="'+kind+'"]'));
   if(pickup){
    await stopForm.locator('[data-stop-pickup]').check();
    await activate(stopForm.locator('[data-stop-arranger=CUSTOMER]'));
   }
   await stopForm.locator('[data-stop-place]').fill(place);
   await activate(stopForm.locator('[data-stop-apply]'));
   await stopForm.waitFor({state:'hidden'});
  };
  assert.equal(await panel.locator('[data-add-stop=ORIGIN_TERMINAL]').count(),0);
  await writeStop(add,'OTHER','Origin transfer',true);
  await checkFreight('SEA','INCLUDED','SELLER');
  await activate(panel.locator('[data-remove-stop]'));
  await checkFreight('SEA','INCLUDED','SELLER');
  await activate(add);
  await activate(stopForm.locator('[data-stop-cancel]'));
  assert.equal(await panel.locator('[data-stop-id]').count(),0);
  await writeStop(add,'PACKING_CENTER','Haiphong Packing Center',true);
  const stops=panel.locator('[data-stop-id]');
  const firstId=await stops.first().getAttribute('data-stop-id');
  await writeStop(stops.first().locator('[data-insert-stop]'),'CFS','Haiphong Freight Station');
  const secondId=await stops.nth(1).getAttribute('data-stop-id');
  await writeStop(stops.first().locator('[data-insert-stop]'),'OTHER','Extra Stop');
  assert.equal(await stops.nth(2).getAttribute('data-stop-id'),secondId);
  await activate(stops.nth(1).locator('[data-remove-stop]'));
  await writeStop(stops.first().locator('[data-edit-stop]'),'PACKING_CENTER','Packing Warehouse');
  assert.deepEqual(await stops.evaluateAll(rows=>rows.map(row=>row.dataset.stopId)),[firstId,secondId]);
  assert.equal(await page.evaluate(()=>Boolean(window.saved)),false);
  await panel.getByRole('slider').first().press('ArrowRight');
  assert.equal(await stops.count(),0);
  await panel.getByRole('slider').first().press('ArrowLeft');
  assert.deepEqual(await stops.evaluateAll(rows=>rows.map(row=>row.dataset.stopId)),[firstId,secondId]);
  assert.equal(await panel.locator('[data-route-summary], [data-route-customer-leg], [data-route-forwarder-leg]').count(),0);
  const expectedStops=[
   {id:firstId,after:'ORIGIN_DOOR',kind:'PACKING_CENTER',place:'Packing Warehouse',pickup:'CUSTOMER_DELIVERS',arrangedBy:'CUSTOMER'},
   {id:secondId,after:'ORIGIN_DOOR',kind:'CFS',place:'Haiphong Freight Station'}
  ];
  assert.equal(await panel.locator('[data-request-options], [data-terminal-options]').count(),0);
  assert.equal(await panel.getByRole('combobox').count(),0);

  assert.equal(await panel.getByRole('checkbox').count(),0);
  await checkAlignment();
  await checkFreight('SEA','INCLUDED','SELLER');
  await page.getByRole('button',{name:lang==='ko'?'저장':lang==='vi'?'Lưu':'Save',exact:true}).click();
  await page.waitForFunction(()=>!!window.saved);
  const {data}=await page.evaluate(()=>window.saved);
  assert.deepEqual(data.workScope,{stops:expectedStops,start:'ORIGIN_DOOR',end:'DESTINATION_TERMINAL',...(theme==='compact'?{packing:true,packingPlace:'Legacy Packing Address'}:{})});
  if(theme==='compact')assert.ok(!data.routeLocations.ORIGIN_DOOR,'Pickup center must not be stored as the factory address');
  else assert.equal(data.routeLocations.ORIGIN_DOOR,'Haiphong Factory');
  assert.equal(data.incoterms,'CIF');
  {
   await activate(panel.locator('[data-stop-id="'+firstId+'"] [data-remove-stop]'));
   const changeMode=type=>activate(page.locator('button[value="'+type+'"]').first());
   await changeMode('LCL');
   await checkFreight('SEA','INCLUDED','SELLER');
   await checkAlignment();
   await changeMode('FCL');
   await checkFreight('SEA','INCLUDED','SELLER');
   await changeMode('AIR');
   await checkFreight('AIR','INCLUDED','REQUIRED');
   await checkAlignment();
   await chooseTerm('CIP');
   await checkFreight('AIR','INCLUDED','SELLER');
   await changeMode('EXPRESS');
   assert.equal(await panel.locator('[data-route-card]').count(),2);
   await checkFreight('AIR','INCLUDED',null);
   await changeMode('ROAD');
   await checkFreight('ROAD','INCLUDED',null);
   assert.equal(await panel.locator('[data-route-card]').count(),2);
   assert.equal((await page.evaluate(()=>window.saved)).mode,'SEA');
  }
  assert.equal(await page.locator('.MuiDialog-paper').evaluate(n=>n.scrollWidth>n.clientWidth+1),false);assert.deepEqual(errors,[]);
  }else{
   await panel.getByRole('slider').last().press('ArrowRight');
   await panel.getByRole('slider').first().press('ArrowRight');
   assert.equal(await panel.getByRole('slider').first().inputValue(),'2','Keyboard can stop at ocean carriage');
   await panel.getByRole('slider').first().press('ArrowLeft');
   assert.equal(await panel.getByRole('slider').first().inputValue(),'1');
  }
  for(const variant of ['LCL','AIR','ROAD','EXPRESS']){
   await page.goto(`http://127.0.0.1:${port}/${base}.html?lang=${lang}&theme=${theme}&variant=${variant}`,{waitUntil:'domcontentloaded'});
   await panel.waitFor();
   const payer=['ROAD','EXPRESS'].includes(variant)?null:'SELLER';
   await checkFreight(['LCL'].includes(variant)?'SEA':variant==='ROAD'?'ROAD':'AIR','INCLUDED',payer);
   const cargo=page.locator('[data-sr-cargo-summary] input').first();
   await cargo.fill('Verified Goods');
   await activate(page.getByRole('button',{name:lang==='ko'?'\uC800\uC7A5':lang==='vi'?'L\u01b0u':'Save',exact:true}));
   await page.waitForFunction(()=>!!window.saved);
   const saved=await page.evaluate(()=>window.saved);
   assert.equal(saved.mode,variant==='LCL'?'SEA':variant==='EXPRESS'?'AIR':variant);
   assert.equal(saved.service,variant==='EXPRESS'?'EXPRESS':'GENERAL');
   assert.equal(saved.data.shipmentType,variant==='EXPRESS'?'AIR':variant);
   assert.equal(saved.data.cargo,'Verified Goods');
   assert.equal(saved.data.workScope.start,'ORIGIN_DOOR');
   assert.equal(saved.data.workScope.end,'DESTINATION_DOOR');
   assert.equal(saved.data.origin,'Origin Warehouse');
   assert.equal(saved.data.destination,'Delivery Warehouse');
   await checkFreight(saved.mode,'INCLUDED',payer);
   if(!payer)assert.equal(saved.data.incoterms,undefined);
   assert.deepEqual(errors,[]);
   assert.equal(await page.locator('.MuiDialog-paper').evaluate(n=>n.scrollWidth>n.clientWidth+1),false);
  }
  console.log('PASS service plan',theme,lang,touch?'touch':'mouse');await page.close();
 }
}finally{await browser?.close();server.kill();for(const ext of ['html','jsx'])if(existsSync(`frontend/${base}.${ext}`))unlinkSync(`frontend/${base}.${ext}`);}
