import {randomUUID} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {systemMaterialOptions,resolveSystemMaterialMaster} from './materialItems';
import {isWindingUnit,windingSpec,inventoryVariantIdentity} from './materialWinding';

// A definition can be stocked in several units. Each unit retains its own
// immutable master and balance; quantities are never converted or added across units.
export async function inventoryUnitVariant(tx:any,orgId:number,actorId:number,selected:any,unitId:any){
 const source=await tx.materialItem.findFirst({where:{id:selected.masterId,orgId}});
 if(unitId===undefined)return {master:source,variant:selected};
 if(!source||!Number.isSafeInteger(unitId))throw createHttpError(400,'INVALID_EXPENSE_UNIT');
 const option=(await systemMaterialOptions(tx,orgId,selected.baseId)).find((row:any)=>row.unitId===unitId);
 if(!option)throw createHttpError(400,'INVALID_EXPENSE_UNIT');
 if(unitId===source.unitId)return {master:source,variant:selected};
 const master=String(option.id).startsWith('system:')?await resolveSystemMaterialMaster(tx,orgId,option.id,true,actorId):option;
 const winding=windingSpec(selected.attributes.winding,isWindingUnit(master.data.unit));
 if(winding&&!isWindingUnit(master.data.unit))throw createHttpError(400,'INVALID_WINDING_SPEC');
 const identity=inventoryVariantIdentity(selected.ownerId,selected.colorId,selected.typeId,selected.attributes.dimensions,winding);
 let [variant]=await tx.$queryRaw`SELECT * FROM "InventoryVariant" WHERE "orgId"=${orgId} AND "masterId"=${master.id} AND identity=${identity} FOR UPDATE`;
 if(variant?.managed)throw createHttpError(409,'STOCK_COLOR_EXISTING_ITEM');
 if(!variant){
  const id=randomUUID();
  await tx.$executeRaw`INSERT INTO "InventoryVariant"(id,"orgId","masterId","baseId","ownerId","typeId","colorId",attributes,identity) VALUES(${id},${orgId},${master.id},${selected.baseId},${selected.ownerId},${selected.typeId},${selected.colorId},${JSON.stringify(selected.attributes)}::jsonb,${identity})`;
  variant={...selected,id,masterId:master.id,managed:false,revision:1};
 }
 const [link]=await tx.$queryRaw`SELECT "definitionId" FROM "InventoryStockItem" WHERE "orgId"=${orgId} AND "variantId"=${variant.id}`;
 if(link&&link.definitionId!==selected.id)throw createHttpError(409,'STOCK_COLOR_EXISTING_ITEM');
 if(!link)await tx.$executeRaw`INSERT INTO "InventoryStockItem"("orgId","variantId","definitionId") VALUES(${orgId},${variant.id},${selected.id})`;
 return {master,variant};
}
