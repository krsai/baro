import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {currentExpenseInput} from './helpers/ready-evidence.mjs';
import registration from '../backend/dist/services/materialRegistration.js';
import variants from '../backend/dist/services/inventoryVariants.js';
import materials from '../backend/dist/services/materialItems.js';
import expenses from '../backend/dist/services/expenseRequest.js';

async function setup(){
 const f=await changeApprovalFixture({registration:true}),db=f.db,s=await seedChangeApproval(db),org=s.company.id,admin=s.people.admin.id;
 try{
 s.company=await db.organization.update({where:{id:org},data:{type:'MANUFACTURER'}});
 const unit=await db.expenseUnit.create({data:{code:'DELTEST',nameEn:'Each',nameKo:'Each',nameVi:'Each'}});
 const base=await db.transactionCodeBase.findUnique({where:{id:s.code.baseId}});
 await db.accountingCodeIndustry.create({data:{baseId:base.id,systemIndustryId:base.serviceTypeId}});
 await db.settingServiceDefault.update({where:{id:base.serviceTypeId},data:{materialManagement:true}});
 await db.transactionCodeBase.update({where:{id:base.id},data:{materialUnitId:unit.id,materialSettings:{enabled:true,stockFields:['unit'],unitInput:'REQUIRED',colorInput:'HIDDEN',masterInputs:{owner:'REQUIRED',type:'HIDDEN',color:'HIDDEN'}}}});
 const routes=new Map(),app=Object.fromEntries(['get','post','put','delete'].map(method=>[method,(path,handler)=>routes.set(method+path,handler)]));
 variants.registerInventoryVariantRoutes(app,db,async req=>({orgId:req.org??org,actorId:req.actor??admin}),false);
 registration.registerMaterialRegistrationRoutes(app,db,async req=>({orgId:req.org??org,actorId:req.actor??s.people.junior.id}));
 const listRoutes=new Map(),listApp=Object.fromEntries(['get','post','put','delete'].map(method=>[method,(path,handler)=>listRoutes.set(method+path,handler)]));
 materials.registerMaterialItemRoutes(listApp,db,{requireOrgRole:async()=>({organization:s.company}),actorId:()=>admin,canAccessCodeItems:async()=>true});
 const call=async(method,path,request={})=>{let value;await (path==='/material-items/variants'&&method==='get'?listRoutes:routes).get(method+path)({query:{},params:{},...request},{json(result){value=result;},status(){return this;}});return value;};
 const options=await call('get','/material-items/variant-options',{query:{baseId:base.id}});
 const input={clientKey:randomUUID(),baseId:base.id,masterId:options.master.id,ownerId:org,typeText:'',approvalRevision:0,approvalSelection:{requestReason:'Register material',step1EmployeeId:admin}};
 const create=async body=>{const pending=await call('post','/material-items/variants',{body});const result=await call('post','/material-items/registration-requests/:id/decision',{actor:admin,params:{id:pending.id},body:{revision:1,action:'APPROVE'}});return result.variantId;};
 const id=await create(input),read=async()=>(await db.$queryRaw`SELECT * FROM "InventoryVariant" WHERE id=${id}`)[0];
 return {...f,db,s,org,admin,unit,base,input,create,id,read,call};
 }catch(error){await f.close();throw error;}
}

