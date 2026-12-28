import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {enqueueBillAnalysis,claimBillAnalysis,completeBillAnalysis,readBillAnalyses,retryBillAnalysis,validateBillExtraction,registerBillAnalysis}=require('../backend/dist/services/localAiBills');
const {saveFreight}=require('../backend/dist/services/freightOperations');
const {saveJobBill,jobDetail}=require('../backend/dist/services/freightJobs');
const {saveShippingTradeDocument}=require('../backend/dist/services/shippingTradeDocuments');
const {removeShippingDocument}=require('../backend/dist/services/shippingDocumentRemoval');
const {fillDocumentOperations}=require('../backend/dist/services/shippingDocumentOperations');

test('shipping forms preserve each original and keep conversion separate from authored documents and BL registration',async()=>{
 const f=await changeApprovalFixture();
 try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{origin:'HANOI',destination:'BUSAN',shipper:'SENDER',consignee:'BUYER',cargo:'JACKETS'}});
  const fields={number:'TEST-01',date:'2026-12-23',lines:[{description:'JACKETS',quantity:'3',unit:'PCS'}]};
  const file={name:'test.pdf',mimeType:'application/pdf',base64:Buffer.from('%PDF-1.4 original').toString('base64')};
  for(const kind of ['DO','AN','POD','MANIFEST','COMMERCIAL_INVOICE','PACKING_LIST']){
   const input={clientKey:randomUUID(),version:job.version,kind,sourceMode:'FILE',file};
   const saved=await saveShippingTradeDocument(db,org,actor,job.id,input);
   const claim=await claimBillAnalysis(db,org);
   assert.equal(claim.documentKind,kind);assert.equal(claim.base64,file.base64);
   await completeBillAnalysis(db,saved.id,{leaseToken:claim.leaseToken,result:{document:fields,data:{}}});
   const analysis=(await readBillAnalyses(db,org,actor,job.id)).rows.find(row=>row.id===saved.id);
   assert.deepEqual(analysis.result.document,fields);assert.equal(analysis.registeredBillId,null);
   assert.equal((await saveShippingTradeDocument(db,org,actor,job.id,input)).snapshot.tradeDocument.file.base64,file.base64);
   if(['DO','POD','MANIFEST'].includes(kind)){
    const form={clientKey:randomUUID(),version:job.version,kind,sourceMode:'FORM',fields};
    const copy=await saveShippingTradeDocument(db,org,actor,job.id,form);
    assert.deepEqual(copy.snapshot.tradeDocument.fields,fields);
    await assert.rejects(saveShippingTradeDocument(db,org,actor,job.id,{...form,fields:{...fields,approved:true}}),/INVALID/);
   }
  }
  assert.equal((await jobDetail(db,org,actor,job.id)).bills.length,0);
 }finally{await f.close();}
});

