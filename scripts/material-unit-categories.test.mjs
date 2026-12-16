import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import codes from '../backend/dist/services/codeBaseManagement.js';
import materials from '../backend/dist/services/materialItems.js';
import registration from '../backend/dist/services/materialRegistration.js';
import settings from '../backend/dist/services/materialCodeSettings.js';
import variants from '../backend/dist/services/inventoryVariants.js';

test('read-only registration options expose every classified unit before company masters exist',async()=>{
 const handlers=new Map(),app=Object.fromEntries(['get','post','put','delete'].map(method=>[method,(path,fn)=>handlers.set(method+path,fn)]));
 const base={id:1,isActive:true,materialRevision:3,materialSettings:{enabled:true,unitCategories:['LENGTH']},industryLinks:[{industry:{isActive:true,materialManagement:true}}]};
 const units=[{id:1,isActive:true,categories:['LENGTH']},{id:2,isActive:true,categories:['LENGTH']},{id:3,isActive:true,categories:['WEIGHT']}];
 const db={transactionCode:{findMany:async()=>[]},materialItem:{findMany:async()=>[]},transactionCodeBase:{findUnique:async()=>base},expenseUnit:{findMany:async()=>units},attrColor:{findMany:async()=>[]},$queryRaw:async(_sql,...values)=>{assert.deepEqual(values,[10,1],'specification presets stay in the requested company and code');return [];}};
 variants.registerInventoryVariantRoutes(app,db,async()=>({orgId:10,actorId:2}));
 const res={json(value){this.body=value;}};await handlers.get('get/material-items/variant-options')({query:{baseId:'1'}},res);
 assert.deepEqual(res.body.masters.map(row=>row.unitId),[1,2]);assert.equal(res.body.master.id,'system:1:1:3');
});

test('category configuration follows active units dynamically and registration retains the explicitly selected unit',async()=>{
 const f=await changeApprovalFixture();try{
  const {db}=f;
  for(const [id,code,suffix] of [[1,'VAT','V'],[2,'ZERO','Z'],[3,'EXEMPT','E']])await db.taxTreatment.create({data:{id,code,suffix,nameEn:code,nameKo:code,nameVi:code}});
  const s=await seedChangeApproval(db);
  const base=await db.transactionCodeBase.findUnique({where:{id:s.code.baseId}});
  await db.settingServiceDefault.update({where:{id:base.serviceTypeId},data:{materialManagement:true}});
  const unit=async(code,category,isActive=true)=>db.expenseUnit.create({data:{code,nameEn:code,nameKo:code,nameVi:code,categories:[category],isActive}});
  const meter=await unit('M_TEST','LENGTH'),yard=await unit('YARD_TEST','LENGTH'),kg=await unit('KG_TEST','WEIGHT');
  await unit('INACTIVE_TEST','LENGTH',false);
  const materialSettings={enabled:true,stockFields:['unit'],unitInput:'REQUIRED',colorInput:'HIDDEN',masterInputs:{owner:'REQUIRED',type:'HIDDEN',color:'HIDDEN'},unitCategories:['LENGTH']};
  const saved=await db.$transaction(tx=>codes.saveCodeBase(tx,{...base,industryIds:[base.serviceTypeId],materialSettings},base.id));
  assert.deepEqual(saved.materialSettings.unitCategories,['LENGTH']);assert.equal(saved.materialSettings.unitIds,undefined);
  const options=()=>materials.systemMaterialOptions(db,s.company.id,base.id);
  const lengthIds=(await db.expenseUnit.findMany({where:{isActive:true,categories:{has:'LENGTH'}}})).map(row=>row.id).sort((a,b)=>a-b);
  assert.deepEqual((await options()).map(row=>row.unitId).sort((a,b)=>a-b),lengthIds);
  assert.ok(lengthIds.includes(meter.id)&&lengthIds.includes(yard.id));assert.ok(!lengthIds.includes(kg.id));
  assert.equal(await db.materialItem.count(),0,'read creates no masters or stock');
  const cm=await unit('CM_TEST','LENGTH');assert.ok((await options()).some(row=>row.unitId===cm.id),'new classified units need no code edit');
  const selected=(await options()).find(row=>row.unitId===yard.id);
  const result=await db.$transaction(tx=>registration.approveMaterialCandidate(tx,{orgId:s.company.id,actorId:s.people.admin.id},{baseId:base.id,masterId:selected.id,ownerId:s.company.id,typeText:'',colorId:null},randomUUID()));
  const [variant]=await db.$queryRaw`SELECT i."unitId" FROM "InventoryVariant" v JOIN "MaterialItem" i ON i.id=v."masterId" WHERE v.id=${result.id}`;
  assert.equal(variant.unitId,yard.id,'selected yard must not silently register as first meter');
  const forged=`system:${base.id}:${kg.id}:${saved.materialRevision}`;
  await assert.rejects(db.$transaction(tx=>registration.approveMaterialCandidate(tx,{orgId:s.company.id,actorId:s.people.admin.id},{baseId:base.id,masterId:forged,ownerId:s.company.id,typeText:''},randomUUID())),/ACCOUNTING_INDUSTRY_CHANGED/);
  await assert.rejects(db.$transaction(tx=>codes.saveCodeBase(tx,{...saved,industryIds:[base.serviceTypeId],materialRevision:saved.materialRevision-1},base.id)),/ACCOUNTING_INDUSTRY_CHANGED/);
  await db.expenseUnit.updateMany({where:{categories:{has:'TIME'}},data:{isActive:false}});
  await assert.rejects(db.$transaction(tx=>codes.saveCodeBase(tx,{...saved,industryIds:[base.serviceTypeId],materialSettings:{...materialSettings,unitCategories:['TIME']}},base.id)),/MATERIAL_CODE_UNIT_REQUIRED/);
  assert.equal(await db.partnerTransactionCost.count(),0);
 }finally{await f.close();}
});

