import {createHash,randomUUID} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {freightForwarder} from './freightOperations';
import {billData} from './freightBillData';
import {retryEditTransaction} from '../utils/editRevision';
import {documentFields} from './shippingTradeDocuments';
import {fillDocumentOperations} from './shippingDocumentOperations';

const fail=(code:string,status=400):never=>{throw createHttpError(status,code);};
export const extractedBillKeys=['containers','shipper','consignee','notify','vessel','voyage','origin','destination','placeOfReceipt','placeOfDelivery','issueDate','issuePlace','marks','cargo','quantity','unit','weightKg','cbm','freightTerms','preCarriage','finalDestination','onBoardDate','etd','eta','deliveryDate'];
export function validateBillExtraction(value:any){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['number','issuer','data'].includes(k))||typeof value.number!=='string'||value.number.length>120||typeof value.issuer!=='string'||value.issuer.length>200||!value.data||Object.keys(value.data).some(k=>!extractedBillKeys.includes(k)))fail('BL_ANALYSIS_INVALID');
 return {number:value.number.trim(),issuer:value.issuer.trim(),data:billData(value.data)};
}
async function scope(db:any,orgId:number,actorId:number,jobId:string){
 await freightForwarder(db,orgId,actorId);
 const [job]=await db.$queryRawUnsafe('SELECT id,status,"receiptStatus" FROM "FreightJob" WHERE baro_shipping_active(id) AND id=$1 AND "orgId"=$2',jobId,orgId);
 if(!job)fail('FREIGHT_NOT_FOUND',404);
 if(job.status==='CANCELLED'||job.receiptStatus!=='ACCEPTED')fail('SHIPPING_NOT_ACCEPTED',409);
}
export async function enqueueBillAnalysis(db:any,orgId:number,actorId:number,jobId:string,input:any){
 await scope(db,orgId,actorId,jobId);
 if(!input||!['MASTER','HOUSE'].includes(input.kind)||typeof input.id!=='string'||!/^[-a-zA-Z0-9_]{8,80}$/.test(input.id)||typeof input.fileName!=='string'||!input.fileName.trim()||input.fileName.length>200||!['application/pdf','image/png','image/jpeg','text/plain'].includes(input.mime)||typeof input.base64!=='string'||input.base64.length>8*1024*1024)fail('BL_ANALYSIS_INVALID');
 const bytes=Buffer.from(input.base64,'base64');
 if(bytes.toString('base64')!==input.base64)fail('BL_ANALYSIS_INVALID');
 if(!bytes.length||bytes.length>6*1024*1024)fail('BL_ANALYSIS_TOO_LARGE',413);
 const magic=bytes.subarray(0,8).toString('hex');
 if(input.mime==='application/pdf'&&!bytes.subarray(0,5).equals(Buffer.from('%PDF-'))||input.mime==='image/png'&&magic!=='89504e470d0a1a0a'||input.mime==='image/jpeg'&&!magic.startsWith('ffd8ff'))fail('BL_ANALYSIS_INVALID');
 const registration=input.autoRegister===true?{autoRegister:true,masterId:input.masterId??null}:null;
 if(input.autoRegister!==undefined&&typeof input.autoRegister!=='boolean'||registration?.masterId!=null&&(input.kind!=='HOUSE'||typeof registration.masterId!=='string'||registration.masterId.length>100))fail('BL_ANALYSIS_INVALID');
 if(registration?.masterId){const rows=await db.$queryRawUnsafe('SELECT b.id FROM "FreightBill" b JOIN "FreightJobMaster" l ON l."masterBillId"=b.id AND l."jobId"=$3 AND l."orgId"=$2 WHERE b.id=$1 AND b."orgId"=$2 AND b.kind=\'MASTER\' AND b."deletedAt" IS NULL AND b.data->>\'excludedFromJobAt\' IS NULL AND l."deletedAt" IS NULL',registration.masterId,orgId,jobId);if(!rows.length)fail('FREIGHT_INVALID_INPUT');}
 const hash=createHash('sha256').update(input.kind).update(input.mime).update(bytes).digest('hex');
 return db.$transaction(async(tx:any)=>{
 if(input.kind==='HOUSE'&&registration){
  await tx.$queryRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))::text',JSON.stringify([orgId,jobId,hash]));
  const [existing]=await tx.$queryRawUnsafe(`SELECT a.id,a.status FROM "LocalAiBillImport" a
   WHERE a."orgId"=$1 AND a."jobId"=$2 AND a.kind='HOUSE' AND a."sourceHash"=$3 AND a.registration=$4::jsonb
   AND NOT EXISTS(SELECT 1 FROM "LocalAiBillImport" WHERE id=$5)
   AND NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" WHERE "orgId"=$1 AND "sourceKind" IN ('IMPORT','DOCUMENT') AND "sourceId"=a.id)
   AND NOT EXISTS(SELECT 1 FROM "FreightBill" b WHERE b."orgId"=$1 AND b.data->>'sourceImportId'=a.id AND (b."deletedAt" IS NOT NULL OR b.data->>'excludedFromJobAt' IS NOT NULL))
   ORDER BY a."registeredBillId" NULLS LAST,a."createdAt" DESC LIMIT 1`,orgId,jobId,hash,JSON.stringify(registration),input.id);
  if(existing)return existing;
 }
 await tx.$executeRawUnsafe(`INSERT INTO "LocalAiBillImport"(id,"orgId","jobId",kind,"fileName",mime,base64,"sourceHash","createdByEmployeeId",registration) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb) ON CONFLICT(id) DO NOTHING`,input.id,orgId,jobId,input.kind,input.fileName,input.mime,input.base64,hash,actorId,registration?JSON.stringify(registration):null);
 const [row]=await tx.$queryRawUnsafe(`SELECT id,"sourceHash","orgId","jobId",status,registration,NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"="LocalAiBillImport"."orgId" AND r."sourceKind" IN ('IMPORT','DOCUMENT') AND r."sourceId"="LocalAiBillImport".id) AS active FROM "LocalAiBillImport" WHERE id=$1`,input.id);
 if(!row.active||row.orgId!==orgId||row.jobId!==jobId||row.sourceHash!==hash||Boolean(row.registration?.autoRegister)!==Boolean(registration?.autoRegister)||(row.registration?.masterId??null)!==(registration?.masterId??null))fail('FREIGHT_CHANGED',409);
 return {id:row.id,status:row.status};
 });
}
export async function readBillAnalyses(db:any,orgId:number,actorId:number,jobId:string){
 await scope(db,orgId,actorId,jobId);
 const [current]=await db.$queryRawUnsafe('SELECT version FROM "FreightJob" WHERE id=$1 AND "orgId"=$2',jobId,orgId);
 return {jobVersion:current.version,rows:await db.$queryRawUnsafe(`SELECT id,kind,(SELECT d.kind FROM "FreightDocument" d WHERE d.id="LocalAiBillImport".id AND d."orgId"="LocalAiBillImport"."orgId") AS "documentKind","fileName" AS "originalFileName",
 coalesce(baro_document_name("orgId",CASE WHEN kind='REFERENCE' THEN 'FreightDocument' ELSE 'LocalAiBillImport' END,id),"fileName") AS "fileName",mime,status,result,"errorCode","createdAt",registration,COALESCE("registeredBillId",registration->>'sharedMasterId') AS "registeredBillId","registrationError" FROM "LocalAiBillImport" WHERE "orgId"=$1 AND "jobId"=$2 AND NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"="LocalAiBillImport"."orgId" AND r."sourceKind" IN ('IMPORT','DOCUMENT') AND r."sourceId"="LocalAiBillImport".id)
 AND NOT EXISTS(SELECT 1 FROM "FreightBill" b WHERE b."orgId"=$1 AND b."jobId"=$2 AND (b."deletedAt" IS NOT NULL OR b.data->>'excludedFromJobAt' IS NOT NULL) AND b.data->>'sourceImportId'="LocalAiBillImport".id)
 AND (COALESCE("registeredBillId",registration->>'sharedMasterId') IS NULL OR EXISTS(
   SELECT 1 FROM "FreightBill" b WHERE b."orgId"=$1 AND b.id=COALESCE("LocalAiBillImport"."registeredBillId","LocalAiBillImport".registration->>'sharedMasterId') AND b."deletedAt" IS NULL AND b.data->>'excludedFromJobAt' IS NULL
    AND (b.kind='HOUSE' AND b."jobId"=$2 OR b.kind='MASTER' AND EXISTS(SELECT 1 FROM "FreightJobMaster" l WHERE l."orgId"=$1 AND l."jobId"=$2 AND l."masterBillId"=b.id AND l."deletedAt" IS NULL))))
 ORDER BY "createdAt" DESC,id DESC LIMIT 50`,orgId,jobId)};
}
async function registerAnalysis(tx:any,row:any){
 if(row.registeredBillId)return {id:row.registeredBillId};
 await scope(tx,row.orgId,row.createdByEmployeeId,row.jobId);
 const {saveJobBill}=await import('./freightJobs.js');
 const transaction=new Proxy(tx,{get(target,key){return key==='$transaction'?async(run:any)=>run(tx):target[key];}});
 const existing=await tx.$queryRawUnsafe('SELECT id,data,"deletedAt" FROM "FreightBill" WHERE id=$1 AND "orgId"=$2',row.id,row.orgId);
 if(existing.length&&(existing[0].deletedAt||existing[0].data?.sourceImportId!==row.id))fail('FREIGHT_CHANGED',409);
 const bill=existing[0]||await saveJobBill(transaction,row.orgId,row.createdByEmployeeId,row.jobId,{id:row.id,kind:row.kind,masterId:row.registration?.masterId??null,...validateBillExtraction(row.result),data:{...row.result.data,sourceImportId:row.id}});
 await tx.$executeRawUnsafe('UPDATE "LocalAiBillImport" SET "registeredBillId"=$2,"registrationError"=NULL WHERE id=$1',row.id,bill.id);
 return bill;
}
export async function registerBillAnalysis(db:any,orgId:number,actorId:number,jobId:string,id:string){
 await scope(db,orgId,actorId,jobId);
 return retryEditTransaction(db,async(tx:any)=>{
  const [row]=await tx.$queryRawUnsafe(`SELECT *,EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"="LocalAiBillImport"."orgId" AND r."sourceKind" IN ('IMPORT','DOCUMENT') AND r."sourceId"="LocalAiBillImport".id) AS removed FROM "LocalAiBillImport" WHERE id=$1 AND "orgId"=$2 AND "jobId"=$3 FOR UPDATE`,id,orgId,jobId);
  if(!row||row.removed||row.status!=='READY'||row.registration?.autoRegister!==true)fail('BL_ANALYSIS_INVALID');
  return registerAnalysis(tx,row);
 });
}
export async function retryBillAnalysis(db:any,orgId:number,actorId:number,jobId:string,id:string){
 await scope(db,orgId,actorId,jobId);
 await db.$executeRawUnsafe(`UPDATE "LocalAiBillImport" SET status='PENDING',attempts=0,"errorCode"=NULL,"leaseToken"=NULL,"leaseUntil"=NULL WHERE id=$1 AND "orgId"=$2 AND "jobId"=$3 AND status='FAILED' AND NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"="LocalAiBillImport"."orgId" AND r."sourceKind" IN ('IMPORT','DOCUMENT') AND r."sourceId"="LocalAiBillImport".id)`,id,orgId,jobId);
 return {ok:true};
}
export async function claimBillAnalysis(db:any,orgId:number){
 await db.$executeRawUnsafe(`UPDATE "LocalAiBillImport" SET status='FAILED',"errorCode"='BL_ANALYSIS_FAILED',"leaseToken"=NULL,"leaseUntil"=NULL WHERE "orgId"=$1 AND baro_shipping_active("jobId") AND NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"="LocalAiBillImport"."orgId" AND r."sourceKind" IN ('IMPORT','DOCUMENT') AND r."sourceId"="LocalAiBillImport".id) AND status='PROCESSING' AND "leaseUntil"<CURRENT_TIMESTAMP AND attempts>=3`,orgId);
 const [row]=await db.$queryRawUnsafe(`WITH candidate AS (SELECT q.id FROM "LocalAiBillImport" q JOIN "FreightJob" j ON baro_shipping_active(j.id) AND j.id=q."jobId" AND j."orgId"=q."orgId" WHERE q."orgId"=$1 AND j.status<>'CANCELLED' AND j."receiptStatus"='ACCEPTED' AND NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"=q."orgId" AND r."sourceKind" IN ('IMPORT','DOCUMENT') AND r."sourceId"=q.id) AND q.attempts<3 AND (q.status='PENDING' OR (q.status='PROCESSING' AND q."leaseUntil"<CURRENT_TIMESTAMP)) ORDER BY q."createdAt",q.id FOR UPDATE OF q SKIP LOCKED LIMIT 1) UPDATE "LocalAiBillImport" q SET status='PROCESSING',attempts=attempts+1,"leaseToken"=$2,"leaseUntil"=CURRENT_TIMESTAMP+INTERVAL '15 minutes' FROM candidate c WHERE q.id=c.id RETURNING q.*,(SELECT d.kind FROM "FreightDocument" d WHERE d.id=q.id AND d."orgId"=q."orgId" AND d."jobId"=q."jobId") AS "documentKind"`,orgId,randomUUID());
 return row?{...row,id:'bill:'+row.id,type:'BILL_IMPORT'}:null;
}
export async function completeBillAnalysis(db:any,id:string,input:any){
 if(typeof input?.leaseToken!=='string')fail('LOCAL_AI_LEASE_REQUIRED');
 const failed=Boolean(input.errorCode);
 const converted=!failed&&input.result?.document?documentFields(input.result.document,true):null;
 const result=failed?null:converted?{...validateBillExtraction({number:'',issuer:'',data:input.result.data||{}}),document:converted}:validateBillExtraction(input.result);
 return retryEditTransaction(db,async(tx:any)=>{
  const rows=await tx.$queryRawUnsafe(`UPDATE "LocalAiBillImport" SET status=$3,result=$4::jsonb,"errorCode"=$5,model=$6,"completedAt"=CURRENT_TIMESTAMP,"leaseUntil"=NULL WHERE id=$1 AND NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"="LocalAiBillImport"."orgId" AND r."sourceKind" IN ('IMPORT','DOCUMENT') AND r."sourceId"="LocalAiBillImport".id) AND status='PROCESSING' AND "leaseToken"=$2 AND "leaseUntil">CURRENT_TIMESTAMP RETURNING *`,id,input.leaseToken,failed?'FAILED':'READY',result?JSON.stringify(result):null,failed?'BL_ANALYSIS_FAILED':null,String(input.model||'').slice(0,100));
  if(!rows.length)fail('LOCAL_AI_LEASE_EXPIRED',409);
  const row=rows[0];
  if(converted&&row.kind!=='REFERENCE')fail('BL_ANALYSIS_INVALID');
  if(!failed&&row.registration?.autoRegister===true){
   await tx.$executeRawUnsafe('SAVEPOINT bill_registration');
   try{
    await fillDocumentOperations(tx,row);
    await registerAnalysis(tx,row);
   }catch(error){
    await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT bill_registration');
    const reason=error instanceof Error&&error.message==='FREIGHT_VOYAGE_MISMATCH'?error.message:'BL_REGISTRATION_FAILED';
    await tx.$executeRawUnsafe('UPDATE "LocalAiBillImport" SET "registrationError"=$2 WHERE id=$1',row.id,reason);
   }
   await tx.$executeRawUnsafe('RELEASE SAVEPOINT bill_registration');
  }else if(!failed)await fillDocumentOperations(tx,row);
  if(!failed){const {queueBillReviews}=await import('./localAiBillReviews.js');await queueBillReviews(tx,row.orgId,row.jobId);}
  return {ok:true};
 });
}
