import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {createHttpError} from '../utils/http';
import {companyIndustryMenuFeatures} from './industryMenuPolicy';

export const remarkTargets:any={EXPENSE:{column:'expenseRequestId',feature:'OUTSOURCING_RECORD'},INVOICE:{column:'invoiceId',feature:'INVOICE'},BANK_LEDGER:{column:'ledgerDocumentId',feature:'BANK_LEDGER'}};
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
export function validateRemarkTranslations(value:any){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='en,ko,vi'||['ko','en','vi'].some(key=>typeof value[key]!=='string'||!value[key].trim()||value[key].length>12000))throw createHttpError(400,'LOCAL_AI_INVALID_TRANSLATIONS');
 return {ko:value.ko,en:value.en,vi:value.vi};
}
export async function remarkFeatureAccess(db:any,gates:any,orgId:number,actorId:number,feature:string){
 const employee=await db.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE'}});
 const org=await db.organization.findUnique({where:{id:orgId},include:{subscription:true}});
 const subscription=org?.subscription,now=Date.now();
 const date=(value:any)=>{const stamp=value?new Date(value).getTime():NaN;return stamp>=Date.UTC(1971,0,1)?stamp:null;};
 const trialEnd=date(subscription?.trialEndsAt),activeEnd=date(subscription?.activeEndsAt);
 const subscribed=['TRIAL','ACTIVE','GRACE'].includes(subscription?.status)&&!(subscription.status==='TRIAL'&&trialEnd!==null&&trialEnd<now)&&!(['ACTIVE','GRACE'].includes(subscription.status)&&activeEnd!==null&&activeEnd+30*86400000<now);
 if(!employee||!org||org.isActive===false||!subscribed||!['ADMIN','ACCOUNTANT','OPERATOR'].includes(employee.orgRole)||!await gates.canAccess({orgType:org.type,orgRole:employee.orgRole,feature})||!(await companyIndustryMenuFeatures(db,orgId,org.type)).includes(feature))throw createHttpError(403,'LOCAL_AI_ACCESS_DENIED');
 return employee;
}
export async function currentRemark(db:any,orgId:number,kind:string,id:string){
 if(typeof id!=='string'||!id||id.length>128||kind==='EXPENSE'&&!/^[1-9]\d{0,8}$/.test(id))throw createHttpError(400,'LOCAL_AI_TARGET_REQUIRED');
 if(kind==='EXPENSE'){
  const row=await db.expenseRequest.findFirst({where:{id:Number(id),orgId,deletedAt:null},select:{remark:true}});return row?.remark;
 }
 if(kind==='INVOICE'){
  const row=await db.invoice.findFirst({where:{id,sellerOrgId:orgId,deletedAt:null},select:{snapshot:true}});return (row?.snapshot as any)?.fields?.notes;
 }
 if(kind==='BANK_LEDGER'){
  const row=await db.bankLedgerDocument.findFirst({where:{id,orgId},select:{remark:true}});return row?.remark;
 }
 throw createHttpError(400,'LOCAL_AI_TARGET_REQUIRED');
}
export async function claimRemark(db:any,orgId:number,features:string[]){
 await db.$executeRawUnsafe(`UPDATE "LocalAiRemark" SET status='FAILED',"errorCode"='TRANSLATION_FAILED',"leaseToken"=NULL,"leaseUntil"=NULL WHERE "orgId"=$1 AND status='PROCESSING' AND "leaseUntil"<CURRENT_TIMESTAMP AND attempts>=5`,orgId);
 const lease=randomUUID();
 // A lease lasts longer than the worker timeout. Expired work is retryable after process/network loss.
 const rows=await db.$queryRawUnsafe(`WITH candidate AS (
 SELECT id FROM "LocalAiRemark" WHERE "orgId"=$1 AND attempts<5
 AND (status='PENDING' OR (status='PROCESSING' AND "leaseUntil"<CURRENT_TIMESTAMP))
 AND ("testKey" IS NOT NULL OR ($3 AND "expenseRequestId" IS NOT NULL) OR ($4 AND "invoiceId" IS NOT NULL) OR ($5 AND "ledgerDocumentId" IS NOT NULL))
 ORDER BY "createdAt",id FOR UPDATE SKIP LOCKED LIMIT 1)
 UPDATE "LocalAiRemark" r SET status='PROCESSING',attempts=attempts+1,"leaseToken"=$2,"leaseUntil"=CURRENT_TIMESTAMP+INTERVAL '15 minutes',"errorCode"=NULL
 FROM candidate c WHERE r.id=c.id RETURNING r.*`,orgId,lease,features.includes('OUTSOURCING_RECORD'),features.includes('INVOICE'),features.includes('BANK_LEDGER'));
 return rows[0]||null;
}
export async function completeRemark(db:any,orgId:number,id:string,body:any){
 if(typeof body?.leaseToken!=='string')throw createHttpError(400,'LOCAL_AI_LEASE_REQUIRED');
 const failure=body.errorCode==='TRANSLATION_FAILED';
 const translations=failure?null:validateRemarkTranslations(body.translations);
 const model=String(body.model||'').slice(0,100);
 if(!failure&&!model)throw createHttpError(400,'LOCAL_AI_MODEL_REQUIRED');
 const count=await db.$executeRawUnsafe(`UPDATE "LocalAiRemark" SET status=$4,translations=$5::jsonb,model=$6,"errorCode"=$7,"completedAt"=CURRENT_TIMESTAMP,"leaseUntil"=NULL
 WHERE id=$1 AND "orgId"=$2 AND status='PROCESSING' AND "leaseToken"=$3 AND "leaseUntil">CURRENT_TIMESTAMP`,id,orgId,body.leaseToken,failure?'FAILED':'READY',translations?JSON.stringify(translations):null,model,failure?'TRANSLATION_FAILED':null);
 if(count!==1)throw createHttpError(409,'LOCAL_AI_LEASE_EXPIRED');
 return {ok:true};
}

