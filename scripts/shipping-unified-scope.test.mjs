import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {shippingWorkValues} from '../frontend/src/utils/shippingWorkData.mjs';
import {shippingPartyBlock} from '../frontend/src/utils/shippingPartyContacts.mjs';
const require=createRequire(import.meta.url);
const {saveFreight}=require('../backend/dist/services/freightOperations');
const {jobDetail}=require('../backend/dist/services/freightJobs');
const {saveJobOperationDetails}=require('../backend/dist/services/freightJobWorkflow');

test('registered party contacts follow real FK changes while private and issued text stays verbatim',async()=>{
 const f=await changeApprovalFixture();try{
  const s=await seedChangeApproval(f.db),db=f.db,org=s.company.id,actor=s.people.admin.id;
  await db.organization.update({where:{id:s.vendor.id},data:{representative:'Jeong Dongwon',phone:'0123456789'}});
  const job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{origin:'Factory',destination:'Buyer',shipperId:s.vendor.id,shipperParty:{address:'Document Address',contactName:'FORGED UPPERCASE'},consigneeParty:{name:'Private Person',address:'Private Address',contactName:'Stored iOS Person'}}});
  assert.equal(job.data.shipperParty.contactName,'Jeong Dongwon');
  const before=structuredClone(job),ref=await db.$queryRawUnsafe('SELECT * FROM "FreightJobPartyReference" WHERE "jobId"=$1',job.id);
  assert.equal(ref.find(row=>row.role==='shipper').entityId,s.vendor.id);
  await db.organization.update({where:{id:s.vendor.id},data:{representative:'Nguyen Thi Mai'}});
  const current=await jobDetail(db,org,actor,job.id);
  assert.match(shippingPartyBlock(current,'shipper'),/Nguyen Thi Mai/);
  assert.match(shippingWorkValues(current).shipper,/Nguyen Thi Mai/);
  assert.match(shippingPartyBlock(current,'consignee'),/Stored iOS Person/);
  assert.deepEqual(current.data,job.data);assert.deepEqual(current.requestSnapshot,job.requestSnapshot);
  const migration=readFileSync('backend/prisma/migrations/20261203010000_shipping_party_references/migration.sql','utf8');
  await f.pg.exec(migration);await f.pg.exec(migration);
  const persisted=(await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1',job.id))[0];
  assert.deepEqual(persisted.data,before.data);assert.deepEqual(persisted.requestSnapshot,before.requestSnapshot);assert.equal(persisted.version,before.version);
  await assert.rejects(db.$executeRawUnsafe('UPDATE "FreightJobPartyReference" SET "entityId"=2147483647 WHERE "jobId"=$1',job.id));
  assert.equal((await jobDetail(db,org,actor,job.id)).partyContacts.shipper.contactName,'Nguyen Thi Mai');
 }finally{await f.close();}
});

test('one saved work scope updates current SR atomically and preserves retries and original audit',async()=>{
 const f=await changeApprovalFixture();try{
  const s=await seedChangeApproval(f.db),db=f.db,org=s.company.id,actor=s.people.admin.id;
  const original=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{origin:'Factory',destination:'Buyer',shipper:'Seller',consignee:'Buyer'}});
  const scope={start:'ORIGIN_DOOR',end:'DESTINATION_DOOR',stops:[{id:'scope-stop',after:'ORIGIN_DOOR',kind:'CFS',place:'Added depot'}]};
  const input={version:original.version,requestId:randomUUID(),fields:{workScope:scope,vessel:'Saved Vessel',voyage:'V1'}};
  const saved=await saveJobOperationDetails(db,org,actor,original.id,input);
  assert.deepEqual(saved.data.workScope,scope);assert.deepEqual(saved.requestSnapshot.data.workScope,scope);
  assert.deepEqual(saved.data.workDetails.routeStops,scope.stops);assert.equal(saved.requestSnapshot.data.vessel,'Saved Vessel');
  assert.equal((await saveJobOperationDetails(db,org,actor,original.id,input)).version,saved.version);
  await assert.rejects(saveJobOperationDetails(db,org,actor,original.id,{version:saved.version,requestId:randomUUID(),fields:{workScope:{start:'DESTINATION_DOOR',end:'ORIGIN_DOOR'}}}));
  const audit=(await db.$queryRawUnsafe('SELECT "before","after" FROM "FreightAudit" WHERE entity=\'operation-details\' AND "sourceId"=$1',original.id))[0];
  assert.deepEqual(audit.before.data,original.data);assert.deepEqual(audit.after.data.workScope,scope);
 }finally{await f.close();}
});