test('document queue fills operational blanks with provenance, preserves conflicts and never rewrites requests or delivery status',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{origin:'HANOI',destination:'BUSAN',vessel:'USER VESSEL',shipper:'SENDER',consignee:'BUYER'}});
  const before=(await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1',job.id))[0];
  const input={id:randomUUID(),kind:'HOUSE',fileName:'schedule.txt',mime:'text/plain',base64:Buffer.from('Explicit schedules').toString('base64')};
  await enqueueBillAnalysis(db,org,actor,job.id,input);let claim=await claimBillAnalysis(db,org);
  const result={number:'HBL-SCHEDULE',issuer:'Forwarder',data:{vessel:'DOCUMENT VESSEL',voyage:'2618S',etd:'2026-12-24',eta:'2026-12-29',deliveryDate:'2026-12-30',issueDate:'2026-12-20'}};
  await completeBillAnalysis(db,input.id,{leaseToken:claim.leaseToken,result});
  let current=(await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1',job.id))[0];
  assert.equal(current.data.vessel,'USER VESSEL');assert.equal(current.data.voyage,'2618S');assert.equal(current.data.etd,'2026-12-24');assert.equal(current.data.eta,'2026-12-29');assert.equal(current.data.workDetails.routeDateDESTINATION_DOOR,'2026-12-30');
  assert.deepEqual(current.requestSnapshot,before.requestSnapshot);assert.equal(current.status,before.status);assert.equal(current.data.deliveryDate,before.data.deliveryDate);assert.equal(current.data.issueDate,before.data.issueDate);
  assert.equal(current.data.documentAutoFill.sourceId,input.id);assert.equal(current.version,before.version+1);
  await assert.rejects(completeBillAnalysis(db,input.id,{leaseToken:claim.leaseToken,result}),/LEASE_EXPIRED/);
  const pdf={name:'packing.pdf',mimeType:'application/pdf',base64:Buffer.from('%PDF-1.4 test').toString('base64')};
  const doc=await saveShippingTradeDocument(db,org,actor,job.id,{clientKey:randomUUID(),version:current.version,kind:'PACKING_LIST',sourceMode:'FILE',file:pdf});
  claim=await claimBillAnalysis(db,org);assert.equal(claim.kind,'REFERENCE');assert.equal(claim.id,'bill:'+doc.id);
  await completeBillAnalysis(db,doc.id,{leaseToken:claim.leaseToken,result:{number:'',issuer:'',data:{vessel:'ANOTHER VESSEL',eta:'2027-01-01'}}});
  current=(await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1',job.id))[0];assert.equal(current.data.eta,'2026-12-29');assert.equal(current.data.vessel,'USER VESSEL');
  assert.equal((await jobDetail(db,org,actor,job.id)).bills.length,0);
  const removed=await saveShippingTradeDocument(db,org,actor,job.id,{clientKey:randomUUID(),version:current.version,kind:'PACKING_LIST',sourceMode:'FILE',file:pdf});
  claim=await claimBillAnalysis(db,org);assert.equal(claim.id,'bill:'+removed.id);
  await removeShippingDocument(db,org,actor,job.id,'DOCUMENT',removed.id);
  await assert.rejects(completeBillAnalysis(db,removed.id,{leaseToken:claim.leaseToken,result}),/LEASE_EXPIRED/);
  assert.equal(await claimBillAnalysis(db,org),null);
  await db.$executeRawUnsafe('UPDATE "FreightJob" SET data=jsonb_set(data,\'{voyage}\',\'""\'::jsonb),version=version+1 WHERE id=$1',job.id);
  await db.$transaction(async tx=>fillDocumentOperations(tx,{id:input.id,orgId:org,jobId:job.id,createdByEmployeeId:actor,result}));
  assert.equal((await db.$queryRawUnsafe('SELECT data FROM "FreightJob" WHERE id=$1',job.id))[0].data.voyage,'');
  assert.throws(()=>validateBillExtraction({number:'',issuer:'',data:{etd:'2026-02-30'}}));
 }finally{await f.close();}
});

test('BL queue preserves bytes, scopes tenants, retries leases and imports an external House without changing transport',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{origin:'HANOI',destination:'BUSAN',shipper:'SENDER',consignee:'BUYER'}});
  const source=structuredClone((await jobDetail(db,org,actor,job.id)).data);
  const input={id:randomUUID(),kind:'HOUSE',fileName:'received.txt',mime:'text/plain',base64:Buffer.from('BL HBL-EXTERNAL Cargo Fabric').toString('base64')};
  const queued=await enqueueBillAnalysis(db,org,actor,job.id,input);
  assert.deepEqual(await enqueueBillAnalysis(db,org,actor,job.id,input),queued);
  await assert.rejects(enqueueBillAnalysis(db,org,actor,job.id,{...input,base64:Buffer.from('changed').toString('base64')}),/FREIGHT_CHANGED/);
  await assert.rejects(readBillAnalyses(db,s.other.id,actor,job.id),/ACTIVE_EMPLOYEE_REQUIRED/);
  assert.equal(await claimBillAnalysis(db,s.other.id),null);
  let claimed=await claimBillAnalysis(db,org);assert.equal(claimed.base64,input.base64);assert.equal(claimed.id,'bill:'+input.id);
  assert.equal(await claimBillAnalysis(db,org),null);
  const result={number:'HBL-EXTERNAL',issuer:'External issuer',data:{cargo:'Fabric',quantity:'13',weightKg:'168.5',cbm:'0.65'}};
  await assert.rejects(completeBillAnalysis(db,input.id,{leaseToken:'stale',model:'test',result}),/LEASE_EXPIRED/);
  await completeBillAnalysis(db,input.id,{leaseToken:claimed.leaseToken,model:'test',errorCode:'FAILED'});
  await retryBillAnalysis(db,org,actor,job.id,input.id);claimed=await claimBillAnalysis(db,org);
  await completeBillAnalysis(db,input.id,{leaseToken:claimed.leaseToken,model:'test',result});
  assert.equal((await readBillAnalyses(db,org,actor,job.id)).rows[0].status,'READY');
  assert.deepEqual((await jobDetail(db,org,actor,job.id)).data,source);
  const bill=await saveJobBill(db,org,actor,job.id,{id:randomUUID(),kind:'HOUSE',...result,data:{...result.data,sourceImportId:input.id}});
  assert.equal(bill.number,'HBL-EXTERNAL');assert.equal(bill.houseNumberManaged,false);assert.equal(bill.masterId,null);
  const updated=await saveJobBill(db,org,actor,job.id,{...bill,data:{...bill.data,cargo:'Reviewed cargo'}},bill.id);
  assert.deepEqual((await jobDetail(db,org,actor,job.id)).data,source);
  await assert.rejects(saveJobBill(db,org,actor,job.id,{...updated,data:{cargo:'Drop provenance'}},bill.id),/FREIGHT_INVALID_INPUT/);
  await assert.rejects(db.$executeRawUnsafe('UPDATE "LocalAiBillImport" SET base64=$1 WHERE id=$2','changed',input.id),/BL_IMPORT_HISTORY_REQUIRED/);
 }finally{await f.close();}
});
test('extraction cannot introduce financial or administrative fields',()=>{
 assert.throws(()=>validateBillExtraction({number:'x',issuer:'x',data:{surrenderStatus:'CONFIRMED'}}));
 assert.throws(()=>validateBillExtraction({number:'x',issuer:'x',data:{weightKg:'bad'}}));
 assert.throws(()=>validateBillExtraction({number:'x',issuer:'x',data:{sourceImportId:'forged'}}));
 assert.deepEqual(validateBillExtraction({number:'x',issuer:'x',data:{cargo:'Fabric'}}),{number:'x',issuer:'x',data:{cargo:'Fabric'}});
});