test('legacy migration classifies known units once, audits revisions, and preserves unclassified definitions and snapshots',async()=>{
 const db=new PGlite();try{
  await db.exec(`CREATE TABLE "ExpenseUnit"(id int PRIMARY KEY,categories text[],"isActive" boolean);
   INSERT INTO "ExpenseUnit" VALUES(1,ARRAY['LENGTH'],true),(2,ARRAY['LENGTH'],true),(3,'{}',true),(4,ARRAY['WEIGHT'],true);
   CREATE TABLE "TransactionCodeBase"(id int PRIMARY KEY,"materialSettings" jsonb,"materialUnitId" int,"materialRevision" int);
   CREATE TABLE "SystemSetting"(key text PRIMARY KEY,value jsonb,"updatedAt" timestamp);
   CREATE TABLE "MaterialItem"(id int,"baseId" int,"unitId" int);
   CREATE TABLE history(snapshot jsonb);INSERT INTO history VALUES('{"unitId":2,"quantity":"3"}');`);
  const legacy={enabled:true,stockFields:['unit'],unitInput:'REQUIRED',colorInput:'HIDDEN',unitIds:[1,2]};
  await db.query('INSERT INTO "TransactionCodeBase" VALUES(1,$1::jsonb,1,5),(2,$2::jsonb,3,2)',[JSON.stringify(legacy),JSON.stringify({...legacy,unitIds:[3]})]);
  const sql=readFileSync('backend/prisma/migrations/20261216040000_material_unit_categories/migration.sql','utf8');await db.exec(sql);
  const rows=(await db.query('SELECT * FROM "TransactionCodeBase" ORDER BY id')).rows;
  assert.deepEqual(rows[0].materialSettings.unitCategories,['LENGTH']);assert.equal(rows[0].materialSettings.unitIds,undefined);assert.equal(rows[0].materialRevision,6);assert.equal(rows[0].materialUnitId,1);
  assert.deepEqual(rows[1].materialSettings.unitIds,[3]);assert.equal(rows[1].materialRevision,2);
  await db.exec('INSERT INTO "MaterialItem" VALUES(1,1,2)');await assert.rejects(db.exec('INSERT INTO "MaterialItem" VALUES(2,1,4)'),/invalid material unit category/);
  const changes=(await db.query('SELECT value FROM "SystemSetting"')).rows[0].value.changes;
  assert.equal(changes.length,1);assert.deepEqual(changes[0].before.settings.unitIds,[1,2]);
  for(const unitCategories of [[],['UNKNOWN'],['LENGTH','LENGTH'],null,'LENGTH']){
   assert.throws(()=>settings.materialCodeSettings({...legacy,unitIds:undefined,unitCategories}),/MATERIAL_CODE_UNIT_REQUIRED/);
   const checked=await db.query('SELECT baro_material_settings_valid($1::jsonb) AS valid',[JSON.stringify({...legacy,unitIds:undefined,unitCategories})]).catch(()=>null);
   if(checked)assert.equal(checked.rows[0].valid,false);
  }
  await db.query('UPDATE "TransactionCodeBase" SET "materialSettings"=$1::jsonb,"materialRevision"=7 WHERE id=1',[JSON.stringify({...legacy,unitIds:undefined,unitCategories:['WEIGHT']})]);await db.exec(sql);
  assert.deepEqual((await db.query('SELECT "materialSettings" FROM "TransactionCodeBase" WHERE id=1')).rows[0].materialSettings.unitCategories,['WEIGHT']);
  assert.deepEqual((await db.query('SELECT snapshot FROM history')).rows[0].snapshot,{unitId:2,quantity:'3'});
 }finally{await db.close();}
});
