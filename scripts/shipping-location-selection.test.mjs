import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {selectedPort,portChoices,addressChoices} from '../frontend/src/utils/shippingLocationChoices.mjs';
const require=createRequire(import.meta.url);
const {assertLogicalRouteStops}=require('../backend/dist/services/shippingRouteStops');
const {shippingPortTerminals}=require('../backend/dist/services/shippingPorts');
const {saveFreight}=require('../backend/dist/services/freightOperations');
const {saveJobOperationDetails}=require('../backend/dist/services/freightJobWorkflow');
const {transportSnapshot}=require('../backend/dist/services/transportExchange');

test('current port is pinned without inferring identities or changing stored names',()=>{
 const current=selectedPort('Haiphong (VNHPH)','VNHPH'),rows=[{code:'CNDAL',name:'Dalian',country:'CN'},{code:'VNHPH',name:'Updated master name',country:'VN'}],before=structuredClone(rows);
 assert.deepEqual(portChoices(rows,current,null).map(row=>row.code),['VNHPH','CNDAL']);assert.equal(portChoices(rows,current,null)[0].name,'Haiphong');assert.deepEqual(rows,before);
 assert.equal(selectedPort('Free text',null),null);assert.equal(selectedPort('Incheon (KRINC)',null).code,'KRINC');
});

test('sea ground facilities cannot be inserted after the departure port; legacy reads and untouched stops remain valid',()=>{
 assert.throws(()=>assertLogicalRouteStops([null],'SEA'),/TRANSPORT_INVALID/);
 assert.throws(()=>assertLogicalRouteStops(null,'SEA'),/TRANSPORT_INVALID/);
 for(const kind of ['PACKING_CENTER','CFS']){
  const stop={id:'legacy-stop',after:'ORIGIN_TERMINAL',kind,place:'Old facility'};
  assert.throws(()=>assertLogicalRouteStops([stop],'SEA'),/TRANSPORT_INVALID/);
  assert.doesNotThrow(()=>assertLogicalRouteStops([stop],'SEA',[structuredClone(stop)]));
  assert.throws(()=>assertLogicalRouteStops([{...stop,place:'New facility'}],'SEA',[stop]),/TRANSPORT_INVALID/);
  for(const after of ['ORIGIN_DOOR','DESTINATION_TERMINAL'])assert.doesNotThrow(()=>assertLogicalRouteStops([{...stop,after}],'SEA'));
  const snapshot={mode:'SEA',data:{origin:'Factory',destination:'Buyer',workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR',stops:[stop]}}};
  assert.deepEqual(transportSnapshot(snapshot).data.workScope.stops,[stop]);
 }
});

test('saved terminal names are reusable per port and company, retain prior operation names, and never rewrite document snapshots',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const data={origin:'Factory',destination:'Buyer',shipper:'Seller',consignee:'Buyer',cargo:'Goods',incoterms:'FOB',originPortCode:'KRINC',destinationPortCode:'VNHPH',workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'},routeLocations:{ORIGIN_DOOR:'Factory',ORIGIN_TERMINAL:'Incheon (KRINC)',DESTINATION_TERMINAL:'Haiphong (VNHPH)',DESTINATION_DOOR:'Buyer'},routeLocationDetails:{DESTINATION_TERMINAL:{label:'Green Port'}}};
  const create={clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data};
  const job=await saveFreight(db,org,actor,'jobs',create);
  await assert.rejects(saveFreight(db,org,actor,'jobs',{...create,clientKey:randomUUID(),data:{...data,workScope:{...data.workScope,stops:[{id:'invalid',after:'ORIGIN_TERMINAL',kind:'CFS',place:'Invalid ground stop'}]}}}),/TRANSPORT_INVALID/);
  await assert.rejects(saveJobOperationDetails(db,org,actor,job.id,{version:job.version,requestId:randomUUID(),fields:{routeStops:[{id:'invalid',after:'ORIGIN_TERMINAL',kind:'PACKING_CENTER',place:'Invalid ground stop'}]}}),/TRANSPORT_INVALID/);
  const updated=await saveJobOperationDetails(db,org,actor,job.id,{version:job.version,requestId:randomUUID(),fields:{routeLocationDetails:{DESTINATION_TERMINAL:{label:'Tan Vu'}}}});
  const saved=await db.freightJob.findUnique({where:{id:job.id}}),auditCount=(await db.$queryRawUnsafe('SELECT count(*)::int AS count FROM "FreightAudit" WHERE "orgId"=$1',org))[0].count;
  assert.deepEqual((await shippingPortTerminals(db,org,'VNHPH')).rows,[{name:'Green Port'},{name:'Tan Vu'}]);
  assert.deepEqual((await shippingPortTerminals(db,org,'KRINC')).rows,[]);
  assert.deepEqual((await shippingPortTerminals(db,s.other.id,'VNHPH')).rows,[]);
  await assert.rejects(shippingPortTerminals(db,org,"VNHPH' OR 1=1"),/SHIPPING_INVALID/);
  assert.deepEqual(await db.freightJob.findUnique({where:{id:job.id}}),saved);assert.equal(saved.version,updated.version);
  assert.equal((await db.$queryRawUnsafe('SELECT count(*)::int AS count FROM "FreightAudit" WHERE "orgId"=$1',org))[0].count,auditCount);
 }finally{await f.close();}
});

test('address display collapses identical snapshots while retaining different contacts and source records',()=>{
 const first={id:'current-location',current:true,label:'THE SAN',data:{address:'26 Factory Road',country:'KR',phone:'0216000329',contactName:'Kim Hyuk'}};
 const stored={...structuredClone(first),id:'stored',current:false,version:2};
 const different={...structuredClone(stored),id:'other-contact',data:{...stored.data,contactName:'Another Contact'}};
 const rows=[first,stored,different],before=structuredClone(rows);
 assert.deepEqual(addressChoices(rows).map(row=>row.id),['current-location','other-contact']);assert.deepEqual(rows,before);
});
