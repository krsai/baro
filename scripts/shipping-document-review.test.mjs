import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {saveFreight}=require('../backend/dist/services/freightOperations');
const {saveJobBill,jobDetail}=require('../backend/dist/services/freightJobs');
const {confirmBillReview,queueBillReviews,readBillReviews,requestBillReviews,claimBillReview,completeBillReview,billReviewSnapshot}=require('../backend/dist/services/localAiBillReviews');
const {registerLocalAiWorkerRoutes}=require('../backend/dist/services/localAiRemarks');
const express=require('../backend/node_modules/express');
const {billHouseTotalChecks,houseTotalFinding}=require('../backend/dist/services/shippingBillReviewTotals');
const {canonicalBillNumber,equivalentBillCheck}=require('../backend/dist/services/shippingBillComparison');

test('automatic document review without BL, linked comparisons and retry-safe full file rereading',async()=>{
 const {saveShippingTradeDocument}=require('../backend/dist/services/shippingTradeDocuments');
 const {claimBillAnalysis,completeBillAnalysis}=require('../backend/dist/services/localAiBills');
 const {removeShippingDocument}=require('../backend/dist/services/shippingDocumentRemoval');
 const f=await changeApprovalFixture();
 try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{shipper:'SENDER',consignee:'BUYER',quantity:'40',unit:'PLT',cargo:'Jackets'}});
  const file={name:'packing.pdf',mimeType:'application/pdf',base64:Buffer.from('%PDF-1.4 packing').toString('base64')};
  const input={clientKey:randomUUID(),version:job.version,kind:'PACKING_LIST',sourceMode:'FILE',file};
  const doc=await saveShippingTradeDocument(db,org,actor,job.id,input);
  const claim=await claimBillAnalysis(db,org);
  const document={number:'PK-1',shipper:'SENDER',lines:[{description:'Jackets',quantity:'38',unit:'PLT'}]};
  await completeBillAnalysis(db,doc.id,{leaseToken:claim.leaseToken,result:{document,data:{}}});
  const first=await claimBillReview(db,org);
  assert.equal(first.billId,doc.id);assert.equal(first.file,undefined);
  await completeBillReview(db,first.id.slice(7),{leaseToken:first.leaseToken,result:{findings:[]}});
  const initial=(await readBillReviews(db,org,actor,job.id)).rows[0];
  assert.equal(initial.kind,'PACKING_LIST');
  assert.ok(initial.result.findings.some(r=>r.field==='quantity'&&r.actual==='38'&&r.expected==='40'));
  await confirmBillReview(db,org,actor,job.id,initial.id);
  const bill=await saveJobBill(db,org,actor,job.id,{id:randomUUID(),kind:'HOUSE',number:'HOUSE-A',data:{shipper:'SENDER',consignee:'BUYER',cargo:'Jackets',quantity:'40',unit:'PLT'}});
  const key=randomUUID(),run=await requestBillReviews(db,org,actor,job.id,key);
  assert.equal(run.rows.length,2);
  const linked=run.rows.find(r=>r.billId===doc.id);
  assert.ok(linked.snapshot.checks.some(c=>c.documents?.includes(bill.number)));assert.equal(linked.confirmedBy,null);
  assert.deepEqual((await requestBillReviews(db,org,actor,job.id,key)).rows.map(r=>r.id),run.rows.map(r=>r.id));
  for(let i=0;i<2;i++){
   const task=await claimBillReview(db,org);
   const result={findings:[]};
   if(task.billId===doc.id){
    assert.equal(task.file.base64,file.base64);assert.equal(task.file.documentKind,'PACKING_LIST');
    result.readback={document:{...document,lines:[{...document.lines[0],quantity:'39',unit:'39 PALLET'}]}};
   }
   await completeBillReview(db,task.id.slice(7),{leaseToken:task.leaseToken,result});
  }
  const ready=(await readBillReviews(db,org,actor,job.id)).rows;
  assert.ok(ready.every(row=>row.status==='READY'));
  assert.ok(!ready.find(r=>r.billId===doc.id).result.findings.some(c=>c.source==='REREAD'&&c.field==='1.unit'));
  assert.ok(ready.find(r=>r.billId===doc.id).result.findings.some(c=>c.source==='REREAD'&&c.expected==='39'&&c.actual==='38'));
  const skipped=await requestBillReviews(db,org,actor,job.id,randomUUID());
  assert.deepEqual(skipped.rows.map(r=>r.id),ready.map(r=>r.id));
  const next=await requestBillReviews(db,org,actor,job.id,randomUUID(),ready.map(r=>r.id));
  assert.ok(next.rows.every(row=>row.status==='PENDING'&&!ready.some(old=>old.id===row.id)));
  for(const code of ['BL_REVIEW_READBACK_FAILED','private worker message']){
   const task=await claimBillReview(db,org);
   await completeBillReview(db,task.id.slice(7),{leaseToken:task.leaseToken,errorCode:code});
   const failed=(await readBillReviews(db,org,actor,job.id)).rows.find(r=>r.billId===task.billId);
   assert.equal(failed.status,'FAILED');
   assert.equal(failed.errorCode,code==='BL_REVIEW_READBACK_FAILED'?code:'BL_REVIEW_FAILED');
  }
  await removeShippingDocument(db,org,actor,job.id,'DOCUMENT',doc.id);
  assert.equal((await readBillReviews(db,org,actor,job.id)).rows.length,1);
  await assert.rejects(requestBillReviews(db,s.other.id,actor,job.id,randomUUID()),/ACTIVE_EMPLOYEE_REQUIRED/);
 }finally{await f.close();}
});

