import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { orderWorkflowOptions } from '../frontend/src/constants/orderWorkflow.mjs';
const require=createRequire(import.meta.url);
const {orderWorkflowStatus,loadOrderWorkflowStatuses}=require('../backend/dist/services/orderWorkflow.js');
const order={id:1,status:'SETTLED',workOrderItems:[{styleId:7,totalQuantity:100}],priorCompletions:[]};
const plan=(overrides={})=>({workOrderId:1,styleId:7,assignmentQuantity:100,isCompleted:false,_count:{workRecords:0,outsourcedWorkRecords:0},...overrides});

test('only full allocation without production history is assigned',()=>{
  assert.equal(orderWorkflowStatus(order,[]),'RECEIVED');
  assert.equal(orderWorkflowStatus(order,[plan()]),'ASSIGNED');
  assert.equal(orderWorkflowStatus(order,[plan({assignmentQuantity:99})]),'RECEIVED');
  assert.equal(orderWorkflowStatus(order,[plan({assignmentQuantity:1,_count:{workRecords:1}})]),'PRODUCTION');
  assert.equal(orderWorkflowStatus(order,[plan({assignmentQuantity:50}),plan({assignmentQuantity:50})]),'ASSIGNED');
});
test('any employee or outsourced record starts production, including a zero-quantity history',()=>{
  for(const key of ['workRecords','outsourcedWorkRecords']) assert.equal(orderWorkflowStatus(order,[plan({_count:{[key]:1}})]),'PRODUCTION');
});
test('100 percent does not imply approved completion',()=>{
  assert.equal(orderWorkflowStatus(order,[plan({progressPercent:100,_count:{workRecords:1}})]),'PRODUCTION');
});
test('all allocations must be complete and cover every ordered style before closing an excluded order',()=>{
  const order={id:1,sellerOrgId:7,invoiceTargetPolicy:{orgId:7,excluded:true},workOrderItems:[{styleId:7,totalQuantity:100}]};
  assert.equal(orderWorkflowStatus(order,[plan({isCompleted:true})],undefined,7),'COMPLETED');
  assert.equal(orderWorkflowStatus(order,[plan({isCompleted:true,assignmentQuantity:50})],undefined,7),'PRODUCTION');
  assert.equal(orderWorkflowStatus(order,[plan({isCompleted:true,assignmentQuantity:50}),plan({assignmentQuantity:50})],undefined,7),'PRODUCTION');
  const mixed={...order,workOrderItems:[...order.workOrderItems,{styleId:8,totalQuantity:10}]};
  assert.equal(orderWorkflowStatus(mixed,[plan({isCompleted:true,assignmentQuantity:110})],undefined,7),'PRODUCTION');
  assert.equal(orderWorkflowStatus(mixed,[plan({isCompleted:true}),plan({styleId:8,assignmentQuantity:10,isCompleted:true})],undefined,7),'COMPLETED');
});
test('quantity increases or reopened allocations return billing orders to production',()=>{
  assert.equal(orderWorkflowStatus({...order,workOrderItems:[{styleId:7,totalQuantity:105}]},[plan({isCompleted:true})]),'PRODUCTION');
  assert.equal(orderWorkflowStatus(order,[plan({isCompleted:false,_count:{workRecords:1}})]),'PRODUCTION');
});
test('historical completion counts as production history but cannot replace the required completed assignments',()=>{
  const prior=quantity=>({...order,priorCompletions:[{styleId:7,quantity}]});
  assert.equal(orderWorkflowStatus(prior(100),[]),'PRODUCTION');
  assert.equal(orderWorkflowStatus(prior(50),[plan({assignmentQuantity:50,isCompleted:true})]),'PRODUCTION');
  assert.equal(orderWorkflowStatus({...order,priorCompletions:[{styleId:7,quantity:100,canceledAt:'2026-10-15'}]},[]),'RECEIVED');
});
test('unbilled batch projection reads actual FK history once without writing statuses',async()=>{
  let reads=0;
  const db={invoiceOrder:{findMany:async()=>[]},assignmentPlan:{findMany:async({where})=>{reads++;assert.deepEqual(where.OR[0].workOrderId.in,[1,2]);return[plan({workOrderId:null,assignmentCard:{workOrderId:1},_count:{workRecords:1}})];}}};
  const statuses=await loadOrderWorkflowStatuses(db,[order,{...order,id:2}]);
  assert.equal(reads,1);assert.equal(statuses.get(1),'PRODUCTION');assert.equal(statuses.get(2),'RECEIVED');
  assert.deepEqual(orderWorkflowOptions('ko').map(option=>option.label),['접수','배정','생산','완료']);
});

