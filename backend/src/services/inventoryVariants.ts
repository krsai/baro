import {materialUnitChangeHash,replaceMaterialVariantUnit} from './materialVariantUnitChange';
import {deleteUnusedRegisteredVariant} from './materialVariantDeletion';
import {isDeepStrictEqual} from 'node:util';
import {prepareCompositeSpecs,isBundleUnit,assertMaterialReportingUnit} from './materialConversion';
import {materialUnits} from './materialUnits';
import {isWindingUnit,windingSpec,inventoryVariantIdentity} from './materialWinding';
import {createHttpError} from '../utils/http';
import {systemMaterialOptions,resolveSystemMaterialMaster} from './materialItems';
import {provisionSettingDefaults} from './settingDefaults';
import {materialItemRequirements} from './materialCodeSettings';
import {materialItemOwnerScope,correctMaterialVariantOwner,MATERIAL_OWNER_SELECT} from './materialOwner';
const fail=(code:string,status=400):never=>{throw createHttpError(status,code);};
export function registerInventoryVariantRoutes(app:any,db:any,access:any,registerCreate=true){
 app.get('/material-items/variant-options',async(req:any,res:any)=>{
  const scope=await access(req,res,'INVENTORY_MATERIALS');if(!scope)return;
  const baseId=Number(req.query.baseId);if(!Number.isSafeInteger(baseId)||baseId<=0)fail('INVALID_MATERIAL_CODE');
  let masters=await systemMaterialOptions(db,scope.orgId,baseId);
  let [master]=masters;
  const base=await db.transactionCodeBase.findUnique({where:{id:baseId},include:{industryLinks:{include:{industry:{include:{retirement:true}}}}}});
  if(!master){
   const industry=base?.industryLinks.find((link:any)=>link.industry.isActive&&!link.industry.retirement&&link.industry.materialManagement)?.industry;
   const units=materialUnits(base,await db.expenseUnit.findMany({where:{isActive:true},orderBy:[{sortOrder:'asc'},{id:'asc'}]}));
   if(!base?.isActive||!base.materialSettings?.enabled||!industry||!units.length)fail('INVALID_MATERIAL_CODE');
   masters=units.map((unit:any)=>({id:`system:${base.id}:${unit.id}:${base.materialRevision}`,baseId:base.id,unitId:unit.id,data:{unit}}));
   [master]=masters;
  }
  const fields=materialItemRequirements(base);
  const windingOptions=await db.$queryRaw`SELECT DISTINCT i."unitId",v.attributes->'winding' AS winding,v.attributes->'bundle' AS bundle FROM "InventoryVariant" v JOIN "MaterialItem" i ON i.id=v."masterId" AND i."orgId"=v."orgId" WHERE v."orgId"=${scope.orgId} AND v."baseId"=${baseId} AND NOT EXISTS(SELECT 1 FROM "MaterialVariantDeletion" d WHERE d."orgId"=v."orgId" AND d."variantId"=v.id) AND (v.attributes ? 'winding' OR v.attributes ? 'bundle') ORDER BY i."unitId",winding,bundle`;
  const units=await db.expenseUnit.findMany({where:{isActive:true},orderBy:[{sortOrder:'asc'},{id:'asc'}]});
  res.json({master,masters,units:materialUnits(base,units),fields,materialSettings:base.materialSettings,reportingUnit:units.find((unit:any)=>unit.id===base.materialSettings?.representativeUnitId)||null,measureUnits:units,windingOptions,colors:fields.color==='HIDDEN'?[]:await db.attrColor.findMany({orderBy:{code:'asc'}})});
 });
 for(const method of (registerCreate?['post','put','delete']:['put','delete']))app[method]('/material-items/variants'+(method==='post'?'':'/:id'),async(req:any,res:any)=>{
  const scope=await access(req,res,'INVENTORY_MATERIALS');if(!scope)return;
  const {orgId,actorId}=scope,body=req.body||{},id=method==='post'?body.clientKey:String(req.params.id);
  if(typeof id!=='string'||!/^[\w-]{8,100}$/.test(id)||method!=='post'&&(!Number.isSafeInteger(body.revision)||body.revision<1)||method==='post'&&(!Number.isSafeInteger(body.baseId)||body.baseId<=0)||method!=='delete'&&(!Number.isSafeInteger(body.ownerId)||body.ownerId<=0||['typeId','colorId'].some(key=>body[key]!=null&&(!Number.isSafeInteger(body[key])||body[key]<=0))))fail('VARIANT_INVALID');
  try{const result=await db.$transaction(async(tx:any)=>{
   return writeInventoryVariant(tx,scope,body,method,id);
  },{isolationLevel:'Serializable'});res.json(result);}catch(error:any){if(error.code==='P2002'||error.meta?.code==='23505')fail('VARIANT_DUPLICATE',409);throw error;}
 });
}