test('manual file check can recover a failed reading without registering or modifying a BL',async()=>{
 const {enqueueBillAnalysis,claimBillAnalysis,completeBillAnalysis}=require('../backend/dist/services/localAiBills');
 const f=await changeApprovalFixture();
 try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{shipper:'SENDER',consignee:'BUYER'}});
  const id=randomUUID(),base64=Buffer.from('Shipper: OTHER').toString('base64');
  await enqueueBillAnalysis(db,org,actor,job.id,{id,kind:'HOUSE',fileName:'failed.txt',mime:'text/plain',base64});
  const claim=await claimBillAnalysis(db,org);
  await completeBillAnalysis(db,id,{leaseToken:claim.leaseToken,errorCode:'BL_ANALYSIS_FAILED'});
  const request=await requestBillReviews(db,org,actor,job.id);
  assert.equal(request.rows[0].billId,id);
  const task=await claimBillReview(db,org);assert.equal(task.file.base64,base64);
  await completeBillReview(db,task.id.slice(7),{leaseToken:task.leaseToken,result:{findings:[],readback:{number:'',issuer:'',data:{shipper:'OTHER'}}}});
  const row=(await readBillReviews(db,org,actor,job.id)).rows[0];
  assert.equal(row.result.findings[0].expected,'SENDER');assert.equal(row.result.findings[0].actual,'OTHER');
  assert.equal((await jobDetail(db,org,actor,job.id)).bills.length,0);
 }finally{await f.close();}
});

test('review applies only selected transport values once and keeps every BL and request intact',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{incoterms:'CIF',shipper:'SENDER',consignee:'BUYER',cargo:'Jackets'}});
  await saveJobBill(db,org,actor,job.id,{id:randomUUID(),kind:'HOUSE',data:{shipper:'BL SENDER',consignee:'BL BUYER'}});
  const before=await jobDetail(db,org,actor,job.id),claim=await claimBillReview(db,org);
  await completeBillReview(db,claim.id.slice(7),{leaseToken:claim.leaseToken,result:{findings:[]}});
  const row=(await readBillReviews(db,org,actor,job.id)).rows[0];
  assert.equal(row.options[0].actual,'BL SENDER');
  const save=body=>confirmBillReview(db,org,actor,job.id,row.id,body);
  const input={version:before.version,choices:['actual','keep']};
  await assert.rejects(save({...input,version:0}),/STALE/);
  await assert.rejects(save({...input,choices:['tampered','keep']}),/STALE/);
  const saved=(await save(input)).rows[0];
  assert.equal(saved.confirmedBy,actor);assert.equal(saved.stale,false);assert.deepEqual(saved.choices,input.choices);
  await save(input);
  await assert.rejects(save({...input,choices:['keep','keep']}),/STALE/);
  const after=await jobDetail(db,org,actor,job.id);
  assert.equal(after.version,before.version+1);
  assert.equal(after.data.workDetails.shipper,'BL SENDER');
  assert.equal(after.data.workDetails.consignee??after.data.consignee,'BUYER');
  assert.deepEqual(after.bills,before.bills);assert.deepEqual(after.requestSnapshot,before.requestSnapshot);
 }finally{await f.close();}
});
test('port choices require one matching port and preserve attached terminal details',async()=>{
 const {reviewChoices,reviewPatch}=require('../backend/dist/services/shippingReviewChoices');
 const job={mode:'SEA',billPorts:{destination:'BUSAN, KOREA'},data:{routeLocations:{DESTINATION_TERMINAL:'Busan (KRPUS)'},destinationPortCode:'KRPUS'}};
 const db={$queryRawUnsafe:async()=>[{code:'VNHPH',name:'Haiphong',asciiName:'Haiphong'}]};
 const findings=[{field:'destination',source:'TRANSPORT',actual:'HAIPHONG,VIETNAM'},{field:'houseBill',source:'DOCUMENT',actual:''}];
 const options=await reviewChoices(db,job,findings,{});
 const patch=reviewPatch(job,{options,result:{findings}},['actual','keep']);
 assert.equal(patch.destinationPortCode,'VNHPH');assert.equal(patch.routeLocations.DESTINATION_TERMINAL,'HAIPHONG (VNHPH)');
 assert.throws(()=>reviewPatch(job,{options,result:{findings}},['keep','actual']),/STALE/);
 job.data.routeLocationDetails={DESTINATION_TERMINAL:{label:'Existing berth'}};
 assert.equal((await reviewChoices(db,job,findings,{}))[0].actual,undefined);
});
test('shipping marks preserve each container and seal regardless of order or separators',()=>{
 const a='BEAU2841550/KSD038151',b='SEGU3000214/KSD038164';
 const matches=actual=>equivalentBillCheck({field:'marks',expected:a+', '+b,actual});
 assert.ok(matches(b+'\n'+a.replace('/',' / ')));
 assert.ok(!matches(b));
 assert.ok(!matches(a+', '+b.replace('164','165')));
 assert.ok(!matches('OTHER '+a+', '+b));
});

