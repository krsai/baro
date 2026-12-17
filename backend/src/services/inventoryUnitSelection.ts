import {isDeepStrictEqual} from 'node:util';
import {randomUUID} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {systemMaterialOptions,resolveSystemMaterialMaster} from './materialItems';
import {isWindingUnit,windingSpec,inventoryVariantIdentity} from './materialWinding';
import {prepareCompositeSpecs,isBundleUnit,unitMeasure,physicalUnitMeasure} from './materialConversion';

// A definition can be stocked in several units. Each unit retains its own
// immutable master and balance. Representative-unit totals are a read projection.
export async function inventoryUnitVariant(tx:any,orgId:number,actorId:number,selected:any,unitId:any,input:any={},linkStock=true){
 const source=await tx.materialItem.findFirst({where:{id:selected.masterId,orgId}});
 if(unitId===undefined)unitId=source?.unitId;
 if(!source||!Number.isSafeInteger(unitId))throw createHttpError(400,'INVALID_EXPENSE_UNIT');
 const option=(await systemMaterialOptions(tx,orgId,selected.baseId)).find((row:any)=>row.unitId===unitId);
 if(!option)throw createHttpError(400,'INVALID_EXPENSE_UNIT');
 const master=String(option.id).startsWith('system:')?await resolveSystemMaterialMaster(tx,orgId,option.id,true,actorId):option;
 if(input.winding!=null&&!isWindingUnit(master.data.unit))throw createHttpError(400,'INVALID_WINDING_SPEC');
 const provided=await prepareCompositeSpecs(tx,input);
 const sameUnit=unitId===source.unitId;
 const specs={winding:input.winding===undefined?(sameUnit?selected.attributes.winding:null):provided.winding,bundle:input.bundle===undefined?(sameUnit?selected.attributes.bundle:null):provided.bundle};
 // A catalogue reclassification must not rewrite an already stored package snapshot.
 if(sameUnit&&specs.bundle&&selected.attributes.bundle&&specs.bundle.quantity===selected.attributes.bundle.quantity&&specs.bundle.unitId===selected.attributes.bundle.unitId&&specs.bundle.direction===selected.attributes.bundle.direction)specs.bundle=selected.attributes.bundle;
 const bundle=specs.bundle,winding=windingSpec(specs.winding,isWindingUnit(master.data.unit)&&!bundle);
 if(isBundleUnit(master.data.unit)&&!bundle&&!winding)throw createHttpError(400,'BUNDLE_SPEC_REQUIRED');
 const {winding:oldWinding,bundle:oldBundle,...plain}=selected.attributes;
 const attributes={...plain,...(winding?{winding}:{}),...(bundle?{bundle}:{})};
 const base=await tx.transactionCodeBase.findUnique({where:{id:selected.baseId}});
 if(base.materialSettings?.representativeUnitId){
  const target=await tx.expenseUnit.findUnique({where:{id:base.materialSettings.representativeUnitId}});
  const from=unitMeasure(master.data.unit,attributes),to=physicalUnitMeasure(target);
  if(!from||!to||from.dimension!==to.dimension)throw createHttpError(400,'MATERIAL_UNIT_INCOMPATIBLE');
 }
 if(unitId===source.unitId&&(input.winding===undefined&&input.bundle===undefined||isDeepStrictEqual(attributes,selected.attributes)))return {master:source,variant:selected};
 const identity=inventoryVariantIdentity(selected.ownerId,selected.colorId,selected.typeId,selected.attributes.dimensions,winding,bundle);
 let [variant]=await tx.$queryRaw`SELECT * FROM "InventoryVariant" WHERE "orgId"=${orgId} AND "masterId"=${master.id} AND identity=${identity} FOR UPDATE`;
 if(variant?.id===selected.id)return {master,variant:selected};
 if(linkStock&&variant?.managed)throw createHttpError(409,'STOCK_COLOR_EXISTING_ITEM');
 if(!variant){
  const id=randomUUID();
  // Deriving a unit preserves the registered owner; it is not a new owner selection.
  await tx.$queryRaw`SELECT set_config('baro.variant_unit_source',${selected.id},true),set_config('baro.variant_actor',${String(actorId)},true)`;
  try {
   await tx.$executeRaw`INSERT INTO "InventoryVariant"(id,"orgId","masterId","baseId","ownerId","typeId","colorId",attributes,identity) VALUES(${id},${orgId},${master.id},${selected.baseId},${selected.ownerId},${selected.typeId},${selected.colorId},${JSON.stringify(attributes)}::jsonb,${identity})`;
  } catch(error:any) {
   if(error?.meta?.code==='P0001'&&String(error?.meta?.message).includes('INVALID_ITEM_OWNER'))throw createHttpError(409,'MATERIAL_UNIT_OWNER_UNAVAILABLE');
   throw error;
  }
  await tx.$queryRaw`SELECT set_config('baro.variant_unit_source','',true)`;
  variant={...selected,id,masterId:master.id,attributes,managed:false,revision:1};
 }
 if(!linkStock)return {master,variant};
 const [link]=await tx.$queryRaw`SELECT "definitionId" FROM "InventoryStockItem" WHERE "orgId"=${orgId} AND "variantId"=${variant.id}`;
 if(link&&link.definitionId!==selected.id)throw createHttpError(409,'STOCK_COLOR_EXISTING_ITEM');
 if(!link)await tx.$executeRaw`INSERT INTO "InventoryStockItem"("orgId","variantId","definitionId") VALUES(${orgId},${variant.id},${selected.id})`;
 return {master,variant};
}
