import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {changeApprovalFixture} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {shippingCells,shippingDetail,createOrderShipment,updateOrderShipment,cancelOrderShipment,saveShippingPolicy,shippingActor,loadOrderShippingExclusions,registerOrderShipmentRoutes}=require('../backend/dist/services/orderShipments');
const {loadOrderListCandidates}=require('../backend/dist/services/orderListCandidates');
const {targetActor}=require('../backend/dist/services/managementTargets');
const {listManagementTargets,saveManagementTargets}=require('../backend/dist/services/managementTargets');
async function seed(db){
 const company=await db.organization.create({data:{name:'Factory',type:'MANUFACTURER'}}),org=company.id;
 const set=await db.employeeGradeSet.create({data:{orgId:org,code:'SHIP',name:'Shipping'}}),grade=await db.employeeGrade.create({data:{orgId:org,setId:set.id,code:'CL1',name:'Staff',nameKo:'Staff',nameEn:'Staff',nameVi:'Staff',sortOrder:1}});
 const actor=await db.employee.create({data:{orgId:org,name:'Shipping operator',gradeId:grade.id,orgRole:'OPERATOR',status:'ACTIVE'}}),admin=await db.employee.create({data:{orgId:org,name:'Administrator',gradeId:grade.id,orgRole:'ADMIN',status:'ACTIVE'}});
 const buyer=await db.organization.create({data:{name:'Customer',ownerOrgId:org,type:'BRAND'}});await db.orgRelationship.create({data:{manufacturerOrgId:org,brandOrgId:buyer.id}});
 const style=await db.style.create({data:{orgId:org,customerOrgId:buyer.id,code:'AJ2016',name:'Shirt'}}),color=await db.attrColor.create({data:{code:'SHIP-'+randomUUID(),name:'White'}});
 const order=await db.workOrder.create({data:{orgId:org,sellerOrgId:org,buyerOrgId:buyer.id,customerId:buyer.id,orderId:randomUUID(),orderNumber:'L19-1',totalQuantity:20,workOrderItems:{create:[{itemId:'white',styleId:style.id,colorId:color.id,gender:'M',sizeQuantities:{XL:20,L:0},totalQuantity:20}]}} ,include:{workOrderItems:true}});
 return {company,org,grade,actor,admin,buyer,style,color,order,item:order.workOrderItems[0]};
}
const request=(item,quantity,extra={})=>({clientKey:randomUUID(),shipmentDate:'2026-11-30',remark:'Actual shipment',lines:[{itemId:item.id,size:'XL',quantity}],...extra});

