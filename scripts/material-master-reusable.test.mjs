import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {registerMaterialItemRoutes,prepareMaterialSelection}=require('../backend/dist/services/materialItems');
const {writeInventoryVariant}=require('../backend/dist/services/inventoryVariants');

test('shared names in document selectors require their own business access and never grant material registration',async()=>{
 const routes=new Map(),features=[],queries=[],app=Object.fromEntries(['get','post','put','delete'].map(method=>[method,(path,h)=>routes.set(method+path,h)]));
 const db={employee:{findFirst:async()=>({id:3,orgRole:'ACCOUNTANT'})},transactionCodeBase:{findMany:async input=>{queries.push(input.where);return [];}},expenseUnit:{findMany:async()=>[]}};
 registerMaterialItemRoutes(app,db,{requireOrgRole:async()=>({organization:{id:1,type:'MANUFACTURER'}}),actorId:()=>3,canAccessCodeItems:async({feature})=>{features.push(feature);return feature!=='INVENTORY_MATERIALS';}});
 for(const [context,feature] of [['EXPENSE','OUTSOURCING_RECORD'],['INVOICE','INVOICE'],['LEDGER','BANK_LEDGER'],['INVENTORY','INVENTORY_MOVEMENTS']]){
  let result;await routes.get('get/material-items/catalogue')({query:{context,baseId:7}},{json:value=>result=value});
  assert.equal(features.at(-1),feature);assert.deepEqual(result,{codes:[],units:[]});
  assert.equal(queries.at(-1).id,context==='INVENTORY'?undefined:7);
 }
 await assert.rejects(routes.get('get/material-items/catalogue')({query:{}},{}),/FEATURE_ACCESS_DENIED/);
 await assert.rejects(routes.get('get/material-items/variant-options')({query:{baseId:7}},{}),/FEATURE_ACCESS_DENIED/);
});

