import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {classifyLogistics} from './helpers/logistics-classification.mjs';
const require=createRequire(import.meta.url);
const {logisticsStageKeys}=require('../backend/dist/services/logisticsStageIndustries');
const {saveFreight,freightOptions}=require('../backend/dist/services/freightOperations');
const {saveJobOperationDetails}=require('../backend/dist/services/freightJobWorkflow');
const {jobOptions}=require('../backend/dist/services/freightJobs');

test('registered logistics industries define sea, air, road and forwarding capabilities',()=>{
 assert.deepEqual(logisticsStageKeys({code:'SHIPPING_LINE'}),['mainCarriage:SEA']);
 assert.deepEqual(logisticsStageKeys({code:'AIRLINE'}),['mainCarriage:AIR']);
 assert.ok(logisticsStageKeys({code:'TRUCK'}).includes('pickup:*'));
 assert.ok(!logisticsStageKeys({code:'TRUCK'}).includes('mainCarriage:SEA'));
 assert.ok(logisticsStageKeys({code:'FWD'}).includes('originHandling:*'));
 assert.ok(logisticsStageKeys({code:'FWD'}).includes('mainCarriage:*'));
 assert.deepEqual(logisticsStageKeys({code:'CUSTOM',nameKo:'선사'}),['mainCarriage:SEA']);
 assert.deepEqual(logisticsStageKeys({code:'UNKNOWN',nameEn:'Other Industry'}),[]);
});

test('server checks actual company classifications for new assignments and preserves historical assignments',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  await classifyLogistics(db,org,s.vendor.id,'SHIPPING_LINE');await classifyLogistics(db,org,org,'FWD');
  let job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{incoterms:'CIF',cargo:'Cargo'}});
  const input=fields=>({version:job.version,requestId:randomUUID(),fields});
  await assert.rejects(saveJobOperationDetails(db,org,actor,job.id,input({stagePartners:{pickup:s.vendor.id}})),/FREIGHT_PARTY_SCOPE/);
  job=await saveJobOperationDetails(db,org,actor,job.id,input({stagePartners:{mainCarriage:s.vendor.id,pickup:org}}));
  const rows=await freightOptions(db,org,actor),vendor=rows.find(row=>row.id===s.vendor.id);
  assert.equal(vendor.logisticsIndustries[0].code,'SHIPPING_LINE');assert.deepEqual(vendor.logisticsIndustries[0].stageKeys,['mainCarriage:SEA']);
  assert.equal((await jobOptions(db,org,actor)).forwarder.logisticsIndustries[0].code,'FWD');
  const airJob=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'AIR',data:{incoterms:'FCA'}});
  await assert.rejects(saveJobOperationDetails(db,org,actor,airJob.id,{version:airJob.version,requestId:randomUUID(),fields:{stagePartners:{mainCarriage:s.vendor.id}}}),/FREIGHT_PARTY_SCOPE/);
  const airline=await db.organization.create({data:{name:'Airline',ownerOrgId:org,type:'LOGISTICS_PROVIDER'}});await classifyLogistics(db,org,airline.id,'AIRLINE');
  const assignedAir=await saveJobOperationDetails(db,org,actor,airJob.id,{version:airJob.version,requestId:randomUUID(),fields:{stagePartners:{mainCarriage:airline.id}}});assert.equal(assignedAir.stagePartners.mainCarriage,airline.id);
  await assert.rejects(saveJobOperationDetails(db,org,actor,job.id,input({stagePartners:{mainCarriage:airline.id}})),/FREIGHT_PARTY_SCOPE/);
  await db.settingServiceDefault.update({where:{code:'SHIPPING_LINE'},data:{isActive:false}});
  job=await saveJobOperationDetails(db,org,actor,job.id,input({cargo:'Keep saved partner',stagePartners:{mainCarriage:s.vendor.id,pickup:org}}));
  assert.equal(job.stagePartners.mainCarriage,s.vendor.id);
  await classifyLogistics(db,org,s.vendor.id,'TRUCK');
  job=await saveJobOperationDetails(db,org,actor,job.id,input({stagePartners:{mainCarriage:s.vendor.id,pickup:s.vendor.id}}));
  assert.equal(job.stagePartners.pickup,s.vendor.id);
  const other=await db.organization.create({data:{name:'Unclassified company',ownerOrgId:org,type:'LOGISTICS_PROVIDER'}});
  await assert.rejects(saveJobOperationDetails(db,org,actor,job.id,input({stagePartners:{delivery:other.id}})),/FREIGHT_PARTY_SCOPE/);
 }finally{await f.close();}
});
