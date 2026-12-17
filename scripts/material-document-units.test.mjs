import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {seedExpenseVariant} from './helpers/expense-variant-fixture.mjs';
import {currentExpenseInput} from './helpers/ready-evidence.mjs';
import materials from '../backend/dist/services/materialItems.js';
import expenses from '../backend/dist/services/expenseRequest.js';
import conversion from '../backend/dist/services/materialConversion.js';
import movements from '../backend/dist/services/inventoryMovements.js';
import transaction from '../backend/dist/services/transactionRequest.js';
import {materialDocumentTotal,validMaterialDocumentMeasure} from '../frontend/src/utils/materialDocumentMeasure.mjs';
import {materialExpenseLineSelection} from '../frontend/src/utils/materialLineSelection.mjs';

test('expense purchase unit is explicit: automatic lengths, both rate directions, custom packages and unchanged source',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const base=await db.transactionCodeBase.findUnique({where:{id:s.code.baseId}});
  await db.accountingCodeIndustry.create({data:{baseId:base.id,systemIndustryId:base.serviceTypeId}});
  await db.settingServiceDefault.update({where:{id:base.serviceTypeId},data:{materialManagement:true}});
  const ensure=async(code,categories)=>(await db.expenseUnit.findMany()).find(u=>u.code.toLowerCase()===code.toLowerCase())||db.expenseUnit.create({data:{code,nameEn:code,nameKo:code,nameVi:code,categories}});
  const m=await ensure('m',['LENGTH']),yd=await ensure('yd',['LENGTH']),kg=await ensure('kg',['WEIGHT']),pack=await ensure('CUSTOM_SACK',[]);
  await db.transactionCodeBase.update({where:{id:base.id},data:{materialUnitId:m.id,materialSettings:{enabled:true,stockFields:['unit'],unitInput:'REQUIRED',colorInput:'HIDDEN',representativeUnitId:m.id,masterInputs:{owner:'REQUIRED',type:'HIDDEN',color:'HIDDEN'}}}});
  const master=(await materials.systemMaterialOptions(db,org,base.id)).find(row=>row.unitId===m.id);
  const source=await seedExpenseVariant(db,s,master.id);
  const [before]=await db.$queryRaw`SELECT * FROM "InventoryVariant" WHERE id=${source.materialVariantId}`;
  const item={...source,transactionCodeId:s.code.id,unitId:m.id,currency:'USD',quantity:'5',unitPrice:'10',vatRate:'0',details:{}};
  const create=async patch=>{
   const body=currentExpenseInput(s,{clientKey:randomUUID(),partnerOrgId:s.vendor.id,requestDate:'2026-12-17',items:[{...item,...patch}]});
   const doc=await db.$transaction(tx=>expenses.registerExpenseRequest(tx,org,actor,body));
   const retry=await db.$transaction(tx=>expenses.registerExpenseRequest(tx,org,actor,body));assert.equal(retry.id,doc.id);
   if(patch.materialMeasure?.bundle)await assert.rejects(db.$transaction(tx=>expenses.registerExpenseRequest(tx,org,actor,{...body,items:body.items.map(row=>({...row,materialMeasure:{bundle:{...row.materialMeasure.bundle,quantity:'99'}}}))})),/EXPENSE_REQUEST_RETRY_MISMATCH/);
   return db.partnerTransactionCost.findFirst({where:{expenseRequestId:doc.id}});
  };
  const yard=await create({unitId:yd.id,materialMeasure:{bundle:null,winding:null}});
  assert.equal(yard.unitId,yd.id);assert.equal(yard.quantity.toString(),'5');assert.equal(yard.amount.toString(),'50');
  const forward=await create({unitId:kg.id,materialMeasure:{bundle:{quantity:'3',unitId:m.id},winding:null}});
  const inverse=await create({unitId:kg.id,materialMeasure:{bundle:{quantity:'2',unitId:m.id,direction:'INVERSE'},winding:null}});
  const custom=await create({unitId:pack.id,materialMeasure:{bundle:{quantity:'100',unitId:m.id},winding:null}});
  const totals=await Promise.all([yard,forward,inverse,custom].map(async cost=>{
   const snap=cost.materialItemSnapshot;
   const [variant]=await db.$queryRaw`SELECT * FROM "InventoryVariant" WHERE id=${snap.variantId}`;
   return (await conversion.representativeStock(db,org,[{...variant,master:snap,quantity:cost.quantity.toString()}]))[0].quantity;
  }));
  assert.deepEqual(totals,['4.572','15','2.5','500']);
  await assert.rejects(create({unitId:kg.id,materialMeasure:{bundle:null,winding:null}}),/MATERIAL_UNIT_INCOMPATIBLE/);
  await assert.rejects(create({unitId:pack.id}),/MATERIAL_UNIT_INCOMPATIBLE/);
  await assert.rejects(create({unitId:kg.id,materialMeasure:{bundle:{quantity:'0',unitId:m.id}}}),/INVALID_BUNDLE_SPEC/);
  await assert.rejects(create({unitId:yd.id,materialMeasure:{bundle:{quantity:'100',unitId:m.id}}}),/MATERIAL_UNIT_INCOMPATIBLE/);
  assert.deepEqual((await db.$queryRaw`SELECT * FROM "InventoryVariant" WHERE id=${source.materialVariantId}`)[0],before);
  assert.equal((await db.$queryRaw`SELECT count(*)::integer AS count FROM "InventoryStockItem" WHERE "orgId"=${org}`)[0].count,0,'financial entry does not change stock');
  const raw={...item,partnerOrgId:s.vendor.id,transactionDate:'2026-12-17',clientKey:randomUUID(),unitId:kg.id,materialMeasure:{bundle:{quantity:'3',unitId:m.id}}};
  const first=await db.$transaction(tx=>transaction.registerTransactionRequest(tx,org,actor,raw,undefined,true));
  assert.equal((await db.$transaction(tx=>transaction.registerTransactionRequest(tx,org,actor,raw,undefined,true))).id,first.id);
  const handlers=new Map(),app=Object.fromEntries(['get','post','put','delete'].map(method=>[method,(path,fn)=>handlers.set(method+path,fn)]));
  movements.registerInventoryMovementRoutes(app,db,async()=>({orgId:org,actorId:actor}));
  const doc=await db.expenseRequest.findUnique({where:{id:forward.expenseRequestId}}),snap=forward.materialItemSnapshot;
  const receive={clientKey:randomUUID(),masterId:forward.materialItemId,variantId:snap.variantId,variantRevision:snap.variantRevision,date:'2026-12-17',quantity:'5',remark:'Purchase unit regression',expenseItemId:forward.id,expenseRequestVersion:doc.version,approvalRevision:0};
  const call=async(method,path,body)=>{let result;await handlers.get(method+path)({query:{},body},{json(value){result=value;},status(){return this;}});return result;};
  await call('post','/inventory-entry',receive);await call('post','/inventory-entry',receive);
  assert.equal((await call('get','/inventory-entry/stock')).find(row=>row.representative).quantity,'15','linked financial purchase receives 5kg once and reports 15m');
 }finally{await f.close();}
});