test('shared master is read-only across factories; reusable items require attributes, retain FK and remain company scoped',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),orgId=s.company.id,actorId=s.people.admin.id;
  s.company=await db.organization.update({where:{id:orgId},data:{type:'MANUFACTURER'}});
  await db.organization.update({where:{id:s.other.id},data:{type:'MANUFACTURER'}});
  const unit=await db.expenseUnit.create({data:{code:'MASTER_TEST',nameEn:'Each',nameKo:'개',nameVi:'Cái'}});
  const base=await db.transactionCodeBase.findUnique({where:{id:s.code.baseId}});
  await db.accountingCodeIndustry.create({data:{baseId:base.id,systemIndustryId:base.serviceTypeId}});
  await db.settingServiceDefault.update({where:{id:base.serviceTypeId},data:{materialManagement:true}});
  const settings={enabled:true,stockFields:['unit'],unitInput:'REQUIRED',colorInput:'HIDDEN',masterInputs:{owner:'REQUIRED',type:'REQUIRED',color:'REQUIRED'}};
  await db.transactionCodeBase.update({where:{id:base.id},data:{materialUnitId:unit.id,materialSettings:settings,materialRevision:{increment:1}}});
  const grade=await db.employeeGrade.create({data:{orgId:s.other.id,setId:(await db.employeeGradeSet.create({data:{orgId:s.other.id,code:'OTHER',name:'Other'}})).id,code:'ADMIN',name:'Admin',nameKo:'Admin',nameEn:'Admin',nameVi:'Admin',sortOrder:0}});
  const otherActor=await db.employee.create({data:{orgId:s.other.id,name:'Other admin',orgRole:'ADMIN',gradeId:grade.id,status:'ACTIVE'}});
  const routes=new Map(),app=Object.fromEntries(['get','post','put','delete'].map(method=>[method,(path,h)=>routes.set(method+path,h)]));
  registerMaterialItemRoutes(app,db,{requireOrgRole:async req=>({organization:req.other?{...s.other,type:'MANUFACTURER'}:s.company}),actorId:()=>actorId,canAccessCodeItems:async()=>true});
  const call=async(path,req={})=>{let value;await routes.get('get'+path)({query:{},...req},{json:v=>value=v});return value;};
  // Actor belongs to the requested company; switch the gate for the second read.
  const first=await call('/material-items/catalogue');
  const originalCode=await db.transactionCode.findUnique({where:{id:s.code.id}});
  await db.transactionCode.update({where:{id:s.code.id},data:{nameEn:'Company-only alias'}});
  registerMaterialItemRoutes(app,db,{requireOrgRole:async()=>({organization:{...s.other,type:'MANUFACTURER'}}),actorId:()=>otherActor.id,canAccessCodeItems:async()=>true});
  assert.deepEqual(await call('/material-items/catalogue'),first,'company aliases do not alter the shared master');
  assert.equal(await db.materialItem.count(),0);assert.equal((await db.$queryRaw`SELECT count(*)::int n FROM "InventoryVariant"`)[0].n,0);
  assert.equal(await db.transactionCode.count({where:{ownerOrgId:s.other.id}}),0,'opening a shared master never provisions company codes');
  await db.transactionCode.update({where:{id:s.code.id},data:{nameEn:originalCode.nameEn}});
  registerMaterialItemRoutes(app,db,{requireOrgRole:async()=>({organization:s.company}),actorId:()=>actorId,canAccessCodeItems:async()=>true});
  const options=await call('/material-items/variant-options',{query:{baseId:base.id}});
  assert.deepEqual(options.fields,{type:'REQUIRED',color:'REQUIRED'});
  const type=await db.codeItemType.create({data:{orgId,baseId:base.id,nameKey:'30x40',nameEn:'30x40',nameKo:'30x40',nameVi:'30x40',createdByEmployeeId:actorId}});
  const color=await db.attrColor.create({data:{code:'MASTER_BLUE',name:'Blue',nameEn:'Blue',nameKo:'파랑',nameVi:'Xanh'}});
  const body={clientKey:randomUUID(),baseId:base.id,masterId:options.master.id,ownerId:s.vendor.id,typeId:type.id,colorId:color.id};
  const write=input=>db.$transaction(tx=>writeInventoryVariant(tx,{orgId,actorId},input,'post',input.clientKey));
  await assert.rejects(write({...body,colorId:null}),/VARIANT_INVALID/);
  assert.equal(await db.materialItem.count(),0,'incomplete registration rolls back company placeholders');
  const saved=await write(body);assert.deepEqual(await write(body),saved);
  await assert.rejects(write({...body,clientKey:randomUUID()}),/VARIANT_DUPLICATE|23505/);
  const [item]=await db.$queryRaw`SELECT * FROM "InventoryVariant" WHERE id=${saved.id}`;
  assert.equal(item.colorId,color.id);assert.equal(item.attributes.type.id,type.id);
  assert.equal((await db.$queryRaw`SELECT count(*)::int n FROM "InventoryMovement"`)[0].n,0,'registering an item never posts stock');
  const selection={materialItemId:item.masterId,materialVariantId:item.id,materialVariantRevision:1,materialVariantRequired:true};
  const code=await db.transactionCode.findUnique({where:{id:s.code.id},include:{base:true}});
  const prepared=await db.$transaction(tx=>prepareMaterialSelection(tx,orgId,code,selection));
  assert.equal(prepared.materialItemSnapshot.variantId,item.id);assert.equal(prepared.materialItemSnapshot.color.id,color.id);
  await assert.rejects(db.$transaction(tx=>prepareMaterialSelection(tx,s.other.id,code,selection)),/INVALID_MATERIAL_ITEM/);
  await assert.rejects(db.$transaction(tx=>prepareMaterialSelection(tx,orgId,code,{...selection,materialVariantRevision:99})),/ACCOUNTING_INDUSTRY_CHANGED/);
  const migration=readFileSync('backend/prisma/migrations/20261209010000_material_item_requirements/migration.sql','utf8');
  await f.pg.exec(migration);await f.pg.exec(migration);
  await assert.rejects(db.$transaction(async tx=>{await tx.$queryRaw`SELECT set_config('baro.variant_actor',${String(actorId)},true)`;await tx.$executeRaw`INSERT INTO "InventoryVariant"(id,"orgId","masterId","baseId","ownerId","typeId",attributes,identity,managed) VALUES(${randomUUID()},${orgId},${item.masterId},${base.id},${s.vendor.id},${type.id},${JSON.stringify({...item.attributes,color:null})}::jsonb,${'a'.repeat(64)},true)`;}),/VARIANT_INVALID/,'SQL also rejects a new incomplete managed item');
  assert.deepEqual((await db.$queryRaw`SELECT * FROM "InventoryVariant" WHERE id=${saved.id}`)[0],item,'migration retries never rewrite saved items');
  registerMaterialItemRoutes(app,db,{requireOrgRole:async()=>({organization:{...s.other,type:'MANUFACTURER'}}),actorId:()=>otherActor.id,canAccessCodeItems:async()=>true});
  assert.deepEqual(await call('/material-items/variants'),[],'shared masters never reveal another factory item');
  const otherOptions=await call('/material-items/variant-options',{query:{baseId:base.id}});
  assert.equal(await db.transactionCode.count({where:{ownerOrgId:s.other.id}}),0,'opening registration also remains read-only');
  const otherType=await db.codeItemType.create({data:{orgId:s.other.id,baseId:base.id,nameKey:'30x40',nameEn:'30x40',nameKo:'30x40',nameVi:'30x40',createdByEmployeeId:otherActor.id}});
  const otherBody={...body,clientKey:randomUUID(),masterId:otherOptions.master.id,ownerId:s.other.id,typeId:otherType.id};
  const otherSaved=await db.$transaction(tx=>writeInventoryVariant(tx,{orgId:s.other.id,actorId:otherActor.id},otherBody,'post',otherBody.clientKey));
  assert.notEqual(otherSaved.id,saved.id);
  assert.equal((await call('/material-items/variants'))[0].id,otherSaved.id);
  assert.equal(await db.transactionCode.count({where:{ownerOrgId:s.other.id,baseId:base.id}}),1,'explicit registration provisions the missing company FK');
 }finally{await f.close();}
});
