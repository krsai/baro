import test from 'node:test';
import assert from 'node:assert/strict';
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
