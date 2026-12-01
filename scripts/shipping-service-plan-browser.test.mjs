import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {chromium} from 'playwright-core';
const base='shipping-service-plan-test',port=43573;
for(const ext of ['html','jsx'])assert.ok(!existsSync(`frontend/${base}.${ext}`));
writeFileSync(`frontend/${base}.html`,`<html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/${base}.jsx"></script></html>`);
writeFileSync(`frontend/${base}.jsx`,`import React from 'react';import{createRoot}from'react-dom/client';import{ThemeProvider,CssBaseline,Box}from'@mui/material';import{appThemes}from'/src/theme';import{MemoryRouter}from'react-router-dom';import Editor from'/src/components/FreightJobEditor';import{jobText}from'/src/constants/freightJobs';import'/src/styles/form.css';
const p=new URLSearchParams(location.search),lang=p.get('lang'),seller={id:11,name:'VIETNAM SELLER',address:'Haiphong, Vietnam'},buyer={id:12,name:'KOREAN BUYER',address:'Incheon, Korea'},initial={id:'review-job',number:'REVIEW',version:1,customerId:11,mode:'SEA',service:'GENERAL',data:{customerRole:'shipper',shipperId:11,shipperParty:seller,consigneeId:12,consigneeParty:buyer,notifySameAsConsignee:true,workScope:{start:'ORIGIN_TERMINAL',end:'DESTINATION_TERMINAL',...(p.get('theme')==='compact'?{packing:true,packingPlace:'Legacy Packing Address'}:{})},origin:'Haiphong (VNHPH)',destination:'Incheon (KRINC)',originPortCode:'VNHPH',destinationPortCode:'KRINC',routeLocations:{ORIGIN_DOOR:'Haiphong Factory',ORIGIN_TERMINAL:'Haiphong (VNHPH)',DESTINATION_TERMINAL:'Incheon (KRINC)'},cargoSchemaVersion:1,cargo:'Fabric For Garment',quantity:'13',unit:'PKG',weightKg:'1680',cbm:'5.44',shipmentType:'FCL',containers:[{size:'20',type:'DC',count:'1'}]}};
if(p.get('theme')==='compact')delete initial.data.routeLocations.ORIGIN_DOOR;
function App(){const[saved,setSaved]=React.useState(initial),[busy,setBusy]=React.useState(false);window.setBusy=setBusy;return <ThemeProvider theme={appThemes[p.get('theme')]}><CssBaseline/><MemoryRouter><Editor t={jobText[lang]} customerMode={p.get('theme')==='compact'} initial={{...saved,forwarderOrgId:7}} options={{forwarders:[{id:7,name:'DEX'}],customers:[seller,buyer],forwarder:{id:7,name:'DEX'}}} orgId={7} name={row=>row?.name||''} busy={busy} onClose={()=>{window.closed=true}} onSave={async value=>{window.saved=JSON.parse(JSON.stringify(value));const next={...value,version:saved.version+1};setSaved(next);return next;}}/></MemoryRouter></ThemeProvider>;}createRoot(document.getElementById('root')).render(<App/>);`);
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:'frontend',stdio:'ignore',windowsHide:true});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/${base}.html`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const theme of ['standard','compact'])for(const lang of ['ko','en','vi'])for(const touch of [false,true]){
  if(process.argv.includes('--review-only')&&(theme!=='standard'||lang!=='ko'))continue;
  const page=await browser.newPage({hasTouch:touch,viewport:{width:touch?390:1440,height:1100}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/src/context/LanguageContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useLanguage=()=>({languageCode:'${lang}'});`}));
  await page.route('**/src/context/AppContext.jsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAppActions=()=>({setUnsavedChangesGuard(){},clearUnsavedChangesGuard(){},showNotification(){}});'}));
  await page.route('**/text-acronyms*',r=>r.fulfill({json:{revision:0,entries:[]}}));
  await page.goto(`http://127.0.0.1:${port}/${base}.html?lang=${lang}&theme=${theme}`,{waitUntil:'domcontentloaded',timeout:90000});
  const panel=page.getByTestId('freight-route-scope');await panel.waitFor();
  const slider=panel.locator('.MuiSlider-root');
  const terms=page.getByRole('combobox',{name:'Incoterms',exact:true});
  const chooseTerm=async code=>{
   await terms.click();
   await page.getByRole('option',{name:code,exact:true}).click();
  };
  const leg=panel.locator('[data-main-carriage]');
  const checkFreight=async(mode,scope,payer)=>{
   assert.equal(await leg.getAttribute('data-main-carriage'),mode);
   const settlement=leg.locator('[data-settlement-scope]'),freight=leg.locator('[data-freight-payer]');
   assert.equal(await settlement.getAttribute('data-settlement-scope'),scope);
   assert.equal(await freight.getAttribute('data-freight-payer'),payer);
   assert.ok(await settlement.isVisible()&&await freight.isVisible());
   const partyNames={ko:{SELLER:/매도인|판매자/,BUYER:/매수인|구매자/},en:{SELLER:/seller/i,BUYER:/buyer/i},vi:{SELLER:/bán/i,BUYER:/mua/i}};
   if(payer!=='UNCONFIRMED')assert.match(await freight.innerText(),partyNames[lang][payer]);
   const marker=panel.locator('[data-main-carriage-marker="'+mode+'"]');
   assert.ok(await marker.isVisible(),'Expected the main leg on the route itself');
   const markerBox=await marker.boundingBox(),railBox=await slider.locator('.MuiSlider-rail').boundingBox();
   assert.ok(Math.abs(markerBox.x+markerBox.width/2-(railBox.x+railBox.width/2))<2,'Main carriage marker is not centered on its leg');
  };
  await slider.scrollIntoViewIfNeeded();
  const checkAlignment=async()=>{
   const {rail,cards}=await panel.evaluate(el=>{
    const rect=node=>node.getBoundingClientRect().toJSON();
    return {rail:rect(el.querySelector('.MuiSlider-rail')),cards:[...el.querySelectorAll('[data-route-card]')].map(card=>{
     const node=card.dataset.routeCard,button=el.querySelector('[data-add-stop="'+node+'"]');
     return {node,box:rect(card),title:rect(card.querySelector('[data-card-title]')),address:rect(card.querySelector('[data-card-address]')),add:button&&rect(button)};
    })};
   });
   assert.equal(cards.length,4);
   const titles=[],addresses=[];
   for(const [index,{node,box,title,address,add}] of cards.entries()){
    assert.ok(title.height&&address.height,'Missing title or location: '+node);
    if(touch)assert.ok(box.width>=56,'Route card too narrow to read: '+node+' '+box.width);
    assert.ok(Math.abs(box.x+box.width/2-(rail.x+rail.width*index/3))<=2,'Track and card centers differ: '+node);
    titles.push(title.y);addresses.push(address.y);
    assert.ok(Math.abs(address.x-title.x)<=2,'Title and address left edges differ: '+node);
    if(!add)continue;
    const next=cards[index+1].box;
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
  await checkFreight('SEA','INCLUDED','UNCONFIRMED');
  await chooseTerm('FOB');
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
    requestAnimationFrame(()=>requestAnimationFrame(done));
   }));
   const rail=await slider.locator('.MuiSlider-rail').boundingBox();
   const y=rail.y+rail.height/2;
   const x=i=>rail.x+rail.width*i/3;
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
  assert.equal(await panel.getByRole('slider').last().inputValue(),'3');
  await panel.getByRole('slider').last().press('ArrowLeft');
  await panel.getByRole('slider').first().press('ArrowLeft');
  const add=panel.locator('[data-add-stop=ORIGIN_DOOR]');
  const stopForm=page.locator('[data-stop-form]');
  const activate=control=>touch?control.tap():control.click();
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
  await writeStop(panel.locator('[data-add-stop=ORIGIN_TERMINAL]'),'OTHER','Main leg transfer',true);
  await checkFreight('SEA','PARTIAL','SELLER');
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
  const customerLeg=await panel.locator('[data-route-customer-leg]').innerText();
  const forwarderLeg=await panel.locator('[data-route-forwarder-leg]').innerText();
  assert.ok(customerLeg.includes('Packing Warehouse')&&!customerLeg.includes('Haiphong Freight Station'));
  assert.match(forwarderLeg,/Packing Warehouse → Haiphong Freight Station/);
  assert.ok(!forwarderLeg.includes('Haiphong Factory'));
  if(theme==='standard')assert.match(customerLeg,/Haiphong Factory → Packing Warehouse/);
  const expectedStops=[
   {id:firstId,after:'ORIGIN_DOOR',kind:'PACKING_CENTER',place:'Packing Warehouse',pickup:'CUSTOMER_DELIVERS',arrangedBy:'CUSTOMER'},
   {id:secondId,after:'ORIGIN_DOOR',kind:'CFS',place:'Haiphong Freight Station'}
  ];
  const destination=panel.locator('[data-terminal-options=DESTINATION_TERMINAL]');
  const choose=async(control,index)=>{if(touch)await control.tap();else await control.click();await page.getByRole('option').nth(index).click();};
  await panel.locator('[data-request-options=DESTINATION_TERMINAL]').click();
  await choose(destination.getByRole('combobox').nth(0),1);
  await choose(destination.getByRole('combobox').nth(1),2);
  await choose(destination.getByRole('combobox').nth(2),2);

  assert.equal(await panel.getByRole('checkbox').count(),0);
  await checkAlignment();
  await checkFreight('SEA','INCLUDED','SELLER');
  await page.getByRole('button',{name:lang==='ko'?'저장':lang==='vi'?'Lưu':'Save',exact:true}).click();
  await page.waitForFunction(()=>!!window.saved);
  const {data}=await page.evaluate(()=>window.saved);
  assert.deepEqual(data.workScope,{stops:expectedStops,start:'ORIGIN_DOOR',end:'DESTINATION_TERMINAL',destinationFacility:'CFS',destinationFees:'INCLUDED',destinationCustoms:'EXCLUDED',...(theme==='compact'?{packing:true,packingPlace:'Legacy Packing Address'}:{})});
  if(theme==='compact')assert.ok(!data.routeLocations.ORIGIN_DOOR,'Pickup center must not be stored as the factory address');
  else assert.equal(data.routeLocations.ORIGIN_DOOR,'Haiphong Factory');
  assert.equal(data.incoterms,'CIF');
  if(lang==='ko'){
   await activate(panel.locator('[data-stop-id="'+firstId+'"] [data-remove-stop]'));
   const changeMode=type=>activate(page.locator('button[value="'+type+'"]').first());
   await changeMode('AIR');
   await checkFreight('AIR','INCLUDED','UNCONFIRMED');
   await chooseTerm('CIP');
   await checkFreight('AIR','INCLUDED','SELLER');
   await changeMode('EXPRESS');
   assert.equal(await panel.locator('[data-route-card]').count(),2);
   await checkFreight('AIR','INCLUDED','SELLER');
   await changeMode('ROAD');
   assert.equal(await leg.count(),0);
   assert.equal(await panel.locator('[data-main-carriage-marker]').count(),0);
   assert.equal((await page.evaluate(()=>window.saved)).mode,'SEA');
  }
  assert.equal(await page.locator('.MuiDialog-paper').evaluate(n=>n.scrollWidth>n.clientWidth+1),false);assert.deepEqual(errors,[]);
  console.log('PASS service plan',theme,lang,touch?'touch':'mouse');await page.close();
 }
}finally{await browser?.close();server.kill();for(const ext of ['html','jsx'])if(existsSync(`frontend/${base}.${ext}`))unlinkSync(`frontend/${base}.${ext}`);}
