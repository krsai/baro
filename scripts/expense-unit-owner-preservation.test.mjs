import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {currentExpenseInput} from './helpers/ready-evidence.mjs';
import variants from '../backend/dist/services/inventoryVariants.js';
import materials from '../backend/dist/services/materialItems.js';
import movements from '../backend/dist/services/inventoryMovements.js';
import expenses from '../backend/dist/services/expenseRequest.js';
import stockUnits from '../backend/dist/services/inventoryUnitSelection.js';
import winding from '../backend/dist/services/materialWinding.js';
import owners from '../backend/dist/services/materialOwner.js';

test('expense unit conversion preserves a historical owner without allowing new invalid owners',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id,scope={orgId:org,actorId:actor};
  const base=await db.transactionCodeBase.findUnique({where:{id:s.code.baseId}});
  await db.accountingCodeIndustry.create({data:{baseId:base.id,systemIndustryId:base.serviceTypeId}});
  await db.settingServiceDefault.update({where:{id:base.serviceTypeId},data:{materialManagement:true}});
  const unit=await db.expenseUnit.findFirst({where:{code:'m'}})||await db.expenseUnit.create({data:{code:'m',nameEn:'Meter',nameKo:'미터',nameVi:'Mét',categories:['LENGTH']}});
  const yard=await db.expenseUnit.findFirst({where:{code:'yd'}})||await db.expenseUnit.create({data:{code:'yd',nameEn:'Yard',nameKo:'야드',nameVi:'Yard',categories:['LENGTH']}});
  await db.transactionCodeBase.update({where:{id:base.id},data:{materialUnitId:unit.id,materialSettings:{enabled:true,stockFields:['unit'],representativeUnitId:unit.id,unitInput:'REQUIRED',colorInput:'HIDDEN',masterInputs:{owner:'REQUIRED',type:'HIDDEN',color:'HIDDEN'}}}});
  const master=(await materials.systemMaterialOptions(db,org,base.id)).find(row=>row.unitId===unit.id);
  const body={clientKey:randomUUID(),masterId:master.id,baseId:base.id,ownerId:s.vendor.id,typeId:null,colorId:null};
  const created=await db.$transaction(tx=>variants.writeInventoryVariant(tx,scope,body,'post',body.clientKey));
  let [source]=await db.$queryRaw`SELECT * FROM "InventoryVariant" WHERE id=${created.id}`;
  await db.organization.update({where:{id:s.vendor.id},data:{partyKind:'INDIVIDUAL'}});
  const original=structuredClone(source);
  const kg=await db.expenseUnit.create({data:{code:'REPRO_KG',nameEn:'Kilogram',nameKo:'Kilogram',nameVi:'Kilogram',categories:['WEIGHT']}});
  const input=currentExpenseInput(s,{clientKey:randomUUID(),partnerOrgId:s.vendor.id,requestDate:'2026-12-17',items:['32.6','13.65'].map(quantity=>({transactionCodeId:s.code.id,materialItemId:source.masterId,materialVariantId:source.id,materialVariantRevision:source.revision,unitId:kg.id,materialMeasure:{bundle:{quantity:'9',unitId:unit.id},winding:null},currency:'VND',quantity,unitPrice:'60000',vatRate:'0',details:{}}))});
  const create=()=>db.$transaction(tx=>expenses.registerExpenseRequest(tx,org,actor,input));
  const migration=readFileSync('backend/prisma/migrations/20261217070000_material_unit_owner_preservation/migration.sql','utf8');
  await f.pg.exec(readFileSync('backend/prisma/migrations/20261217040000_material_owner_correction/migration.sql','utf8'));
  const before=await db.expenseRequest.count();
  await assert.rejects(create(),error=>error.status===409&&error.message==='EXPENSE_LINE:1:MATERIAL_UNIT_OWNER_UNAVAILABLE');
  assert.equal(await db.expenseRequest.count(),before,'failed registration rolls back before retry');
  await f.pg.exec(migration);
  const doc=await create();assert.equal(doc.amount,'2775000');assert.equal(doc.items.length,2);
  assert.equal((await create()).id,doc.id,'retry returns the same expense');
  assert.deepEqual((await db.$queryRaw`SELECT * FROM "InventoryVariant" WHERE id=${source.id}`)[0],original);
  const derived=await db.$queryRaw`SELECT * FROM "InventoryVariant" WHERE "orgId"=${org} AND id<>${source.id}`;
  assert.equal(derived.length,1);assert.equal(derived[0].ownerId,source.ownerId);
  assert.deepEqual(derived[0].attributes.owner,source.attributes.owner);
  await assert.rejects(db.$transaction(tx=>variants.writeInventoryVariant(tx,scope,{...body,clientKey:randomUUID()},'post',randomUUID())),/VARIANT_INVALID/);
  await assert.rejects(db.$transaction(async tx=>{
   await tx.$queryRaw`SELECT set_config('baro.variant_actor',${String(actor)},true)`;
   await tx.$executeRaw`INSERT INTO "InventoryVariant"(id,"orgId","masterId","baseId","ownerId",attributes,identity) VALUES(${randomUUID()},${org},${source.masterId},${base.id},${source.ownerId},${JSON.stringify(source.attributes)}::jsonb,${randomUUID()})`;
  }),/INVALID_ITEM_OWNER/,'direct new registration still checks owner');
  for(const [actorId,patch] of [[actor,{ownerId:s.other.id}],[actor,{orgId:s.other.id}],[s.people.admin.id,{attributes:{...source.attributes,color:{id:999}}}],[s.people.admin.id,{typeId:999}]]){
   const candidate={...source,...patch};
   await db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT set_config('baro.variant_actor',${String(actorId)},true),set_config('baro.variant_unit_source',${source.id},true)`;
    const [result]=await tx.$queryRaw`SELECT baro_material_unit_owner_preserved(${JSON.stringify(candidate)}::jsonb) AS allowed`;
    assert.equal(result.allowed,false,'unit derivation cannot change company, owner, type or attributes');
   });
  }
  await f.pg.exec(migration);await f.pg.exec(migration);
 }finally{await f.close();}
});
