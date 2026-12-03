import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {normalizeHumanPayload} from '../frontend/src/utils/humanTextCase.mjs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {saveFreight,listFreight,freightOptions}=require('../backend/dist/services/freightOperations');
const {transportSnapshot}=require('../backend/dist/services/transportExchange');
const {listShippingRequesters}=require('../backend/dist/services/shippingRequests');
const {saveShippingPreset,listShippingPresets}=require('../backend/dist/services/shippingPresets');
test('express general customer is created once per company with independent SR requester details and real protected FK',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),orgId=s.company.id,actorId=s.people.admin.id;
  const data={generalCustomer:true,actualRequesterName:'Kim Min Su',actualRequesterPhone:'+84 123 456',actualRequesterAddress:'Hanoi requester home',actualRequesterCountry:'VN',shipmentType:'AIR',shipperParty:{name:'Sender',address:'Pickup'},consigneeParty:{name:'Recipient',address:'Delivery'},cargo:'Personal goods'};
  const input={clientKey:randomUUID(),mode:'AIR',service:'EXPRESS',customerId:null,data};
  await assert.rejects(saveFreight(db,orgId,actorId,'jobs',{...input,data:{...data,actualRequesterName:' '}}),/SHIPPING_REQUESTER_REQUIRED/);
  assert.deepEqual(await db.$queryRawUnsafe('SELECT * FROM "ShippingGeneralCustomer"'),[],'failed SR does not leave a collection partner mapping');
  await freightOptions(db,orgId,actorId);assert.deepEqual(await db.$queryRawUnsafe('SELECT * FROM "ShippingGeneralCustomer"'),[],'options are read-only');
  const job=await saveFreight(db,orgId,actorId,'jobs',input);
  assert.equal(job.orgId,orgId);assert.equal(job.requestCreatedByOrgId,orgId);assert.equal(job.requestCreatedByEmployeeId,actorId);assert.equal(job.data.customerRole,undefined);assert.equal(job.data.generalCustomer,true);assert.equal(job.data.actualRequesterName,'Kim Min Su');assert.equal(job.data.shipperParty.name,'Sender');assert.equal(job.data.consigneeParty.name,'Recipient');
  assert.equal((await saveFreight(db,orgId,actorId,'jobs',input)).id,job.id);
  const pool=await db.organization.findUnique({where:{id:job.customerId}});assert.equal(pool.ownerOrgId,orgId);assert.equal(pool.dataOwnerOrgId,null);assert.equal(pool.partyKind,'INDIVIDUAL');assert.equal(await db.employee.count({where:{orgId:pool.id}}),0);
  const scope={orgId,actorId,org:s.company},requesterInput={id:randomUUID(),customerId:pool.id,kind:'REQUESTER',label:'Repeat Kim',data:{name:'Repeat Kim',phone:'0900123',address:'Saved requester address',country:'VN'}},orgCount=await db.organization.count();
  await assert.rejects(saveShippingPreset(db,scope,{...requesterInput,id:randomUUID(),data:{...requesterInput.data,country:'XX'}}),/SHIPPING_INVALID/);
  await assert.rejects(saveFreight(db,orgId,actorId,'jobs',{...input,clientKey:randomUUID(),data:{...data,actualRequesterCountry:'XX'}}),/SHIPPING_INVALID/);
  const registered=await saveShippingPreset(db,scope,requesterInput);
  assert.equal(job.data.actualRequesterCountry,'VN');assert.equal(registered.data.country,'VN');assert.equal(registered.data.name,'Repeat Kim');assert.equal(registered.data.phone,'0900123');
  assert.equal(registered.data.address,'Saved Requester Address');assert.equal(job.data.actualRequesterAddress,'Hanoi requester home');
  await assert.rejects(saveShippingPreset(db,scope,{...requesterInput,id:randomUUID(),data:{...requesterInput.data,address:123}}),/SHIPPING_INVALID/);
  await assert.rejects(saveFreight(db,orgId,actorId,'jobs',{...input,clientKey:randomUUID(),data:{...data,actualRequesterAddress:'x'.repeat(1001)}}),/SHIPPING_INVALID/);
  assert.equal((await saveShippingPreset(db,scope,requesterInput)).id,registered.id,'same creation request safely retries');
  assert.equal((await listShippingPresets(db,scope,pool.id,'REQUESTER')).length,1);
  await assert.rejects(listShippingPresets(db,scope,s.vendor.id,'REQUESTER'),/SHIPPING_ACCESS_DENIED/);
  await assert.rejects(saveShippingPreset(db,scope,{...requesterInput,id:randomUUID(),customerId:s.vendor.id}),/SHIPPING_ACCESS_DENIED/);
  await assert.rejects(saveShippingPreset(db,scope,{...requesterInput,id:randomUUID(),partyId:s.vendor.id}),/SHIPPING_INVALID/);
  await assert.rejects(saveShippingPreset(db,scope,{...requesterInput,id:randomUUID(),data:{name:'Bad phone',phone:'090-123'}}),/SHIPPING_INVALID/);
  await assert.rejects(db.$executeRawUnsafe('UPDATE "ShippingPreset" SET data=$1::jsonb,version=version+1 WHERE id=$2',JSON.stringify({name:'Bad direct write',phone:'090-123'}),registered.id),/SHIPPING_INVALID/);
  const renamed=await saveShippingPreset(db,scope,{...requesterInput,version:1,data:{name:'Updated Kim',phone:'0909999'}});
  assert.equal(renamed.version,2);assert.equal((await db.freightJob.findUnique({where:{id:job.id}})).data.actualRequesterName,'Kim Min Su','register edits never rewrite prior shipment requester');
  await assert.rejects(saveShippingPreset(db,scope,{...requesterInput,version:1,data:{name:'Stale',phone:'123'}}),/SHIPPING_CHANGED/);
  const requesterMigration=require('../backend/scripts/migrate-entity-profiles').migrations().find(row=>row.version==='20261122020000_shipping_requester_presets');await f.pg.exec(requesterMigration.sql);await f.pg.exec(requesterMigration.sql);
  await saveShippingPreset(db,scope,{id:registered.id,customerId:pool.id,version:2},true);
  assert.deepEqual(await listShippingPresets(db,scope,pool.id,'REQUESTER'),[]);assert.equal(await db.organization.count(),orgCount,'individual requester registrations create no Organization');
  const second=await saveFreight(db,orgId,actorId,'jobs',{...input,clientKey:randomUUID(),data:{...data,actualRequesterName:'Lee',actualRequesterPhone:'0909999'}});
  assert.equal(second.customerId,job.customerId);assert.notEqual(second.id,job.id);assert.equal((await db.$queryRawUnsafe('SELECT * FROM "ShippingGeneralCustomer" WHERE "orgId"=$1',orgId)).length,1);
  const options=await freightOptions(db,orgId,actorId);assert.equal(options.find(row=>row.id===pool.id).isShippingGeneralCustomer,true);assert.equal(options.find(row=>row.id===pool.id).code,'EXGC');assert.equal(pool.code,null,'the scoped SR code does not rewrite global company codes');assert.equal(options.find(row=>row.id===s.vendor.id)?.code,s.vendor.code);
  for(const search of ['Kim Min Su','+84 123 456']){const found=await listFreight(db,orgId,actorId,'jobs',{search});assert.equal(found.rows.length,1);assert.equal(found.rows[0].id,job.id);}
  assert.equal((await listFreight(db,orgId,actorId,'jobs',{search:'Lee'})).rows[0].id,second.id);
  const doors={...data,transportService:'EXPRESS',workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'},routeLocations:{ORIGIN_DOOR:'Sender door',DESTINATION_DOOR:'Recipient door'},routeLocationDetails:{ORIGIN_DOOR:{label:'Sender',phone:'123'},DESTINATION_DOOR:{label:'Recipient',phone:'456'}}};
  const doorJob=await saveFreight(db,orgId,actorId,'jobs',{...input,clientKey:randomUUID(),data:doors});assert.equal(doorJob.data.origin,'Sender door');assert.equal(transportSnapshot(doorJob).data.destination,'Recipient door');assert.equal(doorJob.data.transportService,'EXPRESS');
  const requesters=await listShippingRequesters(db,orgId,actorId);
  assert.equal(requesters.length,2,'identical name/phone pairs appear once without merging shipments');
  assert.deepEqual(requesters.find(row=>row.name==='Kim Min Su'),{name:'Kim Min Su',phone:'+84 123 456'});
  assert.deepEqual(Object.keys(requesters[0]).sort(),['name','phone'],'only requester selection fields are returned');
  await assert.rejects(listShippingRequesters(db,s.other.id,actorId),/ACTIVE_EMPLOYEE_REQUIRED/);
  const routed=await saveFreight(db,orgId,actorId,'jobs',{...input,clientKey:randomUUID(),customerId:s.vendor.id,service:'GENERAL',data:{...doors,generalCustomer:false}});assert.equal(routed.data.origin,'Sender door');assert.equal(routed.data.destination,'Recipient door');
  const airJob=await saveFreight(db,orgId,actorId,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'AIR',service:'GENERAL',data:{cargo:'Regular air'}});
  const sorted=await listFreight(db,orgId,actorId,'jobs',{sort:'mode',sortDirection:'asc'});assert.ok(sorted.rows.some(row=>row.id===airJob.id));assert.deepEqual(sorted.rows.map(row=>row.mode),sorted.rows.map(row=>row.mode).sort());const descending=await listFreight(db,orgId,actorId,'jobs',{sort:'mode',sortDirection:'desc'});assert.deepEqual(descending.rows.map(row=>row.mode),descending.rows.map(row=>row.mode).sort().reverse());assert.ok(sorted.rows.every(row=>row.createdAt));
  await assert.rejects(listFreight(db,orgId,actorId,'jobs',{sort:'mode;DROP TABLE'}),/FREIGHT_INVALID_INPUT/);
  await assert.rejects(listFreight(db,orgId,actorId,'jobs',{sort:'mode',sortDirection:'DESC;DROP TABLE'}),/FREIGHT_INVALID_INPUT/);
  await assert.rejects(saveFreight(db,s.other.id,actorId,'jobs',input),/ACTIVE_EMPLOYEE_REQUIRED/);
  await assert.rejects(saveFreight(db,orgId,actorId,'jobs',{...input,clientKey:randomUUID(),customerId:s.vendor.id}),/FREIGHT_PARTY_SCOPE/);
  await assert.rejects(saveFreight(db,orgId,actorId,'jobs',{...input,clientKey:randomUUID(),customerId:pool.id,data:{...data,generalCustomer:undefined,actualRequesterPhone:''}}),/SHIPPING_REQUESTER_REQUIRED/);
  await assert.rejects(saveFreight(db,orgId,actorId,'jobs',{...input,clientKey:randomUUID(),service:'GENERAL'}),/SHIPPING_GENERAL_CUSTOMER_INVALID/);
  await assert.rejects(saveFreight(db,orgId,actorId,'jobs',{...input,clientKey:randomUUID(),data:{...data,customerRole:'shipper',shipperId:pool.id}}),/FREIGHT_CUSTOMER_ROLE/);
  await assert.rejects(db.$executeRawUnsafe('UPDATE "FreightJob" SET data=data-\'actualRequesterPhone\',version=version+1 WHERE id=$1',job.id),/SHIPPING_REQUESTER_REQUIRED/);
  await assert.rejects(db.$executeRawUnsafe('DELETE FROM "ShippingGeneralCustomer" WHERE "orgId"=$1',orgId),/SHIPPING_GENERAL_CUSTOMER_IMMUTABLE/);
  await assert.rejects(db.organization.update({where:{id:pool.id},data:{ownerOrgId:null}}),/SHIPPING_GENERAL_CUSTOMER_IMMUTABLE/);
  const publicData=transportSnapshot(job).data;assert.equal(publicData.actualRequesterCountry,undefined);assert.equal(publicData.actualRequesterName,undefined);assert.equal(publicData.actualRequesterAddress,undefined);assert.equal(publicData.actualRequesterPhone,undefined,'internal requester contact is not implicitly shared');
  await assert.rejects(saveFreight(db,orgId,actorId,'jobs',{...input,clientKey:randomUUID(),data:{...data,actualRequesterRole:'invalid'}}),/FREIGHT_CUSTOMER_ROLE/);
  for(const role of ['shipper','consignee','notify']){
   const person={name:data.actualRequesterName,phone:data.actualRequesterPhone,address:data.actualRequesterAddress,country:data.actualRequesterCountry};
   const roleData={...data,actualRequesterRole:role,[role+'Party']:person,notifySameAsConsignee:role==='consignee'};
   const selected=await saveFreight(db,orgId,actorId,'jobs',{...input,clientKey:randomUUID(),data:roleData});
   assert.equal(selected.data.actualRequesterRole,role);assert.equal(selected.data[role+'Party'].name,data.actualRequesterName);assert.equal(selected.data[role+'Id'],undefined);
   if(role==='consignee')assert.equal(selected.data.notifyParty.name,data.actualRequesterName);
   assert.equal(transportSnapshot(selected).data.actualRequesterRole,undefined,'private requester role is not added to public whitelist');
   await assert.rejects(saveFreight(db,orgId,actorId,'jobs',{...input,clientKey:randomUUID(),data:{...roleData,[role+'Party']:{...person,phone:'Wrong phone'}}}),/FREIGHT_CUSTOMER_ROLE/);
  }
  const before=await db.$queryRawUnsafe('SELECT data,"requestSnapshot" FROM "FreightJob" WHERE id=$1',job.id);
  const migration=require('../backend/scripts/migrate-entity-profiles').migrations().find(row=>row.version==='20261114090000_shipping_general_customer');await f.pg.exec(migration.sql);await f.pg.exec(migration.sql);assert.deepEqual(await db.$queryRawUnsafe('SELECT data,"requestSnapshot" FROM "FreightJob" WHERE id=$1',job.id),before);
  const edit=await saveFreight(db,orgId,actorId,'jobs',{...input,customerId:pool.id,version:job.version,data:{...data,actualRequesterPhone:'+84 777'}},job.id);assert.equal(edit.data.actualRequesterPhone,'+84 777');assert.equal(edit.requestCreatedByOrgId,orgId);assert.equal(edit.customerId,pool.id);
  assert.equal((await listShippingRequesters(db,orgId,actorId)).filter(row=>row.name==='Kim Min Su').length,2,'same name with different phones remains separate');
  assert.equal((await db.freightJob.findUnique({where:{id:second.id}})).data.actualRequesterPhone,'0909999');assert.equal(await db.freightAudit.count({where:{orgId,entity:'jobs',sourceId:job.id}}),2);
  // The actual client/server JSON pipeline must not re-case a selected
  // requester differently from its copied PARTY (At is also a business acronym).
  const source=await saveShippingPreset(db,scope,{id:randomUUID(),customerId:pool.id,kind:'REQUESTER',label:'AT MAI',data:{name:'AT MAI',phone:'0901234',address:'12 MAIN STREET',country:'VN'}});
  const selected=source.data,party={name:selected.name,phone:selected.phone,address:selected.address,country:selected.country};
  for(const path of ['/freight/jobs','/shipping-requests']){
   const raw={clientKey:randomUUID(),customerId:pool.id,mode:'AIR',service:'EXPRESS',data:{...data,actualRequesterRole:'shipper',actualRequesterName:selected.name,actualRequesterPhone:selected.phone,actualRequesterAddress:selected.address,actualRequesterCountry:selected.country,shipperParty:party}};
   const client=normalizeHumanPayload(raw,{path}),request=require('../backend/dist/utils/humanTextCase').normalizeHumanPayload(client,{path});
   assert.equal(request.data.actualRequesterName,'At Mai');assert.equal(request.data.shipperParty.name,'At Mai');assert.equal(request.data.actualRequesterAddress,selected.address);
   const saved=await saveFreight(db,orgId,actorId,'jobs',request);assert.equal(saved.data.actualRequesterName,'At Mai');assert.equal((await saveFreight(db,orgId,actorId,'jobs',request)).id,saved.id);
  }
 }finally{await f.close();}
});