test('order state follows canonical assignment completion rather than the stored manual flag',()=>{
  const {invoiceOrderProgress}=require('../backend/dist/services/invoiceOrderProgress.js');
  const plans=[plan({externalId:'L16-1-A',_count:{workRecords:1}})];
  const rows=[{id:'L16-1-A',isCompleted:true,plannedQuantity:100,producedQuantity:100,completionTargetQuantity:100,operationalProgressRatio:1}];
  const production=invoiceOrderProgress(order,plans,rows);
  assert.equal(production.isCompleted,true);
  assert.equal(orderWorkflowStatus(order,plans,production),'PRODUCTION','exact-process or dated completion matches board even if manual flag is false');
  const unfinished=invoiceOrderProgress(order,plans,[{...rows[0],isCompleted:false,operationalProgressRatio:.9999}]);
  assert.equal(orderWorkflowStatus(order,plans,unfinished),'PRODUCTION','rounded percentages cannot approve completion');
  assert.equal(orderWorkflowStatus(order,[{...plans[0],isCompleted:true}],{isCompleted:false}),'PRODUCTION','canonical noncompletion overrides the raw flag');
  assert.equal(orderWorkflowStatus({...order,workOrderItems:[{styleId:7,totalQuantity:110}]},plans,invoiceOrderProgress({...order,workOrderItems:[{styleId:7,totalQuantity:110}]},plans,rows)),'PRODUCTION','increased quantity is not covered');
});

test('L16-like mixed historical and current styles use the same completion summary',()=>{
  const {invoiceOrderProgress}=require('../backend/dist/services/invoiceOrderProgress.js');
  const mixed={...order,workOrderItems:[{styleId:7,totalQuantity:100},{styleId:8,totalQuantity:50}],priorCompletions:[{styleId:8,quantity:50}]};
  const plans=[plan({externalId:'current',_count:{workRecords:1}}),plan({externalId:'historical',styleId:8,assignmentQuantity:50})];
  const rows=[{id:'current',isCompleted:true,plannedQuantity:100,producedQuantity:100},{id:'historical',isCompleted:true,plannedQuantity:50,producedQuantity:0,completionTargetQuantity:0}];
  const production=invoiceOrderProgress(mixed,plans,rows);
  assert.equal(production.isCompleted,true);assert.equal(production.producedQuantity,150);
  assert.equal(orderWorkflowStatus(mixed,plans,production),'PRODUCTION');
  assert.equal(orderWorkflowStatus({...order,priorCompletions:[{styleId:7,quantity:100}]},[],{isCompleted:true}),'PRODUCTION','historical quantities alone do not invent an assignment');
});

test('create/update projections resolve canonical progress by organization without writes',async()=>{
  const plans=[plan({orgId:1,externalId:'same',_count:{workRecords:1}}),plan({workOrderId:2,orgId:2,externalId:'same',_count:{workRecords:1}})];
  const db={assignmentPlan:{findMany:async()=>plans},invoiceOrder:{findMany:async()=>[]}};
  const calls=[];
  const statuses=await loadOrderWorkflowStatuses(db,[{...order,sellerOrgId:1,invoiceTargetPolicy:{orgId:1,excluded:true}},{...order,id:2}],async(orgId,ids)=>{
    calls.push([orgId,ids]);return [{id:'same',isCompleted:orgId===1,plannedQuantity:100,producedQuantity:orgId===1?100:50}];
  },1);
  assert.equal(statuses.get(1),'COMPLETED');assert.equal(statuses.get(2),'PRODUCTION');assert.equal(calls.length,2);
});

