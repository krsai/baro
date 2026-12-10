import {classifyLogistics} from './helpers/logistics-classification.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {shippingWorkValues} from '../frontend/src/utils/shippingWorkData.mjs';
import {shippingPartyBlock} from '../frontend/src/utils/shippingPartyContacts.mjs';
const require=createRequire(import.meta.url);
const {saveFreight,freightOptions}=require('../backend/dist/services/freightOperations');
const {jobDetail}=require('../backend/dist/services/freightJobs');
const {saveJobOperationDetails}=require('../backend/dist/services/freightJobWorkflow');

test('explicit own-company stage selection persists separately from external partner FKs',async()=>{
 const f=await changeApprovalFixture();try{
  const s=await seedChangeApproval(f.db),db=f.db,org=s.company.id,actor=s.people.admin.id;
  const original=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{incoterms:'CIF',origin:'Factory',destination:'Buyer',shipper:'Seller',consignee:'Buyer'}});
  await classifyLogistics(db,org,org);
  let row=await saveJobOperationDetails(db,org,actor,original.id,{version:original.version,requestId:randomUUID(),fields:{stagePartners:{pickup:org}}});
  assert.equal((await jobDetail(db,org,actor,row.id)).stagePartners.pickup,org);
  assert.equal((await db.freightTransportTask.findFirst({where:{orgId:org,jobId:row.id}})).partnerId,null);
  row=await saveFreight(db,org,actor,'jobs',{...row,clientKey:randomUUID(),data:{...row.data,cargo:'Only Cargo Changed',ownStagePartners:{delivery:true}}},row.id);
  assert.deepEqual(row.data.ownStagePartners,{pickup:true});
  assert.equal((await jobDetail(db,org,actor,row.id)).stagePartners.pickup,org);
  assert.deepEqual(row.data.ownStagePartners,{pickup:true});
  assert.equal(row.requestSnapshot.data.ownStagePartners,undefined);
  await assert.rejects(saveJobOperationDetails(db,org,actor,row.id,{version:row.version,requestId:randomUUID(),fields:{stagePartners:{pickup:s.vendor.id}}}),/FREIGHT_PARTY_SCOPE/);
  assert.equal((await freightOptions(db,org,actor)).find(item=>item.id===s.vendor.id).isLogisticsPartner,false);
  await classifyLogistics(db,org,s.vendor.id);
  assert.equal((await freightOptions(db,org,actor)).find(item=>item.id===s.vendor.id).isLogisticsPartner,true);
  row=await saveJobOperationDetails(db,org,actor,row.id,{version:row.version,requestId:randomUUID(),fields:{stagePartners:{pickup:s.vendor.id}}});
  assert.equal((await jobDetail(db,org,actor,row.id)).stagePartners.pickup,s.vendor.id);assert.deepEqual(row.data.ownStagePartners,{});
  row=await saveJobOperationDetails(db,org,actor,row.id,{version:row.version,requestId:randomUUID(),fields:{stagePartners:{pickup:org}}});
  assert.equal((await jobDetail(db,org,actor,row.id)).stagePartners.pickup,org);
  assert.equal((await db.freightTransportTask.findFirst({where:{orgId:org,jobId:row.id}})).partnerId,null);
 }finally{await f.close();}
});

