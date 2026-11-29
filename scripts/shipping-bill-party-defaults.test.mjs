import test from 'node:test';
import assert from 'node:assert/strict';
import {initialBillData,usesForwarderParties} from '../frontend/src/utils/shippingBillData.mjs';

test('House-first uses shipment parties and a later Master uses forwarder defaults',()=>{
 const job={mode:'SEA',data:{shipper:'SELLER',consignee:'BUYER',notify:'NOTIFY'},bills:[{id:'house',kind:'HOUSE'}]};
 const forwarder={name:'FORWARDER',address:'Forwarder Address'};
 const house=initialBillData(job,{kind:'HOUSE',data:{}},null,forwarder);
 assert.equal(house.shipper,'SELLER');assert.equal(house.consignee,'BUYER');assert.equal(house.notify,'NOTIFY');
 const master=initialBillData(job,{kind:'MASTER',partyMode:'DIRECT',data:{}},null,forwarder);
 for(const role of ['shipper','consignee','notify'])assert.equal(master[role],'FORWARDER\nForwarder Address');
 assert.equal(usesForwarderParties(job,{kind:'MASTER'}),true);
 const saved={kind:'MASTER',version:1,data:{shipper:'SAVED FORWARDER',consignee:'OVERSEAS AGENT'}};
 assert.deepEqual(initialBillData(job,saved,null,forwarder),saved.data);
 const direct=initialBillData({...job,bills:[]},{kind:'MASTER',partyMode:'DIRECT',data:{}},null,forwarder);
 assert.equal(direct.shipper,'SELLER');
 const combined=initialBillData({...job,bills:[]},{kind:'MASTER',partyMode:'FORWARDER',data:{}},null,forwarder);
 assert.equal(combined.shipper,'FORWARDER\nForwarder Address');
});