test('port spacing and case are immaterial but other countries and port codes remain distinct',()=>{
 for(const field of ['origin','destination']){
  assert.ok(equivalentBillCheck({field,expected:'Haiphong, Vietnam',actual:'HAIPHONG,VIETNAM'}));
  assert.ok(!equivalentBillCheck({field,expected:'HAIPHONG, VIETNAM',actual:'HAIPHONG, KOREA'}));
  assert.ok(!equivalentBillCheck({field,expected:'HAIPHONG (VNHPH)',actual:'HAIPHONG (VNHAN)'}));
 }
});

test('party formatting preserves changed phone digits and address numbers',()=>{
 for(const field of ['shipper','consignee','notify']){
  const expected='ABC CO.,LTD\nLane 553, Hanoi\n+84 (24) 3868-7127';
  const actual='ABC CO LTD\nLane 553 Hanoi\n842438687127';
  assert.ok(equivalentBillCheck({field,expected,actual}));
  assert.ok(!equivalentBillCheck({field,expected,actual:actual.slice(0,-1)+'8'}));
  assert.ok(!equivalentBillCheck({field,expected,actual:actual.replace('553','554')}));
 }
});

test('party comparison accepts local and international phone layouts without masking changes',()=>{
 for(const field of ['shipper','consignee','notify']){
  const compare=(expected,actual)=>equivalentBillCheck({field,source:'TRANSPORT',expected,actual});
  const kr='ABC CO.,LTD\n85-14, Buk-Myeon Jeongeup-Si, Korea\n23365581';
  const bl='ABC CO LTD\n85-14 BUK-MYEON\nJEONGEUP-SI KOREA\nTEL:(82 2)336-5581';
  assert.ok(compare(kr,bl));
  const withFax=bl+', FAX:(82 2)325-2136';
  assert.ok(compare(kr,withFax));
  assert.ok(compare(kr,bl+' / FAX NO.: 02-325-2136'));
  assert.ok(compare(kr+'\nFAX: 02-325-2136',withFax));
  assert.ok(!compare(kr+'\nFAX: 02-325-2136',bl));
  assert.ok(!compare(kr,withFax.replace('5581','5582')));
  assert.ok(!equivalentBillCheck({field,source:'FILE',expected:kr,actual:withFax}));
  assert.ok(compare(kr,bl.replace('TEL:(82 2)','+82 02-')));
  assert.ok(!compare(kr,bl.replace('5581','5582')));
  assert.ok(!compare(kr,bl.replace('85-14','85-15')));
  assert.ok(!compare(kr,bl.replace('TEL','FAX')));
  const vn='ABC\nLane 553, Hanoi City.Vietnam\n2485831237';
  const tel='ABC\nLANE 553 HANOI CITY VIETNAM\nTEL : (8424)8583-1237';
  assert.ok(compare(vn,tel));
  assert.ok(compare(vn,tel+', FAX : (8424)3868-7120'));
  assert.ok(!compare(vn,tel.replace('8583-1237','3868-7127')+', FAX : (8424)3868-7120'));
  assert.ok(!compare(vn,tel.replace('8583-1237','3868-7127')));
  assert.ok(!compare(vn,tel.replace('8424','8224')));
  assert.ok(!compare(kr+'\nFAX: 02-325-2136',bl+', FAX:(82 2)325-2137'));
 }
});

test('numeric formatting, known port spellings and matching pallet abbreviations are equivalent without hiding real differences',()=>{
 for(const [expected,actual] of [['40','40.0000'],['38360','38.360,00'],['38360','38,360.00'],['38360','38 360,00'],['0.3','0.3000']])assert.equal(equivalentBillCheck({field:'quantity',expected,actual}),true);
 assert.equal(equivalentBillCheck({field:'quantity',expected:'40',actual:'40000'}),false);
 assert.equal(canonicalBillNumber('40,000'),null);
 assert.equal(canonicalBillNumber('9,007,199,254,740,993.10'),'9007199254740993.1');
 assert.equal(equivalentBillCheck({field:'unit',expected:'plt',actual:'PALLET'}),true);
 assert.equal(equivalentBillCheck({field:'unit',expected:'PLT',actual:'40 PALLET',actualQuantity:'40.0000'}),true);
 assert.equal(equivalentBillCheck({field:'unit',expected:'PLT',actual:'41 PALLET',actualQuantity:'40'}),false);
 assert.equal(equivalentBillCheck({field:'unit',expected:'PLT',actual:'CTN'}),false);
 assert.equal(equivalentBillCheck({field:'origin',expected:'GWANGYANG, KOREA',actual:'KWANGYANG, KOREA',portCode:'KRKAN'}),true);
 assert.equal(equivalentBillCheck({field:'origin',expected:'GWANGYANG, KOREA',actual:'KWANGYANG (KRKWA)',portCode:'KRKAN'}),false);
 assert.equal(equivalentBillCheck({field:'origin',expected:'GWANGYANG TERMINAL A, KOREA',actual:'KWANGYANG TERMINAL B, KOREA',portCode:'KRKAN'}),false);
 const aliasTotals=billHouseTotalChecks({kind:'MASTER',data:{quantity:'40',unit:'plt'}},[{number:'H1',data:{quantity:'40.0000',unit:'PALLET'}}]);assert.equal(aliasTotals[0].relation,'EQUAL');
});