test('historical credits cannot hide a reopened or missing allocation in canonical workflow',()=>{
  const {invoiceOrderProgress}=require('../backend/dist/services/invoiceOrderProgress.js');
  const prior={...order,priorCompletions:[{styleId:7,quantity:100}]};
  const plans=[plan({externalId:'reopened',_count:{workRecords:1}})];
  assert.equal(orderWorkflowStatus(prior,plans,invoiceOrderProgress(prior,plans,[{id:'reopened',plannedQuantity:100,producedQuantity:0,isCompleted:false}])),'PRODUCTION');
  const partial=[plan({externalId:'partial',assignmentQuantity:50})];
  assert.equal(orderWorkflowStatus(prior,partial,invoiceOrderProgress(prior,partial,[{id:'partial',plannedQuantity:50,isCompleted:true}])),'PRODUCTION');
});

test('prepayments and billing exclusions only close finished production',()=>{
  const full = {...order,sellerOrgId:7,isFullyInvoiced:true,isReceiptSettled:true};
  const finished=[plan({isCompleted:true})];
  for(const row of [full,{...order,sellerOrgId:7,invoiceTargetPolicy:{orgId:7,excluded:true}}]){
    assert.equal(orderWorkflowStatus(row,[],undefined,7),'RECEIVED');
    assert.equal(orderWorkflowStatus(row,[plan({_count:{outsourcedWorkRecords:1}})],undefined,7),'PRODUCTION');
    assert.equal(orderWorkflowStatus(row,finished,undefined,7),'COMPLETED');
    assert.equal(orderWorkflowStatus(row,finished,undefined,8),'PRODUCTION');
  }
  assert.equal(orderWorkflowStatus({...full,isFullyInvoiced:false},finished,undefined,7),'PRODUCTION');
  assert.equal(orderWorkflowStatus({...full,isReceiptSettled:false},finished,undefined,7),'PRODUCTION');
});
test('a second company cannot fill a seller allocation gap or prevent its completion',async()=>{
  const seller={...order,sellerOrgId:7,invoiceTargetPolicy:{orgId:7,excluded:true}};
  const own=plan({orgId:7,externalId:'same',assignmentQuantity:60});
  const foreign=plan({orgId:8,externalId:'same',assignmentQuantity:40});
  assert.equal(orderWorkflowStatus(seller,[own,foreign],undefined,7),'RECEIVED');
  foreign._count.outsourcedWorkRecords=1;
  assert.equal(orderWorkflowStatus(seller,[own,foreign],undefined,7),'RECEIVED');
  own.assignmentQuantity=100;
  assert.equal(orderWorkflowStatus(seller,[own,foreign],undefined,7),'ASSIGNED');
  own.isCompleted=true;
  const db={assignmentPlan:{findMany:async()=>[own,foreign]},invoiceOrder:{findMany:async()=>[]}};
  const statuses=await loadOrderWorkflowStatuses(db,[seller],async orgId=>[
    {id:'same',isCompleted:orgId===7,plannedQuantity:100,producedQuantity:orgId===7?100:0}
  ],7);
  assert.equal(statuses.get(1),'COMPLETED');
});

test('batch state loads each seller once and skips foreign progress even for a shared external ID',async()=>{
 const orders=Array.from({length:1000},(_,i)=>({...order,id:i+1,sellerOrgId:7}));
 const plans=orders.flatMap(({id})=>[
   plan({workOrderId:null,assignmentCard:{workOrderId:id},orgId:7,externalId:String(id)}),
   plan({workOrderId:id,orgId:8,externalId:String(id),isCompleted:true})
 ]);
 const db={assignmentPlan:{findMany:async()=>plans},invoiceOrder:{findMany:async()=>[]}};
 let calls=0;
 const states=await loadOrderWorkflowStatuses(db,orders,async(orgId,ids)=>{
   calls++;
   assert.equal(orgId,7);
   assert.equal(ids.length,orders.length);
   return ids.map(id=>({id,plannedQuantity:100,producedQuantity:0,isCompleted:false}));
 },7);
 assert.equal(calls,1);
 assert.equal(states.size,orders.length);
 assert.deepEqual([...new Set(states.values())],['ASSIGNED']);
});
