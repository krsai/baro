import {createHash} from 'node:crypto';

// Keep registration/approval FKs and immutable snapshots while removing an unused
// definition from current selection. The retired identity cannot occupy a new item.
export async function deleteUnusedRegisteredVariant(tx:any,scope:any,source:any){
 const identity=createHash('sha256').update('deleted-material:'+source.id+':'+source.identity).digest('hex');
 await tx.$queryRaw`SELECT set_config('baro.variant_delete',${source.id},true)`;
 await tx.$executeRaw`UPDATE "InventoryVariant" SET identity=${identity},managed=true,revision=revision+1 WHERE "orgId"=${scope.orgId} AND id=${source.id}`;
 await tx.$executeRaw`INSERT INTO "MaterialVariantDeletion"("orgId","variantId","sourceRevision","actorId","sourceSnapshot") VALUES(${scope.orgId},${source.id},${source.revision},${scope.actorId},${JSON.stringify(source)}::jsonb)`;
 return {deleted:true};
}
