import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {incotermsForMode, mainCarriagePayer} from '../frontend/src/utils/shippingIncoterms.mjs';
import {mainCarriageScope} from '../frontend/src/utils/shippingRoute.mjs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url),{shippingServicePlan}=require('../backend/dist/services/shippingServicePlan'),{saveFreight}=require('../backend/dist/services/freightOperations'),{transportSnapshot}=require('../backend/dist/services/transportExchange');
test('main carriage shows the Incoterms cost bearer for each applicable transport mode',()=>{
 const buyer=['EXW','FCA','FAS','FOB'];
 const seller=['CFR','CIF','CPT','CIP','DAP','DPU','DDP'];
 assert.deepEqual(incotermsForMode('SEA'),[...buyer,...seller]);
 for(const term of buyer)assert.equal(mainCarriagePayer(term,'SEA'),'BUYER');
 for(const term of seller)assert.equal(mainCarriagePayer(term,'SEA'),'SELLER');
 const multimodal=['EXW','FCA','CPT','CIP','DAP','DPU','DDP'];
 assert.deepEqual(incotermsForMode('AIR'),multimodal);
 assert.deepEqual(incotermsForMode('ROAD'),[]);
 assert.deepEqual(incotermsForMode('AIR','EXPRESS'),[]);
 for(const term of multimodal)assert.equal(mainCarriagePayer(term,'AIR','EXPRESS'),null);
 for(const term of multimodal)assert.equal(mainCarriagePayer(term,'AIR'),mainCarriagePayer(term,'SEA'));
 for(const term of ['FAS','FOB','CFR','CIF'])assert.equal(mainCarriagePayer(term,'AIR'),null);
 for(const term of ['',null,'DAT','toString'])assert.equal(mainCarriagePayer(term,'SEA'),null);
 for(const term of multimodal)assert.equal(mainCarriagePayer(term,'ROAD'),null);
 for(const term of ['FAS','FOB','CFR','CIF'])assert.equal(mainCarriagePayer(term,'ROAD'),null);
});
test('main freight settlement follows the route and the actual pickup boundary',()=>{
 const doorToDoor={start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'};
 for(const mode of ['SEA','AIR']){
  assert.equal(mainCarriageScope(mode,'GENERAL',doorToDoor),'INCLUDED');
  assert.equal(mainCarriageScope(mode,'GENERAL',{start:'ORIGIN_TERMINAL',end:'DESTINATION_TERMINAL'}),'INCLUDED');
  assert.equal(mainCarriageScope(mode,'GENERAL',{start:'ORIGIN_DOOR',end:'ORIGIN_TERMINAL'}),'EXCLUDED');
  assert.equal(mainCarriageScope(mode,'GENERAL',{start:'DESTINATION_TERMINAL',end:'DESTINATION_DOOR'}),'EXCLUDED');
  for(const [after,expected] of [['ORIGIN_DOOR','INCLUDED'],['ORIGIN_TERMINAL','PARTIAL'],['DESTINATION_TERMINAL','EXCLUDED']]){
   const scope={...doorToDoor,stops:[{after,pickup:'CUSTOMER_DELIVERS',kind:'CFS'}]};
   assert.equal(mainCarriageScope(mode,'GENERAL',scope),expected);
   assert.equal(mainCarriageScope(mode,'GENERAL',scope,null),'INCLUDED','Explicitly removed pickup is respected');
  }
  assert.equal(mainCarriageScope(mode,'GENERAL',doorToDoor,{kind:'OTHER',place:'Named site'}),'UNCONFIRMED');
  assert.equal(mainCarriageScope(mode,'GENERAL',{}),'UNCONFIRMED');
 }
 assert.equal(mainCarriageScope('AIR','EXPRESS',doorToDoor),'INCLUDED');
 assert.equal(mainCarriageScope('AIR','EXPRESS',doorToDoor,{after:'ORIGIN_DOOR'}),'UNCONFIRMED');
 assert.equal(mainCarriageScope('ROAD','GENERAL',doorToDoor),'INCLUDED');
 assert.equal(mainCarriageScope('ROAD','GENERAL',doorToDoor,{after:'ORIGIN_DOOR'}),'UNCONFIRMED');
 assert.equal(mainCarriageScope('ROAD','GENERAL',{}),'UNCONFIRMED');
});
test('requested intermediate stops preserve the order of packing and CFS within the selected route',()=>{
 const stop={id:'pack',after:'ORIGIN_DOOR',kind:'PACKING_CENTER',place:''};
 const cfs={id:'cfs',after:'ORIGIN_DOOR',kind:'CFS',place:'Haiphong CFS'};
 const scope=(stops,mode='SEA')=>transportSnapshot({mode,data:{workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR',stops}}}).data.workScope;
 assert.deepEqual(scope([stop,cfs]).stops,[stop,cfs]);
 const pickup={...stop,place:'Incheon Export Packing Center',arrangedBy:'CUSTOMER',pickup:'CUSTOMER_DELIVERS'};
 assert.deepEqual(scope([pickup,cfs]).stops,[pickup,cfs]);
 const routeLocations={ORIGIN_DOOR:'Customer Factory',DESTINATION_DOOR:'Consignee Factory'};
 const saved=transportSnapshot({mode:'SEA',data:{workScope:scope([pickup,cfs]),routeLocations}}).data;
 assert.deepEqual(saved.routeLocations,routeLocations);
 assert.equal(saved.origin,routeLocations.ORIGIN_DOOR);
 const withLegacyOrigin=locations=>transportSnapshot({mode:'SEA',data:{origin:'Legacy factory',workScope:scope([pickup]),routeLocations:locations}}).data;
 assert.equal(withLegacyOrigin({DESTINATION_DOOR:'Consignee Factory'}).origin,'Legacy factory');
 assert.equal(withLegacyOrigin({ORIGIN_DOOR:'',DESTINATION_DOOR:'Consignee Factory'}).origin,'');
 const arrangedCfs={...cfs,arrangedBy:'FORWARDER'};
 assert.deepEqual(scope([stop,arrangedCfs]).stops,[stop,arrangedCfs]);
 assert.deepEqual(scope([{...stop,pickup:'CUSTOMER_DELIVERS'}]).stops,[{...stop,pickup:'CUSTOMER_DELIVERS'}]);
 assert.throws(()=>scope([{...stop,arrangedBy:'PARTNER'}]),/TRANSPORT_INVALID/);
 for(const value of ['PARTNER',true,{partnerId:1}])assert.throws(()=>scope([{...stop,pickup:value}]),/TRANSPORT_INVALID/);
 assert.throws(()=>scope([pickup,{...cfs,pickup:'CUSTOMER_DELIVERS'}]),/TRANSPORT_INVALID/);
 assert.deepEqual(scope([]).stops,[]);
 assert.equal(Object.hasOwn(scope(undefined),'stops'),false);
 for(const stops of [null,[stop,stop],[{...stop,after:'DESTINATION_DOOR'}],[{...stop,place:'x'.repeat(301)}],[{...stop,kind:'DOOR'}],[{...stop,internalCost:10}]])assert.throws(()=>scope(stops),/TRANSPORT_INVALID/);
 assert.throws(()=>scope([{...stop,after:'ORIGIN_TERMINAL'}],'ROAD'),/TRANSPORT_INVALID/);
});
test('requested terminal settlement and packing survive the public snapshot independently of CIF',()=>{
 const workScope={start:'ORIGIN_DOOR',end:'DESTINATION_DOOR',destinationFees:'EXCLUDED',destinationFacility:'CFS',packing:true,packingPlace:'Haiphong'};
 const input={mode:'SEA',data:{incoterms:'CIF',workScope:{...workScope,partnerId:99}}};
 assert.deepEqual(transportSnapshot(input).data.workScope,workScope);
 assert.throws(()=>transportSnapshot({...input,mode:'ROAD'}),/TRANSPORT_INVALID/);
});
const plan={version:1,originTerminal:'CFS',destinationTerminal:'CY',originFacility:{name:'Haiphong CFS',address:'Haiphong, Vietnam'},incotermsVersion:'2020',services:{mainCarriage:{scope:'OUR_SCOPE',quote:'INCLUDED',bearer:'BUYER'},destinationHandling:{scope:'UNCONFIRMED',quote:'EXTRA',bearer:'UNCONFIRMED'}}};
test('internal service plans distinguish work, quotation and expected bearer without inferred assignments',()=>{
 assert.deepEqual(shippingServicePlan(plan),plan);assert.deepEqual(shippingServicePlan({version:1}),{version:1});
 for(const value of [null,[],{}, {...plan,version:2},{...plan,partyId:1},{...plan,services:{unknown:{}}},{...plan,originTerminal:'DOOR'},{...plan,incotermsVersion:'2026'},{...plan,services:{mainCarriage:{scope:'INCLUDED'}}},{...plan,services:{mainCarriage:{quote:'OUR_SCOPE'}}},{...plan,services:{mainCarriage:{bearer:'SHIPPER'}}},{...plan,services:{mainCarriage:{partyId:999}}}])assert.throws(()=>shippingServicePlan(value),/SHIPPING_SERVICE_PLAN_INVALID/);
 assert.equal(transportSnapshot({mode:'SEA',data:{cargo:'Goods',servicePlan:plan}}).data.servicePlan,undefined);
 for(const originFacility of [null,[],{name:7},{address:'x'.repeat(501)},{partyId:1}])assert.throws(()=>shippingServicePlan({...plan,originFacility}),/SHIPPING_SERVICE_PLAN_INVALID/);
 assert.throws(()=>shippingServicePlan({...plan,originFacility:{name:'하이퐁'}}),/SHIPPING_ENGLISH_REQUIRED/);
 assert.deepEqual(shippingServicePlan({...plan,originFacility:{name:'기존 원문'}},{originFacility:{name:'기존 원문'}}).originFacility,{name:'기존 원문'});
});
test('job plans save with revision, immutable audit and company boundary; stale clients preserve plans and public snapshots exclude them',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  let job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{origin:'Haiphong',destination:'Incheon',cargo:'Goods',servicePlan:plan}});
  assert.deepEqual(job.data.servicePlan,plan);
  const publicData=(await db.$queryRawUnsafe("SELECT baro_shipping_projection('SEA','DRAFT',$1::jsonb) AS snapshot",JSON.stringify(job.data)))[0].snapshot.data;assert.equal(publicData.servicePlan,undefined);
  const prior=job,{servicePlan,...data}=job.data;
  job=await saveFreight(db,org,actor,'jobs',{...job,clientKey:randomUUID(),data:{...data,remark:'Changed note'}},job.id);assert.deepEqual(job.data.servicePlan,plan);
  const request={...job,clientKey:randomUUID(),data:{...job.data,servicePlan:{...plan,services:{}}}};
  const updated=await saveFreight(db,org,actor,'jobs',request,job.id);assert.deepEqual(updated.data.servicePlan.services,{});assert.equal((await saveFreight(db,org,actor,'jobs',request,job.id)).version,updated.version);
  await assert.rejects(saveFreight(db,org,actor,'jobs',{...prior,clientKey:randomUUID()},job.id),/FREIGHT_CHANGED/);
  await assert.rejects(saveFreight(db,org+99999,actor,'jobs',{...updated,clientKey:randomUUID()},job.id),/ACTIVE_EMPLOYEE_REQUIRED/);
  const audit=await db.$queryRawUnsafe('SELECT "before","after" FROM "FreightAudit" WHERE "orgId"=$1 AND entity=$2 AND "sourceId"=$3 ORDER BY version',org,'jobs',job.id);assert.deepEqual(audit[0].after.data.servicePlan,plan);assert.deepEqual(audit.at(-1).before.data.servicePlan,plan);
 }finally{await f.close();}
});