test('server removes model formatting false positives while preserving original BL values',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  await db.shippingPort.upsert({where:{code:'KRKAN'},update:{},create:{code:'KRKAN',country:'KR',name:'Gwangyang',asciiName:'Gwangyang',subdivision:'46',functions:'1-------',status:'AF',iata:'',coordinates:'3456N 12742E',sourceVersion:'test'}});
  const job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{shipper:'SENDER',consignee:'BUYER',quantity:'40',unit:'plt',weightKg:'38360'}});
  await db.$executeRawUnsafe('UPDATE "FreightJob" SET data=jsonb_set(data,\'{workDetails}\',$2::jsonb),version=version+1 WHERE id=$1',job.id,JSON.stringify({originPortCode:'KRKAN'}));
  const bill=await saveJobBill(db,org,actor,job.id,{id:randomUUID(),kind:'MASTER',number:'FORMAT-TEST',data:{shipper:'SENDER',consignee:'BUYER',origin:'KWANGYANG, KOREA',quantity:'40.0000',unit:'40 PALLET',weightKg:'38360.0000'}});
  const original=await jobDetail(db,org,actor,job.id),claim=await claimBillReview(db,org);
  const findings=claim.snapshot.checks.flatMap((check,index)=>['origin','quantity','unit','weightKg'].includes(check.field)?[{index,severity:'WARNING',messages:{ko:'format difference',en:'format difference',vi:'format difference'}}]:[]);
  assert.equal(findings.length,4);
  await completeBillReview(db,claim.id.slice(7),{leaseToken:claim.leaseToken,result:{findings}});
  const review=(await readBillReviews(db,org,actor,job.id)).rows.find(row=>row.billId===bill.id);
  assert.deepEqual(review.result.findings,[]);
  assert.deepEqual(await jobDetail(db,org,actor,job.id),original);
  assert.equal(original.bills[0].data.quantity,'40.0000');assert.equal(original.bills[0].data.unit,'40 PALLET');
 }finally{await f.close();}
});

test('registered HBL totals use exact linked values and leave shortfalls and missing data for confirmation',()=>{
 const bill={id:'m',kind:'MASTER',data:{quantity:'3',unit:'DRUM',weightKg:'0.3',cbm:'9007199254740993.000003'}};
 const houses=[{id:'h1',number:'H1',masterId:'m',version:1,data:{quantity:'1',unit:'DRUM',weightKg:'0.1',cbm:'9007199254740993.000001'}},{id:'h2',number:'H2',masterId:'m',version:1,data:{quantity:'2',unit:'DRUM',weightKg:'0.2',cbm:'0.000002'}}];
 const before=structuredClone({bill,houses}),checks=billHouseTotalChecks(bill,houses);
 assert.equal(checks.length,3);assert.ok(checks.every(check=>check.relation==='EQUAL'));assert.ok(checks.every(check=>houseTotalFinding(check)===null));
 const partial=billHouseTotalChecks(bill,[houses[0]]).find(check=>check.field==='quantity');
 assert.equal(partial.expected,'1');assert.equal(houseTotalFinding(partial).severity,'INFO');assert.deepEqual(partial.documents,['H1']);
 const excess=billHouseTotalChecks({...bill,data:{...bill.data,quantity:'2'}},houses).find(check=>check.field==='quantity');assert.equal(houseTotalFinding(excess).severity,'WARNING');
 const mixed=billHouseTotalChecks(bill,[houses[0],{...houses[1],data:{...houses[1].data,unit:'PKG',weightKg:''}}]);
 assert.equal(mixed.find(check=>check.field==='unit').coverage,'MIXED_UNITS');assert.ok(!mixed.some(check=>check.field==='quantity'));
 assert.equal(mixed.find(check=>check.field==='weightKg').coverage,'MISSING_VALUE');
 assert.deepEqual({bill,houses},before);
 const snapshot=billReviewSnapshot({data:{weightKg:'999'},bills:[...houses,{id:'other',kind:'HOUSE',masterId:'other-master',data:{weightKg:'999'}}].map(row=>({...row,kind:'HOUSE'}))},bill,null);
 assert.equal(snapshot.snapshot.checks.find(check=>check.field==='weightKg').expected,'0.3');assert.equal(snapshot.snapshot.houseBills.length,2);
 const changed=billReviewSnapshot({data:{},bills:houses.map(row=>({...row,kind:'HOUSE',version:row.version+1}))},bill,null);assert.notEqual(snapshot.sourceHash,changed.sourceHash);
});

