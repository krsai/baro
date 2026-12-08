import test from 'node:test';
import assert from 'node:assert/strict';
import {shippingUnitQuantity,normalizeShippingUnitCode} from '../frontend/src/utils/shippingUnitQuantity.mjs';

test('explicit cargo unit selection uses the shipment measurement and leaves unrelated quantities alone',()=>{
 const cargo={cbm:'12.3456',weightKg:'345',quantity:'8',unit:'CTN'};
 for(const unit of ['CBM','cbm',' CBM ','M3','M³'])assert.deepEqual(shippingUnitQuantity(unit,cargo),{quantity:'12.3456'});
 assert.deepEqual(shippingUnitQuantity('KG',cargo),{quantity:'345'});
 assert.deepEqual(shippingUnitQuantity('CTN',cargo),{quantity:'8'});
 for(const unit of ['Job',''])assert.deepEqual(shippingUnitQuantity(unit,cargo),{});
 for(const cbm of [undefined,'',0,'-1','bad'])assert.deepEqual(shippingUnitQuantity('CBM',{cbm}),{});
 assert.deepEqual(shippingUnitQuantity('CBM',{cbm:'1.23456'}),{quantity:'1.2346'});
 assert.deepEqual(shippingUnitQuantity('CBM'),{});
 assert.deepEqual(shippingUnitQuantity('',{quantity:'8'}),{});
 assert.deepEqual(shippingUnitQuantity('CBM',{cbm:'9999999999999999.999999'}),{});
});

test('metric revenue tons compare volume and gross tonnes without a fabricated minimum',()=>{
 for(const unit of ['R.TON','RTON','R/TON','R.ton']){
  assert.deepEqual(shippingUnitQuantity(unit,{cbm:'2.2',weightKg:'1200'}),{quantity:'2.2'});
  assert.deepEqual(shippingUnitQuantity(unit,{cbm:'2.2',weightKg:'3800'}),{quantity:'3.8'});
  assert.deepEqual(shippingUnitQuantity(unit,{cbm:'0.3',weightKg:'200'}),{quantity:'0.3'});
  assert.equal(normalizeShippingUnitCode(unit),'R.TON');
 }
 assert.deepEqual(shippingUnitQuantity('R.TON',{cbm:'2.2'}),{});
 assert.deepEqual(shippingUnitQuantity('R.TON',{weightKg:'2000'}),{});
 assert.deepEqual(shippingUnitQuantity('R.TON',{cbm:'0',weightKg:'1234.55'}),{quantity:'1.2346'});
 assert.equal(normalizeShippingUnitCode('mm'),'mm');
});

test('CWT reads saved chargeable kg, and all calculations prefer current work details',()=>{
 const cargo={cbm:'99',weightKg:'1000',chargeableWeightKg:'900',workDetails:{cbm:'3.125',weightKg:'4000',chargeableWeightKg:'650.5'}};
 assert.deepEqual(shippingUnitQuantity('CBM',cargo),{quantity:'3.125'});
 assert.deepEqual(shippingUnitQuantity('R.TON',cargo),{quantity:'4'});
 assert.deepEqual(shippingUnitQuantity('CWT',cargo),{quantity:'650.5'});
 assert.deepEqual(shippingUnitQuantity('CWT',{weightKg:'100',cbm:'2'}),{},'never guess a carrier divisor or confuse CWT with hundredweight');
 assert.equal(cargo.workDetails.cbm,'3.125');
});