test('ocean work boundaries round-trip through SR and work saves without changing billing terms',async()=>{
 const f=await changeApprovalFixture();try{
  const s=await seedChangeApproval(f.db),db=f.db,org=s.company.id,actor=s.people.admin.id;
  const scope={start:'ORIGIN_TERMINAL',end:'DESTINATION_TERMINAL',startPoint:'MAIN_CARRIAGE',endPoint:'MAIN_CARRIAGE'};
  const original=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{origin:'Origin Port',destination:'Destination Port',shipper:'Seller',consignee:'Buyer',incoterms:'CIF',workScope:scope}});
  assert.deepEqual(original.data.workScope,scope);assert.equal(original.data.incoterms,'CIF');
  const nextScope={start:'ORIGIN_TERMINAL',end:'DESTINATION_TERMINAL',endPoint:'MAIN_CARRIAGE'};
  const input={version:original.version,requestId:randomUUID(),fields:{workScope:nextScope}};
  const saved=await saveJobOperationDetails(db,org,actor,original.id,input);
  assert.deepEqual(saved.data.workScope,nextScope);assert.deepEqual(saved.requestSnapshot.data.workScope,nextScope);
  assert.equal(saved.data.incoterms,'CIF');assert.equal(saved.data.billTo,original.data.billTo);
  assert.equal((await saveJobOperationDetails(db,org,actor,original.id,input)).version,saved.version);
  await assert.rejects(saveJobOperationDetails(db,org,actor,original.id,{version:saved.version,requestId:randomUUID(),fields:{workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR',endPoint:'MAIN_CARRIAGE'}}}),/TRANSPORT_INVALID/);
  const {requestedRoute}=require('../backend/dist/services/requestedRoute');
  assert.throws(()=>requestedRoute(scope,'AIR',true),/TRANSPORT_INVALID/);
  assert.throws(()=>requestedRoute({...scope,endPoint:'BUYER'},'SEA',true),/TRANSPORT_INVALID/);
 }finally{await f.close();}
});

test('shipment contact snapshots retain exact spelling after master edits and live-FK retirement',async()=>{
 const f=await changeApprovalFixture();try{
  const s=await seedChangeApproval(f.db),db=f.db,org=s.company.id,actor=s.people.admin.id;
  const contact='Jeong Dongwon';
  const job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{incoterms:'CIF',origin:'Factory',destination:'Buyer',shipperId:s.vendor.id,shipperParty:{address:'Document Address',contactName:contact,phone:'0123456789'},consigneeParty:{name:'Private Person',address:'Private Address',contactName:'Stored iOS Person'}}});
  assert.equal(job.data.shipperParty.contactName,contact);
  const before=structuredClone(job);
  await db.organization.update({where:{id:s.vendor.id},data:{name:'New Master Name',representative:'Nguyen Thi Mai'}});
  const current=await jobDetail(db,org,actor,job.id);
  assert.match(shippingPartyBlock(current,'shipper'),/Jeong Dongwon/);
  assert.match(shippingWorkValues(current).shipper,/Jeong Dongwon/);
  assert.equal(Object.hasOwn(current,'partyContacts'),false);
  assert.deepEqual(current.data,before.data);assert.deepEqual(current.requestSnapshot,before.requestSnapshot);
  const edited=await saveFreight(db,org,actor,'jobs',{...current,clientKey:randomUUID(),data:{...current.data,cargo:'Only Cargo Changed'}},current.id);
  assert.deepEqual(edited.data.shipperParty,before.data.shipperParty);
  assert.equal(edited.data.shipperParty.name,before.data.shipperParty.name);
  assert.equal(edited.data.shipperParty.contactName,contact);assert.equal(edited.data.shipper,before.data.shipper);
  assert.deepEqual(edited.data.customer,before.data.customer);
  const migration=readFileSync('backend/prisma/migrations/20261203020000_shipping_contact_snapshots/migration.sql','utf8');
  // Simulate a deployment that already installed the retired linkage.
  await f.pg.exec(readFileSync('backend/prisma/migrations/20261203010000_shipping_party_references/migration.sql','utf8'));
  await f.pg.exec('ALTER TABLE "FreightJobPartyReference" ADD CONSTRAINT "FreightJobPartyReference_entity_fkey" FOREIGN KEY("entityId") REFERENCES "Organization"(id) ON DELETE RESTRICT');
  const links=await db.$queryRawUnsafe('SELECT * FROM "FreightJobPartyReference" WHERE "jobId"=$1',job.id);
  const usage=await db.$queryRawUnsafe('SELECT * FROM "RecordUsage" WHERE "sourceTable"=\'FreightJobPartyReference\' ORDER BY "tableName","recordKey"::text');
  assert.equal(links[0].entityId,s.vendor.id);
  await f.pg.exec(migration);await f.pg.exec(migration);
  assert.equal((await db.$queryRawUnsafe('SELECT baro_shipping_contact_snapshots_ready() AS ready'))[0].ready,true);
  const persisted=(await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1',job.id))[0];
  assert.deepEqual(persisted.data,edited.data);assert.deepEqual(persisted.requestSnapshot,edited.requestSnapshot);assert.equal(persisted.version,edited.version);
  assert.deepEqual(await db.$queryRawUnsafe('SELECT * FROM "FreightJobPartyReference" WHERE "jobId"=$1',job.id),links);
  assert.deepEqual(await db.$queryRawUnsafe('SELECT * FROM "RecordUsage" WHERE "sourceTable"=\'FreightJobPartyReference\' ORDER BY "tableName","recordKey"::text'),usage);
  const upper=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{incoterms:'CIF',origin:'Factory',destination:'Buyer',shipperId:s.vendor.id,shipperParty:{contactName:'KIM HYUK'},consigneeParty:{name:'Private Person'}}});
  assert.equal(upper.data.shipperParty.contactName,'KIM HYUK');
  assert.match(shippingWorkValues(upper).shipper,/KIM HYUK/);
  assert.match(shippingPartyBlock({...current,partyContacts:{shipper:{contactName:'Wrong Current Master'}}},'shipper'),/Jeong Dongwon/);
 }finally{await f.close();}
});

test('one saved work scope updates current SR atomically and preserves retries and original audit',async()=>{
 const f=await changeApprovalFixture();try{
  const s=await seedChangeApproval(f.db),db=f.db,org=s.company.id,actor=s.people.admin.id;
  const original=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{incoterms:'CIF',origin:'Factory',destination:'Buyer',shipper:'Seller',consignee:'Buyer'}});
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
