import {randomUUID,createHash} from 'node:crypto';
import {billData} from './freightBillData';
import {createHttpError} from '../utils/http';

const fail=(status:number):never=>{throw createHttpError(status,'SR_ANALYSIS_INVALID');};
const keys=['shipper','consignee','cargo','quantity','unit','weightKg','cbm','origin','destination','incoterms','number'];
export function srResult(value:any){
 if(!['HOUSE','MASTER','BL','INVOICE','PACKING','UNKNOWN','MIXED'].includes(value?.kind))return null;
 const data:Record<string,string>={};
 for(const key of keys){
  const v=value[key];
  if(typeof v!=='string'||!v.trim()||v.length>500)continue;
  if(['quantity','weightKg','cbm'].includes(key)&&(!/^\d{1,11}(\.\d{1,6})?$/.test(v)||Number(v)<=0||key==='quantity'&&!Number.isInteger(Number(v))))continue;
  if(['shipper','consignee'].includes(key)&&!['HOUSE','BL'].includes(value.kind))continue;
  if(['MASTER','UNKNOWN','MIXED'].includes(value.kind)&&!['number','origin','destination'].includes(key))continue;
  data[key]=v.trim();
 }
 if(['HOUSE','BL','MASTER'].includes(value.kind)&&value.containers?.length){
  return {kind:value.kind,data:{...data,...billData({containers:value.containers})}};
 }
 return {kind:value.kind,data};
}
export function srRoutes(route:any,db:any){
 route('post','/sr-analysis',async({orgId,actorId}:any,{body}:any)=>{
  const {mime,base64}=body||{};
  if(typeof base64!=='string'||!base64||base64.length>8388608)fail(413);
  const file=Buffer.from(base64,'base64');
  const signature=new Map([['application/vnd.ms-excel','d0cf11e0a1b11ae1'],['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','504b0304'],['application/pdf','255044462d'],['image/jpeg','ffd8ff'],['image/png','89504e470d0a1a0a']]).get(mime);
  if(!signature||!file.subarray(0,8).toString('hex').startsWith(signature)||file.toString('base64')!==base64)fail(400);
  const name=body.fileName;
  if(name!==undefined&&(typeof name!=='string'||!name.trim()||!(mime==='application/vnd.ms-excel'?/\.xls$/i:mime.endsWith('spreadsheetml.sheet')?/\.xlsx$/i:mime==='application/pdf'?/\.pdf$/i:mime==='image/png'?/\.png$/i:/\.jpe?g$/i).test(name)||name.length>200||/[\\/\x00-\x1f]/.test(name)))fail(400);
  const deferred=body.deferred===true;
  if(deferred&&!name)fail(400);
  const id=randomUUID();
  await db.$transaction(async(tx:any)=>{
   await tx.$queryRawUnsafe('SELECT pg_advisory_xact_lock($1::integer,$2::integer)::text',orgId,actorId);
   await purgeSr(tx);
   const [count]=await tx.$queryRawUnsafe(`SELECT count(*)::int AS n FROM "SrAnalysis" WHERE "orgId"=$1 AND "employeeId"=$2 AND status IN ('PENDING','PROCESSING')`,orgId,actorId);
   if(!deferred&&count.n>=6)fail(429);
   if(deferred){
    const [staged]=await tx.$queryRawUnsafe(`SELECT count(*)::int AS n FROM "SrAnalysis"
     WHERE "orgId"=$1 AND "employeeId"=$2 AND result->>'kind'='DEFERRED' AND "sourceJobId" IS NULL
     AND "createdAt">now()-interval '1 hour'`,orgId,actorId);
    if(staged.n>=30)fail(429);
   }
   await tx.$executeRawUnsafe('INSERT INTO "SrAnalysis"(id,"orgId","employeeId",mime,base64) VALUES($1,$2,$3,$4,$5)',id,orgId,actorId,mime,base64);
   if(name)await tx.$executeRawUnsafe('UPDATE "SrAnalysis" SET "sourceFile"=base64,"sourceName"=$2,"sourceHash"=$3 WHERE id=$1',id,name,createHash('sha256').update(file).digest('hex'));
   // A staged original has no extraction and cannot be claimed by the preview worker.
   if(deferred)await tx.$executeRawUnsafe(`UPDATE "SrAnalysis" SET base64=NULL,status='READY',result='{"kind":"DEFERRED"}' WHERE id=$1`,id);
  });
  return {id};
 });
 route('get','/sr-analysis/:id',async({orgId,actorId}:any,req:any)=>{
  const [row]=await db.$queryRawUnsafe(`SELECT status,result,"errorCode" FROM "SrAnalysis" WHERE id=$1 AND "orgId"=$2 AND "employeeId"=$3 AND "createdAt">now()-interval '1 hour'`,req.params.id,orgId,actorId);
  if(!row)fail(404);
  if(!row.errorCode)delete row.errorCode;
  const number=row.result?.data?.number;
  if(number&&['INVOICE','BL','HOUSE'].includes(row.result.kind)){
   // An early hint is limited to the requesting company. Cross-company
   // matching at approval only returns a generic conflict.
   const [match]=await db.$queryRawUnsafe(`SELECT j.id,j.number FROM "ChangeApprovalRequest" a
    CROSS JOIN LATERAL jsonb_array_elements(a."beforeSnapshot"->'srDocuments') d
    LEFT JOIN "FreightJob" j ON j.id=a.result->>'id' AND j."orgId"=$1 AND baro_shipping_active(j.id)
    WHERE a.menu='SHIPPING' AND a.operation='CREATE' AND a."orgId"=$1 AND a.status IN ('PENDING','APPROVED')
     AND upper(d->>'number')=upper($2) AND (CASE WHEN $3::boolean THEN d->>'role'='INVOICE' ELSE d->>'role' IN ('HOUSE','DIRECT') END)
    LIMIT 1`,orgId,number,row.result.kind==='INVOICE');
   if(match)row.match=match;
  }
  return row;
 });
}
export async function purgeSr(db:any){
 await db.$executeRawUnsafe(`DELETE FROM "SrAnalysis" WHERE "createdAt"<=now()-interval '1 hour'`);
}
export async function claimSr(tx:any,orgId:number){
 const [row]=await tx.$queryRawUnsafe(`UPDATE "SrAnalysis" SET status='PROCESSING',"leaseToken"=$2,"leaseUntil"=now()+interval '15 minutes',attempts=attempts+1
 WHERE id=(SELECT id FROM "SrAnalysis" WHERE "orgId"=$1 AND status='PENDING' AND base64 IS NOT NULL ORDER BY "createdAt" LIMIT 1 FOR UPDATE SKIP LOCKED)
 RETURNING id,mime,base64,"leaseToken"`,orgId,randomUUID());
 return row?{...row,type:'SR_ANALYSIS',id:'sr:'+row.id}:null;
}
export async function finishSr(db:any,id:string,body:any,authorize:(orgId:number)=>Promise<void>){
 const [row]=await db.$queryRawUnsafe('SELECT "orgId" FROM "SrAnalysis" WHERE id=$1',id);
 if(!row)fail(404);
 await authorize(row.orgId);
 const result=body.errorCode?null:srResult(body.result);
 const changed=await db.$executeRawUnsafe(`UPDATE "SrAnalysis" SET status=$3,result=$4::jsonb,"errorCode"=$5,base64=NULL,"leaseUntil"=NULL,"leaseToken"=NULL WHERE id=$1 AND status='PROCESSING' AND "leaseToken"=$2 AND "leaseUntil">now()`,id,body.leaseToken,result?'READY':'FAILED',JSON.stringify(result),body.errorCode==='BL_OCR_UNAVAILABLE'?body.errorCode:null);
 if(!changed)throw createHttpError(409,'LOCAL_AI_LEASE_EXPIRED');
 return {ok:true};
}