test('shipment correction preserves the original, replaces quantities atomically and returns the same result on retry',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seed(db),first=await createOrderShipment(db,s.org,s.actor.id,s.order.id,request(s.item,8,{isFinal:true,transportReference:'OLD'}));
  const input={...request(s.item,5,{isFinal:true,transportReference:'NEW',shipmentDate:'2026-12-01'}),version:first.version,reason:'Quantity correction'};
  const next=await updateOrderShipment(db,s.org,s.actor.id,s.order.id,first.id,input);
  assert.notEqual(next.id,first.id);assert.equal(next.transportReference,'NEW');assert.equal(next.lines[0].quantity,5);
  const detail=await shippingDetail(db,s.org,s.actor.id,s.order.id);assert.equal(detail.totals.shipped,5);assert.equal(detail.finalShipment.id,next.id);
  const old=detail.shipments.find(row=>row.id===first.id);assert.ok(old.cancelledAt);assert.equal(old.version,2);assert.deepEqual(old.lines,first.lines);assert.equal(old.transportReference,'OLD');assert.match(old.cancellationReason,/Quantity correction/);
  assert.equal((await updateOrderShipment(db,s.org,s.actor.id,s.order.id,first.id,input)).id,next.id);
  assert.equal((await shippingDetail(db,s.org,s.actor.id,s.order.id)).shipments.length,2);
  await assert.rejects(updateOrderShipment(db,s.org,s.actor.id,s.order.id,first.id,{...input,remark:'Other'}),/SHIPPING_CHANGED/);
  await assert.rejects(updateOrderShipment(db,s.org,s.actor.id,s.order.id,next.id,{...request(s.item,6),version:99,reason:'Stale'}),/SHIPPING_CHANGED/);
  const before=await shippingDetail(db,s.org,s.actor.id,s.order.id);
  await assert.rejects(updateOrderShipment(db,s.org,s.actor.id,s.order.id,next.id,{...request(s.item,6),lines:[{itemId:s.item.id,size:'UNKNOWN',quantity:6}],version:1,reason:'Invalid size'}),/SHIPPING_INVALID_LINES/);
  assert.deepEqual((await shippingDetail(db,s.org,s.actor.id,s.order.id)).shipments,before.shipments,'failed replacement must not cancel its source');
  await assert.rejects(updateOrderShipment(db,s.org+999,s.actor.id,s.order.id,next.id,input),/SHIPPING_ACCESS_DENIED/);
  await saveShippingPolicy(db,s.org,s.admin.id,s.order.id,{clientKey:randomUUID(),version:0,excluded:true,reason:'Excluded'});
  assert.equal((await updateOrderShipment(db,s.org,s.actor.id,s.order.id,first.id,input)).id,next.id,'confirmed retry still succeeds after exclusion');
  await assert.rejects(updateOrderShipment(db,s.org,s.actor.id,s.order.id,next.id,{...request(s.item,6),version:1,reason:'Excluded correction'}),/SHIPPING_MANAGEMENT_EXCLUDED/);
  assert.equal((await shippingDetail(db,s.org,s.actor.id,s.order.id)).totals.shipped,5,'excluded correction rolls back cancellation');
  await cancelOrderShipment(db,s.org,s.actor.id,s.order.id,next.id,{version:1,reason:'Delete duplicate'});
  assert.equal((await shippingDetail(db,s.org,s.actor.id,s.order.id)).totals.shipped,0);
 }finally{await f.close();}
});

