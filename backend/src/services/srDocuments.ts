import {createHash} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {saveShippingTradeDocument} from './shippingTradeDocuments';
import {changeJobMasterLink} from './freightMasterLinks';

const fail=(code='SR_DOCUMENT_INVALID'):never=>{throw createHttpError(409,code);};
const numberKey=(n:string)=>n.replace(/\s/g,'').toUpperCase();
const duplicate=()=>fail('SR_DOCUMENT_DUPLICATE');
const txDb=(tx:any)=>new Proxy(tx,{get:(target,key)=>key==='$transaction'?async(fn:any)=>fn(tx):target[key]});

// Only references enter approval payloads. Resolve the originals again under the drafter's scope.
export async function resolveSrDocuments(db:any,org:number,actor:number,target:number,refs:any,approvalId:string|undefined,lock:boolean){
 if(refs===undefined)return [];
 if(!Array.isArray(refs)||!refs.length||refs.length>5||refs.some(r=>typeof r?.id!=='string'||typeof r.role!=='string'))fail();
 if(lock)await db.$queryRawUnsafe('SELECT pg_advisory_xact_lock($1::integer,202611275)::text',target);
 const sources=await db.$queryRawUnsafe(`SELECT id,result,"sourceHash","sourceName",("createdAt">now()-interval '1 hour') AS fresh
 FROM "SrAnalysis" WHERE "orgId"=$1 AND "employeeId"=$2 AND id=ANY($3::text[]) AND status='READY' AND "sourceFile" IS NOT NULL AND "sourceJobId" IS NULL ORDER BY id ${lock?'FOR UPDATE':''}`,org,actor,refs.map((r:any)=>r.id));
 if(sources.length!==refs.length||new Set(sources.map((s:any)=>s.sourceHash)).size!==refs.length)fail();
 const docs=refs.map((ref:any)=>{
  const s=sources.find((x:any)=>x.id===ref.id);
  if(!s||!s.fresh&&!approvalId)fail('SR_DOCUMENT_EXPIRED');
  const {kind,data}=s.result,role=ref.role;
  const roles:Record<string,string[]>={DEFERRED:['HOUSE','MASTER','PACKING','INVOICE'],HOUSE:['HOUSE','MASTER'],BL:['HOUSE','DIRECT','MASTER'],MASTER:['MASTER'],PACKING:['PACKING'],INVOICE:['INVOICE']};
  if(!roles[kind]?.includes(role))fail();
  if(kind==='DEFERRED')return {id:s.id,hash:s.sourceHash,name:s.sourceName,role,number:'',target,deferred:true};
  const bill=['DIRECT','HOUSE','MASTER'].includes(role);
  const number=bill?String(data.number||ref.number||'').trim():data.number||'';
  if(bill&&(!number||number.length>120||/[\r\n]/.test(number)))fail();
  return {id:s.id,hash:s.sourceHash,name:s.sourceName,role,number,target};
 });
 const bills=docs.filter((d:any)=>['HOUSE','DIRECT','MASTER'].includes(d.role));
 if(bills.filter((d:any)=>d.role!=='MASTER').length>1||bills.filter((d:any)=>d.role==='MASTER').length>1||
   bills.length>1&&bills.some((d:any)=>d.role==='DIRECT'))fail();
 const keys=bills.filter((d:any)=>d.role!=='MASTER').map((d:any)=>numberKey(d.number)).filter(Boolean);
 const hashes=docs.filter((d:any)=>d.role!=='MASTER'&&(!keys.length||d.role!=='INVOICE')).map((d:any)=>d.hash);
 const [conflict]=await db.$queryRawUnsafe(`SELECT a.id FROM "ChangeApprovalRequest" a
 CROSS JOIN LATERAL jsonb_array_elements(a."beforeSnapshot"->'srDocuments') d
 WHERE a.menu='SHIPPING' AND a.operation='CREATE' AND a.status IN ('PENDING','APPROVED')
 AND ($1::text IS NULL OR a.id<>$1) AND d->>'target'=$2 AND d->>'role'<>'MASTER'
 AND (d->>'hash'=ANY($3::text[]) OR (d->>'role' IN ('HOUSE','DIRECT') AND upper(regexp_replace(d->>'number','[[:space:]]','','g'))=ANY($4::text[]))) LIMIT 1`,approvalId||null,String(target),hashes,keys);
 if(conflict)duplicate();
 if(keys.length&&(await db.$queryRawUnsafe(`SELECT id FROM "FreightBill" WHERE "orgId"=$1 AND "deletedAt" IS NULL AND data->>'excludedFromJobAt' IS NULL AND upper(regexp_replace(number,'[[:space:]]','','g'))=ANY($2::text[]) LIMIT 1`,target,keys)).length)duplicate();
 return docs;
}