test('completed reviews retain registered-HBL totals and replace results after linked HBL values change',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{shipper:'SENDER',consignee:'BUYER',quantity:'10',unit:'DRUM',weightKg:'100'}});
  const master=await saveJobBill(db,org,actor,job.id,{id:randomUUID(),kind:'MASTER',number:'M-TOTAL',data:{quantity:'10',unit:'DRUM',weightKg:'100'}});
  await saveJobBill(db,org,actor,job.id,{id:randomUUID(),kind:'HOUSE',number:'H1',masterId:master.id,data:{quantity:'2',unit:'DRUM',weightKg:'20'}});
  const second=await saveJobBill(db,org,actor,job.id,{id:randomUUID(),kind:'HOUSE',number:'H2',masterId:master.id,data:{quantity:'3',unit:'DRUM',weightKg:'30'}});
  const before=(await readBillReviews(db,org,actor,job.id)).rows.find(row=>row.billId===master.id);
  let claimed;
  for(let count=0;count<8;count++){claimed=await claimBillReview(db,org);if(!claimed||claimed.billId===master.id)break;await completeBillReview(db,claimed.id.slice(7),{leaseToken:claimed.leaseToken,result:{findings:[]}});}
  assert.equal(claimed.billId,master.id);
  await completeBillReview(db,claimed.id.slice(7),{leaseToken:claimed.leaseToken,result:{findings:[]}});
  const completed=(await readBillReviews(db,org,actor,job.id)).rows.find(row=>row.billId===master.id);
  const weight=completed.result.findings.find(finding=>finding.field==='weightKg');
  assert.equal(weight.expected,'50');assert.equal(weight.actual,'100');assert.equal(weight.severity,'INFO');assert.deepEqual([...weight.documents].sort(),['H1','H2']);
  await saveJobBill(db,org,actor,job.id,{...second,data:{...second.data,weightKg:'90'}},second.id);
  const after=(await readBillReviews(db,org,actor,job.id)).rows.find(row=>row.billId===master.id);
  assert.notEqual(after.id,before.id);assert.equal(after.status,'PENDING');assert.equal(after.snapshot.checks.find(check=>check.source==='HOUSES'&&check.field==='weightKg').expected,'110');
  const history=(await db.$queryRawUnsafe('SELECT result FROM "LocalAiBillReview" WHERE id=$1',completed.id))[0];assert.equal(history.result.findings.find(finding=>finding.field==='weightKg').expected,'50');
 }finally{await f.close();}
});

test('a forwarder named in the MBL implies an expected HBL even before an HBL is uploaded',()=>{
 const job={data:{shipper:'ACTUAL EXPORTER',consignee:'ACTUAL IMPORTER'},forwarderParties:[{name:'DEX LOGIS'}]};
 const bill={id:'master',kind:'MASTER',number:'M',version:1,data:{shipper:'ACTUAL EXPORTER',consignee:'DEX LOGISTICS VIETNAM COMPANY LIMITED\nAgent address'}};
 const result=billReviewSnapshot(job,bill,null);
 assert.equal(result.snapshot.partyBasis,'HOUSE_EXPECTED');
 assert.deepEqual(result.snapshot.checks,[{field:'houseBill',source:'DOCUMENT',expected:'HBL / Direct BL',actual:''}]);
 const linked=billReviewSnapshot({...job,bills:[{kind:'HOUSE',masterId:'master'}]},bill,null);
 assert.equal(linked.snapshot.partyBasis,'HOUSE');assert.equal(linked.snapshot.checks.length,0);
 const direct=billReviewSnapshot(job,{...bill,data:{shipper:'ACTUAL EXPORTER',consignee:'ACTUAL IMPORTER'}},null);
 assert.equal(direct.snapshot.partyBasis,'TRANSPORT');assert.equal(direct.snapshot.checks.length,2);
 const unrelated=billReviewSnapshot(job,{...bill,data:{consignee:'DEX LOGISTICSOTHER COMPANY'}},null);
 assert.equal(unrelated.snapshot.partyBasis,'TRANSPORT');
});

test('unuploaded HBL is a document registration warning, not a false MBL consignee discrepancy',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  await db.organization.update({where:{id:org},data:{name:'DEX LOGIS'}});
  const job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{shipper:'EXPORTER',consignee:'IMPORTER'}});
  const master=await saveJobBill(db,org,actor,job.id,{id:randomUUID(),kind:'MASTER',number:'FORWARDER-MBL',data:{shipper:'EXPORTER',consignee:'DEX LOGISTICS VIETNAM COMPANY LIMITED'}});
  assert.equal((await jobDetail(db,org,actor,job.id)).bills[0].partyBasis,'HOUSE_EXPECTED');
  const claim=await claimBillReview(db,org);
  assert.equal(claim.snapshot.partyBasis,'HOUSE_EXPECTED');
  assert.ok(!claim.snapshot.checks.some(row=>row.field==='consignee'&&row.source==='TRANSPORT'));
  await completeBillReview(db,claim.id.slice(7),{leaseToken:claim.leaseToken,result:{findings:[]}});
  const review=(await readBillReviews(db,org,actor,job.id)).rows[0];
  assert.deepEqual(review.result.findings.map(row=>row.field),['houseBill']);
  const house=await saveJobBill(db,org,actor,job.id,{id:randomUUID(),kind:'HOUSE',number:'REAL-HBL',masterId:master.id,data:{shipper:'EXPORTER',consignee:'IMPORTER'}});
  assert.ok(house.id);
  assert.equal((await jobDetail(db,org,actor,job.id)).bills.find(row=>row.id===master.id).partyBasis,'HOUSE');
  const updated=(await readBillReviews(db,org,actor,job.id)).rows.find(row=>row.billId===master.id);
  assert.equal(updated.snapshot.partyBasis,'HOUSE');assert.ok(!updated.snapshot.checks.some(row=>row.field==='houseBill'));
 }finally{await f.close();}
});