test('transport references and reversible final flags preserve quantities, scope, revisions and immutable audit',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seed(db),{setOrderShipmentFinal,listOrderShipments}=require('../backend/dist/services/orderShipments');
  const input=request(s.item,8,{isFinal:true,transportReference:'DEX-BL-123456'});
  const first=await createOrderShipment(db,s.org,s.actor.id,s.order.id,input);
  assert.equal(first.transportReference,'DEX-BL-123456');
  assert.equal((await listOrderShipments(db,s.org,s.actor.id,{q:'DEX-BL-123456'})).total,1);
  const change={clientKey:randomUUID(),version:first.version,isFinal:false};
  const released=await setOrderShipmentFinal(db,s.org,s.actor.id,s.order.id,first.id,change);
  assert.equal(released.isFinal,false);assert.equal(released.version,first.version+1);assert.deepEqual(released.lines,first.lines);
  assert.equal((await setOrderShipmentFinal(db,s.org,s.actor.id,s.order.id,first.id,change)).version,released.version);
  assert.equal((await shippingDetail(db,s.org,s.actor.id,s.order.id)).finalShipment,null);
  const events=await db.$queryRawUnsafe('SELECT * FROM "OrderShipmentFinalEvent" WHERE "shipmentId"=$1',first.id);assert.equal(events.length,1);assert.equal(events[0].beforeFinal,true);assert.equal(events[0].afterFinal,false);
  await assert.rejects(db.$executeRawUnsafe('UPDATE "OrderShipmentFinalEvent" SET "afterFinal"=true WHERE id=$1',events[0].id),/SHIPPING_HISTORY_IMMUTABLE/);
  await assert.rejects(db.$executeRawUnsafe('UPDATE "OrderShipment" SET "isFinal"=true,version=version+1 WHERE id=$1',first.id),/SHIPPING_HISTORY_IMMUTABLE|SHIPPING_CHANGED/);
  await assert.rejects(db.$executeRawUnsafe('UPDATE "OrderShipment" SET "transportReference"=$1 WHERE id=$2','OTHER',first.id),/SHIPPING_HISTORY_IMMUTABLE/);
  await assert.rejects(setOrderShipmentFinal(db,s.org,s.actor.id,s.order.id,first.id,{...change,clientKey:randomUUID(),isFinal:true}),/SHIPPING_CHANGED/);
  const second=await createOrderShipment(db,s.org,s.actor.id,s.order.id,request(s.item,1,{isFinal:true}));
  await assert.rejects(setOrderShipmentFinal(db,s.org,s.actor.id,s.order.id,first.id,{clientKey:randomUUID(),version:released.version,isFinal:true}),/SHIPPING_ALREADY_FINAL/);
  await assert.rejects(setOrderShipmentFinal(db,s.org+999,s.actor.id,s.order.id,first.id,change),/SHIPPING_ACCESS_DENIED/);
  await setOrderShipmentFinal(db,s.org,s.actor.id,s.order.id,second.id,{clientKey:randomUUID(),version:second.version,isFinal:false});
  const restored=await setOrderShipmentFinal(db,s.org,s.actor.id,s.order.id,first.id,{clientKey:randomUUID(),version:released.version,isFinal:true});assert.equal(restored.isFinal,true);
  await f.pg.exec((await import('node:fs')).readFileSync('backend/prisma/migrations/20261215020000_order_shipment_controls/migration.sql','utf8'));
  assert.equal((await shippingDetail(db,s.org,s.actor.id,s.order.id)).totals.shipped,9);
 }finally{await f.close();}
});

