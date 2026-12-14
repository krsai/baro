import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {shippingListCargo} from '../frontend/src/utils/shippingListCargo.mjs';
const require=createRequire(import.meta.url),{shippingTrucks}=require('../backend/dist/services/shippingTrucks');
test('FCL aggregates identical types and counts other equipment, preserving saved data',()=>{
 const job={mode:'SEA',data:{shipmentType:'FCL',containers:[{size:'40',type:'HQ',count:'3'},{size:'20',type:'DC',count:'2'},{size:'20',type:'DC',count:'3'}]}},before=structuredClone(job);
 assert.equal(shippingListCargo(job),'5x20\'DC 외 3대');assert.deepEqual(job,before);
 assert.equal(shippingListCargo({...job,data:{...job.data,workDetails:{containers:[{size:'40',type:'RF',count:'7'}]}}}),"7x40'RF");
});
test('LCL, air and express use their explicit totals without inferring missing CWT',()=>{
 assert.equal(shippingListCargo({mode:'SEA',data:{shipmentType:'LCL',cbm:'12.3456'}}),'12.3456 CBM');
 for(const job of [{mode:'AIR'},{mode:'AIR',service:'EXPRESS'}]){
  assert.equal(shippingListCargo({...job,data:{chargeableWeightKg:'1500.25'}}),'1,500.25 CWT');
  assert.equal(shippingListCargo({...job,data:{weightKg:'100'}}),'—');
 }
 assert.equal(shippingListCargo({mode:'SEA',data:{shipmentType:'LCL',cbm:'0'}}),'0 CBM');
});
test('trucks select the most numerous capacity and translate remainder',()=>{
 const job={mode:'ROAD',data:{trucks:[{tonnage:'5',count:'2'},{tonnage:'10',count:'5'}]}};
 assert.equal(shippingListCargo(job),'5x10ton 외 2대');assert.equal(shippingListCargo(job,'en'),'5x10ton + 2 others');assert.equal(shippingListCargo(job,'vi'),'5x10ton và 2 xe khác');
 assert.equal(shippingListCargo({mode:'ROAD',data:{vehicleCount:'9'}}),'—');
});
test('truck payload validation rejects incomplete, invalid and excessive input',()=>{
 assert.deepEqual(shippingTrucks([{tonnage:'01.50',count:'02'}]),[{tonnage:'1.5',count:'2'}]);
 assert.deepEqual(shippingTrucks([]),[]);
 for(const value of [null,{},[{tonnage:'',count:'1'}],[{tonnage:'0',count:'1'}],[{tonnage:'5',count:'0'}],[{tonnage:'5',count:'1.5'}],[{tonnage:'5',count:'2',id:'other'}],Array(51).fill({tonnage:'5',count:'1'})])assert.throws(()=>shippingTrucks(value),/FREIGHT_INVALID_INPUT/);
});
test('truck operational save preserves source, enforces mode and revision and retries exactly',async()=>{
 const f=await changeApprovalFixture();try{
  const {saveFreight}=require('../backend/dist/services/freightOperations'),{saveJobOperationDetails}=require('../backend/dist/services/freightJobWorkflow');
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'ROAD',data:{incoterms:'FCA',cargo:'Original Cargo'}});
  const request={version:job.version,requestId:randomUUID(),fields:{trucks:[{tonnage:'10',count:'5'},{tonnage:'5',count:'2'}]}};
  const saved=await saveJobOperationDetails(db,org,actor,job.id,request);
  assert.deepEqual(saved.data.workDetails.trucks,request.fields.trucks);assert.equal(shippingListCargo(saved),'5x10ton 외 2대');assert.equal(saved.data.cargo,job.data.cargo);assert.deepEqual(saved.requestSnapshot,job.requestSnapshot);
  assert.equal((await saveJobOperationDetails(db,org,actor,job.id,request)).version,saved.version);
  await assert.rejects(saveJobOperationDetails(db,org,actor,job.id,{...request,requestId:randomUUID()}),/FREIGHT_CHANGED/);
  await assert.rejects(saveJobOperationDetails(db,org,999999,job.id,{...request,version:saved.version}),/ACTIVE_EMPLOYEE_REQUIRED/);
  const air=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'AIR',data:{cargo:'Air cargo'}});
  await assert.rejects(saveJobOperationDetails(db,org,actor,air.id,{...request,version:air.version}),/FREIGHT_INVALID_INPUT/);
 }finally{await f.close();}
});