test('HBL review keeps immutable comparisons, flags party differences and distinguishes stale results without changing originals',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{shipper:'CORRECT SENDER',consignee:'CORRECT BUYER',cargo:'Resin',quantity:'40',unit:'PKG',weightKg:'100'}});
  const bill=await saveJobBill(db,org,actor,job.id,{id:randomUUID(),kind:'HOUSE',data:{shipper:'OTHER SENDER',consignee:'OTHER BUYER'}});
  let review=(await readBillReviews(db,org,actor,job.id)).rows[0];assert.equal(review.status,'PENDING');
  await queueBillReviews(db,org,job.id);assert.equal((await db.$queryRawUnsafe('SELECT id FROM "LocalAiBillReview"')).length,1);
  const original=await jobDetail(db,org,actor,job.id),claimed=await claimBillReview(db,org);
  assert.equal(claimed.type,'BILL_REVIEW');assert.equal(claimed.snapshot.checks.find(row=>row.field==='shipper').expected,'CORRECT SENDER');
  await assert.rejects(completeBillReview(db,review.id,{leaseToken:'stale',result:{findings:[]}}),/LEASE_EXPIRED/);
  await assert.rejects(completeBillReview(db,review.id,{leaseToken:claimed.leaseToken,result:{findings:[{index:99,severity:'WARNING',messages:{ko:'x',en:'x',vi:'x'}}]}}),/BL_REVIEW_INVALID/);
  await completeBillReview(db,review.id,{leaseToken:claimed.leaseToken,result:{findings:[]},model:'test'});
  review=(await readBillReviews(db,org,actor,job.id)).rows[0];assert.equal(review.stale,false);assert.deepEqual(review.result.findings.map(row=>row.field),['shipper','consignee']);
  const confirmed=(await confirmBillReview(db,org,actor,job.id,review.id)).rows[0];
  assert.equal(confirmed.confirmedBy,actor);assert.ok(confirmed.confirmedName);
  assert.deepEqual(confirmed.result,review.result);
  assert.deepEqual((await confirmBillReview(db,org,actor,job.id,review.id)).rows[0].confirmedAt,confirmed.confirmedAt);
  await assert.rejects(confirmBillReview(db,s.other.id,actor,job.id,review.id),/ACTIVE_EMPLOYEE_REQUIRED/);
  assert.equal(review.result.findings[0].actual,'OTHER SENDER');assert.deepEqual(await jobDetail(db,org,actor,job.id),original);
  await assert.rejects(readBillReviews(db,s.other.id,actor,job.id),/ACTIVE_EMPLOYEE_REQUIRED/);
  await assert.rejects(db.$executeRawUnsafe('UPDATE "LocalAiBillReview" SET snapshot=\'{}\' WHERE id=$1',review.id),/BL_REVIEW_HISTORY_REQUIRED/);
  const changed=await saveJobBill(db,org,actor,job.id,{...bill,data:{...bill.data,shipper:'CORRECT SENDER',consignee:'CORRECT BUYER'}},bill.id);
  const next=(await readBillReviews(db,org,actor,job.id)).rows[0];assert.notEqual(next.id,review.id);
  assert.equal(next.confirmedBy,null);
  await assert.rejects(confirmBillReview(db,org,actor,job.id,review.id),/BL_REVIEW_STALE/);assert.equal(next.status,'PENDING');
  assert.equal((await db.$queryRawUnsafe('SELECT result FROM "LocalAiBillReview" WHERE id=$1',review.id))[0].result.findings.length,2);
  // A changed transport reference makes the old review explicitly stale, even without a BL edit.
  await db.$executeRawUnsafe('UPDATE "FreightJob" SET data=jsonb_set(data,\'{workDetails}\',\'{"shipper":"NEW SENDER"}\'),version=version+1 WHERE id=$1',job.id);
  assert.equal((await readBillReviews(db,org,actor,job.id)).rows[0].stale,true);
  await requestBillReviews(db,org,actor,job.id);const latest=(await readBillReviews(db,org,actor,job.id)).rows[0];assert.equal(latest.stale,false);assert.notEqual(latest.id,next.id);
  const master=billReviewSnapshot({data:{shipper:'Cargo owner',consignee:'Buyer'}},{kind:'MASTER',version:1,number:'M',data:{shipper:'Forwarder',consignee:'Agent'}},null);assert.equal(master.snapshot.checks.length,2);
  const houseMaster=billReviewSnapshot({data:{shipper:'Cargo owner',consignee:'Buyer'},bills:[{kind:'HOUSE',masterId:'master'}]},{id:'master',kind:'MASTER',version:1,number:'M',data:{shipper:'Forwarder',consignee:'Agent'}},null);assert.equal(houseMaster.snapshot.checks.length,0);assert.notEqual(master.sourceHash,houseMaster.sourceHash);
  const fileCheck=billReviewSnapshot({data:{shipper:'Cargo owner'},bills:[{kind:'HOUSE'}]},{kind:'MASTER',version:1,number:'M',data:{shipper:'Forwarder'}},{data:{shipper:'Another forwarder'}});assert.equal(fileCheck.snapshot.checks[0].source,'FILE');
  const configured=billReviewSnapshot({data:{shipper:'Cargo owner',documentSetup:{composition:'MASTER_HOUSE'}}},{kind:'MASTER',version:1,number:'M',data:{shipper:'Forwarder'}},null);assert.equal(configured.snapshot.checks.length,1);
  assert.equal(changed.data.shipper,'CORRECT SENDER');
  await saveJobBill(db,org,actor,job.id,{version:changed.version},changed.id,true);assert.equal((await jobDetail(db,org,actor,job.id)).bills.length,0);assert.equal((await readBillReviews(db,org,actor,job.id)).rows.length,0);assert.ok((await db.$queryRawUnsafe('SELECT id FROM "LocalAiBillReview"')).length>0,'review history survives normal BL removal without becoming a business deletion blocker');
 }finally{await f.close();}
});