export async function writeInventoryVariant(tx:any,scope:any,body:any,method:string,id:string):Promise<any>{
 const {orgId,actorId}=scope;
   await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${orgId} FOR UPDATE`;
   if(!await tx.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE',orgRole:{in:['ADMIN','OPERATOR','ACCOUNTANT']}}}))fail('ACTIVE_EMPLOYEE_REQUIRED',403);
   await tx.$queryRaw`SELECT set_config('baro.variant_actor',${String(actorId)},true)`;
   const [old]=await tx.$queryRaw`SELECT * FROM "InventoryVariant" WHERE id=${id} AND "orgId"=${orgId} FOR UPDATE`;
   const [deletion]=await tx.$queryRaw`SELECT "sourceRevision","actorId" FROM "MaterialVariantDeletion" WHERE "orgId"=${orgId} AND "variantId"=${id}`;
   if(deletion){
    if(method==='delete'&&deletion.sourceRevision===body.revision&&deletion.actorId===actorId)return {deleted:true};
    fail('VARIANT_CHANGED',409);
   }
   if(old&&method==='put'){
    const [prior]=await tx.$queryRaw`SELECT * FROM "MaterialVariantUnitChange" WHERE "orgId"=${orgId} AND "oldVariantId"=${id}`;
    if(prior){if(prior.actorId===actorId&&prior.clientKey===body.clientKey&&prior.requestHash===materialUnitChangeHash(body))return {id:prior.newVariantId,revision:1,previousId:id};fail('VARIANT_CHANGED',409);}
   }
   const inUse=Boolean(old&&(await tx.$queryRaw`SELECT "variantId" AS id FROM "InventoryStockItem" WHERE "orgId"=${orgId} AND ("variantId"=${id} OR "definitionId"=${id}) UNION ALL SELECT id FROM "PartnerTransactionCost" WHERE "orgId"=${orgId} AND "materialVariantId"=${id} UNION ALL SELECT id FROM "MaterialRegistrationRequest" WHERE "orgId"=${orgId} AND "resultVariantId"=${id} UNION ALL SELECT id FROM "BankLedgerEntry" WHERE "orgId"=${orgId} AND "materialVariantId"=${id} UNION ALL SELECT id FROM "InvoiceGeneralLine" WHERE "sellerOrgId"=${orgId} AND "materialVariantId"=${id} UNION ALL SELECT id FROM "InventoryMovement" WHERE "orgId"=${orgId} AND "variantId"=${id} UNION ALL SELECT "newVariantId" AS id FROM "MaterialVariantUnitChange" WHERE "orgId"=${orgId} AND ("oldVariantId"=${id} OR "newVariantId"=${id}) LIMIT 1`).length);
   if(method==='delete'){
    if(!old){const [prior]=await tx.$queryRaw`SELECT id FROM "InventoryVariantEvent" WHERE "orgId"=${orgId} AND "originalId"=${id} AND action='DELETE' AND "actorId"=${actorId} AND revision=${body.revision+1}`;if(prior)return {deleted:true};fail('VARIANT_NOT_FOUND',404);}
    if(old.revision!==body.revision)fail('VARIANT_CHANGED',409);
    // Historical audit markers still block physical DELETE even after ownership rules changed.
    const [usage]=await tx.$queryRaw`SELECT baro_material_variant_business_used(${orgId}::integer,${id}::text) AS used,
      EXISTS(SELECT 1 FROM "RecordUsage" WHERE "tableName"='InventoryVariant'
        AND "recordKey"=jsonb_build_object('id',${id}::text)
        AND "sourceTable" IN ('InventoryVariantEvent','MaterialRegistrationRequest','MaterialVariantUnitChange')) AS "hasAuditMarker"`;
    if(usage.used)fail('VARIANT_IN_USE',409);
    if(inUse||usage.hasAuditMarker)return deleteUnusedRegisteredVariant(tx,scope,old);
    if((await tx.$queryRaw`SELECT id FROM "InventoryMovement" WHERE "orgId"=${orgId} AND "variantId"=${id} LIMIT 1`).length)fail('VARIANT_IN_USE',409);
    await tx.$executeRaw`DELETE FROM "InventoryVariant" WHERE id=${id} AND "orgId"=${orgId}`;return {deleted:true};
   }
   if(method==='put'&&!old)fail('VARIANT_NOT_FOUND',404);
   if(method==='post'&&!old&&(await tx.$queryRaw`SELECT id FROM "InventoryVariantEvent" WHERE "orgId"=${orgId} AND "originalId"=${id} LIMIT 1`).length)fail('VARIANT_CHANGED',409);
   const baseId=method==='put'?old.baseId:body.baseId;
   if(method==='post')await provisionSettingDefaults(tx,orgId,true);
   const [option]=await systemMaterialOptions(tx,orgId,baseId);if(!option)fail('INVALID_MATERIAL_CODE');
   const originalMaster=method==='put'?await tx.materialItem.findFirst({where:{id:old.masterId,orgId}}):null;
   const unitChanged=Boolean(old&&body.unitId!=null&&body.unitId!==originalMaster?.unitId);
   const targetOption=unitChanged?(await systemMaterialOptions(tx,orgId,baseId)).find((row:any)=>row.unitId===body.unitId):null;
   if(unitChanged&&!targetOption)fail('INVALID_EXPENSE_UNIT');
   const master=unitChanged?(String(targetOption.id).startsWith('system:')?await resolveSystemMaterialMaster(tx,orgId,targetOption.id,true,actorId):targetOption):method==='put'?originalMaster:String(body.masterId).startsWith('system:')?await resolveSystemMaterialMaster(tx,orgId,body.masterId,true,actorId):await tx.materialItem.findFirst({where:{id:body.masterId,orgId,baseId,unitId:{in:(await systemMaterialOptions(tx,orgId,baseId)).map((item:any)=>item.unitId)}}});
   if(!master||master.baseId!==baseId)fail('VARIANT_CHANGED',409);
   const owner=old&&body.ownerId===old.ownerId?old.attributes.owner:Number.isSafeInteger(body.ownerId)?await tx.organization.findFirst({where:{AND:[materialItemOwnerScope(orgId),{id:body.ownerId}]},select:MATERIAL_OWNER_SELECT}):null;
   const type=body.typeId==null?null:await tx.codeItemType.findFirst({where:{id:body.typeId,orgId,baseId}}),color=body.colorId==null?null:await tx.attrColor.findUnique({where:{id:body.colorId}});
   if(!owner||body.typeId!=null&&!type||body.colorId!=null&&!color)fail('VARIANT_INVALID');
   const base=await tx.transactionCodeBase.findUnique({where:{id:baseId}}),fields=materialItemRequirements(base);
   if(fields.type==='REQUIRED'&&!type||fields.color==='REQUIRED'&&!color&&!(inUse&&!unitChanged&&!old.colorId))fail('VARIANT_INVALID');
   if(fields.type==='HIDDEN'&&type&&type.id!==old?.attributes?.type?.id||fields.color==='HIDDEN'&&color&&color.id!==old?.attributes?.color?.id)fail('VARIANT_INVALID');
   const oldWinding=unitChanged?null:old?.attributes?.winding??null;
   const specs=await prepareCompositeSpecs(tx,{winding:body.winding,bundle:body.bundle});
   const bundle=body.bundle===undefined?(unitChanged?null:old?.attributes?.bundle??null):specs.bundle;
   if(isBundleUnit(master.data.unit)&&!bundle&&!old?.attributes?.winding&&!body.winding&&(!old||!inUse))fail('BUNDLE_SPEC_REQUIRED');
   if(inUse&&!unitChanged&&!isDeepStrictEqual(bundle,old?.attributes?.bundle??null))fail('VARIANT_IN_USE',409);
   const winding=windingSpec(body.winding===undefined?oldWinding:specs.winding,isWindingUnit(master.data.unit)&&!bundle&&(!old||!inUse));
   if(!isWindingUnit(master.data.unit)&&!master.data.unit.categories?.includes('LENGTH')&&winding)fail('INVALID_WINDING_SPEC');
   if(inUse&&!unitChanged&&!isDeepStrictEqual(winding,oldWinding))fail('VARIANT_IN_USE',409);
   const dimensions=old?.attributes?.dimensions||{},attributes={owner:inUse?old.attributes.owner:owner,type,color,dimensions,...(winding?{winding}:{}),...(bundle?{bundle}:{})};
   if(!old||!inUse||unitChanged)await assertMaterialReportingUnit(tx,base,master.data.unit,attributes);
   const identity=inventoryVariantIdentity(owner.id,color?.id,type?.id,dimensions,winding,bundle);
   if(old&&unitChanged){
    if(old.revision!==body.revision)fail('VARIANT_CHANGED',409);
    if(owner.id!==old.ownerId)fail('MATERIAL_OWNER_CORRECTION_ONLY',409);
    let source=old;
    if(!isDeepStrictEqual(type,old.attributes.type)||!isDeepStrictEqual(color,old.attributes.color)){
     const sourceAttributes={...old.attributes,type,color};
     const sourceIdentity=inventoryVariantIdentity(old.ownerId,color?.id,type?.id,old.attributes.dimensions,old.attributes.winding,old.attributes.bundle);
     await tx.$queryRaw`SELECT set_config('baro.variant_attribute_correction',${id},true)`;
     await tx.$executeRaw`UPDATE "InventoryVariant" SET "typeId"=${type?.id??null},"colorId"=${color?.id??null},attributes=${JSON.stringify(sourceAttributes)}::jsonb,identity=${sourceIdentity},managed=true,revision=revision+1 WHERE id=${id} AND "orgId"=${orgId}`;
     [source]=await tx.$queryRaw`SELECT * FROM "InventoryVariant" WHERE id=${id} AND "orgId"=${orgId}`;
    }
    return replaceMaterialVariantUnit(tx,scope,source,master,{...attributes,owner},body);
   }
   if(old){
    if(old.identity===identity&&(method==='post'||old.revision===body.revision+1)&&old.managed)return {id,revision:old.revision};
    if(method==='post'||old.revision!==body.revision)fail('VARIANT_CHANGED',409);
    if(inUse&&owner.id!==old.ownerId){
     if((type?.id??null)!==old.typeId||(color?.id??null)!==old.colorId)fail('MATERIAL_OWNER_CORRECTION_ONLY',409);
     return correctMaterialVariantOwner(tx,orgId,actorId,old,owner);
    }
    if(inUse)await tx.$queryRaw`SELECT set_config('baro.variant_attribute_correction',${id},true)`;
    await tx.$executeRaw`UPDATE "InventoryVariant" SET "ownerId"=${owner.id},"typeId"=${type?.id??null},"colorId"=${color?.id??null},attributes=${JSON.stringify(attributes)}::jsonb,identity=${identity},managed=true,revision=revision+1 WHERE id=${id} AND "orgId"=${orgId}`;
    return {id,revision:old.revision+1};
   }
   await tx.$executeRaw`INSERT INTO "InventoryVariant" (id,"orgId","masterId","baseId","ownerId","typeId","colorId",attributes,identity,managed) VALUES (${id},${orgId},${master.id},${baseId},${owner.id},${type?.id??null},${color?.id??null},${JSON.stringify(attributes)}::jsonb,${identity},true)`;
   return {id,revision:1};
}