test('explicit AI registration creates a single scoped Master/House and preserves files and transport',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{origin:'Origin',destination:'Destination',shipper:'Sender',consignee:'Buyer'}});
  const before=(await jobDetail(db,org,actor,job.id)).data;
  const file=kind=>({id:randomUUID(),kind,fileName:kind+'.txt',mime:'text/plain',base64:Buffer.from('ORIGINAL BL').toString('base64'),autoRegister:true});
  const master=file('MASTER');await enqueueBillAnalysis(db,org,actor,job.id,master);
  await enqueueBillAnalysis(db,org,actor,job.id,master);
  await assert.rejects(enqueueBillAnalysis(db,org,actor,job.id,{...master,autoRegister:false}),/FREIGHT_CHANGED/);
  let claim=await claimBillAnalysis(db,org);
  await completeBillAnalysis(db,master.id,{leaseToken:claim.leaseToken,result:{number:'MBL-AI-1',issuer:'Carrier',data:{cargo:'Original cargo'}}});
  let rows=(await readBillAnalyses(db,org,actor,job.id)).rows;assert.equal(rows[0].registeredBillId,master.id);assert.equal(rows[0].registrationError,null);
  assert.equal((await registerBillAnalysis(db,org,actor,job.id,master.id)).id,master.id);
  const house={...file('HOUSE'),masterId:master.id};await enqueueBillAnalysis(db,org,actor,job.id,house);
  claim=await claimBillAnalysis(db,org);await completeBillAnalysis(db,house.id,{leaseToken:claim.leaseToken,result:{number:'HBL-AI-1',issuer:'Forwarder',data:{cargo:'House cargo'}}});
  const detail=await jobDetail(db,org,actor,job.id);assert.equal(detail.bills.length,2);assert.equal(detail.bills.find(row=>row.id===house.id).masterId,master.id);
  assert.deepEqual(detail.data,before);
  const original=(await db.$queryRawUnsafe('SELECT base64 FROM "LocalAiBillImport" WHERE id=$1',master.id))[0];assert.equal(original.base64,master.base64);
  await assert.rejects(registerBillAnalysis(db,s.other.id,actor,job.id,master.id),/ACTIVE_EMPLOYEE_REQUIRED/);
  await assert.rejects(db.$executeRawUnsafe('UPDATE "LocalAiBillImport" SET registration=$2::jsonb WHERE id=$1',master.id,JSON.stringify({autoRegister:false})),/BL_IMPORT_HISTORY_REQUIRED/);
  const incomplete=file('MASTER');await enqueueBillAnalysis(db,org,actor,job.id,incomplete);claim=await claimBillAnalysis(db,org);
  await completeBillAnalysis(db,incomplete.id,{leaseToken:claim.leaseToken,result:{number:'',issuer:'Carrier',data:{cargo:'Still available for review'}}});
  const failed=(await readBillAnalyses(db,org,actor,job.id)).rows.find(row=>row.id===incomplete.id);assert.equal(failed.status,'READY');assert.equal(failed.registrationError,'BL_REGISTRATION_FAILED');assert.equal(failed.result.data.cargo,'Still available for review');assert.equal((await jobDetail(db,org,actor,job.id)).bills.length,2);
  const corrected=await saveJobBill(db,org,actor,job.id,{id:randomUUID(),kind:'MASTER',number:'CORRECTED-MBL',issuer:'Carrier',data:{...failed.result.data,sourceImportId:incomplete.id}});
  assert.equal((await registerBillAnalysis(db,org,actor,job.id,incomplete.id)).id,corrected.id);
  await assert.rejects(saveJobBill(db,org,actor,job.id,{id:randomUUID(),kind:'MASTER',number:'DUPLICATE',data:{sourceImportId:incomplete.id}}),/FREIGHT_CHANGED/);
  assert.equal((await readBillAnalyses(db,org,actor,job.id)).rows.find(row=>row.id===incomplete.id).registrationError,null);
  assert.deepEqual((await jobDetail(db,org,actor,job.id)).data,before);

 }finally{await f.close();}
});

