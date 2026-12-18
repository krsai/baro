import test from 'node:test';
import assert from 'node:assert/strict';
import {shippingCustomerRole} from '../frontend/src/utils/shippingCustomerRole.mjs';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {classifyLogistics} from './helpers/logistics-classification.mjs';
const require=createRequire(import.meta.url);
const {prepareTransportJobInput}=require('../backend/dist/services/freightJobs');
const {freightOptions}=require('../backend/dist/services/freightOperations');
const {transportSnapshot}=require('../backend/dist/services/transportExchange');
const {submitShippingWrite}=require('../backend/dist/services/shippingWriteApproval');
const {approvalActionSettings,saveApprovalActionBatch}=require('../backend/dist/services/approvalActions');
test('registered forwarder customer chooses FWDR without relying on company names or generic logistics membership',()=>{
 for(const role of ['shipper','consignee','notify','forwarder',null])assert.equal(shippingCustomerRole({isForwarder:true},role),'forwarder');
 assert.equal(shippingCustomerRole({name:'Forwarder',isLogisticsPartner:true},'shipper'),'shipper');
 assert.equal(shippingCustomerRole({},'consignee'),'consignee');
 for(const role of ['forwarder','notify',null])assert.equal(shippingCustomerRole({},role),'shipper');
});
test('forwarder role keeps customer separate from BL parties and preserves legacy notify only on existing documents',()=>{
 const input={customerId:13,data:{customerRole:'forwarder',shipperParty:{name:'Actual sender'},consigneeParty:{name:'Actual buyer'},workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'}}};
 assert.equal(prepareTransportJobInput(input).data.customerRole,'forwarder');
 assert.equal(transportSnapshot({...input,mode:'ROAD'}).data.customerRole,'forwarder');
 const legacy={...input,data:{...input.data,customerRole:'notify',notifyId:13}};
 assert.throws(()=>prepareTransportJobInput(legacy),/FREIGHT_CUSTOMER_ROLE/);
 assert.equal(prepareTransportJobInput(legacy,legacy).data.customerRole,'notify');
});
test('registered forwarder classification survives options and approval creates one job with independent parties',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  await classifyLogistics(db,org,s.vendor.id,'FWD');
  const customers=await freightOptions(db,org,actor);
  assert.equal(customers.find(row=>row.id===s.vendor.id).isForwarder,true);
  const settings=(await approvalActionSettings(db,org,'SHIPPING','CREATE')).value;
  await saveApprovalActionBatch(db,org,actor,[{menu:'SHIPPING',operation:'CREATE',settings:{revision:settings.revision,drafterRoles:['ADMIN','ACCOUNTANT','OPERATOR'],drafterScope:{role:'ALL',gradeId:null},stages:[]}}]);
  const input={clientKey:randomUUID(),customerId:s.vendor.id,mode:'ROAD',service:'GENERAL',data:{customerRole:'forwarder',incoterms:'EXW',origin:'Factory',destination:'Buyer',cargo:'Goods',shipperParty:{name:'Actual Sender'},consigneeParty:{name:'Actual Buyer'},notifySameAsConsignee:true,workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'},routeLocations:{ORIGIN_DOOR:'Factory',DESTINATION_DOOR:'Buyer'}}};
  const saved=await submitShippingWrite(db,org,actor,'FORWARDER',input);
  assert.ok(saved.id);assert.equal(saved.data.customerRole,'forwarder');assert.equal(saved.customerId,s.vendor.id);
  assert.equal(saved.data.shipperParty.name,'Actual Sender');assert.equal(saved.data.consigneeParty.name,'Actual Buyer');assert.equal(saved.data.notifyParty.name,'Actual Buyer');assert.equal(saved.data.shipperId,undefined);
  assert.equal((await submitShippingWrite(db,org,actor,'FORWARDER',input)).id,saved.id);
  await assert.rejects(submitShippingWrite(db,org,actor,'FORWARDER',{...input,clientKey:randomUUID(),customerId:s.other.id}),/FREIGHT_PARTY_SCOPE/);
 }finally{await f.close();}
});
