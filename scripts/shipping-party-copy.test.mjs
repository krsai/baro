import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {normalizeHumanPayload} from '../frontend/src/utils/humanTextCase.mjs';
import {initialBillData} from '../frontend/src/utils/shippingBillData.mjs';
import {shippingWorkValues} from '../frontend/src/utils/shippingWorkData.mjs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url),backend=require('../backend/dist/utils/humanTextCase');
const {sharedBillSource}=require('../backend/dist/services/shippingSharedData');
const {saveFreight}=require('../backend/dist/services/freightOperations');
const {saveJobBill,jobDetail}=require('../backend/dist/services/freightJobs');
const sender={id:null,name:'At Mai',address:'12 iOS Street, Hanoi',contactName:'Jeong Dongwon',phone:'0123456789',email:'At.Mai@example.test'},buyer={id:null,name:'Acme iOS',address:'34 MacDonald Road',contactName:'Nguyen Thi Mai',phone:'0987654321'};
const block=p=>[p.name,p.address,[p.contactName,p.phone,p.email].filter(Boolean).join(' / ')].filter(Boolean).join('\n');
test('private PARTY copies preserve source casing and complete address/contact without an Organization ID',()=>{
 const data={shipperId:null,shipperParty:sender,consigneeId:null,consigneeParty:buyer,notifyId:null,notifyParty:buyer,notifySameAsConsignee:true};
 for(const format of [normalizeHumanPayload,backend.normalizeHumanPayload])for(const path of ['/shipping-requests','/freight/jobs','/freight/transport-jobs'])assert.deepEqual(format({data},{path}).data,data);
 const job={mode:'SEA',data,bills:[{kind:'HOUSE'}]},direct=initialBillData(job,{kind:'MASTER',partyMode:'DIRECT',data:{}},null,{name:'WRONG FORWARDER'});
 assert.equal(direct.shipper,block(sender));assert.equal(direct.consignee,block(buyer));assert.equal(direct.notify,block(buyer));
 const manual={...job,data:{...data,workDetails:{shipper:'Manual Sender\nManual Address',consignee:'Manual Buyer\nManual Buyer Address'}}};
 assert.equal(initialBillData(manual,{kind:'MASTER',partyMode:'DIRECT',data:{}}).shipper,'Manual Sender\nManual Address');assert.equal(shippingWorkValues(manual).notify,'Manual Buyer\nManual Buyer Address');assert.equal(sharedBillSource(manual).notify,shippingWorkValues(manual).notify);
 const saved={kind:'MASTER',version:3,data:{shipper:'Original UPPERCASE\nOriginal Address',etd:'2026-11-30'}};assert.deepEqual(initialBillData(job,saved),saved.data);
});
test('SR save/read and One Master save/read retain private source names, addresses and actual party boundaries',async()=>{
 const f=await changeApprovalFixture();try{const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
 const raw={clientKey:randomUUID(),customerId:s.vendor.id,mode:'SEA',data:{origin:'HANOI',destination:'BUSAN',shipperParty:sender,consigneeParty:buyer,notifySameAsConsignee:true}};
 const request=backend.normalizeHumanPayload(normalizeHumanPayload(raw,{path:'/freight/jobs'}),{path:'/freight/jobs'});
 const saved=await saveFreight(db,org,actor,'jobs',request),job=await jobDetail(db,org,actor,saved.id);
 assert.equal(job.data.shipperParty.name,sender.name);assert.equal(job.data.shipperParty.address,sender.address);assert.equal(job.data.shipperParty.contactName,sender.contactName);
 const initial=initialBillData(job,{kind:'MASTER',partyMode:'DIRECT',data:{}},null,{name:'WRONG FORWARDER'});assert.equal(initial.shipper,block(sender));assert.equal(initial.consignee,block(buyer));
 const bill=await saveJobBill(db,org,actor,job.id,{id:randomUUID(),kind:'MASTER',number:'DIRECT-EXACT',data:initial}),loaded=await jobDetail(db,org,actor,job.id);
 assert.equal(loaded.bills.find(row=>row.id===bill.id).data.shipper,block(sender));assert.equal(loaded.data.shipperParty.name,sender.name);assert.equal(loaded.data.consigneeParty.address,buyer.address);
 }finally{await f.close();}
});

test('BL port labels stay uppercase while copied location addresses survive unrelated save normalization verbatim',async()=>{
 const {billData}=require('../backend/dist/services/freightBillData');
 const original={origin:'HAIPHONG, VIETNAM',destination:'INCHEON, KOREA',placeOfReceipt:'115 Ngoc Truc Village, iOS Building',placeOfDelivery:'26-3, EONJU-RO 170-GIL, GANGNAM-GU, SEOUL, KR',finalDestination:'Stored iOS DEPOT',issuePlace:'Legacy ISSUE PLACE'};
 for(const format of [normalizeHumanPayload,backend.normalizeHumanPayload])assert.deepEqual(billData(format({data:original},{path:'/freight/transport-jobs/job/bills/bill?orgId=1'}).data),original);
 const job={mode:'SEA',service:'GENERAL',bills:[],data:{origin:original.placeOfReceipt,destination:original.placeOfDelivery,originPortCode:'VNHPH',destinationPortCode:'KRINC',routeLocations:{ORIGIN_TERMINAL:'Haiphong (VNHPH)',DESTINATION_TERMINAL:'Incheon (KRINC)'}}};
 const initial=initialBillData(job,{kind:'MASTER',partyMode:'DIRECT',data:{}});assert.equal(initial.origin,original.origin);assert.equal(initial.destination,original.destination);assert.equal(initial.placeOfReceipt,original.placeOfReceipt);assert.equal(initial.placeOfDelivery,original.placeOfDelivery);
 const saved={kind:'MASTER',version:1,data:original};assert.deepEqual(initialBillData(job,saved),original);
});