test('shipment targets preserve history, reject new writes in API and DB, and restore independently of invoicing',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seed(db),{org,admin,actor,order,item}=s;
  const input=request(item,8),first=await createOrderShipment(db,org,actor.id,order.id,input);
  const original=await db.workOrder.findUnique({where:{id:order.id}});
  const list=excluded=>listManagementTargets(db,org,admin.id,'SHIPPING',{excluded:String(excluded),q:'L19'});
  assert.equal((await list(false)).rows[0].id,order.id);
  const row={id:order.id,revision:0,excluded:true,clientKey:randomUUID()};
  const secondOrder=await db.workOrder.create({data:{orgId:org,sellerOrgId:org,buyerOrgId:s.buyer.id,customerId:s.buyer.id,orderId:randomUUID(),orderNumber:'L19-2',totalQuantity:0}});
  await assert.rejects(saveManagementTargets(db,org,admin.id,'SHIPPING',{rows:[row,{id:secondOrder.id,revision:9,excluded:true,clientKey:randomUUID()}]}),/SHIPPING_CHANGED/);
  assert.equal((await list(true)).rows.length,0,'a stale row rolls back the entire target batch');
  await saveManagementTargets(db,org,admin.id,'SHIPPING',{rows:[row]});
  await saveManagementTargets(db,org,admin.id,'SHIPPING',{rows:[row]});
  assert.equal((await list(true)).rows[0].revision,1);assert.equal((await list(false)).rows.some(row=>row.id===order.id),false);
  assert.equal((await shippingDetail(db,org,actor.id,order.id)).totals.shipped,8);
  assert.equal((await shippingDetail(db,org,actor.id,order.id)).policy.excluded,true);
  assert.deepEqual([...await loadOrderShippingExclusions(db,org,[{...order},{...secondOrder}])],[order.id]);
  assert.equal((await loadOrderShippingExclusions(db,org+1000,[order])).size,0);
  assert.equal((await loadOrderShippingExclusions(db,org,[{...order,sellerOrgId:org+1000}])).size,0);
  assert.equal((await createOrderShipment(db,org,actor.id,order.id,input)).id,first.id,'successful retry remains valid after exclusion');
  await assert.rejects(createOrderShipment(db,org,actor.id,order.id,request(item,1)),/SHIPPING_MANAGEMENT_EXCLUDED/);
  await assert.rejects(db.$executeRawUnsafe(`INSERT INTO "OrderShipment"(id,"orgId","workOrderId","clientKey","requestHash","shipmentDate",remark,lines,"createdByEmployeeId") SELECT $1,"orgId","workOrderId",$2,"requestHash","shipmentDate",remark,lines,"createdByEmployeeId" FROM "OrderShipment" WHERE id=$3`,randomUUID(),randomUUID(),first.id),/SHIPPING_MANAGEMENT_EXCLUDED/);
  await assert.rejects(saveManagementTargets(db,org,actor.id,'SHIPPING',{rows:[{...row,clientKey:randomUUID()}]}),/TARGET_ACCESS_DENIED/);
  await assert.rejects(saveManagementTargets(db,org,admin.id,'SHIPPING',{rows:[{...row,excluded:false,clientKey:randomUUID()}]}),/SHIPPING_CHANGED/);
  const other=await seed(db);
  await assert.rejects(saveManagementTargets(db,other.org,other.admin.id,'SHIPPING',{rows:[{...row,revision:1,excluded:false,clientKey:randomUUID()}]}),/SHIPPING_NOT_FOUND/);
  await cancelOrderShipment(db,org,actor.id,order.id,first.id,{version:1,reason:'Correct shipment'});
  await saveManagementTargets(db,org,admin.id,'SHIPPING',{rows:[{...row,revision:1,excluded:false,clientKey:randomUUID()}]});
  await createOrderShipment(db,org,actor.id,order.id,request(item,3));
  assert.equal((await shippingDetail(db,org,actor.id,order.id)).totals.shipped,3);
  assert.equal((await list(true)).rows.length,0);
  assert.deepEqual(await db.workOrder.findUnique({where:{id:order.id}}),original);
  assert.equal(await db.orderInvoicePolicy.count(),0);assert.equal(await db.invoice.count(),0);
 }finally{await f.close();}
});

