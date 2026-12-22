import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {saveShippingPreset,listShippingPresets}=require('../backend/dist/services/shippingPresets');
const {saveFreight}=require('../backend/dist/services/freightOperations');

test('private CNEE owns multiple facilities, isolated from SHPR and legacy places with versioned retries',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),scope={orgId:s.company.id,actorId:s.people.admin.id,org:s.company};
  const party=async name=>saveShippingPreset(db,scope,{id:randomUUID(),customerId:s.vendor.id,kind:'PARTY',label:name,data:{name,address:'Office Road'}});
  const cnee=await party('THAI HIEN'),shpr=await party('JUNG IL');
  const facility=(owner,label,address)=>({id:randomUUID(),customerId:s.vendor.id,kind:'LOCATION',label,locationOwner:{presetId:owner.id},data:{address,contactName:'Contact',phone:'123'}});
  const firstInput=facility(cnee,'FACTORY ONE','1 Factory Road'),first=await saveShippingPreset(db,scope,firstInput);
  const second=await saveShippingPreset(db,scope,facility(cnee,'WAREHOUSE TWO','2 Warehouse Road'));
  const other=await saveShippingPreset(db,scope,facility(shpr,'FACTORY ONE','1 Factory Road'));
  const legacy=await saveShippingPreset(db,scope,{id:randomUUID(),customerId:s.vendor.id,kind:'LOCATION',label:'LEGACY',data:{address:'Old Road'}});
  assert.deepEqual((await listShippingPresets(db,scope,s.vendor.id,'LOCATION',{presetId:cnee.id})).map(row=>row.id).sort(),[first.id,second.id].sort());
  assert.deepEqual((await listShippingPresets(db,scope,s.vendor.id,'LOCATION',JSON.stringify({presetId:shpr.id}))).map(row=>row.id),[other.id]);
  assert.equal((await saveShippingPreset(db,scope,{...firstInput,id:randomUUID()})).id,first.id);
  const update={...firstInput,version:first.version,data:{...firstInput.data,address:'Updated Road'}};
  const edited=await saveShippingPreset(db,scope,update);
  assert.equal(edited.id,first.id);assert.equal(edited.version,first.version+1);
  assert.equal((await saveShippingPreset(db,scope,update)).version,edited.version);
  await assert.rejects(saveShippingPreset(db,scope,{...update,version:edited.version,locationOwner:{presetId:shpr.id}}),/SHIPPING_CHANGED/);
  await assert.rejects(saveShippingPreset(db,scope,{id:cnee.id,customerId:s.vendor.id,version:cnee.version},true),/SHIPPING_LOCATION_OWNER_IN_USE/);
  await assert.rejects(listShippingPresets(db,{...scope,orgId:s.other.id},s.vendor.id,'LOCATION',{presetId:cnee.id}));
  const job=await saveFreight(db,scope.orgId,scope.actorId,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{origin:'Origin',destination:'Destination',shipper:'Sender',consigneeParty:{name:'THAI HIEN',presetId:cnee.id,address:'Office Road'}}});
  assert.equal(job.data.consigneeParty.presetId,cnee.id);
  const before=await db.freightJob.findUnique({where:{id:job.id}});
  const migration=readFileSync('backend/prisma/migrations/20261222010000_shipping_location_owners/migration.sql','utf8');
  await f.pg.exec(migration);await f.pg.exec(migration);
  assert.deepEqual(await db.freightJob.findUnique({where:{id:job.id}}),before);
  assert.equal((await db.$queryRawUnsafe('SELECT "ownerPresetId" FROM "ShippingPreset" WHERE id=$1',legacy.id))[0].ownerPresetId,null);
 }finally{await f.close();}
});

test('new facility explicitly registers its private party once; reads never create a source',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),scope={orgId:s.company.id,actorId:s.people.admin.id,org:s.company};
  const owner={name:'NEW CNEE',businessNumber:'001-23',address:'Office Road',country:'VN'},before=await db.organization.count();
  assert.deepEqual(await listShippingPresets(db,scope,s.vendor.id,'LOCATION',owner),[]);
  assert.equal((await listShippingPresets(db,scope,s.vendor.id,'PARTY')).length,0);
  const input={id:randomUUID(),customerId:s.vendor.id,kind:'LOCATION',label:'FACTORY',locationOwner:owner,data:{address:'Factory Road'}};
  const saved=await saveShippingPreset(db,scope,input);
  assert.ok(saved.ownerPresetId);assert.equal(saved.partyId,null);
  assert.equal((await saveShippingPreset(db,scope,input)).id,saved.id);
  assert.equal((await listShippingPresets(db,scope,s.vendor.id,'PARTY')).length,1);
  assert.equal((await listShippingPresets(db,scope,s.vendor.id,'LOCATION',owner))[0].id,saved.id);
  assert.equal((await listShippingPresets(db,scope,s.vendor.id,'LOCATION',{name:owner.name,address:owner.address}))[0].id,saved.id,'legacy public party snapshots may omit country and tax code');
  assert.equal(await db.organization.count(),before);
  const registered=await saveShippingPreset(db,scope,{...input,id:randomUUID(),locationOwner:{id:s.vendor.id}});
  assert.equal(registered.partyId,s.vendor.id);assert.equal(registered.ownerPresetId,null);
  assert.equal((await listShippingPresets(db,scope,s.vendor.id,'LOCATION',{id:s.vendor.id}))[0].id,registered.id);
  await assert.rejects(saveShippingPreset(db,scope,{...input,id:randomUUID(),locationOwner:{presetId:'forged-owner'}}),/SHIPPING_ACCESS_DENIED/);
  const grades=await db.employeeGradeSet.create({data:{orgId:s.other.id,code:'DIR',name:'Directory Grades'}});
  const grade=await db.employeeGrade.create({data:{orgId:s.other.id,setId:grades.id,code:'ADMIN',name:'Admin',nameKo:'Admin',nameEn:'Admin',nameVi:'Admin',sortOrder:1}});
  await db.employee.create({data:{orgId:s.other.id,gradeId:grade.id,name:'Directory Admin',email:randomUUID()+'@example.test',orgRole:'ADMIN',status:'ACTIVE'}});
  const remoteBefore=await db.organization.findUnique({where:{id:s.other.id}});
  const remote=await saveShippingPreset(db,scope,{...input,id:randomUUID(),locationOwner:{id:s.other.id}});
  assert.equal(remote.partyId,s.other.id);
  assert.equal((await listShippingPresets(db,scope,s.vendor.id,'LOCATION',{id:s.other.id}))[0].id,remote.id);
  assert.deepEqual(await db.organization.findUnique({where:{id:s.other.id}}),remoteBefore);
  await assert.rejects(require('../backend/dist/services/freightOperations').scopedParty(db,scope.orgId,s.other.id),/FREIGHT_PARTY_SCOPE/);

 }finally{await f.close();}
});
