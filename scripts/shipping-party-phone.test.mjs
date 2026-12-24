import test from 'node:test';
import assert from 'node:assert/strict';
import {displayShippingParty,shippingPartyBlock} from '../frontend/src/utils/shippingPartyContacts.mjs';
import {shippingWorkValues} from '../frontend/src/utils/shippingWorkData.mjs';

for(const [country,phone,expected] of [
 ['KR','23365581','+82 02-336-5581'],
 ['KR','277778888','+82 02-7777-8888'],
 ['KR','+82 02-7777-8888','+82 02-7777-8888'],
 ['VN','2485831237','+84 024 8583 1237'],
 ['VN','0912345678','+84 0912 345 678'],
 ['','23365581','23365581'],
]){
 test('SR and work detail phone '+phone,()=>{
  const data={consigneeParty:{name:'Buyer',country,phone,contactName:'Kim'},notifySameAsConsignee:true};
  const original=structuredClone(data);
  const values=shippingWorkValues({data});
  assert.equal(shippingPartyBlock({data},'consignee'),'Buyer\nKim\n'+expected);
  assert.equal(displayShippingParty(data,'notify',values.notify),'Buyer\nKim / '+expected);
  assert.deepEqual(data,original);
  assert.equal(values.notify,'Buyer\nKim / '+phone);
  data.workDetails={consignee:values.consignee};
  assert.equal(shippingPartyBlock({data},'notify'),'Buyer\nKim / '+expected);
  data.workDetails.consignee+=' custom';
  assert.equal(shippingPartyBlock({data},'notify'),data.workDetails.consignee);
 });
}