test('actual dated shipments use order quantities as hints and preserve retry, cancellation, FK and audit boundaries',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const db=f.db,s=await seed(db),{org,actor,admin,order,item}=s;
  const original=await db.workOrder.findUnique({where:{id:order.id}});
  const exclusion={excluded:true,version:0,reason:'Historical policy',clientKey:randomUUID()};
  await saveShippingPolicy(db,org,admin.id,order.id,exclusion);
  await assert.rejects(createOrderShipment(db,org,actor.id,order.id,request(item,1)),/SHIPPING_MANAGEMENT_EXCLUDED/);
  await saveShippingPolicy(db,org,admin.id,order.id,{excluded:false,version:1,clientKey:randomUUID()});
  const oldPolicy=await db.$queryRawUnsafe('SELECT * FROM "OrderShippingPolicy" WHERE "workOrderId"=$1',order.id);
  const migration=require('../backend/scripts/migrate-entity-profiles').migrations().find(m=>m.version==='20261130020000_order_shipment_recording');
  await f.pg.exec(migration.sql);await f.pg.exec(migration.sql);
  const dimensions=require('../backend/scripts/migrate-entity-profiles').migrations().find(m=>m.version==='20261130060000_order_shipment_dimensions');await f.pg.exec(dimensions.sql);await f.pg.exec(dimensions.sql);
  const initial=await shippingDetail(db,org,actor.id,order.id);assert.equal(initial.totals.ordered,20);assert.equal(initial.totals.shipped,0);
  const firstInput=request(item,8),first=await createOrderShipment(db,org,actor.id,order.id,firstInput);
  assert.equal(first.shipmentDate,'2026-11-30');assert.equal(first.lines[0].style.code,'AJ2016');assert.equal(first.lines[0].gender,'M');
  assert.equal((await createOrderShipment(db,org,actor.id,order.id,firstInput)).id,first.id);
  await assert.rejects(createOrderShipment(db,org,actor.id,order.id,{...firstInput,remark:'Changed'}),/SHIPPING_CHANGED/);
  const partial=await shippingDetail(db,org,actor.id,order.id);assert.equal(partial.cells.find(c=>c.size==='XL').remaining,12);assert.equal(partial.totals.shipped,8);
  const over=await createOrderShipment(db,org,actor.id,order.id,request(item,15));
  const exceeded=await shippingDetail(db,org,actor.id,order.id);assert.deepEqual(exceeded.totals,{ordered:20,shipped:23,remaining:0,excess:3});
  await db.workOrderItem.update({where:{id:item.id},data:{sizeQuantities:{XL:19,L:0}}});
  assert.equal((await shippingDetail(db,org,actor.id,order.id)).totals.excess,4);
  await assert.rejects(db.workOrderItem.update({where:{id:item.id},data:{sizeQuantities:{L:19}}}),/SHIPPING_ORDER_ITEM_IN_USE/);
  await assert.rejects(db.workOrderItem.delete({where:{id:item.id}}),/SHIPPING_ORDER_ITEM_IN_USE/);
  await assert.rejects(createOrderShipment(db,org,actor.id,order.id,request(item,1,{lines:[{itemId:item.id,size:'UNKNOWN',quantity:1}]})),/SHIPPING_INVALID_LINES/);
  await assert.rejects(createOrderShipment(db,org,actor.id,order.id,request(item,1.5)),/SHIPPING_INVALID_INPUT/);
  await assert.rejects(createOrderShipment(db,org,actor.id,order.id,request(item,0)),/SHIPPING_INVALID_INPUT/);
  await assert.rejects(createOrderShipment(db,org,actor.id,order.id,request(item,1,{shipmentDate:'2026-02-30'})),/SHIPPING_INVALID_INPUT/);
  await assert.rejects(db.$executeRawUnsafe('DELETE FROM "OrderShipment" WHERE id=$1',first.id),/SHIPPING_HISTORY_IMMUTABLE/);
  await cancelOrderShipment(db,org,actor.id,order.id,over.id,{version:1,reason:'Wrong quantity'});
  await cancelOrderShipment(db,org,actor.id,order.id,over.id,{version:1,reason:'Wrong quantity'});
  const restored=await shippingDetail(db,org,actor.id,order.id);assert.equal(restored.totals.shipped,8);assert.equal(restored.totals.remaining,11);assert.equal(restored.shipments.length,2);
  await db.attrColor.update({where:{id:s.color.id},data:{name:'Renamed White'}});
  assert.equal((await shippingDetail(db,org,actor.id,order.id)).shipments.find(row=>row.id===first.id).lines[0].color.name,'White');
  assert.deepEqual(await db.$queryRawUnsafe('SELECT * FROM "OrderShippingPolicy" WHERE "workOrderId"=$1',order.id),oldPolicy);
  assert.deepEqual(await db.workOrder.findUnique({where:{id:order.id}}),original);
  assert.equal(await db.invoice.count(),0);assert.equal(await db.workRecord.count(),0);
  assert.equal((await targetActor(db,org,admin.id,'SHIPPING')).id,admin.id);
  const worker=await db.employee.create({data:{orgId:org,name:'Worker',gradeId:s.grade.id,orgRole:'WORKER',status:'ACTIVE'}});await assert.rejects(shippingActor(db,org,worker.id),/SHIPPING_ACCESS_DENIED/);
  const other=await seed(db);await assert.rejects(shippingDetail(db,org,other.actor.id,order.id),/SHIPPING_ACCESS_DENIED/);await assert.rejects(shippingDetail(db,other.org,other.actor.id,order.id),/SHIPPING_NOT_FOUND/);
  const routes=new Map(),app=Object.fromEntries(['get','put','post'].map(method=>[method,(path,handler)=>routes.set(method+path,handler)]));
  registerOrderShipmentRoutes(app,db,{requireOrgRole:async()=>({organization:s.company}),actorId:()=>actor.id,canAccess:async()=>false});
  await assert.rejects(routes.get('get/orders/:orderId/shipments')({query:{},params:{orderId:order.id}},{json:()=>assert.fail()}),/SHIPPING_ACCESS_DENIED/);
 }finally{await f.close();}
});

