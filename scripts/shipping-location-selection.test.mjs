import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {selectedPort,portChoices,addressChoices} from '../frontend/src/utils/shippingLocationChoices.mjs';
const require=createRequire(import.meta.url);
const {assertLogicalRouteStops}=require('../backend/dist/services/shippingRouteStops');
const {shippingPortTerminals}=require('../backend/dist/services/shippingPorts');
const {validateFreightJob}=require('../backend/dist/services/freightOperations');
const {submitShippingWrite}=require('../backend/dist/services/shippingWriteApproval');
const {approvalActionSettings,saveApprovalActionBatch}=require('../backend/dist/services/approvalActions');
const {saveJobOperationDetails}=require('../backend/dist/services/freightJobWorkflow');
const {transportSnapshot}=require('../backend/dist/services/transportExchange');
const {saveShippingTerminal}=require('../backend/dist/services/shippingTerminalCatalog');
const {saveShippingPreset,listShippingPresets}=require('../backend/dist/services/shippingPresets');

test('independent facilities and terminal catalog save before a shipment, preserve parties and reuse only within scope',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),scope={orgId:s.company.id,actorId:s.people.admin.id,org:s.company};
  const code='VNHPH';await db.shippingPort.createMany({data:[{code,name:'Haiphong',asciiName:'Haiphong',country:'VN',subdivision:'',functions:'1',status:'AI',iata:'',coordinates:'',sourceVersion:'TEST'}],skipDuplicates:true});
  const before=await db.organization.findUnique({where:{id:s.vendor.id}}),jobs=await db.freightJob.count();
  const facility={id:randomUUID(),customerId:s.vendor.id,kind:'LOCATION',label:'ACTUAL FACTORY',data:{address:'25 Factory Road',contactName:'Factory Contact',phone:'1234'}};
  const place=await saveShippingPreset(db,scope,facility);
  assert.equal((await listShippingPresets(db,scope,s.vendor.id,'LOCATION'))[0].id,place.id);
  assert.equal((await saveShippingPreset(db,scope,{...facility,id:randomUUID()})).id,place.id);
  const input={id:randomUUID(),name:'Tan Vu',data:{address:'1 Terminal Road',contactName:'Terminal Contact',phone:'5678'}};
  const terminal=await saveShippingTerminal(db,scope,code,input);
  assert.equal((await saveShippingTerminal(db,scope,code,input)).id,terminal.id);
  assert.equal((await saveShippingTerminal(db,scope,code,{...input,id:randomUUID()})).id,terminal.id);
  const contactVariant=await saveShippingTerminal(db,scope,code,{...input,id:randomUUID(),data:{...input.data,contactName:'Another Contact'}});
  assert.notEqual(contactVariant.id,terminal.id,'contacts that differ remain separate reusable terminals');
  await assert.rejects(saveShippingTerminal(db,scope,code,{...input,id:randomUUID(),data:[]}),/SHIPPING_INVALID/);
  await assert.rejects(saveShippingTerminal(db,scope,code,{...input,name:'Changed'}),/SHIPPING_CHANGED/);
  await assert.rejects(saveShippingTerminal(db,{...scope,orgId:s.other.id},code,input),/SHIPPING_ACCESS_DENIED/);
  await assert.rejects(saveShippingTerminal(db,scope,'ZZZZZ',{...input,id:randomUUID()}),/SHIPPING_PORT_UNAVAILABLE/);
  await assert.rejects(saveShippingTerminal(db,scope,code,{...input,id:randomUUID(),name:'터미널'}),/SHIPPING_ENGLISH_REQUIRED/);
  const selected=(await shippingPortTerminals(db,scope.orgId,code)).rows.find(row=>row.id===terminal.id);
  assert.equal(selected.data.address,input.data.address);
  assert.deepEqual((await shippingPortTerminals(db,s.other.id,code)).rows,[]);
  await assert.rejects(db.$executeRawUnsafe('UPDATE "ShippingPortTerminal" SET name=$1 WHERE id=$2','Rewritten',terminal.id),/SHIPPING_HISTORY_IMMUTABLE/);
  assert.deepEqual(await db.organization.findUnique({where:{id:s.vendor.id}}),before);
  assert.equal(await db.freightJob.count(),jobs,'saving reusable places does not create or save a shipment');
  const migration=readFileSync('backend/prisma/migrations/20261221010000_shipping_terminal_catalog/migration.sql','utf8');await f.pg.exec(migration);await f.pg.exec(migration);
  assert.equal((await shippingPortTerminals(db,scope.orgId,code)).rows.find(row=>row.id===terminal.id).data.address,input.data.address);
 }finally{await f.close();}
});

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
  await db.shippingPort.createMany({data:[['KRINC','Incheon'],['VNHPH','Haiphong']].map(([code,name])=>({code,name,country:code.slice(0,2),asciiName:name,subdivision:'',functions:'1',status:'AI',iata:'',coordinates:'',sourceVersion:'TEST'})),skipDuplicates:true});
  const data={origin:'Factory',destination:'Buyer',shipper:'Seller',consignee:'Buyer',cargo:'Goods',incoterms:'FOB',originPortCode:'KRINC',destinationPortCode:'VNHPH',workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'},routeLocations:{ORIGIN_DOOR:'Factory',ORIGIN_TERMINAL:'Incheon (KRINC)',DESTINATION_TERMINAL:'Haiphong (VNHPH)',DESTINATION_DOOR:'Buyer'},routeLocationDetails:{DESTINATION_TERMINAL:{label:'Green Port'}}};
  const settings=(await approvalActionSettings(db,org,'SHIPPING','CREATE')).value;
  await saveApprovalActionBatch(db,org,actor,[{menu:'SHIPPING',operation:'CREATE',settings:{revision:settings.revision,drafterRoles:['ADMIN','ACCOUNTANT','OPERATOR'],drafterScope:{role:'ALL',gradeId:null},stages:[]}}]);
  Object.assign(data,{customerRole:'shipper',shipperId:s.vendor.id,consigneeParty:{name:'Buyer'}});
  const create={clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data};
  const job=await submitShippingWrite(db,org,actor,'FORWARDER',create);
  await assert.rejects(validateFreightJob(db,org,actor,{...create,clientKey:randomUUID(),data:{...data,workScope:{...data.workScope,stops:[{id:'invalid',after:'ORIGIN_TERMINAL',kind:'CFS',place:'Invalid ground stop'}]}}}),/TRANSPORT_INVALID/);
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

test('terminal reuse includes base and partial work snapshots, all names beyond 100, and only the viewer company sources',async()=>{
 const {PGlite}=await import('@electric-sql/pglite');const pg=new PGlite();
 try{
  await pg.exec(`CREATE TABLE "FreightJob"(id TEXT PRIMARY KEY,"orgId" INT,"requesterOrgId" INT,mode TEXT,data JSONB,"requestSnapshot" JSONB);
   CREATE TABLE "FreightAudit"("orgId" INT,"sourceId" TEXT,entity TEXT,"before" JSONB,"after" JSONB);
   CREATE TABLE "ShippingPortTerminal"(id TEXT,"orgId" INT,"portCode" TEXT,name TEXT,data JSONB);
   CREATE FUNCTION baro_shipping_active(id TEXT) RETURNS BOOLEAN LANGUAGE SQL AS $$ SELECT true $$;`);
  const data={originPortCode:'KRINC',destinationPortCode:'VNHPH',routeLocationDetails:{ORIGIN_TERMINAL:{label:'Origin Base'},DESTINATION_TERMINAL:{label:'Destination Base'}},workDetails:{originPortCode:'CNDAL',routeLocationDetails:{DESTINATION_TERMINAL:{label:'Destination Work'}}}};
  await pg.query('INSERT INTO "FreightJob" VALUES($1,1,NULL,\'SEA\',$2::jsonb,NULL)',['own',JSON.stringify(data)]);
  await pg.query('INSERT INTO "FreightJob" VALUES($1,2,1,\'SEA\',$2::jsonb,$3::jsonb)',['foreign',JSON.stringify({...data,routeLocationDetails:{DESTINATION_TERMINAL:{label:'Private Other Terminal'}}}),JSON.stringify({data:{destinationPortCode:'VNHPH',routeLocationDetails:{DESTINATION_TERMINAL:{label:'Public Request Terminal'}}}})]);
  await pg.exec(`INSERT INTO "FreightJob" SELECT 'many-'||n,1,NULL,'SEA',jsonb_build_object('destinationPortCode','VNHPH','routeLocationDetails',jsonb_build_object('DESTINATION_TERMINAL',jsonb_build_object('label','Terminal '||n))),NULL FROM generate_series(1,105) n;`);
  const db={$queryRawUnsafe:async(sql,...args)=>(await pg.query(sql,args)).rows};
  assert.deepEqual((await shippingPortTerminals(db,1,'KRINC')).rows,[{name:'Origin Base'}]);
  assert.deepEqual((await shippingPortTerminals(db,1,'CNDAL')).rows,[],'a port change alone must not assign the old terminal to the new port');
  const names=(await shippingPortTerminals(db,1,'VNHPH')).rows.map(row=>row.name);
  assert.equal(names.length,108);for(const name of ['Destination Base','Destination Work','Public Request Terminal','Terminal 105'])assert.ok(names.includes(name));
  assert.ok(!names.includes('Private Other Terminal'));assert.deepEqual((await shippingPortTerminals(db,3,'VNHPH')).rows,[]);
 }finally{await pg.close();}
});