test('registration and ownership correction alone do not prevent deletion; all receipts remain immutable and new use is refused',async()=>{
 const f=await setup();try{
  const {db,s,org,admin,id,call,read,input,create}=f;
  const receipts=await db.$queryRaw`SELECT * FROM "MaterialRegistrationRequest" WHERE "resultVariantId"=${id}`;
  const steps=await db.$queryRaw`SELECT * FROM "MaterialRegistrationStep" WHERE "requestId"=${input.clientKey} ORDER BY position`;
  await db.$transaction(tx=>variants.writeInventoryVariant(tx,{orgId:org,actorId:admin},{revision:1,ownerId:s.vendor.id,typeId:null,colorId:null},'put',id));
  const source=await read(),listed=(await call('get','/material-items/variants')).find(row=>row.id===id);
  assert.equal(listed.used,true,'registration history still locks original package specifications');assert.equal(listed.canDelete,true,'metadata history is not business use');
  const remove=revision=>call('delete','/material-items/variants/:id',{params:{id},body:{revision}});
  await assert.rejects(remove(1),/VARIANT_CHANGED/);
  assert.deepEqual(await remove(2),{deleted:true});assert.deepEqual(await remove(2),{deleted:true});
  assert.equal((await call('get','/material-items/variants')).some(row=>row.id===id),false);
  assert.deepEqual(await db.$queryRaw`SELECT * FROM "MaterialRegistrationRequest" WHERE "resultVariantId"=${id}`,receipts);
  assert.deepEqual(await db.$queryRaw`SELECT * FROM "MaterialRegistrationStep" WHERE "requestId"=${input.clientKey} ORDER BY position`,steps);
  const [deleted]=await db.$queryRaw`SELECT * FROM "MaterialVariantDeletion" WHERE "orgId"=${org} AND "variantId"=${id}`;
  assert.deepEqual(deleted.sourceSnapshot,source);assert.equal(deleted.actorId,admin);assert.equal((await read()).revision,3);
  assert.deepEqual((await read()).attributes,source.attributes);
  await assert.rejects(db.$executeRaw`DELETE FROM "MaterialVariantDeletion" WHERE "variantId"=${id}`,/MATERIAL_VARIANT_DELETION_IMMUTABLE/);
  await assert.rejects(db.$executeRaw`DELETE FROM "MaterialRegistrationRequest" WHERE id=${input.clientKey}`,/MATERIAL_REGISTRATION_AUDIT_IMMUTABLE/);
  await assert.rejects(call('delete','/material-items/variants/:id',{actor:s.people.senior.id,params:{id},body:{revision:2}}),/VARIANT_CHANGED/);
  await assert.rejects(db.$transaction(tx=>variants.writeInventoryVariant(tx,{orgId:org,actorId:admin},{revision:3,ownerId:s.vendor.id},'put',id)),/VARIANT_CHANGED/);
  await assert.rejects(db.$transaction(async tx=>{await tx.$queryRaw`SELECT set_config('baro.inventory_actor',${String(admin)},true)`;await tx.$queryRaw`SELECT set_config('baro.variant_actor',${String(admin)},true)`;await tx.$executeRaw`INSERT INTO "InventoryStockItem"("orgId","variantId","definitionId") VALUES(${org},${id},${id})`;}),/MATERIAL_VARIANT_DELETED/);
  const code=await db.transactionCode.findUnique({where:{id:s.code.id},include:{base:true}});
  await assert.rejects(db.$transaction(tx=>materials.prepareMaterialSelection(tx,org,code,{materialItemId:source.masterId,materialVariantId:id,materialVariantRevision:3,materialVariantRequired:true})),/INVALID_MATERIAL|MATERIAL_ITEM|VARIANT_CHANGED|ACCOUNTING_INDUSTRY_CHANGED/);
  const replacement=await create({...input,clientKey:randomUUID(),ownerId:s.vendor.id});assert.notEqual(replacement,id,'a new identical item gets a fresh ID');
  assert.equal((await call('get','/material-items/variants')).filter(row=>row.ownerId===s.vendor.id).length,1);
  const currentBase=await db.transactionCodeBase.findUnique({where:{id:f.base.id}});
  await db.transactionCodeBase.update({where:{id:f.base.id},data:{materialSettings:{...currentBase.materialSettings,masterInputs:{owner:'REQUIRED',type:'HIDDEN',color:'REQUIRED'},colorInput:'REQUIRED'}}});
  assert.deepEqual(await call('delete','/material-items/variants/:id',{params:{id:replacement},body:{revision:1}}),{deleted:true},'newly required missing colors do not prevent deletion of an unused legacy item');
  assert.equal((await db.$queryRaw`SELECT count(*)::int AS count FROM "InventoryMovement" WHERE "orgId"=${org}`)[0].count,0);
 }finally{await f.close();}
});

