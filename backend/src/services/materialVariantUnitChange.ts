import {createHash,randomUUID} from 'node:crypto';
import {inventoryVariantIdentity} from './materialWinding';
import {createHttpError} from '../utils/http';

const canonical=(value:any):any=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
export const materialUnitChangeHash=(body:any)=>createHash('sha256').update(JSON.stringify(canonical(body))).digest('hex');
export async function replaceMaterialVariantUnit(tx:any,scope:any,old:any,master:any,attributes:any,body:any){
 if(typeof body.clientKey!=='string'||!/^[-\w]{8,100}$/.test(body.clientKey))throw createHttpError(400,'VARIANT_INVALID');
 if(attributes.owner.id!==old.ownerId)throw createHttpError(409,'MATERIAL_OWNER_CORRECTION_ONLY');
 const id=randomUUID(),identity=inventoryVariantIdentity(old.ownerId,attributes.color?.id,attributes.type?.id,attributes.dimensions,attributes.winding,attributes.bundle);
 const retiredIdentity=createHash('sha256').update('retired-unit:'+old.id+':'+old.identity).digest('hex');
 await tx.$queryRaw`SELECT set_config('baro.variant_unit_retire',${old.id},true)`;
 await tx.$executeRaw`UPDATE "InventoryVariant" SET identity=${retiredIdentity},managed=true,revision=revision+1 WHERE id=${old.id} AND "orgId"=${scope.orgId}`;
 await tx.$executeRaw`INSERT INTO "InventoryVariant"(id,"orgId","masterId","baseId","ownerId","typeId","colorId",attributes,identity,managed)
 VALUES(${id},${scope.orgId},${master.id},${old.baseId},${old.ownerId},${attributes.type?.id??null},${attributes.color?.id??null},${JSON.stringify(attributes)}::jsonb,${identity},true)`;
 await tx.$executeRaw`INSERT INTO "MaterialVariantUnitChange"("orgId","oldVariantId","newVariantId","sourceRevision","actorId","clientKey","requestHash","sourceSnapshot")
 VALUES(${scope.orgId},${old.id},${id},${old.revision},${scope.actorId},${body.clientKey},${materialUnitChangeHash(body)},${JSON.stringify(old)}::jsonb)`;
 return {id,revision:1,previousId:old.id};
}
