import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import conversion from '../backend/dist/services/materialConversion.js';
import registration from '../backend/dist/services/materialRegistration.js';
import materials from '../backend/dist/services/materialItems.js';
import units from '../backend/dist/services/materialUnits.js';
import movements from '../backend/dist/services/inventoryMovements.js';
import metadata from '../backend/dist/services/expenseMetadata.js';
import winding from '../backend/dist/services/materialWinding.js';
import {materialMeasurePresetValues} from '../frontend/src/constants/materialConversion.js';

test('package content uses compatible measurement units; legacy count snapshots remain counts',async()=>{
 const m={id:2,code:'m',categories:['LENGTH']},pcs={id:1,code:'PCS',categories:['PACKAGING']},cone={id:3,code:'cone',categories:['PACKAGING']},bundle={id:4,code:'bundle',categories:['PACKAGING']},kg={id:5,code:'kg',categories:['WEIGHT']};
 assert.equal(conversion.isBundleUnit(pcs),false);
 assert.equal(conversion.physicalUnitMeasure(pcs).dimension,'count');
 assert.equal(winding.windingUnitLabel(cone,{bundle:{quantity:'100',unit:m}},'Cone'),'cone(100m)','new financial line labels retain package content');
 const db={expenseUnit:{findFirst:async({where})=>[m,pcs,cone,bundle,kg].find(u=>u.id===where.id)}};
 const spec=await conversion.prepareCompositeSpecs(db,{bundle:{quantity:'2.5',unitId:5}});
 const inverse=await conversion.prepareCompositeSpecs(db,{bundle:{quantity:'3',unitId:2,direction:'INVERSE'}});
 assert.equal(conversion.unitMeasure(kg,inverse).factor.mul(6).toString(),'2','6kg with 3kg per meter reports 2m');
 await assert.rejects(conversion.prepareCompositeSpecs(db,{bundle:{quantity:'0',unitId:2,direction:'INVERSE'}}),/INVALID_BUNDLE_SPEC/);
 await assert.rejects(conversion.prepareCompositeSpecs(db,{bundle:{quantity:'3',unitId:2,direction:'OTHER'}}),/INVALID_BUNDLE_SPEC/);

 assert.equal(conversion.unitMeasure(bundle,spec).factor.toString(),'2.5');
 await assert.rejects(conversion.prepareCompositeSpecs(db,{bundle:{quantity:'2.5',unitId:1}}),/INVALID_BUNDLE_SPEC/);
 await assert.rejects(conversion.prepareCompositeSpecs(db,{bundle:{quantity:'10',unitId:3}}),/INVALID_BUNDLE_SPEC/);
 await assert.rejects(conversion.prepareCompositeSpecs(db,{bundle:{quantity:'10',unitId:2},winding:{lengthMeters:'10'}}),/INVALID_BUNDLE_SPEC/);
 assert.deepEqual(units.materialUnits({materialSettings:{representativeUnitId:2}},[m,pcs,cone,bundle,kg]).map(u=>u.id),[2,1,3,4,5]);
});

test('legacy winding presets remain available in the common package field without assigning lengths to counts or yards',()=>{
 const presets=[{lengthMeters:'500'},{quantity:'100',unitId:2},{length:'10',unitId:3,lengthMeters:'9.144'},'700'];
 assert.deepEqual(materialMeasurePresetValues(presets,{id:2,code:'m'}),['500','100','9.144','700']);
 assert.deepEqual(materialMeasurePresetValues(presets,{id:3,code:'yard'}),['10']);
 assert.deepEqual(materialMeasurePresetValues(presets,{id:1,code:'pcs'}),[]);
});

test('shipping keeps individual pieces available while material settings stop asking for unit categories',async()=>{
 const handlers=new Map(),app=Object.fromEntries(['get','post','put','delete'].map(method=>[method,(path,fn)=>handlers.set(method+path,fn)]));let query;
 metadata.registerExpenseUnitRoutes(app,{expenseUnit:{findMany:async input=>{query=input;return [];}}},{requireOrgRole:async()=>({})});
 await handlers.get('get/expense-units')({query:{category:'PACKAGING'}},{json(){}});
 assert.equal(query.where.isActive,true);assert.deepEqual(query.where.OR[0],{categories:{has:'PACKAGING'}});assert.ok(query.where.OR[1].code.in.includes('PCS'));
 assert.doesNotMatch(readFileSync('frontend/src/pages/App/AccountingCodeSettings.jsx','utf8'),/<UnitCategoryField/);
 assert.doesNotMatch(readFileSync('frontend/src/components/MaterialMasterList.jsx','utf8'),/unitCategoryFieldLabel/);
 for(const file of ['backend/scripts/migrate-entity-profiles.js','backend/scripts/railway-schema-preflight.js','backend/src/runtime/schemaCatalog.ts'])assert.match(readFileSync(file,'utf8'),file.includes('migrate-entity')?/20261216090000_material_package_reporting/:/baro_material_package_reporting_ready/);
});