test('shipment migration rolls back its guard changes and detail queries select only the requested accessible order',async()=>{
 const f=await changeApprovalFixture({beforeMigration:async(f,m)=>{
  if(m.version!=='20261130020000_order_shipment_recording')return;
  await f.pg.exec('BEGIN');await f.pg.exec(m.sql);await f.pg.exec('ROLLBACK');
  assert.equal((await f.pg.query("SELECT to_regprocedure('baro_order_shipment_guard_v2()') IS NULL AS absent")).rows[0].absent,true);
 }});try{
  const s=await seed(f.db);await f.db.workOrder.create({data:{orgId:s.org,sellerOrgId:s.org,buyerOrgId:s.buyer.id,customerId:s.buyer.id,orderId:randomUUID(),orderNumber:'Other',totalQuantity:0}});
  const result=await loadOrderListCandidates(f.db,s.org,[{orgId:s.org}],{workOrderItems:true},s.order.orderId);
  assert.equal(result.orders.length,1);assert.equal(result.orders[0].id,s.order.id);
  const other=await seed(f.db);assert.equal((await loadOrderListCandidates(f.db,other.org,[{orgId:other.org}],{workOrderItems:true},s.order.orderId)).orders.length,0);
 }finally{await f.close();}
});

test('shipment target guard migration is rollback-safe and repeatable without changing records',async()=>{
 const f=await changeApprovalFixture({beforeMigration:async(f,m)=>{
  if(m.version!=='20261202010000_order_shipping_targets')return;
  await f.pg.exec('BEGIN');await f.pg.exec(m.sql);await f.pg.exec('ROLLBACK');
  assert.equal((await f.pg.query("SELECT to_regprocedure('baro_order_shipment_target_guard()') IS NULL AS absent")).rows[0].absent,true);
 }});try{
  const s=await seed(f.db),input=request(s.item,1),first=await createOrderShipment(f.db,s.org,s.actor.id,s.order.id,input);
  const m=require('../backend/scripts/migrate-entity-profiles').migrations().find(m=>m.version==='20261202010000_order_shipping_targets');
  await f.pg.exec(m.sql);await f.pg.exec(m.sql);
  assert.equal((await shippingDetail(f.db,s.org,s.actor.id,s.order.id)).shipments[0].id,first.id);
 }finally{await f.close();}
});