test('sea import requires the partner HBL file and never assigns or prints a company HBL',async()=>{
 const f=await changeApprovalFixture();
 try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{origin:'Incheon',destination:'Haiphong',originPortCode:'KRINC',destinationPortCode:'VNHPH',shipper:'Sender',consignee:'Buyer'}});
  await db.$executeRawUnsafe(`UPDATE "FreightJob" SET version=version+1,data=data||$2::jsonb WHERE id=$1`,job.id,JSON.stringify({workDetails:{originPortCode:'KRINC',destinationPortCode:'VNHPH'}}));
  for(const number of ['','MANUAL'])await assert.rejects(saveJobBill(db,org,actor,job.id,{id:randomUUID(),kind:'HOUSE',number}),/FREIGHT_DOCUMENT_REQUIRED/);
  const file={id:randomUUID(),kind:'HOUSE',fileName:'original.pdf',mime:'application/pdf',base64:Buffer.from('%PDF-1.4 partner').toString('base64'),autoRegister:true};
  await enqueueBillAnalysis(db,org,actor,job.id,file);
  const duplicate=await enqueueBillAnalysis(db,org,actor,job.id,{...file,id:randomUUID(),fileName:'copy.pdf'});
  assert.equal(duplicate.id,file.id);
  const claim=await claimBillAnalysis(db,org);
  assert.equal(claim.base64,file.base64);
  await completeBillAnalysis(db,file.id,{leaseToken:claim.leaseToken,result:{number:'WBKO2612015',issuer:'Partner',data:{cargo:'Partner cargo'}}});
  const detail=await jobDetail(db,org,actor,job.id);
  assert.equal(detail.bills.length,1);
  const [bill]=detail.bills;
  assert.equal(bill.number,'WBKO2612015');assert.equal(bill.issuer,'Partner');assert.equal(bill.data.sourceImportId,file.id);assert.ok(!bill.data.logoDataUrl);assert.ok(!bill.houseNumberManaged);
  const missing={...file,id:randomUUID(),base64:Buffer.from('%PDF-1.4 unreadable number').toString('base64')};
  await enqueueBillAnalysis(db,org,actor,job.id,missing);
  const next=await claimBillAnalysis(db,org);
  await completeBillAnalysis(db,missing.id,{leaseToken:next.leaseToken,result:{number:'',issuer:'Partner',data:{cargo:'Other cargo'}}});
  assert.equal((await jobDetail(db,org,actor,job.id)).bills.length,1);
  assert.ok((await readBillAnalyses(db,org,actor,job.id)).rows.find(row=>row.id===missing.id).registrationError);
  const {createJobDocument}=require('../backend/dist/services/freightJobWorkflow');
  await assert.rejects(createJobDocument(db,org,actor,job.id,{clientKey:randomUUID(),version:detail.version,kind:'HOUSE_DRAFT',billId:bill.id}),/FREIGHT_DOCUMENT_REQUIRED/);
 }finally{await f.close();}
});

