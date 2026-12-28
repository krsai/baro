import {linkedJobBills} from './freightMasterLinks';
import {assertSailing,billSailing,sailingMismatch} from './shippingVoyage';
import {randomUUID} from 'node:crypto';
import {freightForwarder} from './freightOperations';

// Only operational blanks are enriched. Request/bill originals, parties, scope,
// partners, money and delivery status remain owned by their existing workflows.
export async function fillDocumentOperations(tx:any,source:any){
 await freightForwarder(tx,source.orgId,source.createdByEmployeeId);
 const [job]=await tx.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1 AND "orgId"=$2 AND baro_shipping_active(id) FOR UPDATE',source.jobId,source.orgId);
 if(!job||job.status==='CANCELLED'||job.receiptStatus!=='ACCEPTED')return;
 const receipt=await tx.$queryRawUnsafe('SELECT id FROM "FreightAudit" WHERE "orgId"=$1 AND entity=\'document-operation-fill\' AND "sourceId"=$2',source.orgId,source.id);
 if(receipt.length)return;
 if(job.mode==='SEA'){
  const linked=await linkedJobBills(tx,job.orgId,job.id);
  if(source.registration?.autoRegister)await assertSailing(tx,job,linked,source.result?.data);
  else if(sailingMismatch(source.result?.data,linked.map(billSailing)))return;
 }
 const data={...job.data},work={...data,...data.workDetails},fields:Record<string,string>={};
 for(const key of ['vessel','voyage','etd','eta']){
  const value=source.result?.data?.[key];
  const routeDate=key==='etd'?'routeDateORIGIN_TERMINAL':key==='eta'?'routeDateDESTINATION_TERMINAL':null;
  if(typeof value==='string'&&value.trim()&&!String(work[key]??'').trim()&&(!routeDate||!String(work[routeDate]??'').trim())){
   data[key]=value.trim();fields[key]=value.trim();
   if(Object.hasOwn(data.workDetails||{},key))data.workDetails={...data.workDetails,[key]:value.trim()};
  }
 }
 const delivery=source.result?.data?.deliveryDate;
 if(typeof delivery==='string'&&delivery.trim()&&!String(work.routeDateDESTINATION_DOOR??'').trim()&&!String(work.deliveryDate??'').trim()){
  data.workDetails={...data.workDetails,routeDateDESTINATION_DOOR:delivery.trim()};fields.routeDateDESTINATION_DOOR=delivery.trim();
 }
 let updated=job;
 if(Object.keys(fields).length){
  data.documentAutoFill={sourceId:source.id,fields:{...data.documentAutoFill?.fields,...fields}};
  [updated]=await tx.$queryRawUnsafe('UPDATE "FreightJob" SET data=$1::jsonb,version=version+1,"updatedByEmployeeId"=$2,"updatedAt"=CURRENT_TIMESTAMP WHERE id=$3 AND "orgId"=$4 RETURNING *',JSON.stringify(data),source.createdByEmployeeId,job.id,source.orgId);
 }
 // Record even an empty application so an old source cannot resurrect a
 // deliberately cleared field when the same completed upload is retried.
 await tx.$executeRawUnsafe('INSERT INTO "FreightAudit"(id,"orgId",entity,"sourceId",version,"actorId","before","after") VALUES($1,$2,\'document-operation-fill\',$3,$4,$5,$6::jsonb,$7::jsonb)',randomUUID(),source.orgId,source.id,updated.version,source.createdByEmployeeId,JSON.stringify(job),JSON.stringify({...updated,documentOperationSource:{id:source.id,fields}}));
}