test('zero-order gender and size shipments preserve source FKs, order quantities and gender-specific balances',async()=>{
 const f=await changeApprovalFixture();try{
  const {db}=f,{org,actor,order,item}=await seed(db);
  const before=await db.workOrderItem.findMany({where:{workOrderId:order.id}});
  const input=request(item,1,{lines:[{itemId:item.id,gender:'W',size:'S',quantity:3},{itemId:item.id,gender:'U',size:'S',quantity:2},{itemId:item.id,gender:'M',size:'S',quantity:1}]});
  const shipment=await createOrderShipment(db,org,actor.id,order.id,input);
  assert.equal((await createOrderShipment(db,org,actor.id,order.id,input)).id,shipment.id);
  const detail=await shippingDetail(db,org,actor.id,order.id);
  assert.deepEqual(detail.totals,{ordered:20,shipped:6,remaining:20,excess:6});
  for(const [gender,quantity] of [['W',3],['U',2],['M',1]]){const cell=detail.cells.find(c=>c.gender===gender&&c.size==='S');assert.equal(cell.ordered,0);assert.equal(cell.shipped,quantity);assert.equal(cell.remaining,0);}
  assert.deepEqual(await db.workOrderItem.findMany({where:{workOrderId:order.id}}),before);
  await assert.rejects(createOrderShipment(db,org,actor.id,order.id,request(item,1,{lines:[{itemId:item.id,gender:'OTHER',size:'S',quantity:1}]})),/SHIPPING_INVALID_INPUT/);
  await assert.rejects(db.$executeRawUnsafe('UPDATE "OrderShipment" SET lines=$1::jsonb WHERE id=$2',JSON.stringify([]),shipment.id),/SHIPPING_HISTORY_IMMUTABLE/);
  await cancelOrderShipment(db,org,actor.id,order.id,shipment.id,{version:1,reason:'Correction'});
  assert.equal((await shippingDetail(db,org,actor.id,order.id)).totals.shipped,0);
  const numeric=await db.workOrder.create({data:{orgId:org,sellerOrgId:org,orderId:randomUUID(),orderNumber:'NUMERIC',workOrderItems:{create:[{styleId:item.styleId,colorId:item.colorId,gender:'U',sizeQuantities:{'100':5},totalQuantity:5}]}},include:{workOrderItems:true}});
  const numericItem=numeric.workOrderItems[0];
  await createOrderShipment(db,org,actor.id,numeric.id,request(numericItem,2,{lines:[{itemId:numericItem.id,gender:'U',size:'110',quantity:2}]}));
  const numericDetail=await shippingDetail(db,org,actor.id,numeric.id);assert.equal(numericDetail.order.sizeSetCode,'URD_NUMERIC');assert.equal(numericDetail.cells.length,11);assert.equal(numericDetail.totals.excess,2);
  await assert.rejects(createOrderShipment(db,org,actor.id,numeric.id,request(numericItem,1,{lines:[{itemId:numericItem.id,gender:'M',size:'110',quantity:1}]})),/SHIPPING_INVALID_LINES/);
 }finally{await f.close();}
});

test('shipment dimension migration is rollback-safe and repeatable',async()=>{
 const f=await changeApprovalFixture({beforeMigration:async(f,m)=>{if(m.version!=='20261130060000_order_shipment_dimensions')return;await f.pg.exec('BEGIN');await f.pg.exec(m.sql);await f.pg.exec('ROLLBACK');assert.equal((await f.pg.query("SELECT to_regprocedure('baro_order_shipment_guard_v3()') IS NULL AS absent")).rows[0].absent,true);await f.pg.exec(m.sql);}});await f.close();
});


test('balance grouping uses real style/color FKs and preserves historical source dimensions when a gender is added',()=>{
 const source={id:1,styleId:10,colorId:20,style:{id:10},color:{id:20},gender:'M',sizeQuantities:{S:10}};
 const lines=[{itemId:1,gender:'W',size:'S',quantity:3}];
 const cells=shippingCells([source,{...source,id:2,gender:'W',sizeQuantities:{S:7}}],[{lines}]);
 const women=cells.filter(c=>c.gender==='W'&&c.size==='S');assert.equal(women.length,1);assert.equal(women[0].itemId,2);assert.equal(women[0].shipped,3);assert.equal(women[0].remaining,4);
 const numeric=shippingCells([{...source,gender:'U',sizeQuantities:{'100':5}}],[]);assert.equal(numeric.length,11);assert.ok(numeric.every(c=>c.gender==='U'));assert.equal(numeric.find(c=>c.size==='100').remaining,5);
 const legacy=shippingCells([{...source,gender:null}],[]);assert.equal(legacy.find(c=>c.gender==='U'&&c.size==='S').ordered,10);
});