test('one sea sailing accepts multiple masters and rejects conflicting imports and shared links',async()=>{
 const f=await changeApprovalFixture();
 try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const make=()=>saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{origin:'BUSAN',destination:'HAIPHONG',shipper:'Sender',consignee:'Buyer'}});
  const job=await make(),other=await make();
  const sailing={vessel:'BLUE SEA',voyage:'001S',origin:'Busan (KRPUS)',destination:'Haiphong (VNHPH)'};
  const master=(number,data)=>({id:randomUUID(),kind:'MASTER',number,data:{...data,quantity:'12',unit:'PLT',weightKg:'11.05',cbm:'2.5'}});
  const first=await saveJobBill(db,org,actor,job.id,master('M1',sailing));
  await saveJobBill(db,org,actor,job.id,master('M2',{vessel:' blue  sea ',voyage:'001s',origin:'BUSAN, KOREA',destination:'Hai Phong, Viet Nam'}));
  const alien=await saveJobBill(db,org,actor,other.id,master('M3',{...sailing,voyage:'002S'}));
  const detail=()=>jobDetail(db,org,actor,job.id);
  const initial=await detail();
  assert.equal(initial.seaVoyage.weightKg,'22.1');
  assert.equal(initial.seaVoyage.voyage,'001S');
  assert.deepEqual(initial.seaVoyage.packages,[{unit:'PLT',quantity:'24'}]);
  const {shippingWorkValues}=await import('../frontend/src/utils/shippingWorkData.mjs');
  assert.equal(shippingWorkValues(initial).vessel,'BLUE SEA');
  for(const side of ['origin','destination']){
   const data={...sailing,[side]:side==='origin'?'Incheon (KRINC)':'Da Nang (VNDAD)'};
   await assert.rejects(saveJobBill(db,org,actor,job.id,master('WRONG-'+side,data)),/FREIGHT_VOYAGE_MISMATCH/);
   await assert.rejects(saveJobBill(db,org,actor,job.id,{...first,data},first.id),/FREIGHT_VOYAGE_MISMATCH/);
   await assert.rejects(saveJobBill(db,org,actor,job.id,{...master('HOUSE-'+side,data),kind:'HOUSE',masterId:first.id}),/FREIGHT_VOYAGE_MISMATCH/);
  }
  const {saveJobOperationDetails}=require('../backend/dist/services/freightJobWorkflow');
  await assert.rejects(saveJobOperationDetails(db,org,actor,job.id,{version:initial.version,requestId:randomUUID(),fields:{vessel:'OTHER',incoterms:'CIF'}}),/FREIGHT_VOYAGE_MISMATCH/);
  const {changeJobMasterLink}=require('../backend/dist/services/freightMasterLinks');
  await assert.rejects(changeJobMasterLink(db,org,actor,job.id,alien.id,{version:initial.version,requestId:randomUUID()}),/FREIGHT_VOYAGE_MISMATCH/);
  await assert.rejects(saveJobBill(db,org,actor,job.id,master('M4',{...sailing,vessel:'OTHER'})),/FREIGHT_VOYAGE_MISMATCH/);
  await assert.rejects(saveJobBill(db,org,actor,job.id,{...first,data:{...first.data,voyage:'003S'}},first.id),/FREIGHT_VOYAGE_MISMATCH/);
  const third=await make();
  const wrongPort=await saveJobBill(db,org,actor,third.id,master('M6',{...sailing,origin:'INCHEON (KRINC)'}));
  await assert.rejects(changeJobMasterLink(db,org,actor,job.id,wrongPort.id,{version:initial.version,requestId:randomUUID()}),/FREIGHT_VOYAGE_MISMATCH/);
  const input={id:randomUUID(),autoRegister:true,kind:'MASTER',fileName:'m5.txt',mime:'text/plain',base64:Buffer.from('Other sailing').toString('base64')};
  await enqueueBillAnalysis(db,org,actor,job.id,input);
  const claim=await claimBillAnalysis(db,org);
  await completeBillAnalysis(db,input.id,{leaseToken:claim.leaseToken,result:{number:'M5',issuer:'Carrier',data:{...sailing,voyage:'002S',eta:'2027-01-01'}}});
  const [failed]=(await readBillAnalyses(db,org,actor,job.id)).rows;
  assert.equal(failed.registrationError,'FREIGHT_VOYAGE_MISMATCH');
  assert.equal(failed.result.data.voyage,'002S');
  const second={...input,id:randomUUID(),base64:Buffer.from('Other port').toString('base64')};
  await enqueueBillAnalysis(db,org,actor,job.id,second);
  const retry=await claimBillAnalysis(db,org);
  await completeBillAnalysis(db,second.id,{leaseToken:retry.leaseToken,result:{number:'M7',issuer:'Carrier',data:{...sailing,destination:'DA NANG (VNDAD)',eta:'2027-02-01'}}});
  const blocked=(await readBillAnalyses(db,org,actor,job.id)).rows.find(row=>row.id===second.id);
  assert.equal(blocked.registrationError,'FREIGHT_VOYAGE_MISMATCH');
  assert.equal(blocked.registeredBillId,null);
  assert.deepEqual((await detail()).data,initial.data);
  assert.equal((await detail()).bills.length,2);
 }finally{await f.close();}
});

