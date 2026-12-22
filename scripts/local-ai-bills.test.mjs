import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {enqueueBillAnalysis,claimBillAnalysis,completeBillAnalysis,readBillAnalyses,retryBillAnalysis,validateBillExtraction,registerBillAnalysis}=require('../backend/dist/services/localAiBills');
const {saveFreight}=require('../backend/dist/services/freightOperations');
const {saveJobBill,jobDetail}=require('../backend/dist/services/freightJobs');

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
