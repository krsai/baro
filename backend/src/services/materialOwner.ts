import {inventoryVariantIdentity} from './materialWinding';
import {createHash} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {Prisma} from '@prisma/client';
import {expensePartnerScope} from './expensePayee';
export const MATERIAL_OWNER_SELECT={id:true,code:true,name:true,nameKo:true,nameVi:true};
export const materialOwnerScope=(orgId:number)=>({OR:[{id:orgId},expensePartnerScope(orgId)]});
export async function prepareMaterialOwner(tx:any,orgId:number,body:any,code:any,previous?:any){
 const ownerId=body.itemOwnerOrgId===undefined?previous?.itemOwnerOrgId??null:body.itemOwnerOrgId||null;
 if(ownerId!==null&&(!Number.isSafeInteger(ownerId)||ownerId<=0))throw createHttpError(400,'INVALID_ITEM_OWNER');
 if(previous?.transactionCodeId===code.id&&(previous.itemOwnerOrgId??null)===ownerId)return {itemOwnerOrgId:ownerId,itemOwnerSnapshot:previous.itemOwnerSnapshot??undefined};
 const mode=code.base?.attributeInputs?.owner??'HIDDEN';
 if(mode==='REQUIRED'&&!ownerId)throw createHttpError(400,'REQUIRED_ITEM_OWNER');
 if(mode==='HIDDEN'&&ownerId&&previous?.itemOwnerOrgId!==ownerId)throw createHttpError(400,'UNEXPECTED_ITEM_OWNER');
 if(!ownerId)return {itemOwnerOrgId:null,...(previous?.itemOwnerSnapshot?{itemOwnerSnapshot:Prisma.DbNull}:{})};
 const owner=await tx.organization.findFirst({where:{AND:[{id:ownerId},materialOwnerScope(orgId)]},select:MATERIAL_OWNER_SELECT});
 if(!owner)throw createHttpError(400,'INVALID_ITEM_OWNER');
 return {itemOwnerOrgId:ownerId,itemOwnerSnapshot:owner};
}

export const materialItemOwnerScope=(orgId:number)=>({AND:[materialOwnerScope(orgId),{isActive:true,OR:[{id:orgId},{partyKind:null},{partyKind:'CORPORATE'}]}]});

// Correct the current ownership classification; historical documents and movements stay intact.
export async function correctMaterialVariantOwner(tx:any,orgId:number,actorId:number,old:any,owner:any){
 await tx.$queryRaw`SELECT set_config('baro.variant_actor',${String(actorId)},true)`;
 const family=await tx.$queryRaw`WITH RECURSIVE family(id) AS (
  SELECT ${old.id}::text UNION
  SELECT CASE WHEN link."variantId"=f.id THEN link."definitionId" ELSE link."variantId" END
  FROM family f JOIN "InventoryStockItem" link ON link."orgId"=${orgId} AND (link."variantId"=f.id OR link."definitionId"=f.id)
 ) SELECT v.* FROM "InventoryVariant" v JOIN family f ON f.id=v.id WHERE v."orgId"=${orgId} ORDER BY v.id FOR UPDATE OF v`;
 if(family.some((row:any)=>row.ownerId!==old.ownerId))throw createHttpError(409,'MATERIAL_OWNER_FAMILY_CHANGED');
 const retiredRows=await tx.$queryRaw`SELECT "oldVariantId" FROM "MaterialVariantUnitChange" WHERE "orgId"=${orgId} AND "oldVariantId"=ANY(${family.map((row:any)=>row.id)}::text[])`;
 const retired=new Set(retiredRows.map((row:any)=>row.oldVariantId));
 let revision=old.revision;
 for(const row of family){
  const a=row.attributes,attributes={...a,owner},canonicalIdentity=inventoryVariantIdentity(owner.id,row.colorId,row.typeId,a.dimensions,a.winding,a.bundle);
  const identity=retired.has(row.id)?createHash('sha256').update('retired-unit:'+row.id+':'+canonicalIdentity).digest('hex'):canonicalIdentity;
  await tx.$queryRaw`SELECT set_config('baro.variant_owner_correction',${row.id},true)`;
  await tx.$executeRaw`UPDATE "InventoryVariant" SET "ownerId"=${owner.id},attributes=${JSON.stringify(attributes)}::jsonb,identity=${identity},managed=true,revision=revision+1 WHERE id=${row.id} AND "orgId"=${orgId}`;
  if(row.id===old.id)revision=row.revision+1;
 }
 return {id:old.id,revision};
}
