import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {enqueueBillAnalysis,claimBillAnalysis,completeBillAnalysis,readBillAnalyses,retryBillAnalysis,validateBillExtraction}=require('../backend/dist/services/localAiBills');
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