test('document preview uses automatic metric factors and exact arithmetic for manual inverse rates',()=>{
 const m={id:1,code:'m'},kg={id:2,code:'kg'},yard={id:3,code:'yd'};
 assert.equal(materialDocumentTotal('5',yard,m),'4.572');
 assert.equal(materialDocumentTotal('5',{code:'cone'},m,{winding:{length:'3',unitId:3,unit:yard}}),'13.716','edited winding previews use the selected length unit before server normalization');
 assert.equal(materialDocumentTotal('5',{code:'cone'},m,{winding:{length:'',unitId:3,unit:yard}}),'');
 assert.equal(materialDocumentTotal('6',kg,m,{bundle:{quantity:'3',unitId:1,unit:m,direction:'INVERSE'}}),'2');
 assert.equal(materialDocumentTotal('9007199254740993',m,m),'9007199254740993');
 assert.equal(validMaterialDocumentMeasure({materialItemId:'source',unit:kg,unitId:2,materialReportingUnit:m,materialItemSnapshot:{unit:m,unitId:1},materialMeasure:{bundle:null,winding:null}}),false);
});

test('explicit material selection defaults to the base reporting unit and preserves a later manual choice',()=>{
 const m={id:1,code:'m',nameEn:'Meter'},kg={id:2,code:'kg',nameEn:'Kilogram'};
 const row={id:'kg-master',unitId:2,data:{variantId:'kg-source',unit:kg,bundle:{quantity:'3',unitId:1,unit:m}}};
 const selected=materialExpenseLineSelection({details:{}},row,m);
 assert.equal(selected.unitId,1);assert.equal(selected.unit,m);assert.equal(selected.materialItemSnapshot.unitId,2);
 assert.deepEqual(selected.materialMeasure,{bundle:null,winding:null});assert.equal(selected.details.quantityUnit,'Meter');
 assert.equal(validMaterialDocumentMeasure(selected),true,'default meter input needs no cross-dimension rate');
 const custom={...selected,unitId:2,unit:kg,materialMeasure:{bundle:row.data.bundle,winding:null}};
 const reselected=materialExpenseLineSelection(custom,row,m);
 assert.equal(reselected.unitId,2);assert.deepEqual(reselected.materialMeasure,custom.materialMeasure);
 assert.equal(materialExpenseLineSelection({details:{}},row,kg).unitId,2,'a kilogram representative defaults to kilograms');
});
