import test from 'node:test';
import assert from 'node:assert/strict';
import {shipmentHistoryMonth,shipmentHistoryItems} from '../frontend/src/utils/orderShipmentHistory.mjs';
test('shipment history defaults follow the Vietnam business month including month boundaries',()=>{
 for(const [instant,from,to] of [['2026-11-30T16:59:59Z','2026-11-01','2026-11-30'],['2026-11-30T17:00:00Z','2026-12-01','2026-12-31'],['2028-02-15T00:00:00Z','2028-02-01','2028-02-29']]){
  const range=shipmentHistoryMonth(new Date(instant));assert.equal(range.from.format('YYYY-MM-DD'),from);assert.equal(range.to.format('YYYY-MM-DD'),to);
 }
});
test('item summary keeps distinct saved identities and never merges or mutates detail lines',()=>{
 const lines=[{itemId:1,style:{id:1,name:'Same'},size:'S',quantity:2},{itemId:1,style:{id:1,name:'Same'},size:'M',quantity:3},{itemId:2,style:{id:2,name:'Same'},size:'S',quantity:4}],before=structuredClone(lines);
 assert.deepEqual(shipmentHistoryItems(lines),[lines[0].style,lines[2].style]);assert.deepEqual(lines,before);
});