test('one shared AI slot recovers repeated power interruptions, renews only the current lease and releases local outages',async()=>{
 const f=await changeApprovalFixture();let server;try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{shipper:'SENDER',consignee:'BUYER'}});
  await saveJobBill(db,org,actor,job.id,{id:randomUUID(),kind:'HOUSE',data:{shipper:'SENDER',consignee:'BUYER'}});
  const token='d'.repeat(64);await db.$executeRawUnsafe('INSERT INTO "SystemLocalAiConnection"(id,"tokenHash") VALUES(1,$1) ON CONFLICT(id) DO UPDATE SET enabled=true,"tokenHash"=$1',createHash('sha256').update(token).digest('hex'));
  await db.organizationSubscription.create({data:{orgId:org,status:'ACTIVE',membershipEmail:'ai-review@example.test'}});
  const app=express();app.use(express.json());registerLocalAiWorkerRoutes(app,db,{canAccess:async()=>true});app.use((error,req,res,next)=>res.status(error.status||500).json({error:error.message}));
  server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  const base=`http://127.0.0.1:${server.address().port}`,post=(path,body)=>fetch(base+'/local-ai/worker/'+path,{method:'POST',headers:{'content-type':'application/json','x-local-ai-token':token},body:JSON.stringify(body)});
  const queueState=async()=> (await readBillReviews(db,org,actor,job.id)).rows[0];
  await db.$executeRawUnsafe(`UPDATE "SystemLocalAiConnection" SET "lastSeenAt"=now()-interval '2 minutes' WHERE id=1`);
  assert.equal((await queueState()).workerOnline,false);
  let response=await post('claim',{capabilities:['BILL_REVIEW']}),current=(await response.json()).job;assert.equal(current.type,'BILL_REVIEW');
  assert.equal((await queueState()).workerOnline,true);
  assert.equal((await (await post('claim',{capabilities:['BILL_REVIEW']})).json()).job,null);
  for(let count=0;count<4;count++){
   const old=current;await db.$executeRawUnsafe('UPDATE "LocalAiBillReview" SET "leaseUntil"=CURRENT_TIMESTAMP-INTERVAL \'1 second\',attempts=3 WHERE id=$1',current.id.slice(7));
   current=(await (await post('claim',{capabilities:['BILL_REVIEW']})).json()).job;assert.equal(current.id,old.id);assert.notEqual(current.leaseToken,old.leaseToken);
   assert.equal((await post('heartbeat',{jobId:old.id,leaseToken:old.leaseToken})).status,409);
  }
  assert.equal((await post('heartbeat',{jobId:current.id,leaseToken:current.leaseToken})).status,200);
  assert.equal((await post('results/'+current.id,{leaseToken:current.leaseToken,errorCode:'LOCAL_AI_INTERRUPTED'})).status,200);
  const resumed=(await (await post('claim',{capabilities:['BILL_REVIEW']})).json()).job;assert.equal(resumed.id,current.id);assert.notEqual(resumed.leaseToken,current.leaseToken);
  await db.$executeRawUnsafe('INSERT INTO "LocalAiRemark"("testKey","sourceText","sourceHash") VALUES($1,$2,md5($2))',randomUUID(),'Freight 100');
  assert.equal((await (await post('claim',{capabilities:['BILL_IMPORT','BILL_REVIEW']})).json()).job,null,'a queued translation cannot overlap a document review');
  assert.equal((await post('results/'+resumed.id,{leaseToken:resumed.leaseToken,result:{findings:[]},model:'test'})).status,200);
  const translation=(await (await post('claim',{capabilities:['BILL_IMPORT','BILL_REVIEW']})).json()).job;assert.equal(translation.sourceText,'Freight 100');assert.equal((await post('results/'+translation.id,{leaseToken:translation.leaseToken,translations:{ko:'Freight 100',en:'Freight 100',vi:'Freight 100'},model:'test'})).status,200);
  assert.equal((await readBillReviews(db,org,actor,job.id)).rows[0].status,'READY');
 }finally{if(server)await new Promise(resolve=>server.close(resolve));await f.close();}
});