test('common package specs persist through registration, enforce DB guards and aggregate without rewriting snapshots',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id,scope={orgId:org,actorId:actor};
  const base=await db.transactionCodeBase.findUnique({where:{id:s.code.baseId}});
  await db.accountingCodeIndustry.create({data:{baseId:base.id,systemIndustryId:base.serviceTypeId}});
  await db.settingServiceDefault.update({where:{id:base.serviceTypeId},data:{materialManagement:true}});
  const ensure=async(code,categories)=>(await db.expenseUnit.findMany()).find(u=>u.code.toLowerCase()===code.toLowerCase())||db.expenseUnit.create({data:{code,nameEn:code,nameKo:code,nameVi:code,categories}});
  const m=await ensure('m',['LENGTH']),pcs=await ensure('PCS',['COUNT']),cone=await ensure('cone',['PACKAGING']),bundle=await ensure('bundle',['PACKAGING']),kg=await ensure('kg',['WEIGHT']);
  await db.transactionCodeBase.update({where:{id:base.id},data:{materialUnitId:m.id,materialSettings:{enabled:true,stockFields:['unit'],unitInput:'REQUIRED',colorInput:'HIDDEN',representativeUnitId:m.id,masterInputs:{owner:'REQUIRED',type:'HIDDEN',color:'HIDDEN'}}}});
  const options=await materials.systemMaterialOptions(db,org,base.id);
  assert.ok(options.some(row=>row.unitId===cone.id));assert.ok(options.some(row=>row.unitId===kg.id));
  const register=async(unit,quantity,inner=m)=>db.$transaction(tx=>registration.approveMaterialCandidate(tx,scope,{baseId:base.id,masterId:options.find(o=>o.unitId===unit.id).id,ownerId:s.vendor.id,typeText:'',bundle:{quantity,unitId:inner.id}},randomUUID()));
  const a=await register(cone,'100'),b=await register(cone,'200'),c=await register(bundle,'10.5');
  await assert.rejects(register(bundle,'100',pcs),/MATERIAL_UNIT_INCOMPATIBLE/);
  const rows=await db.$queryRaw`SELECT v.id,v."masterId",v."baseId",v.attributes,i.data AS master FROM "InventoryVariant" v JOIN "MaterialItem" i ON i.id=v."masterId" AND i."orgId"=v."orgId" WHERE v."orgId"=${org}`;
  const before=JSON.stringify(rows),stock=await conversion.representativeStock(db,org,rows.map(row=>({...row,quantity:row.id===a.id?'100':row.id===b.id?'200':'2'})));
  assert.equal(stock.length,1);assert.equal(stock[0].quantity,'50021');assert.equal(stock[0].sources.length,3);assert.equal(JSON.stringify(rows),before);
  const handlers=new Map(),app=Object.fromEntries(['get','post','put','delete'].map(method=>[method,(path,fn)=>handlers.set(method+path,fn)]));
  movements.registerInventoryMovementRoutes(app,db,async()=>scope);
  metadata.registerExpenseUnitRoutes(app,db,{requireOrgRole:async()=>scope});
  let shippingUnits;await handlers.get('get/expense-units')({query:{category:'PACKAGING'}},{json(data){shippingUnits=data;}});
  assert.ok(shippingUnits.some(unit=>unit.id===pcs.id),'shipping keeps actual PCS candidates after reclassification');
  const call=async(method,path,body)=>{let value;await handlers.get(method+path)({query:{},body},{json(data){value=data;},status(){return this;}});return value;};
  const move=(variant,quantity)=>({clientKey:randomUUID(),masterId:rows.find(row=>row.id===variant.id).masterId,variantId:variant.id,variantRevision:variant.revision,date:'2026-12-16',quantity,remark:'Package reporting regression',approvalRevision:0});
  await call('post','/inventory-entry',move(a,'100'));await call('post','/inventory-entry',move(b,'200'));
  assert.equal((await call('get','/inventory-entry/stock')).find(row=>row.representative).quantity,'50000');
  const issue=move(a,'-1');await call('post','/inventory-entry',issue);await call('post','/inventory-entry',issue);
  assert.equal((await call('get','/inventory-entry/stock')).find(row=>row.representative).quantity,'49900','one 100m cone is fully deducted and retry never deducts twice');
  const [existing]=rows.filter(r=>r.id===a.id);
  await assert.rejects(db.$executeRawUnsafe('INSERT INTO "InventoryVariant"(id,"orgId","masterId","baseId","ownerId",attributes,identity) SELECT $1,"orgId","masterId","baseId","ownerId",attributes-\'bundle\',$2 FROM "InventoryVariant" WHERE id=$3',randomUUID(),randomUUID(),a.id),/BUNDLE_SPEC_REQUIRED/);
  assert.equal(existing.attributes.bundle.quantity,'100');
  const cross=await register(kg,'3');

  const crossRows=await db.$queryRaw`SELECT v.id,v."masterId",v."baseId",v.attributes,i.data AS master FROM "InventoryVariant" v JOIN "MaterialItem" i ON i.id=v."masterId" WHERE v.id=${cross.id}`;
  assert.equal((await conversion.representativeStock(db,org,crossRows.map(row=>({...row,quantity:'5'}))))[0].quantity,'15','5kg at 3m/kg reports 15m');
  assert.equal(crossRows[0].master.unit.id,kg.id,'purchase unit remains kg');
  const crossMove={...move(a,'5'),masterId:crossRows[0].masterId,variantId:cross.id,variantRevision:cross.revision};
  await call('post','/inventory-entry',crossMove);await call('post','/inventory-entry',crossMove);
  assert.equal((await call('get','/inventory-entry/stock')).find(row=>row.representative).quantity,'49915','cross-unit movement and retry keep 5kg as 15m');

  const inverse=await db.$transaction(tx=>registration.approveMaterialCandidate(tx,scope,{baseId:base.id,masterId:options.find(o=>o.unitId===kg.id).id,ownerId:s.vendor.id,typeText:'',bundle:{quantity:'3',unitId:m.id,direction:'INVERSE'}},randomUUID()));
  assert.notEqual(inverse.id,cross.id,'same number and units in opposite directions have distinct identities');
  const inverseRows=await db.$queryRaw`SELECT v.id,v."baseId",v.attributes,i.data AS master FROM "InventoryVariant" v JOIN "MaterialItem" i ON i.id=v."masterId" WHERE v.id=${inverse.id}`;
  assert.equal(inverseRows[0].attributes.bundle.direction,'INVERSE');
  assert.equal((await conversion.representativeStock(db,org,inverseRows.map(row=>({...row,quantity:'6'}))))[0].quantity,'2');
  const mm=await ensure('mm',['LENGTH']);
  await db.transactionCodeBase.update({where:{id:base.id},data:{materialSettings:{...(await db.transactionCodeBase.findUnique({where:{id:base.id}})).materialSettings,representativeUnitId:kg.id}}});
  const reverseOptions=await materials.systemMaterialOptions(db,org,base.id);
  const reverse=await db.$transaction(tx=>registration.approveMaterialCandidate(tx,scope,{baseId:base.id,masterId:reverseOptions.find(o=>o.unitId===mm.id).id,ownerId:s.vendor.id,typeText:'',bundle:{quantity:'0.002',unitId:kg.id}},randomUUID()));
  const reverseRows=await db.$queryRaw`SELECT v.id,v."masterId",v."baseId",v.attributes,i.data AS master FROM "InventoryVariant" v JOIN "MaterialItem" i ON i.id=v."masterId" WHERE v.id=${reverse.id}`;
  assert.equal((await conversion.representativeStock(db,org,reverseRows.map(row=>({...row,quantity:'5000'}))))[0].quantity,'10','5000mm at .002kg/mm reports 10kg');
  await assert.rejects(db.$transaction(tx=>registration.approveMaterialCandidate(tx,scope,{baseId:base.id,masterId:reverseOptions.find(o=>o.unitId===mm.id).id,ownerId:s.vendor.id,typeText:''},randomUUID())),/MATERIAL_UNIT_INCOMPATIBLE/);
  const migration=readFileSync('backend/prisma/migrations/20261216090000_material_package_reporting/migration.sql','utf8');
  const settings=await db.transactionCodeBase.findUnique({where:{id:base.id}});await f.pg.exec(migration);await f.pg.exec(readFileSync('backend/prisma/migrations/20261217010000_material_cross_measure_reporting/migration.sql','utf8'));assert.deepEqual((await db.transactionCodeBase.findUnique({where:{id:base.id}})).materialSettings,settings.materialSettings,'rerunning does not overwrite subsequent settings');
 }finally{await f.close();}
});
