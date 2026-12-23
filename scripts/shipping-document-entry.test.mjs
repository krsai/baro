import test from 'node:test';
import assert from 'node:assert/strict';
import {transportForm,shippingFormHtml} from '../frontend/src/utils/shippingForms.mjs';
import {shippingDocumentRows} from '../frontend/src/utils/shippingDocumentRows.mjs';
import {initialBillData} from '../frontend/src/utils/shippingBillData.mjs';
import {shippingDocumentEntryText} from '../frontend/src/constants/shippingDocumentEntry.js';

test('shipping file actions keep real Korean and Vietnamese labels instead of encoding placeholders',()=>{
 assert.equal(shippingDocumentEntryText.ko.ai,'파일 업로드');
 assert.equal(shippingDocumentEntryText.ko.files,'등록된 파일·서류');
 assert.equal(shippingDocumentEntryText.ko.remove,'삭제');
 assert.equal(shippingDocumentEntryText.vi.ai,'Tải tệp lên');
 assert.equal(shippingDocumentEntryText.vi.files,'Tệp và chứng từ đã đăng ký');
 assert.equal(shippingDocumentEntryText.vi.remove,'Xóa');
 for(const language of ['ko','en','vi'])for(const value of Object.values(shippingDocumentEntryText[language]))assert.doesNotMatch(value,/\?{2,}|\ufffd/);
});

test('document checklist distinguishes original files, complete inputs, partial inputs and AI failures',()=>{
 const data={shipper:'Sender',consignee:'Buyer',origin:'Busan',destination:'Haiphong',cargo:'Resin',unit:'PKG',quantity:'40',weightKg:'38360'};
 const job={bills:[{kind:'MASTER',number:'M1',data:{...data,sourceImportId:'file1'}},{kind:'HOUSE',number:'H1',data:{cargo:'Partial'}}],documents:[{kind:'COMMERCIAL_INVOICE',snapshot:{tradeDocument:{sourceMode:'FILE'}}},{kind:'PACKING_LIST',sourceMode:'FORM'},{kind:'AN'}]};
 const before=structuredClone(job),rows=shippingDocumentRows(job,[{id:'file1',kind:'MASTER',status:'READY',registeredBillId:'master'},{id:'failed',kind:'HOUSE',status:'FAILED'},{id:'incomplete',kind:'HOUSE',status:'READY',registrationError:'BL_REGISTRATION_FAILED'}]);
 assert.equal(rows.find(row=>row.kind==='MASTER').files,1);assert.equal(rows.find(row=>row.kind==='MASTER').complete,1);
 const house=rows.find(row=>row.kind==='HOUSE');assert.equal(house.complete,0);assert.equal(house.drafts,1);assert.equal(house.failed,1);assert.equal(house.registrationFailed,1);
 assert.equal(rows.find(row=>row.kind==='COMMERCIAL_INVOICE').files,1);assert.equal(rows.find(row=>row.kind==='COMMERCIAL_INVOICE').complete,0);
 assert.equal(rows.find(row=>row.kind==='PACKING_LIST').complete,1);assert.equal(rows.find(row=>row.kind==='AN').generated,1);
 assert.deepEqual(job,before);
});

test('correcting an imported new BL preserves missing extracted fields instead of guessing from the transport',()=>{
 const data={cargo:'Extracted cargo',sourceImportId:'import1'};
 assert.deepEqual(initialBillData({data:{shipper:'Transport sender',origin:'Transport origin',quantity:'99'},bills:[],mode:'SEA'},{kind:'MASTER',data}),data);
});

test('import forms propose saved route and BL data without certifying receipt or merging houses',()=>{
 const job={mode:'SEA',number:'JOB-1',billPorts:{origin:'BUSAN, KOREA',destination:'HAIPHONG, VIETNAM'},
  data:{cargo:'Old',workDetails:{cargo:'New',vessel:'SKY',quantity:'40',routeDateDESTINATION_DOOR:'2026-12-29'},
   routeLocations:{DESTINATION_DOOR:'Warehouse',DESTINATION_TERMINAL:'Terminal 1'}},
  bills:['H1','H2'].map(number=>({number,kind:'HOUSE',data:{cargo:'<Goods>',quantity:'20',unit:'PLT'}}))};
 const before=structuredClone(job),make=kind=>transportForm(job,kind,{name:'DEX'},'2026-12-23');
 const order=make('DO'),pod=make('POD'),manifest=make('MANIFEST');
 assert.equal(order.pickup,'Terminal 1');assert.equal(order.destination,'HAIPHONG, VIETNAM');
 assert.equal(order.lines[0].description,'New');assert.equal(order.expiry,'');
 assert.equal(pod.deliveryAddress,'Warehouse');assert.equal(pod.receivedAt,'');assert.equal(pod.deliveryDate,'');assert.equal(pod.recipient,'');
 assert.match(shippingFormHtml('POD',pod),/Received by/);
 assert.deepEqual(manifest.lines.map(row=>row.bill),['H1','H2']);
 assert.match(shippingFormHtml('MANIFEST',manifest),/&lt;Goods&gt;/);
 assert.deepEqual(job,before);
});