// Register only these machine routes before the user JWT middleware. A company-specific
// random connector token authenticates them; it cannot be used on business APIs.
export function registerLocalAiWorkerRoutes(app:any,db:any,gates:any){
 app.get('/local-ai/worker.py',(_req:any,res:any)=>{
  res.setHeader('Cache-Control','no-store');res.type('text/plain').send(readFileSync(path.resolve(__dirname,'../../scripts/local-ai-worker.py'),'utf8'));
 });
 const worker=async(req:any)=>{
  const token=String(req.headers['x-local-ai-token']||'');
  if(!/^[a-f0-9]{64}$/.test(token))throw createHttpError(401,'LOCAL_AI_UNAUTHORIZED');
  const [connection]=await db.$queryRawUnsafe(`SELECT c.* FROM "LocalAiConnection" c JOIN "Employee" e ON e.id=c."actorId" AND e."orgId"=c."orgId" WHERE c."tokenHash"=$1 AND c.enabled AND e.status='ACTIVE' AND e."orgRole"='ADMIN'`,digest(token));
  if(!connection)throw createHttpError(401,'LOCAL_AI_UNAUTHORIZED');
  const features:string[]=[];
  for(const item of Object.values(remarkTargets) as any[])try{await remarkFeatureAccess(db,gates,connection.orgId,connection.actorId,item.feature);features.push(item.feature);}catch(error:any){if(error.status!==403)throw error;}
  if(!features.length)throw createHttpError(403,'LOCAL_AI_ACCESS_DENIED');
  await db.$executeRawUnsafe(`UPDATE "LocalAiConnection" SET "lastSeenAt"=CURRENT_TIMESTAMP WHERE "orgId"=$1`,connection.orgId);
  return {...connection,features};
 };
 app.post('/local-ai/worker/claim',async(req:any,res:any)=>{
  const c=await worker(req),job=await claimRemark(db,c.orgId,c.features);
  res.setHeader('Cache-Control','no-store');res.json({job:job?{id:job.id,sourceText:job.sourceText,leaseToken:job.leaseToken}:null});
 });
 app.post('/local-ai/worker/results/:id',async(req:any,res:any)=>{
  const c=await worker(req);
  const [row]=await db.$queryRawUnsafe(`SELECT * FROM "LocalAiRemark" WHERE id=$1 AND "orgId"=$2`,req.params.id,c.orgId);
  if(!row)throw createHttpError(404,'LOCAL_AI_JOB_NOT_FOUND');
  const kind=row.expenseRequestId!=null?'EXPENSE':row.invoiceId?'INVOICE':'BANK_LEDGER';
  if(!row.testKey&&!c.features.includes(remarkTargets[kind].feature))throw createHttpError(403,'LOCAL_AI_ACCESS_DENIED');
  res.setHeader('Cache-Control','no-store');res.json(await completeRemark(db,c.orgId,req.params.id,req.body));
 });
}
export function registerLocalAiRemarkRoutes(app:any,db:any,gates:any){
 const admin=async(req:any,res:any)=>{
  if(!await gates.requireSystemAdmin(req,res))return null;
  const orgId=Number(req.query.orgId);
  if(!Number.isSafeInteger(orgId)||orgId<1)throw createHttpError(400,'LOCAL_AI_TARGET_REQUIRED');
  const company=await db.organization.findFirst({where:{id:orgId,ownerOrgId:null,isActive:true,type:{in:['MANUFACTURER','BRAND','SERVICE']}}});
  if(!company)throw createHttpError(404,'LOCAL_AI_COMPANY_NOT_FOUND');
  let actorId:number|undefined;
  if(req.method==='POST'&&req.path==='/local-ai/connection'){
   actorId=Number(req.body?.actorId);
   if(!Number.isSafeInteger(actorId))throw createHttpError(400,'LOCAL_AI_ACTOR_REQUIRED');
   const employee=await db.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE',orgRole:'ADMIN'}});
   if(!employee)throw createHttpError(403,'LOCAL_AI_ACCESS_DENIED');
  }
  return {orgId,actorId};
 };
 app.get('/local-ai/companies',async(req:any,res:any)=>{
  if(!await gates.requireSystemAdmin(req,res))return;
  const rows=await db.organization.findMany({where:{ownerOrgId:null,isActive:true,type:{in:['MANUFACTURER','BRAND','SERVICE']}},select:{id:true,name:true},orderBy:{id:'asc'}});
  res.setHeader('Cache-Control','no-store');res.json({rows});
 });
 app.get('/local-ai/connection',async(req:any,res:any)=>{
  const c=await admin(req,res);if(!c)return;
  const [connection]=await db.$queryRawUnsafe(`SELECT enabled,"lastSeenAt" FROM "LocalAiConnection" WHERE "orgId"=$1`,c.orgId);
  const counts=await db.$queryRawUnsafe(`SELECT status,count(*)::int AS count FROM "LocalAiRemark" WHERE "orgId"=$1 GROUP BY status`,c.orgId);
  const [test]=await db.$queryRawUnsafe(`SELECT status,translations,"errorCode" FROM "LocalAiRemark" WHERE "orgId"=$1 AND "testKey" IS NOT NULL ORDER BY "createdAt" DESC,id DESC LIMIT 1`,c.orgId);
  const admins=await db.employee.findMany({where:{orgId:c.orgId,status:'ACTIVE',orgRole:'ADMIN'},select:{id:true,name:true},orderBy:{id:'asc'}});
  res.setHeader('Cache-Control','no-store');res.json({configured:Boolean(connection),...connection,counts,test:test||null,admins});
 });
 app.post('/local-ai/connection',async(req:any,res:any)=>{
  const c=await admin(req,res);if(!c)return;
  const token=randomBytes(32).toString('hex');
  await db.$executeRawUnsafe(`INSERT INTO "LocalAiConnection"("orgId","actorId","tokenHash") VALUES($1,$2,$3) ON CONFLICT ("orgId") DO UPDATE SET "actorId"=$2,"tokenHash"=$3,enabled=true,"lastSeenAt"=NULL`,c.orgId,c.actorId,digest(token));
  res.setHeader('Cache-Control','no-store');res.json({token});
 });
 app.delete('/local-ai/connection',async(req:any,res:any)=>{
  const c=await admin(req,res);if(!c)return;
  await db.$executeRawUnsafe(`UPDATE "LocalAiConnection" SET enabled=false WHERE "orgId"=$1`,c.orgId);res.json({ok:true});
 });
 app.post('/local-ai/retry',async(req:any,res:any)=>{
  const c=await admin(req,res);if(!c)return;
  await db.$executeRawUnsafe(`UPDATE "LocalAiRemark" SET status='PENDING',attempts=0,"leaseToken"=NULL,"leaseUntil"=NULL,"errorCode"=NULL WHERE "orgId"=$1 AND (status='FAILED' OR (status='PROCESSING' AND "leaseUntil"<CURRENT_TIMESTAMP))`,c.orgId);res.json({ok:true});
 });
 app.post('/local-ai/test',async(req:any,res:any)=>{
  const c=await admin(req,res);if(!c)return;
  const [connection]=await db.$queryRawUnsafe(`SELECT "orgId" FROM "LocalAiConnection" WHERE "orgId"=$1 AND enabled`,c.orgId);
  if(!connection)throw createHttpError(409,'LOCAL_AI_NOT_CONFIGURED');
  const [pending]=await db.$queryRawUnsafe(`SELECT id FROM "LocalAiRemark" WHERE "orgId"=$1 AND "testKey" IS NOT NULL AND status IN ('PENDING','PROCESSING') LIMIT 1`,c.orgId);
  if(!pending)await db.$executeRawUnsafe(`INSERT INTO "LocalAiRemark"("orgId","testKey","sourceText","sourceHash") VALUES($1,$2,$3,md5($3))`,c.orgId,randomUUID(),'운송비 USD 100');
  res.json({ok:true});
 });
 app.get('/local-ai/remarks/:kind/:id',async(req:any,res:any)=>{
  const target=remarkTargets[req.params.kind];if(!target)throw createHttpError(400,'LOCAL_AI_TARGET_REQUIRED');
  const ctx=await gates.requireOrgRole(req,res,{allowedRoles:['ADMIN','ACCOUNTANT','OPERATOR'],allowSystemAdmin:false});if(!ctx)return;
  const orgId=ctx.organization.id;await remarkFeatureAccess(db,gates,orgId,gates.actorId(),target.feature);
  const source=await currentRemark(db,orgId,req.params.kind,req.params.id);
  if(source===undefined)throw createHttpError(404,'LOCAL_AI_DOCUMENT_NOT_FOUND');
  const [row]=await db.$queryRawUnsafe(`SELECT status,"sourceText",translations,model,"errorCode" FROM "LocalAiRemark" WHERE "orgId"=$1 AND "${target.column}"=$2 AND "sourceHash"=md5($3) AND "sourceText"=$3`,orgId,req.params.kind==='EXPENSE'?Number(req.params.id):req.params.id,source||'');
  res.setHeader('Cache-Control','no-store');res.json(row||{status:'NOT_REQUESTED',sourceText:source,translations:null});
 });
}