test('a unit correction receipt alone allows removal of the current unused item without erasing its predecessor',async()=>{
 const f=await setup();try{
  const {db,org,admin,id,base,unit,read,call}=f,source=await read();
  const alternate=await db.expenseUnit.create({data:{code:'DELALT',nameEn:'Alternate',nameKo:'Alternate',nameVi:'Alternate'}});
  const currentBase=await db.transactionCodeBase.findUnique({where:{id:base.id}});
  await db.transactionCodeBase.update({where:{id:base.id},data:{materialSettings:{...currentBase.materialSettings,unitIds:[unit.id,alternate.id]}}});
  const changed=await db.$transaction(tx=>variants.writeInventoryVariant(tx,{orgId:org,actorId:admin},{clientKey:randomUUID(),revision:source.revision,ownerId:source.ownerId,typeId:null,colorId:null,unitId:alternate.id},'put',id));
  const receipt=await db.$queryRaw`SELECT * FROM "MaterialVariantUnitChange" WHERE "orgId"=${org}`;
  assert.equal((await call('get','/material-items/variants')).find(row=>row.id===changed.id).canDelete,true);
  await call('delete','/material-items/variants/:id',{params:{id:changed.id},body:{revision:1}});
  assert.deepEqual(await db.$queryRaw`SELECT * FROM "MaterialVariantUnitChange" WHERE "orgId"=${org}`,receipt);
  assert.equal((await call('get','/material-items/variants')).length,0);
  assert.ok(await read(),'original identity is retained for its registration and unit correction receipts');
 }finally{await f.close();}
});

test('actual financial use blocks both API deletion and forged deletion receipts; an unreceipted retirement rolls back',async()=>{
 const f=await setup();try{
  const {db,s,org,admin,id,read,call,unit}=f,source=await read();
  const identity=createHash('sha256').update('deleted-material:'+id+':'+source.identity).digest('hex');
  await assert.rejects(db.$transaction(async tx=>{
   await tx.$queryRaw`SELECT set_config('baro.variant_actor',${String(admin)},true)`;
   await tx.$queryRaw`SELECT set_config('baro.variant_delete',${id},true)`;
   await tx.$executeRaw`UPDATE "InventoryVariant" SET identity=${identity},managed=true,revision=revision+1 WHERE id=${id}`;
  }),/MATERIAL_UNIT_CHANGE_RECEIPT_REQUIRED/);assert.deepEqual(await read(),source);
  const body=currentExpenseInput(s,{clientKey:randomUUID(),partnerOrgId:s.vendor.id,items:[{transactionCodeId:s.code.id,materialItemId:source.masterId,materialVariantId:id,materialVariantRevision:1,unitId:unit.id,currency:'USD',quantity:'1',unitPrice:'10',vatRate:'0',details:{}}]});
  await db.$transaction(tx=>expenses.registerExpenseRequest(tx,org,admin,body));
  assert.equal((await call('get','/material-items/variants')).find(row=>row.id===id).canDelete,false);
  await assert.rejects(call('delete','/material-items/variants/:id',{params:{id},body:{revision:1}}),/VARIANT_IN_USE/);
  await assert.rejects(db.$transaction(async tx=>{
   await tx.$queryRaw`SELECT set_config('baro.variant_actor',${String(admin)},true)`;
   await tx.$executeRaw`INSERT INTO "MaterialVariantDeletion"("orgId","variantId","sourceRevision","actorId","sourceSnapshot") VALUES(${org},${id},${1},${admin},${JSON.stringify(source)}::jsonb)`;
  }),/INVALID_MATERIAL_VARIANT_DELETION/);assert.deepEqual(await read(),source);
 }finally{await f.close();}
});
