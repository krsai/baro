import test from 'node:test';
import assert from 'node:assert/strict';
import {shippingUnitQuantity} from '../frontend/src/utils/shippingUnitQuantity.mjs';

test('explicit cargo unit selection uses the shipment measurement and leaves unrelated quantities alone',()=>{
 const cargo={cbm:'12.3456',weightKg:'345',quantity:'8',unit:'CTN'};
 for(const unit of ['CBM','cbm',' CBM ','M3','M³'])assert.deepEqual(shippingUnitQuantity(unit,cargo),{quantity:'12.3456'});
 assert.deepEqual(shippingUnitQuantity('KG',cargo),{quantity:'345'});
 assert.deepEqual(shippingUnitQuantity('CTN',cargo),{quantity:'8'});
 for(const unit of ['R.ton','Job',''])assert.deepEqual(shippingUnitQuantity(unit,cargo),{});
 for(const cbm of [undefined,'',0,'-1','bad','1.23456'])assert.deepEqual(shippingUnitQuantity('CBM',{cbm}),{});
 assert.deepEqual(shippingUnitQuantity('CBM'),{});
});