test('manual review persists agreed sailing blanks once before snapshotting legacy BLs',async()=>{
 const f=await changeApprovalFixture();
 try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{shipper:'SENDER',consignee:'BUYER',cargo:'Jackets'}});
  await saveJobBill(db,org,actor,job.id,{id:randomUUID(),kind:'HOUSE',number:'HOUSE-A',data:{shipper:'SENDER',consignee:'BUYER',cargo:'Jackets',vessel:'BLUE SEA',voyage:'002S'}});
  const key=randomUUID();
  const read=async()=> (await db.$queryRawUnsafe('SELECT data,version FROM "FreightJob" WHERE id=$1',job.id))[0];
  const before=await read();
  const run=await requestBillReviews(db,org,actor,job.id,key);
  const after=await read();
  assert.equal(after.version,before.version+1);
  assert.equal(after.data.vessel,'BLUE SEA');
  assert.equal(after.data.voyage,'002S');
  assert.equal(run.rows[0].stale,false);
  await requestBillReviews(db,org,actor,job.id,key);
  assert.deepEqual(await read(),after);
 }finally{await f.close();}
});

test('reread corrects a BL number mistaken for a voyage without changing the original',async()=>{
 const {enqueueBillAnalysis,claimBillAnalysis,completeBillAnalysis}=require('../backend/dist/services/localAiBills');
 const f=await changeApprovalFixture();
 try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{incoterms:'CIF',origin:'Incheon',destination:'Haiphong',originPortCode:'KRINC',destinationPortCode:'VNHPH',shipper:'Sender',consignee:'Buyer'}});
  const file={id:randomUUID(),kind:'HOUSE',fileName:'original.pdf',mime:'application/pdf',base64:Buffer.from('%PDF-1.4 partner').toString('base64'),autoRegister:true};
  await enqueueBillAnalysis(db,org,actor,job.id,file);
  const claim=await claimBillAnalysis(db,org);
  const number='WBKO2611054',result={number,issuer:'Partner',data:{vessel:'SKY IRIS',voyage:number,cargo:'Partner cargo'}};
  await completeBillAnalysis(db,file.id,{leaseToken:claim.leaseToken,result});
  await requestBillReviews(db,org,actor,job.id);
  const task=await claimBillReview(db,org);
  await completeBillReview(db,task.id.slice(7),{leaseToken:task.leaseToken,result:{findings:[],readback:{...result,data:{...result.data,voyage:'2618S'}}}});
  const row=(await readBillReviews(db,org,actor,job.id)).rows[0];
  const input={version:row.jobVersion,choices:row.result.findings.map(r=>r.field==='voyage'&&r.source==='REREAD'?'expected':'keep')};
  assert.ok(input.choices.includes('expected'));
  await confirmBillReview(db,org,actor,job.id,row.id,input);
  await confirmBillReview(db,org,actor,job.id,row.id,input);
  const detail=await jobDetail(db,org,actor,job.id);
  assert.equal(detail.data.voyage,'2618S');
  assert.equal(detail.version,input.version+1);
  assert.equal(detail.bills[0].data.voyage,number);
  assert.equal(detail.seaVoyage.voyage,'2618S');
 }finally{await f.close();}
});

test('an imported BL number never overrides real voyage or port conflicts',async()=>{
 const {assertJobSailing}=require('../backend/dist/services/shippingVoyage');
 const old={number:'WBKO2611054',data:{sourceImportId:'old',voyage:'WBKO2611054'}};
 const job={mode:'SEA',data:{}};
 const check=bills=>assertJobSailing({},job,bills,{voyage:'2618S'});
 await check([old]);
 await assert.rejects(check([old,{number:'M',data:{voyage:'2619S'}}]),/FREIGHT_VOYAGE_MISMATCH/);
 await assert.rejects(check([{...old,data:{voyage:old.number}}]),/FREIGHT_VOYAGE_MISMATCH/);
});

test('combined HBL vessel and voyage agree with separate Master fields without rewriting the file',async()=>{
 const {seaVoyage,assertJobSailing,billSailing}=require('../backend/dist/services/shippingVoyage');
 const sailing={vessel:'SKY IRIS',voyage:'2618S'};
 const master={kind:'MASTER',id:'m',number:'M',data:sailing};
 const job={mode:'SEA',data:{voyage:'2618S'}};
 for(const voyage of ['2618S','WBKO2611054','']){
  const house={kind:'HOUSE',masterId:'m',number:'WBKO2611054',data:{sourceImportId:'h',vessel:'SKY IRIS 2618S',voyage}};
  const summary=seaVoyage(job,[master,house]);
  assert.equal(summary.vessel,'SKY IRIS');assert.equal(summary.voyage,'2618S');
  await assertJobSailing({},job,[master,house],sailing);
  assert.equal(house.data.vessel,'SKY IRIS 2618S');assert.equal(house.data.voyage,voyage);
 }
 for(const vessel of ['SKY IRIS 2','SKY IRIS 2619S']){
  const data={sourceImportId:'h',vessel,voyage:'2618S'};
  assert.deepEqual(billSailing({data}),data);
 }
});
