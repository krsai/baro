import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {invoiceOrderProgress,createInvoiceOrderProgressReader}=require('../backend/dist/services/invoiceOrderProgress.js');
const {shippingCells}=require('../backend/dist/services/orderShipments.js');

test('request-local production indexes preserve order, FK precedence, unknown progress and historical credit',()=>{
 const orders=Array.from({length:120},(_,i)=>({id:i+1,orderId:'order-'+i,totalQuantity:100,
  workOrderItems:[{styleId:7,totalQuantity:60},{styleId:8,totalQuantity:40}],
  priorCompletions:i%3?[]:[{styleId:7,quantity:20}]}));
 const plans=orders.flatMap(order=>[
  {externalId:'a-'+order.id,workOrderId:order.id,assignmentCard:{workOrderId:999},styleId:7},
  {externalId:'b-'+order.id,workOrderId:null,assignmentCard:{workOrderId:order.id},styleId:8},
 ]);
 const progress=plans.filter((_,i)=>i%5).map((plan,i)=>({id:plan.externalId,plannedQuantity:60,
  producedQuantity:i%2?20:null,operationalProgressRatio:.5,isCompleted:i%7===0}));
 const expected=orders.map(order=>invoiceOrderProgress(order,plans,progress));
 let scans=0;
 const input=new Proxy(progress,{get(target,key,receiver){if(key==='map')scans++;return Reflect.get(target,key,receiver);}});
 const read=createInvoiceOrderProgressReader(plans,input);
 assert.deepEqual(orders.map(read),expected);
 assert.equal(scans,1,'build the progress lookup once for the entire request');
 assert.deepEqual(read({...orders[0],id:999}),invoiceOrderProgress({...orders[0],id:999},plans,progress));
 const fresh=createInvoiceOrderProgressReader(plans,[]);
 assert.deepEqual(fresh(orders[0]),invoiceOrderProgress(orders[0],plans,[]),'no index leaks into the next request');
});

test('indexed shipping totals retain dimensions, legacy gender fallback, cancellation and cell order',()=>{
 const items=[
  {id:1,styleId:7,colorId:2,style:{id:7,name:'Shirt'},color:{id:2,name:'Red'},gender:'M',sizeQuantities:{S:20}},
  {id:2,styleId:7,colorId:2,style:{id:7,name:'Shirt'},color:{id:2,name:'Red'},gender:'W',sizeQuantities:{S:10}},
  {id:3,styleId:8,colorId:3,style:{id:8,name:'Pants'},color:{id:3,name:'Blue'},sizeQuantities:{M:5}},
 ];
 const shipments=[{lines:[{itemId:1,size:'S',quantity:8},{itemId:1,gender:'W',size:'S',quantity:12},
  {itemId:2,gender:'U',size:'CUSTOM',quantity:2},{itemId:3,size:'M',quantity:3},
  {itemId:999,gender:'M',size:'IGNORED',quantity:99}]},
  {cancelledAt:'2026-12-01',lines:[{itemId:1,size:'S',quantity:99}]},
  {lines:[{itemId:1,gender:'M',size:'S',quantity:4}]}];
 const cells=shippingCells(items,shipments);
 const cell=(id,gender,size)=>cells.find(c=>c.itemId===id&&c.gender===gender&&c.size===size);
 assert.deepEqual([cell(1,'M','S').shipped,cell(1,'M','S').remaining],[12,8]);
 assert.deepEqual([cell(2,'W','S').shipped,cell(2,'W','S').excess],[12,2]);
 assert.equal(cell(1,'U','CUSTOM').shipped,2);
 assert.equal(cell(3,'U','M').remaining,2);
 assert.ok(!cells.some(c=>c.size==='IGNORED'));
 assert.deepEqual(cells.filter(c=>c.itemId===1&&c.gender==='M').map(c=>c.size),['XS','S','M','L','XL','2XL','3XL','4XL','FREE','CUSTOM']);
 assert.deepEqual(shippingCells(items,shipments),cells,'repeated reads do not mutate source data');
 const numeric=shippingCells([{...items[0],sizeQuantities:{100:4}}],[{lines:[{itemId:1,gender:'U',size:'100',quantity:6}]}]);
 assert.deepEqual([...new Set(numeric.map(c=>c.gender))],['U','M']);
 assert.equal(numeric[0].excess,6);
});