test('voyage totals count houses or their master once, separate units and omit unallocated shared cargo',()=>{
 const {seaVoyage}=require('../backend/dist/services/shippingVoyage');
 const job={mode:'SEA',data:{}};
 const bill=(id,quantity,unit,masterId)=>({id,number:id,kind:masterId?'HOUSE':'MASTER',masterId,data:{quantity,unit,weightKg:'0.1',cbm:'0.005001'}});
 const rows=[bill('A','99','PLT'),bill('B','3','CTN'),bill('H1','5','PALLET','A'),bill('H2','1','plt','A')];
 const total=seaVoyage(job,rows);
 assert.deepEqual(total.packages,[{unit:'PLT',quantity:'6'},{unit:'CTN',quantity:'3'}]);
 assert.equal(total.weightKg,'0.3');assert.equal(total.cbm,'0.015003');
 rows[1].linkedJobCount=2;
 assert.equal(seaVoyage(job,rows).weightKg,'0.2');
 assert.equal(seaVoyage(job,rows).incomplete,true);
 rows[0].data.voyage='01';rows[1].data.voyage='02';
 rows[0].data.vessel='BLUE SEA';
 assert.deepEqual(seaVoyage(job,rows),{vessel:'BLUE SEA',conflict:true,conflicts:['voyage']});
 assert.equal(seaVoyage({...job,mode:'AIR'},rows),null);
});

test('selected sea ports take precedence over doors, terminal names and port spelling',async()=>{
 const {assertSailing,seaVoyage}=require('../backend/dist/services/shippingVoyage');
 const db={$queryRawUnsafe:async()=>[{code:'KRKAN',name:'Gwangyang'},{code:'VNHPH',name:'Hai Phong'}]};
 const job={mode:'SEA',data:{origin:'Factory',destination:'Warehouse',originPortCode:'KRKAN',destinationPortCode:'VNHPH',routeLocations:{ORIGIN_TERMINAL:'Gwangyang (KRKAN) - West',DESTINATION_TERMINAL:'Hai Phong (VNHPH) - East'}}};
 await assertSailing(db,job,[],{origin:'Kwangyang, Korea',destination:'HAIPHONG, VIETNAM'});
 await assertSailing(db,job,[],{origin:'Gwangyang (KRKAN) - Another terminal',destination:'Hai Phong'});
 await assertSailing(db,job,[],{origin:'KRKAN',destination:'VNHPH'});
 const coded=[{id:'coded',kind:'MASTER',data:{origin:'KRKAN',destination:'VNHPH'}}];
 const named={origin:'Gwangyang, Korea',destination:'Hai Phong, Viet Nam'};
 await assertSailing(db,job,coded,named);
 assert.ok(!seaVoyage(job,[...coded,{id:'named',kind:'MASTER',data:named}]).conflict);
 for(const candidate of [{origin:'Kwangyang (KRKWA)'},{origin:'BUSAN, KOREA'},{destination:'DANANG'},{destination:'HAIPHONG, CHINA'}]){
  await assert.rejects(assertSailing(db,job,[],candidate),/FREIGHT_VOYAGE_MISMATCH/);
 }
 assert.deepEqual(seaVoyage(job,[{id:'old',kind:'MASTER',data:{destination:'Da Nang (VNDAD)',vessel:'BLUE SEA',voyage:'002S'}}]),{conflict:true,conflicts:['destination'],vessel:'BLUE SEA',voyage:'002S'});
 await assertSailing(db,{...job,mode:'AIR'},[],{origin:'Incheon'});
});
