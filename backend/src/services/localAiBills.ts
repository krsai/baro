import {createHash,randomUUID} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {freightForwarder} from './freightOperations';
import {billData} from './freightBillData';

const fail=(code:string,status=400):never=>{throw createHttpError(status,code);};
export const extractedBillKeys=['shipper','consignee','notify','vessel','voyage','origin','destination','placeOfReceipt','placeOfDelivery','issueDate','issuePlace','marks','cargo','quantity','unit','weightKg','cbm','freightTerms','preCarriage','finalDestination','onBoardDate'];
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
 const hash=createHash('sha256').update(input.kind).update(input.mime).update(bytes).digest('hex');
 await db.$executeRawUnsafe(`INSERT INTO "LocalAiBillImport"(id,"orgId","jobId",kind,"fileName",mime,base64,"sourceHash","createdByEmployeeId") VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(id) DO NOTHING`,input.id,orgId,jobId,input.kind,input.fileName,input.mime,input.base64,hash,actorId);
 const [row]=await db.$queryRawUnsafe('SELECT id,"sourceHash","orgId","jobId",status FROM "LocalAiBillImport" WHERE id=$1',input.id);
 if(row.orgId!==orgId||row.jobId!==jobId||row.sourceHash!==hash)fail('FREIGHT_CHANGED',409);
 return {id:row.id,status:row.status};
}
export async function readBillAnalyses(db:any,orgId:number,actorId:number,jobId:string){
 await scope(db,orgId,actorId,jobId);
 return {rows:await db.$queryRawUnsafe(`SELECT id,kind,"fileName",mime,status,result,"errorCode","createdAt" FROM "LocalAiBillImport" WHERE "orgId"=$1 AND "jobId"=$2 ORDER BY "createdAt" DESC,id DESC LIMIT 50`,orgId,jobId)};
}
export async function retryBillAnalysis(db:any,orgId:number,actorId:number,jobId:string,id:string){
 await scope(db,orgId,actorId,jobId);
 await db.$executeRawUnsafe(`UPDATE "LocalAiBillImport" SET status='PENDING',attempts=0,"errorCode"=NULL,"leaseToken"=NULL,"leaseUntil"=NULL WHERE id=$1 AND "orgId"=$2 AND "jobId"=$3 AND status='FAILED'`,id,orgId,jobId);
 return {ok:true};
}
export async function claimBillAnalysis(db:any,orgId:number){
 await db.$executeRawUnsafe(`UPDATE "LocalAiBillImport" SET status='FAILED',"errorCode"='BL_ANALYSIS_FAILED',"leaseToken"=NULL,"leaseUntil"=NULL WHERE "orgId"=$1 AND baro_shipping_active("jobId") AND status='PROCESSING' AND "leaseUntil"<CURRENT_TIMESTAMP AND attempts>=3`,orgId);
 const [row]=await db.$queryRawUnsafe(`WITH candidate AS (SELECT q.id FROM "LocalAiBillImport" q JOIN "FreightJob" j ON baro_shipping_active(j.id) AND j.id=q."jobId" AND j."orgId"=q."orgId" WHERE q."orgId"=$1 AND j.status<>'CANCELLED' AND j."receiptStatus"='ACCEPTED' AND q.attempts<3 AND (q.status='PENDING' OR (q.status='PROCESSING' AND q."leaseUntil"<CURRENT_TIMESTAMP)) ORDER BY q."createdAt",q.id FOR UPDATE OF q SKIP LOCKED LIMIT 1) UPDATE "LocalAiBillImport" q SET status='PROCESSING',attempts=attempts+1,"leaseToken"=$2,"leaseUntil"=CURRENT_TIMESTAMP+INTERVAL '15 minutes' FROM candidate c WHERE q.id=c.id RETURNING q.*`,orgId,randomUUID());
 return row?{...row,id:'bill:'+row.id,type:'BILL_IMPORT'}:null;
}
export async function completeBillAnalysis(db:any,id:string,input:any){
 if(typeof input?.leaseToken!=='string')fail('LOCAL_AI_LEASE_REQUIRED');
 const failed=Boolean(input.errorCode),result=failed?null:validateBillExtraction(input.result);
 const count=await db.$executeRawUnsafe(`UPDATE "LocalAiBillImport" SET status=$3,result=$4::jsonb,"errorCode"=$5,model=$6,"completedAt"=CURRENT_TIMESTAMP,"leaseUntil"=NULL WHERE id=$1 AND status='PROCESSING' AND "leaseToken"=$2 AND "leaseUntil">CURRENT_TIMESTAMP`,id,input.leaseToken,failed?'FAILED':'READY',result?JSON.stringify(result):null,failed?'BL_ANALYSIS_FAILED':null,String(input.model||'').slice(0,100));
 if(count!==1)fail('LOCAL_AI_LEASE_EXPIRED',409);
 return {ok:true};
}
