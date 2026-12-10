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
const {jobDetail}=require('../backend/dist/services/freightJobs');
const {saveShippingCharge,shippingCharges}=require('../backend/dist/services/shippingRequests');
const {submitShippingFinancialDocument}=require('../backend/dist/services/shippingFinancialDocuments');
const {issueShippingSettlement}=require('../backend/dist/services/shippingSettlementIssue');
const {linkShippingCharge}=require('../backend/dist/services/shippingChargeDocuments');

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

test('only purchase settlements require saved stage partners and used partners cannot be fully removed',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const second=await db.organization.create({data:{name:'Second Trucker',ownerOrgId:org,type:'LOGISTICS_PROVIDER'}});
  for(const id of [s.vendor.id,second.id])await classifyLogistics(db,org,id,'TRUCK');
  let job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{incoterms:'CIF'}});
  const charge={id:randomUUID(),direction:'PURCHASE',partyId:s.vendor.id,billId:null,description:'Trucking',currencyCode:'USD',amount:'20',quantity:'1',unitPrice:'20'};
  await assert.rejects(saveShippingCharge(db,org,actor,job.id,charge),/SHIPPING_PURCHASE_PARTNER_REQUIRED/);
  await saveShippingCharge(db,org,actor,job.id,{...charge,id:randomUUID(),direction:'SALES'});
  job=await saveJobOperationDetails(db,org,actor,job.id,{version:job.version,requestId:randomUUID(),fields:{stagePartnerIds:{pickup:[s.vendor.id,second.id]}}});
  assert.deepEqual((await shippingCharges(db,org,actor,job.id)).purchasePartnerIds.sort(),[s.vendor.id,second.id].sort());
  const saved=await saveShippingCharge(db,org,actor,job.id,charge);assert.equal(saved.version,1);assert.equal((await saveShippingCharge(db,org,actor,job.id,charge)).version,1);
  await assert.rejects(saveJobOperationDetails(db,org,actor,job.id,{version:job.version,requestId:randomUUID(),fields:{stagePartnerIds:{pickup:[second.id]}}}),/FREIGHT_PARTNER_HAS_CHARGES/);
  job=await saveJobOperationDetails(db,org,actor,job.id,{version:job.version,requestId:randomUUID(),fields:{stagePartnerIds:{pickup:[second.id],delivery:[s.vendor.id]}}});assert.deepEqual(job.stagePartnerIds.delivery,[s.vendor.id]);
  assert.equal((await saveShippingCharge(db,org,actor,job.id,{...charge,version:1,partyId:second.id})).version,2);
  job=await saveJobOperationDetails(db,org,actor,job.id,{version:job.version,requestId:randomUUID(),fields:{stagePartnerIds:{pickup:[second.id]}}});assert.equal(job.stagePartnerIds.delivery,undefined);
  // Simulate a historical source whose original assignment is unavailable.
  await db.freightTransportTask.updateMany({where:{orgId:org,jobId:job.id},data:{partnerId:null}});
  assert.equal((await saveShippingCharge(db,org,actor,job.id,{...charge,version:2,partyId:second.id})).version,2);
  await assert.rejects(saveShippingCharge(db,org,actor,job.id,{...charge,version:2,partyId:second.id,description:'Changed historical purchase'}),/SHIPPING_PURCHASE_PARTNER_REQUIRED/);
  await assert.rejects(submitShippingFinancialDocument(db,org,actor,charge.id,'PURCHASE',{version:2,scheduledDate:'2026-12-15'}),/SHIPPING_PURCHASE_PARTNER_REQUIRED/);
  await assert.rejects(issueShippingSettlement(db,org,actor,job.id,charge.id,{version:2,clientKey:randomUUID()}),/SHIPPING_PURCHASE_PARTNER_REQUIRED/);
  const expenseCount=await db.expenseRequest.count();
  await assert.rejects(db.$transaction(tx=>linkShippingCharge(tx,org,{shippingChargeId:charge.id,shippingChargeVersion:2},'PURCHASE',{})),/SHIPPING_PURCHASE_PARTNER_REQUIRED/);
  assert.equal(await db.expenseRequest.count(),expenseCount);

 }finally{await f.close();}
});

test('optional multi-company stage assignments round-trip actual FKs, retries and own-company selection',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const second=await db.organization.create({data:{name:'Second Trucker',ownerOrgId:org,type:'LOGISTICS_PROVIDER'}});
  for(const id of [s.vendor.id,second.id])await classifyLogistics(db,org,id,'TRUCK');await classifyLogistics(db,org,org,'FWD');
  let job=await saveFreight(db,org,actor,'jobs',{clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{incoterms:'CIF'}});
  job=await saveJobOperationDetails(db,org,actor,job.id,{version:job.version,requestId:randomUUID(),fields:{cargo:'No partners yet'}});assert.deepEqual(job.stagePartnerIds,{});
  const request={version:job.version,requestId:randomUUID(),fields:{stagePartnerIds:{pickup:[s.vendor.id,second.id,org]}}};
  job=await saveJobOperationDetails(db,org,actor,job.id,request);assert.deepEqual(job.stagePartnerIds.pickup,[s.vendor.id,second.id,org]);
  assert.equal((await saveJobOperationDetails(db,org,actor,job.id,request)).version,job.version);
  const read=await jobDetail(db,org,actor,job.id);assert.deepEqual(read.stagePartnerIds.pickup,[s.vendor.id,second.id,org]);assert.equal(read.data.ownStagePartners.pickup,true);
  const tasks=await db.freightTransportTask.findMany({where:{orgId:org,jobId:job.id,partnerId:{not:null}}});assert.deepEqual(tasks.map(row=>row.partnerId).sort(),[s.vendor.id,second.id].sort());
  await assert.rejects(saveJobOperationDetails(db,org,actor,job.id,{version:job.version,requestId:randomUUID(),fields:{stagePartnerIds:{pickup:[s.vendor.id,s.vendor.id]}}}),/FREIGHT_INVALID_INPUT/);
  job=await saveJobOperationDetails(db,org,actor,job.id,{version:job.version,requestId:randomUUID(),fields:{stagePartnerIds:{}}});assert.deepEqual((await jobDetail(db,org,actor,job.id)).stagePartnerIds,{});assert.deepEqual(job.data.ownStagePartners,{});
  assert.equal(await db.freightTransportTask.count({where:{orgId:org,jobId:job.id}}),tasks.length);
 }finally{await f.close();}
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
