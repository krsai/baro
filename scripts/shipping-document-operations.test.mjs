import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeDocumentOperationFill} from '../frontend/src/utils/shippingDocumentOperations.mjs';
import {billPortLabel} from '../frontend/src/utils/billPortLabel.mjs';
import {createRequire} from 'node:module';
const {billReviewSnapshot}=createRequire(import.meta.url)('../backend/dist/services/localAiBillReviews');

test('background document updates fill blanks without discarding a typed draft or accepting unrelated server changes',()=>{
 const before={vessel:'',voyage:'',etd:'',eta:'',routeDateDESTINATION_DOOR:'',remark:'Saved'};
 const draft={...before,vessel:'Typing a vessel',remark:'Unsaved remark'};
 const fields={vessel:'SKY IRIS',voyage:'2618S',eta:'2026-12-29'};
 const next={...before,...fields};
 assert.deepEqual(mergeDocumentOperationFill(before,draft,next,{fields}),{...next,vessel:draft.vessel,remark:draft.remark});
 assert.equal(mergeDocumentOperationFill(before,draft,{...next,remark:'Another editor'},{fields}),null);
 assert.equal(mergeDocumentOperationFill(before,draft,next,{fields:{...fields,remark:'Another editor'}})?.remark,draft.remark);
 assert.equal(mergeDocumentOperationFill({...before,vessel:'Already set'},draft,next,{fields}),null);
 assert.equal(mergeDocumentOperationFill(before,draft,next,null),null);
});

test('port country labels use the selected identifier and preserve distinct national ports',()=>{
 assert.equal(billPortLabel('Gwangyang','KRKAN'),'GWANGYANG, KOREA');
 assert.equal(billPortLabel('Haiphong','VNHPH'),'HAIPHONG, VIETNAM');
 assert.equal(billPortLabel('Busan (KRPUS)','KRPUS'),'BUSAN, KOREA');
 assert.equal(billPortLabel('UNKNOWN',null),'UNKNOWN');
});

test('document schedules are compared with operational dates, while absent dates are skipped',()=>{
 const job={data:{etd:'2026-12-24',eta:'2026-12-28',workDetails:{routeDateDESTINATION_TERMINAL:'2026-12-29',routeDateDESTINATION_DOOR:'2026-12-30'}}};
 const bill={id:'house',kind:'HOUSE',number:'HBL',version:1,data:{etd:'2026-12-24',eta:'2027-01-01',deliveryDate:'2026-12-31'}};
 const checks=billReviewSnapshot(job,bill,null).snapshot.checks;
 assert.deepEqual(checks.filter(c=>['etd','eta','deliveryDate'].includes(c.field)).map(c=>[c.field,c.expected,c.actual]),[
  ['etd','2026-12-24','2026-12-24'],['eta','2026-12-29','2027-01-01'],['deliveryDate','2026-12-30','2026-12-31']
 ]);
 assert.equal(billReviewSnapshot(job,{...bill,data:{}},null).snapshot.checks.some(c=>['etd','eta','deliveryDate'].includes(c.field)),false);
});