export async function bindSrDocuments(tx:any,org:number,actor:number,job:any,docs:any[]){
 for(const d of docs){
  const changed=await tx.$executeRawUnsafe(`UPDATE "SrAnalysis" SET "sourceJobId"=$1,"sourceRole"=$2,"sourceNumber"=$3
    WHERE id=$4 AND "orgId"=$5 AND "employeeId"=$6 AND "sourceHash"=$7 AND "sourceJobId" IS NULL`,job.id,d.role,d.number,d.id,org,actor,d.hash);
  if(changed!==1)fail();
 }
 if(job.receiptStatus==='ACCEPTED'){
  await attachSrDocuments(tx,org,actor,job);
  return (await tx.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1 AND "orgId"=$2',job.id,org))[0];
 }
 return job;
}

export async function attachSrDocuments(tx:any,org:number,actor:number,job:any){
 if(job.orgId!==org||job.receiptStatus!=='ACCEPTED')fail();
 const rows=await tx.$queryRawUnsafe(`SELECT * FROM "SrAnalysis" WHERE "sourceJobId"=$1 AND "orgId"=$2 AND "sourceFile" IS NOT NULL
 ORDER BY ("sourceRole"='MASTER') DESC,id FOR UPDATE`,job.id,job.requestCreatedByOrgId??org);
 if(!rows.length)return job;
 await tx.$queryRawUnsafe('SELECT pg_advisory_xact_lock($1::integer,202611275)::text',org);
 const db=txDb(tx);
 let masterId=null;
 for(const s of rows){
  const {sourceName:name,sourceFile:base64,sourceRole:role,sourceNumber:number,mime,id}=s;
  const [current]=await tx.$queryRawUnsafe('SELECT version FROM "FreightJob" WHERE id=$1 AND "orgId"=$2 FOR UPDATE',job.id,org);
  job.version=current.version;
  const bytes=Buffer.from(base64,'base64');
  if(createHash('sha256').update(bytes).digest('hex')!==s.sourceHash)fail();
  if(s.result.kind==='DEFERRED'&&['HOUSE','MASTER'].includes(role)){
   // Keep the original on the job for review. No inferred parties or bill numbers at approval.
   const hash=createHash('sha256').update(role).update(mime).update(bytes).digest('hex');
   await tx.$executeRawUnsafe(`INSERT INTO "LocalAiBillImport"(id,"orgId","jobId",kind,"fileName",mime,base64,"sourceHash","createdByEmployeeId")
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,id,org,job.id,role,name,mime,base64,hash,actor);
  }else if(role==='PACKING'||role==='INVOICE'){
   await saveShippingTradeDocument(db,org,actor,job.id,{clientKey:id,version:job.version,kind:role==='PACKING'?'PACKING_LIST':'COMMERCIAL_INVOICE',sourceMode:'FILE',file:{name,mimeType:mime,base64}},true);
  }else{
   const kind=role==='HOUSE'?'HOUSE':'MASTER';
   const data={...s.result.data,sourceImportId:id};
   delete data.number;
   if(role==='MASTER'){
    for(const field of ['shipper','consignee','quantity','unit','weightKg','cbm','cargo'])delete data[field];
   }
   const extracted={...data};delete extracted.sourceImportId;
   const hash=createHash('sha256').update(kind).update(mime).update(bytes).digest('hex');
   if(role==='DIRECT'&&(await tx.$queryRawUnsafe(`SELECT id FROM "FreightBill" WHERE "orgId"=$1 AND "deletedAt" IS NULL AND data->>'excludedFromJobAt' IS NULL AND upper(number)=upper($2) LIMIT 1`,org,number)).length)duplicate();
   const existing=role==='MASTER'?await tx.$queryRawUnsafe(`SELECT id FROM "FreightBill" WHERE "orgId"=$1 AND kind='MASTER' AND upper(number)=upper($2) AND "deletedAt" IS NULL AND data->>'excludedFromJobAt' IS NULL AND baro_shipping_active("jobId")`,org,number):[];
   if(existing.length>1)fail();
   const linked=existing[0]?.id;
   if(linked){
    job=await changeJobMasterLink(db,org,actor,job.id,linked,{version:job.version,requestId:id});
   }
   const registration={autoRegister:!linked,sharedMasterId:linked,masterId:kind==='HOUSE'?masterId:null};
   await tx.$executeRawUnsafe(`INSERT INTO "LocalAiBillImport"(id,"orgId","jobId",kind,"fileName",mime,base64,"sourceHash","createdByEmployeeId",status,result,registration,"registeredBillId","completedAt")
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'READY',$10::jsonb,$11::jsonb,$12,now())`,id,org,job.id,kind,name,mime,base64,hash,actor,JSON.stringify({number,issuer:'',data:extracted}),JSON.stringify(registration),null);
   if(!linked){
    const {saveJobBill}=await import('./freightJobs.js');
    await saveJobBill(db,org,actor,job.id,{id,kind,number,data,masterId:registration.masterId});
   }
   if(role==='MASTER')masterId=linked||id;
  }
  await tx.$executeRawUnsafe('UPDATE "SrAnalysis" SET "sourceFile"=NULL WHERE id=$1',id);
 }
 return job;
}
