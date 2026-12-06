import test from 'node:test';
import assert from 'node:assert/strict';
import {shippingChargeVat,shippingChargeGross} from '../frontend/src/utils/shippingChargeTotals.mjs';
test('shipping VAT rounds each currency and adds tax without changing supply',()=>{
 const row={amount:'123.45',currencyCode:'USD',vatRate:'8'};
 assert.equal(shippingChargeVat(row),'9.8800');assert.equal(shippingChargeGross(row),'133.3300');assert.equal(row.amount,'123.45');
 assert.equal(shippingChargeVat({...row,currencyCode:'VND'}),'10.0000');assert.equal(shippingChargeGross({...row,vatRate:'0'}),'123.4500');
});
