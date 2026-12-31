import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url),{shippingCargo}=require('../backend/dist/services/shippingCargo'),{listShippingPresets,saveShippingPreset}=require('../backend/dist/services/shippingPresets'),{transportSnapshot}=require('../backend/dist/services/transportExchange'),{saveFreight}=require('../backend/dist/services/freightOperations');
test('all address-book kinds canonicalize contact names at the source while preserving company names and identifiers',()=>{
 const {presetFields}=require('../backend/dist/services/shippingPresets');
 const address='26-3, EONJU-RO 170-GIL, GANGNAM-GU, SEOUL, REPUBLIC OF KOREA';
 for(const kind of ['PARTY','LOCATION']){
  const saved=presetFields(kind,{name:'THE SAN',address,contactName:'AT KIM HYUK',email:'Exact@EXAMPLE.com',phone:'0123'});
  assert.equal(saved.address,'26-3, Eonju-Ro 170-Gil, Gangnam-Gu, Seoul, Republic Of Korea');
  assert.equal(saved.contactName,'At Kim Hyuk');assert.equal(saved.phone,'0123');
  if(kind==='PARTY'){assert.equal(saved.name,'THE SAN');assert.equal(saved.email,'Exact@EXAMPLE.com');}
 }
 assert.equal(presetFields('REQUESTER',{name:'AT NGUYỄN VĂN AN',phone:'0123'}).name,'At Nguyễn Văn An');
});
test('new customer OOG requests cannot substitute a description for cargo dimensions',async()=>{
 const {submitShippingRequest}=require('../backend/dist/services/shippingRequests');
 await assert.rejects(submitShippingRequest({},1,1,{mode:'SEA',clientKey:randomUUID(),forwarderOrgId:2,data:{cargoSchemaVersion:1,cargo:'Machine',shipmentType:'FCL',containers:[{size:'40',type:'FR',count:'1'}],outOfGauge:true,oogDetails:'Description alone',origin:'Factory A',destination:'Warehouse B',shipper:'Shipper',consignee:'Consignee',workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'}}}),/SHIPPING_CARGO_INVALID/);
});
test('mode-specific cargo, exact metres-to-CBM and explicit safe party snapshots',()=>{
 const data={cargoSchemaVersion:1,cargo:'Garments',shipmentType:'LCL',weightKg:'100',packages:[{quantity:'2',lengthM:'1.2',widthM:'0.5',heightM:'0.3'},{quantity:'3',lengthM:'1',widthM:'1',heightM:'1'}]};
 assert.equal(shippingCargo(data,'SEA').cbm,'3.360000');assert.equal(shippingCargo(data,'AIR').quantity,'5');
 assert.throws(()=>shippingCargo({...data,packages:[null]},'AIR'),/SHIPPING_CARGO_INVALID/);
 assert.throws(()=>shippingCargo({...data,weightKg:'0'},'AIR'),/SHIPPING_CARGO_INVALID/);
 assert.throws(()=>shippingCargo({...data,packages:[{...data.packages[0],heightM:''}]},'AIR'),/SHIPPING_CARGO_INVALID/);
 const fcl={...data,shipmentType:'FCL',containers:[{size:'20',type:'OT',count:'2'},{size:'40',type:'FR',count:'1'}],outOfGauge:true,oogDetails:'Actual height 3m; top protrusion'};
 assert.equal(shippingCargo(fcl,'SEA').containerCount,'3');assert.throws(()=>shippingCargo({...fcl,oogDetails:''},'SEA'),/SHIPPING_CARGO_INVALID/);
 const oogPackages=[{quantity:'1',lengthM:'12.5',widthM:'3.2',heightM:'3.5'},{quantity:'2',lengthM:'6',widthM:'2.8',heightM:'3'}];
 const oog={...fcl,oogSchemaVersion:1,oogPackages,oogDetails:''};assert.deepEqual(shippingCargo(oog,'SEA').oogPackages,oogPackages);
 assert.deepEqual(transportSnapshot({mode:'SEA',data:{...oog,oogPackages:oogPackages.map(row=>({...row,privateCost:'secret'}))}}).data.oogPackages,oogPackages);
 for(const patch of [{oogPackages:[]},{oogPackages:[{...oogPackages[0],lengthM:''}]},{oogPackages:[{...oogPackages[0],widthM:'0'}]},{oogPackages:[{...oogPackages[0],heightM:'-1'}]},{oogPackages:[{...oogPackages[0],quantity:'1.5'}]},{oogSchemaVersion:2},{oogSchemaVersion:undefined}])assert.throws(()=>shippingCargo({...oog,...patch},'SEA'),/SHIPPING_CARGO_INVALID/);
 assert.deepEqual(shippingCargo({...oog,outOfGauge:false,oogPackages:[{lengthM:''}]},'SEA').oogPackages,[]);
 const {validateOogTransition}=require('../backend/dist/services/shippingCargo');
 const nonOog={...oog,containers:[{size:'40',type:'HQ',count:'1'}]};assert.throws(()=>validateOogTransition(nonOog),/SHIPPING_CARGO_INVALID/);assert.doesNotThrow(()=>validateOogTransition(nonOog,nonOog));assert.throws(()=>validateOogTransition({...nonOog,containers:[{size:'20',type:'DC',count:'1'}]},nonOog),/SHIPPING_CARGO_INVALID/);for(const type of ['OT','FR'])assert.doesNotThrow(()=>validateOogTransition({...oog,containers:[{size:'40',type,count:'1'}]}));assert.throws(()=>validateOogTransition(shippingCargo(fcl,'SEA')),/SHIPPING_CARGO_INVALID/);assert.doesNotThrow(()=>validateOogTransition(shippingCargo(fcl,'SEA'),{outOfGauge:true}));assert.throws(()=>validateOogTransition(shippingCargo(fcl,'SEA'),{outOfGauge:true,oogSchemaVersion:1}),/SHIPPING_CARGO_INVALID/);
 const many=transportSnapshot({mode:'SEA',data:{...fcl,containers:Array.from({length:50},()=>({size:'40',type:'HQ',count:'1'}))}});assert.equal(many.data.containerCount,'50');assert.ok(many.data.containerType.length>40);assert.equal(transportSnapshot(many).data.containerCount,'50');
 assert.throws(()=>shippingCargo({...fcl,containers:[{size:'30',type:'DC',count:'1'}]},'SEA'),/SHIPPING_CARGO_INVALID/);
 const snapshot=transportSnapshot({mode:'SEA',data:{...fcl,shipperParty:{id:999,orgId:44,name:'THE SAN',address:'Factory',privateMargin:999},customerRole:'shipper',notifySameAsConsignee:true,consignee:'Buyer',consigneeParty:{name:'Buyer',privateCost:999},internalCost:'secret'}});
 assert.deepEqual(snapshot.data.shipperParty,{name:'THE SAN',address:'Factory'});assert.deepEqual(snapshot.data.notifyParty,{name:'Buyer'});assert.equal(snapshot.data.internalCost,undefined);
 assert.deepEqual(shippingCargo({cargo:'Historical'},'SEA'),{});
});

test('SR declared totals survive FCL and measured cargo snapshots without being replaced by measurements',()=>{
 const summary={cargoSchemaVersion:1,cargo:'Cotton Shirts',quantity:'77',unit:'CTN',weightKg:'1040',cbm:'5.440000'};
 const fcl={...summary,shipmentType:'FCL',containers:[{size:'20',type:'DC',count:'1'}],outOfGauge:false,hsCode:'610910'};
 const parsed=shippingCargo(fcl,'SEA');for(const key of ['quantity','unit','weightKg','cbm','hsCode'])assert.equal(parsed[key],fcl[key]);
 assert.equal(transportSnapshot({mode:'SEA',data:fcl}).data.cbm,'5.440000');
 for(const mode of ['SEA','AIR','ROAD']){
  const data={...summary,shipmentType:mode==='SEA'?'LCL':mode,packages:[{quantity:'2',lengthM:'1',widthM:'1',heightM:'1'}]};
  assert.equal(shippingCargo(data,mode).quantity,'77');assert.equal(shippingCargo(data,mode).cbm,'5.440000');
  assert.deepEqual(shippingCargo({...data,packages:[]},mode).packages,[]);
  assert.throws(()=>shippingCargo({...data,packages:[{quantity:'1',lengthM:'1000000',widthM:'1000000',heightM:'1000000'}]},mode),/SHIPPING_CARGO_INVALID/);
 }
 for(const patch of [{quantity:'1.5'},{weightKg:'-1'},{cbm:'NaN'},{unit:'X'.repeat(31)}])assert.throws(()=>shippingCargo({...fcl,...patch},'SEA'),/SHIPPING_CARGO_INVALID/);
 const missing={...summary,unit:'',shipmentType:'AIR',packages:[]};assert.throws(()=>shippingCargo(missing,'AIR'),/SHIPPING_CARGO_INVALID/);
});
test('real company/customer-scoped presets, FK guards, soft deletion, audit and cargo persistence',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),orgId=s.company.id,actorId=s.people.admin.id,scope={orgId,actorId,org:{type:'SERVICE'}};
  const oldProjection=(await db.$queryRawUnsafe("SELECT baro_shipping_projection('SEA','DRAFT',$1::jsonb) AS value",JSON.stringify({cargo:'Historical',shipperParty:{name:'PRIVATE LEGACY PARTY'}})))[0].value;assert.equal(oldProjection.data.shipperParty,undefined);
  const publicProjection=(await db.$queryRawUnsafe("SELECT baro_shipping_projection('SEA','DRAFT',$1::jsonb) AS value",JSON.stringify({cargoSchemaVersion:1,cargo:'Public request',shipperParty:{name:'THE SAN',internalMargin:999,id:123}})))[0].value;assert.deepEqual(publicProjection.data.shipperParty,{name:'THE SAN'});
  const id=randomUUID(),input={id,customerId:s.vendor.id,kind:'PARTY',label:'THE SAN consignee',partyId:s.vendor.id,data:{name:'THE SAN',address:'Factory',phone:'123',privateMargin:999}};
  const saved=await saveShippingPreset(db,scope,input);assert.equal(saved.version,1);assert.equal(saved.data.name,undefined);assert.equal((await saveShippingPreset(db,scope,input)).id,id);
  const rows=await listShippingPresets(db,scope,s.vendor.id,'PARTY');assert.equal(rows.length,1);assert.equal(rows[0].partyId,s.vendor.id);assert.equal(rows[0].data.privateMargin,undefined);
  const other=await db.organization.create({data:{name:'Another customer',type:'MATERIAL_SUPPLIER',ownerOrgId:orgId}});
  assert.deepEqual(await listShippingPresets(db,scope,other.id,'PARTY'),[]);
  await assert.rejects(listShippingPresets(db,scope,s.other.id,'PARTY'),/FREIGHT_PARTY_SCOPE/);
  await assert.rejects(saveShippingPreset(db,scope,{...input,customerId:other.id,version:1}),/SHIPPING_NOT_FOUND/);
  await assert.rejects(db.$executeRawUnsafe('UPDATE "ShippingPreset" SET "customerId"=$1,version=version+1 WHERE id=$2',other.id,id),/SHIPPING_CHANGED/);
  const location={id:randomUUID(),customerId:s.vendor.id,kind:'LOCATION',label:'BARO warehouse',data:{address:'Hanoi warehouse'}};
  await saveShippingPreset(db,scope,{...location,data:{address:'HANOI WAREHOUSE'}});assert.equal((await listShippingPresets(db,scope,s.vendor.id,'LOCATION'))[0].data.address,'Hanoi Warehouse');
  const same=await saveShippingPreset(db,scope,{...location,id:randomUUID(),data:{address:'HANOI WAREHOUSE'}});assert.equal(same.id,location.id);
  assert.equal((await listShippingPresets(db,scope,s.vendor.id,'LOCATION')).length,1);
  assert.equal(await db.freightAudit.count({where:{orgId,entity:'shipping-presets',sourceId:location.id}}),1);
  const updatedLocation=await saveShippingPreset(db,scope,{...location,version:1,label:'Main warehouse',data:{address:'Hanoi warehouse',contactName:'KIM',phone:'+84 123',privateCost:'secret'}});
  assert.equal(updatedLocation.version,2);assert.deepEqual(updatedLocation.data,{address:'Hanoi Warehouse',contactName:'Kim',phone:'+84 123'});
  assert.equal((await saveShippingPreset(db,scope,{...location,version:1,label:'Main warehouse',data:updatedLocation.data})).version,2,'same payload retry is idempotent');
  await assert.rejects(saveShippingPreset(db,scope,{...location,version:1,data:{address:'Stale update'}}),/SHIPPING_CHANGED/);
  await assert.rejects(saveShippingPreset(db,scope,{...location,version:2,data:{address:'Warehouse',phone:123}}),/SHIPPING_INVALID/);
  const routeData={origin:'Hanoi warehouse',destination:'Buyer warehouse',workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'},routeLocations:{ORIGIN_DOOR:'Hanoi warehouse',DESTINATION_DOOR:'Buyer warehouse'},routeLocationDetails:{ORIGIN_DOOR:{label:'Main warehouse',contactName:'Kim',phone:'+84 123',privateCost:'secret'}}};
  const routeJob=await saveFreight(db,orgId,actorId,'jobs',{clientKey:randomUUID(),mode:'ROAD',customerId:s.vendor.id,data:routeData});
  const summaryData={...routeData,cargoSchemaVersion:1,shipmentType:'ROAD',cargo:'Cotton Shirts',hsCode:'610910',quantity:'77',unit:'CTN',weightKg:'1040',cbm:'5.440000',packages:[]};
  const summaryJob=await saveFreight(db,orgId,actorId,'jobs',{clientKey:randomUUID(),mode:'ROAD',customerId:s.vendor.id,data:summaryData});
  for(const key of ['cargo','quantity','unit','weightKg','cbm','hsCode']){assert.equal(summaryJob.data[key],summaryData[key]);assert.equal(summaryJob.requestSnapshot.data[key],summaryData[key]);}
  const countryMigration=require('../backend/scripts/migrate-entity-profiles').migrations().find(row=>row.version==='20261122010000_shipping_location_country');
  await f.pg.exec(countryMigration.sql);await f.pg.exec(countryMigration.sql);
  const countryData={...routeData,routeLocationDetails:{ORIGIN_DOOR:{...routeData.routeLocationDetails.ORIGIN_DOOR,country:'VN'}}};
  const countryJob=await saveFreight(db,orgId,actorId,'jobs',{clientKey:randomUUID(),mode:'ROAD',customerId:s.vendor.id,data:countryData});
  assert.equal(countryJob.data.routeLocationDetails.ORIGIN_DOOR.country,'VN');
  assert.equal(countryJob.requestSnapshot.data.routeLocationDetails.ORIGIN_DOOR.country,'VN');
  assert.equal(transportSnapshot(countryJob).data.routeLocationDetails.ORIGIN_DOOR.country,'VN');
  const countryPreset=await saveShippingPreset(db,scope,{id:randomUUID(),customerId:s.vendor.id,kind:'LOCATION',label:'Vietnam',data:{address:'Hanoi',country:'VN',phone:'0123'}});
  assert.equal(countryPreset.data.country,'VN');
  await assert.rejects(saveShippingPreset(db,scope,{id:randomUUID(),customerId:s.vendor.id,kind:'LOCATION',label:'Invalid',data:{address:'Hanoi',country:'INVALID'}}),/SHIPPING_INVALID/);
  await saveShippingPreset(db,scope,{id:countryPreset.id,customerId:s.vendor.id,version:1},true);
  const contact={label:'Main warehouse',contactName:'Kim',phone:'+84 123'};
  assert.deepEqual(routeJob.data.routeLocationDetails.ORIGIN_DOOR,contact);assert.deepEqual(routeJob.requestSnapshot.data.routeLocationDetails.ORIGIN_DOOR,contact);assert.deepEqual(transportSnapshot(routeJob).data.routeLocationDetails.ORIGIN_DOOR,contact);
  const contactProjection=(await db.$queryRawUnsafe("SELECT baro_shipping_projection('ROAD','DRAFT',$1::jsonb) AS value",JSON.stringify(routeData)))[0].value;assert.deepEqual(contactProjection.data.routeLocationDetails.ORIGIN_DOOR,{...contact,label:'Main warehouse'});
  const contactMigration=require('../backend/scripts/migrate-entity-profiles').migrations().find(row=>row.version==='20261114060000_shipping_address_contacts');await f.pg.exec(contactMigration.sql);await f.pg.exec(contactMigration.sql);
  await saveShippingPreset(db,scope,{id:location.id,customerId:s.vendor.id,version:2},true);assert.deepEqual(await listShippingPresets(db,scope,s.vendor.id,'LOCATION'),[]);
  assert.deepEqual((await db.freightJob.findUnique({where:{id:routeJob.id}})).data.routeLocationDetails.ORIGIN_DOOR,contact);assert.equal(await db.freightAudit.count({where:{orgId,entity:'shipping-presets',sourceId:location.id}}),3);
  const deleted=await saveShippingPreset(db,scope,{id,customerId:s.vendor.id,version:1},true);assert.equal(deleted.version,2);assert.deepEqual(await listShippingPresets(db,scope,s.vendor.id,'PARTY'),[]);
  assert.ok((await db.$queryRawUnsafe('SELECT "deletedAt" FROM "ShippingPreset" WHERE id=$1',id))[0].deletedAt);assert.equal(await db.freightAudit.count({where:{orgId,entity:'shipping-presets',sourceId:id}}),2);
  await assert.rejects(db.$executeRawUnsafe('DELETE FROM "ShippingPreset" WHERE id=$1',id),/SHIPPING_HISTORY_IMMUTABLE/);
  const cargo={cargoSchemaVersion:1,cargo:'Garments',shipmentType:'LCL',weightKg:'100',packages:[{quantity:'2',lengthM:'1.2',widthM:'0.5',heightM:'0.3'}]};
  await assert.rejects(saveFreight(db,orgId,actorId,'jobs',{clientKey:randomUUID(),mode:'SEA',customerId:s.vendor.id,data:{...cargo,shipperId:s.vendor.id,consigneeId:s.vendor.id}}),/SHIPPING_PARTIES_OVERLAP/);
  const job=await saveFreight(db,orgId,actorId,'jobs',{clientKey:randomUUID(),mode:'SEA',customerId:s.vendor.id,data:{...cargo,shipperId:s.vendor.id,shipperParty:{name:'UNWANTED DOCUMENT NAME',address:'Shipping address'},consigneeParty:{name:'Unlinked document consignee',address:'Address'}}});assert.equal(job.data.cbm,'0.360000');assert.equal(job.data.shipperParty.name,s.vendor.name);assert.equal(job.data.shipperParty.address,'Shipping address');assert.ok(!job.data.shipper.includes('UNWANTED DOCUMENT NAME'));assert.equal(job.data.consigneeParty.name,'Unlinked document consignee');assert.equal(job.data.consigneeId,undefined);
  const nameMigration=require('../backend/scripts/migrate-entity-profiles').migrations().find(row=>row.version==='20261114070000_shipping_party_company_name');
  const before=await db.$queryRawUnsafe('SELECT data,"requestSnapshot" FROM "FreightJob" WHERE id=$1',job.id);await f.pg.exec(nameMigration.sql);await f.pg.exec(nameMigration.sql);assert.deepEqual(await db.$queryRawUnsafe('SELECT data,"requestSnapshot" FROM "FreightJob" WHERE id=$1',job.id),before);
  const directId=randomUUID();await db.$executeRawUnsafe('INSERT INTO "ShippingPreset"(id,"orgId","customerId",kind,label,data,"partyId","createdByEmployeeId","updatedByEmployeeId") VALUES($1,$2,$3,\'PARTY\',\'Contact only\',$4::jsonb,$3,$5,$5)',directId,orgId,s.vendor.id,JSON.stringify({name:'UNWANTED DOCUMENT NAME',address:'Direct address'}),actorId);assert.deepEqual((await db.$queryRawUnsafe('SELECT data FROM "ShippingPreset" WHERE id=$1',directId))[0].data,{address:'Direct address'});
  const addressBookMigration=require('../backend/scripts/migrate-entity-profiles').migrations().find(row=>row.version==='20261114080000_shipping_party_addressbook');
  await f.pg.exec(addressBookMigration.sql);await f.pg.exec(addressBookMigration.sql);
  const organizationsBeforeParty=await db.organization.count();
  const thirdParty={id:randomUUID(),customerId:s.vendor.id,kind:'PARTY',label:'Repeat recipient',data:{name:'Third party recipient',country:'VN',address:'Delivery address',contactName:'Kim',phone:'123',email:'recipient@example.test',privateCost:'secret'}};
  const thirdSaved=await saveShippingPreset(db,scope,thirdParty);assert.equal(thirdSaved.data.country,'VN');assert.equal(thirdSaved.partyId,null);assert.equal(thirdSaved.data.name,'THIRD PARTY RECIPIENT');assert.equal(thirdSaved.data.privateCost,undefined);assert.equal((await saveShippingPreset(db,scope,thirdParty)).version,1);
  assert.equal(await db.organization.count(),organizationsBeforeParty,'customer-owned parties do not create general counterparties or SaaS organizations');
  assert.equal((await listShippingPresets(db,scope,other.id,'PARTY')).length,0,'third party is private to the selected customer');
  await assert.rejects(saveShippingPreset(db,scope,{...thirdParty,id:randomUUID(),partyId:s.other.id}),/FREIGHT_PARTY_SCOPE/);
  const thirdJob=await saveFreight(db,orgId,actorId,'jobs',{clientKey:randomUUID(),mode:'SEA',customerId:s.vendor.id,data:{...cargo,shipperId:s.vendor.id,customerRole:'shipper',consigneeParty:thirdSaved.data}});
  assert.equal(thirdJob.data.consigneeParty.country,'VN');assert.equal(thirdJob.data.consigneeId,undefined);assert.equal(thirdJob.data.consigneeParty.name,'THIRD PARTY RECIPIENT');assert.equal(thirdJob.requestSnapshot.data.consigneeParty.name,'THIRD PARTY RECIPIENT');
  await saveShippingPreset(db,scope,{...thirdParty,version:1,data:{...thirdParty.data,name:'Changed recipient'}});
  assert.equal((await db.freightJob.findUnique({where:{id:thirdJob.id}})).data.consigneeParty.name,'THIRD PARTY RECIPIENT');
  await saveShippingPreset(db,scope,{id:thirdParty.id,customerId:s.vendor.id,version:2},true);
  assert.equal((await db.freightJob.findUnique({where:{id:thirdJob.id}})).requestSnapshot.data.consigneeParty.name,'THIRD PARTY RECIPIENT');
  const linkedSaved=await saveShippingPreset(db,scope,{...thirdParty,id:randomUUID(),partyId:s.vendor.id});assert.equal(linkedSaved.data.name,undefined,'linked company name is never overridden');
  await f.pg.exec(addressBookMigration.sql);assert.deepEqual(await db.$queryRawUnsafe('SELECT data,"requestSnapshot" FROM "FreightJob" WHERE id=$1',job.id),before);
  const oogPackages=[{quantity:'2',lengthM:'12.5',widthM:'3.2',heightM:'3.5'}],oogData={cargoSchemaVersion:1,cargo:'Oversized machinery',shipmentType:'FCL',containers:[{size:'40',type:'FR',count:'2'}],outOfGauge:true,oogSchemaVersion:1,oogPackages,oogDetails:''};
  const oogJob=await saveFreight(db,orgId,actorId,'jobs',{clientKey:randomUUID(),mode:'SEA',customerId:s.vendor.id,data:oogData});assert.deepEqual(oogJob.data.oogPackages,oogPackages);assert.deepEqual(oogJob.requestSnapshot.data.oogPackages,oogPackages);assert.deepEqual(transportSnapshot(oogJob).data.oogPackages,oogPackages);
  await assert.rejects(saveFreight(db,orgId,actorId,'jobs',{clientKey:randomUUID(),mode:'SEA',customerId:s.vendor.id,data:{...oogData,oogSchemaVersion:undefined,oogPackages:undefined,oogDetails:'Text alone cannot create a new OOG job'}}),/SHIPPING_CARGO_INVALID/);
  const projection=(await db.$queryRawUnsafe("SELECT baro_shipping_projection('SEA','DRAFT',$1::jsonb) AS value",JSON.stringify({...oogData,oogPackages:oogPackages.map(row=>({...row,privateMargin:'secret'}))})))[0].value;assert.deepEqual(projection.data.oogPackages,oogPackages);
  const migrationOog=require('../backend/scripts/migrate-entity-profiles').migrations().find(row=>row.version==='20261114040000_shipping_oog_dimensions');await f.pg.exec(migrationOog.sql);await f.pg.exec(migrationOog.sql);assert.deepEqual((await db.$queryRawUnsafe('SELECT "requestSnapshot" FROM "FreightJob" WHERE id=$1',oogJob.id))[0].requestSnapshot,oogJob.requestSnapshot);
  await db.organization.update({where:{id:orgId},data:{type:'BRAND'}});const own={...scope,org:{type:'BRAND'}};
  const ownPreset={id:randomUUID(),customerId:orgId,kind:'PARTY',label:'Brand buyer',data:{name:'Buyer'}};await saveShippingPreset(db,own,ownPreset);assert.equal((await listShippingPresets(db,own,orgId,'PARTY')).length,1);await assert.rejects(listShippingPresets(db,own,s.vendor.id,'PARTY'),/SHIPPING_ACCESS_DENIED/);
  const migration=require('../backend/scripts/migrate-entity-profiles').migrations().find(row=>row.version==='20261113070000_shipping_editor_presets');await f.pg.exec(migration.sql);await f.pg.exec(migration.sql);assert.equal((await listShippingPresets(db,own,orgId,'PARTY')).length,1);
 }finally{await f.close();}
});

test('express cargo requires quantity, unit and weights while dimensions are optional and snapshots retain C.W.',()=>{
 const data={cargoSchemaVersion:1,expressCargoVersion:1,transportService:'EXPRESS',cargo:'Garments',shipmentType:'AIR',unit:'CTN',weightKg:'5',chargeableWeightKg:'6',packages:[{quantity:'2',lengthM:'',widthM:'',heightM:''}]};
 const cargo=shippingCargo(data,'AIR');assert.equal(cargo.cbm,'');assert.equal(cargo.quantity,'2');assert.equal(cargo.unit,'CTN');assert.equal(cargo.chargeableWeightKg,'6');
 for(const patch of [{unit:''},{weightKg:''},{chargeableWeightKg:'0'},{packages:[{quantity:'0'}]},{packages:[{quantity:'2',lengthM:'-1'}]}])assert.throws(()=>shippingCargo({...data,...patch},'AIR'),/SHIPPING_CARGO_INVALID/);
 assert.equal(shippingCargo({...data,chargeableWeightKg:''},'AIR').chargeableWeightKg,undefined);
 const request={...data,quantity:'3',packages:[],chargeableWeightKg:'',pickupScheduledAt:'2026-12-31T14:30',courierRefs:[{carrier:'DHL',trackingNumber:'001aB'}]};
 const snapshot=transportSnapshot({mode:'AIR',service:'EXPRESS',data:request});
 assert.equal(snapshot.data.courierRefs[0].trackingNumber,'001aB');
 assert.equal(snapshot.data.pickupScheduledAt,request.pickupScheduledAt);
 assert.equal(snapshot.data.quantity,'3');
 assert.throws(()=>shippingCargo({...request,pickupScheduledAt:'2026-02-31T11:10'},'AIR'),/SHIPPING_CARGO_INVALID/);
 const measured={...data,packages:[{quantity:'2',lengthM:'1',widthM:'0.5',heightM:'0.3'}]};assert.equal(shippingCargo(measured,'AIR').cbm,'0.300000');
 assert.equal(transportSnapshot({mode:'AIR',service:'EXPRESS',data}).data.chargeableWeightKg,'6');
 assert.deepEqual(shippingCargo({...data,expressCargoVersion:undefined,packages:measured.packages},'AIR').packages,measured.packages);
 assert.throws(()=>shippingCargo({...data,transportService:'GENERAL'},'AIR'),/SHIPPING_CARGO_INVALID/);
});
