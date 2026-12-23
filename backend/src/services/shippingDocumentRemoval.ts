import {freightForwarder} from './freightOperations';
import {retryEditTransaction} from '../utils/editRevision';
import {createHttpError} from '../utils/http';
export async function assertShippingDocumentNotRemoved(db:any,orgId:number,id:string){
 if((await db.$queryRawUnsafe('SELECT "sourceId" FROM "ShippingDocumentRemoval" WHERE "orgId"=$1 AND "sourceKind"=\'DOCUMENT\' AND "sourceId"=$2',orgId,id)).length)throw createHttpError(409,'FREIGHT_CHANGED');
}
export async function removeShippingDocument(db:any,orgId:number,actorId:number,jobId:string,kind:'IMPORT'|'DOCUMENT',id:string){
 return retryEditTransaction(db,async(tx:any)=>{
  await freightForwarder(tx,orgId,actorId);
  const [job]=await tx.$queryRawUnsafe('SELECT id,status,"receiptStatus" FROM "FreightJob" WHERE id=$1 AND "orgId"=$2 AND baro_shipping_active(id) FOR UPDATE',jobId,orgId);
  if(!job)throw createHttpError(404,'FREIGHT_NOT_FOUND');
  if(job.status==='CANCELLED'||job.receiptStatus!=='ACCEPTED')throw createHttpError(409,'SHIPPING_NOT_ACCEPTED');
  const table=kind==='IMPORT'?'LocalAiBillImport':'FreightDocument';
  const [source]=await tx.$queryRawUnsafe(`SELECT id FROM "${table}" WHERE id=$1 AND "orgId"=$2 AND "jobId"=$3 FOR UPDATE`,id,orgId,jobId);
  if(!source)throw createHttpError(404,'FREIGHT_NOT_FOUND');
  await tx.$executeRawUnsafe('INSERT INTO "ShippingDocumentRemoval"("orgId","jobId","sourceKind","sourceId","createdByEmployeeId") VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',orgId,jobId,kind,id,actorId);
  if(kind==='IMPORT')await tx.$executeRawUnsafe(`UPDATE "LocalAiBillImport" SET status=CASE WHEN status IN ('PENDING','PROCESSING') THEN 'FAILED' ELSE status END,"leaseToken"=NULL,"leaseUntil"=NULL WHERE id=$1 AND "orgId"=$2`,id,orgId);
  return {ok:true,id};
 });
}