test('company shipment history filters stored shipments and isolates other companies',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seed(db),other=await seed(db);
  const {listOrderShipments}=require('../backend/dist/services/orderShipments');
  const first=await createOrderShipment(db,s.org,s.actor.id,s.order.id,request(s.item,3));
  await createOrderShipment(db,s.org,s.actor.id,s.order.id,request(s.item,5,{shipmentDate:'2026-12-01'}));
  await createOrderShipment(db,other.org,other.actor.id,other.order.id,request(other.item,9));
  let result=await listOrderShipments(db,s.org,s.actor.id,{});
  assert.equal(result.total,2);assert.equal(result.rows[0].shipmentDate,'2026-12-01');
  assert.equal(result.rows[0].orderNumber,s.order.orderNumber);
  assert.equal((await listOrderShipments(db,s.org,s.actor.id,{from:'2026-12-01'})).total,1);
  assert.equal((await listOrderShipments(db,s.org,s.actor.id,{q:'Shirt'})).total,2);
  assert.equal((await listOrderShipments(db,s.org,s.actor.id,{q:'missing'})).total,0);
  await cancelOrderShipment(db,s.org,s.actor.id,s.order.id,first.id,{version:first.version,reason:'Returned'});
  assert.equal((await listOrderShipments(db,s.org,s.actor.id,{})).total,1);
  assert.equal((await listOrderShipments(db,s.org,s.actor.id,{status:'all'})).total,2);
  assert.equal((await listOrderShipments(db,s.org,s.actor.id,{status:'cancelled'})).rows[0].cancellationReason,'Returned');
  assert.equal((await listOrderShipments(db,s.org,s.actor.id,{page:1})).rows.length,0);
  await assert.rejects(listOrderShipments(db,s.org,other.actor.id,{}),/SHIPPING_ACCESS_DENIED/);
  await assert.rejects(listOrderShipments(db,s.org,s.actor.id,{from:'2026-02-30'}),/SHIPPING_INVALID_INPUT/);
 }finally{await f.close();}
});

test('multi-order dispatch is atomic, scoped, balance checked and replayable',async()=>{
 const {createShipmentBatch,outboundList}=require('../backend/dist/services/orderShipments');
 const f=await changeApprovalFixture();
 try{
  const db=f.db,s=await seed(db),{org,actor,order,item,style,color,buyer}=s;
  await db.workOrder.update({where:{id:order.id},data:{status:'IN_PROGRESS'}});
  const second=await db.workOrder.create({data:{orgId:org,sellerOrgId:org,customerId:buyer.id,buyerOrgId:buyer.id,status:'PRODUCTION_DONE',orderId:randomUUID(),orderNumber:'L19-2',totalQuantity:10,workOrderItems:{create:[{itemId:'white',styleId:style.id,colorId:color.id,gender:'M',sizeQuantities:{XL:10},totalQuantity:10}]}},include:{workOrderItems:true}});
  const line=(orderId,itemId,quantity)=>({orderId,lines:[{itemId,size:'XL',gender:'M',quantity}]});
  const input={clientKey:'out_'+randomUUID(),shipmentDate:'2026-12-31',orders:[line(order.id,item.id,3),line(second.id,second.workOrderItems[0].id,11)]};
  const save=()=>createShipmentBatch(db,org,actor.id,input);
  await assert.rejects(save,/SHIPPING_INVALID_LINES/);
  assert.equal((await shippingDetail(db,org,actor.id,order.id)).totals.shipped,0);
  input.orders[1].lines[0].quantity=10;
  assert.deepEqual(await save(),await save());
  assert.equal((await shippingDetail(db,org,actor.id,order.id)).totals.shipped,3);
  input.orders.pop();
  await assert.rejects(save,/SHIPPING_CHANGED/);
  const rows=await outboundList(db,org,{batch:input.clientKey});
  assert.deepEqual(rows[0].orders.map(o=>o.qty),[3,10]);
  assert.deepEqual(await outboundList(db,buyer.id,{}),[]);
 }finally{await f.close();}
});
