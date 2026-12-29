import {claimInstruction,finishInstruction} from './orderInstructions';
import {claimSr,finishSr,purgeSr} from './srAnalysis';
import {claimPurchase,finishPurchase} from './purchaseReview';
import {claimBillReview,completeBillReview} from './localAiBillReviews';
import {claimBillAnalysis,completeBillAnalysis} from './localAiBills';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {createHttpError} from '../utils/http';
import {companyIndustryMenuFeatures} from './industryMenuPolicy';
import {approvalReviewDetail} from './approvalReview';
import {approvalTranslationTargets,authorizeApprovalTranslation,readApprovalTranslations} from './approvalTranslations';
import {freightForwarder} from './freightOperations';
import {backfillRemarkTranslations} from './remarkTranslationBackfill';

export const remarkTargets:any={EXPENSE:{column:'expenseRequestId',feature:'OUTSOURCING_RECORD'},INVOICE:{column:'invoiceId',feature:'INVOICE'},BANK_LEDGER:{column:'ledgerDocumentId',feature:'BANK_LEDGER'},CHANGE_REQUEST:{column:'changeRequestId',feature:null}};
const financialTargets:any={INVOICE_DRAFT:{column:'invoiceDraftId',feature:'INVOICE'},SHIPPING_CHARGE:{column:'shippingChargeId',feature:'FREIGHT'},BANK_ENTRY:{column:'ledgerEntryId',feature:'BANK_LEDGER'}};
const financialTexts=(document:any)=>[...new Set([document?.remark,document?.fields?.notes,...(Array.isArray(document?.lines)?document.lines.map((line:any)=>line?.remark):[])].filter(text=>typeof text==='string'&&text.trim()))] as string[];
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
export function validateRemarkTranslations(value:any){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='en,ko,vi'||['ko','en','vi'].some(key=>typeof value[key]!=='string'||!value[key].trim()||value[key].length>12000))throw createHttpError(400,'LOCAL_AI_INVALID_TRANSLATIONS');
 return {ko:value.ko,en:value.en,vi:value.vi};
}
export async function remarkFeatureAccess(db:any,gates:any,orgId:number,actorId:number,feature:string){
 const employee=await db.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE'}});
 if(!employee||!(feature==='WORK_TIME'?['ADMIN','ACCOUNTANT','OPERATOR','WORKER']:['ADMIN','ACCOUNTANT','OPERATOR']).includes(employee.orgRole))throw createHttpError(403,'LOCAL_AI_ACCESS_DENIED');
 await remarkCompanyAccess(db,gates,orgId,feature,employee.orgRole);
 return employee;
}
async function remarkCompanyAccess(db:any,gates:any,orgId:number,feature:string,orgRole='ADMIN'){
 const org=await db.organization.findUnique({where:{id:orgId},include:{subscription:true}});
 const subscription=org?.subscription,now=Date.now();
 const date=(value:any)=>{const stamp=value?new Date(value).getTime():NaN;return stamp>=Date.UTC(1971,0,1)?stamp:null;};
 const trialEnd=date(subscription?.trialEndsAt),activeEnd=date(subscription?.activeEndsAt);
 const subscribed=['TRIAL','ACTIVE','GRACE'].includes(subscription?.status)&&!(subscription.status==='TRIAL'&&trialEnd!==null&&trialEnd<now)&&!(['ACTIVE','GRACE'].includes(subscription.status)&&activeEnd!==null&&activeEnd+30*86400000<now);
 if(!org||feature==='FREIGHT'&&org.type!=='SERVICE'||org.isActive===false||!subscribed||!await gates.canAccess({orgType:org.type,orgRole,feature})||!(await companyIndustryMenuFeatures(db,orgId,org.type)).includes(feature))throw createHttpError(403,'LOCAL_AI_ACCESS_DENIED');
}
export async function currentRemarkSources(db:any,orgId:number,kind:string,id:string){
 if(!id||id.length>128)throw createHttpError(400,'LOCAL_AI_TARGET_REQUIRED');
 if(kind==='INVOICE'||kind==='INVOICE_DRAFT'){
  const draft=kind==='INVOICE_DRAFT';
  const row=await (draft?db.invoiceDraft:db.invoice).findFirst({where:{id,sellerOrgId:orgId,...(!draft?{deletedAt:null}:{})},select:draft?{content:true}:{snapshot:true}});
  if(!row)return undefined;
  const document=draft?row.content:row.snapshot;
  return {header:document?.fields?.notes||'',texts:financialTexts(document)};
 }
 if(kind==='SHIPPING_CHARGE'){
  const [row]=await db.$queryRawUnsafe(`SELECT CASE WHEN i."chargeId" IS NULL THEN c.remark ELSE COALESCE(i.snapshot->>'remark','') END AS remark FROM "ShippingChargeDraft" c LEFT JOIN "ShippingSettlementIssue" i ON i."chargeId"=c.id AND i."orgId"=c."orgId" WHERE c.id=$1 AND c."orgId"=$2`,id,orgId);
  return row?{header:row.remark||'',texts:financialTexts(row)}:undefined;
 }
 if(kind==='BANK_ENTRY'){
  const [row]=await db.$queryRawUnsafe('SELECT purpose AS remark FROM "BankLedgerEntry" WHERE id=$1 AND "orgId"=$2 AND "documentId" IS NULL',id,orgId);
  return row?{header:row.remark||'',texts:financialTexts(row)}:undefined;
 }
 const header=await currentRemark(db,orgId,kind,id);
 return header===undefined?undefined:{header,texts:header?.trim()?[header]:[]};
}
export async function claimFinancialRemark(db:any,orgId:number,features:string[]){
 const lease=randomUUID();
 await db.$executeRawUnsafe(`UPDATE "LocalAiFinancialRemark" SET status='FAILED',"errorCode"='TRANSLATION_FAILED',"leaseToken"=NULL,"leaseUntil"=NULL WHERE "orgId"=$1 AND status='PROCESSING' AND "leaseUntil"<CURRENT_TIMESTAMP AND attempts>=5`,orgId);
 const rows=await db.$queryRawUnsafe(`WITH candidate AS (
  SELECT id FROM "LocalAiFinancialRemark" WHERE "orgId"=$1 AND attempts<5 AND (status='PENDING' OR (status='PROCESSING' AND "leaseUntil"<CURRENT_TIMESTAMP))
  AND (($3 AND "invoiceDraftId" IS NOT NULL) OR ($4 AND "shippingChargeId" IS NOT NULL) OR ($5 AND "ledgerEntryId" IS NOT NULL)) ORDER BY "createdAt",id FOR UPDATE SKIP LOCKED LIMIT 1)
  UPDATE "LocalAiFinancialRemark" r SET status='PROCESSING',attempts=attempts+1,"leaseToken"=$2,"leaseUntil"=CURRENT_TIMESTAMP+INTERVAL '15 minutes',"errorCode"=NULL FROM candidate c WHERE r.id=c.id RETURNING r.*`,orgId,lease,features.includes('INVOICE'),features.includes('FREIGHT'),features.includes('BANK_LEDGER'));
 return rows[0]?{...rows[0],id:'financial:'+rows[0].id}:null;
}
export async function completeFinancialRemark(db:any,orgId:number,id:string,body:any){
 if(typeof body?.leaseToken!=='string')throw createHttpError(400,'LOCAL_AI_LEASE_REQUIRED');
 const failure=body.errorCode==='TRANSLATION_FAILED',translations=failure?null:validateRemarkTranslations(body.translations),model=String(body.model||'').slice(0,100);
 if(!failure&&!model)throw createHttpError(400,'LOCAL_AI_MODEL_REQUIRED');
 const count=await db.$executeRawUnsafe(`UPDATE "LocalAiFinancialRemark" SET status=$4,translations=$5::jsonb,model=$6,"errorCode"=$7,"completedAt"=CURRENT_TIMESTAMP,"leaseUntil"=NULL WHERE id=$1 AND "orgId"=$2 AND status='PROCESSING' AND "leaseToken"=$3 AND "leaseUntil">CURRENT_TIMESTAMP`,id,orgId,body.leaseToken,failure?'FAILED':'READY',translations?JSON.stringify(translations):null,model,failure?'TRANSLATION_FAILED':null);
 if(count!==1)throw createHttpError(409,'LOCAL_AI_LEASE_EXPIRED');
 return {ok:true};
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
 if(kind==='CHANGE_REQUEST'){
  const row=await db.changeApprovalRequest.findFirst({where:{id,orgId},select:{reason:true}});return row?.reason;
 }
 throw createHttpError(400,'LOCAL_AI_TARGET_REQUIRED');
}
export async function claimRemark(db:any,orgId:number|null,features:string[]){
 await db.$executeRawUnsafe(`UPDATE "LocalAiRemark" SET status='FAILED',"errorCode"='TRANSLATION_FAILED',"leaseToken"=NULL,"leaseUntil"=NULL WHERE "orgId" IS NOT DISTINCT FROM $1::integer AND status='PROCESSING' AND "leaseUntil"<CURRENT_TIMESTAMP AND attempts>=5`,orgId);
 const lease=randomUUID();
 // A lease lasts longer than the worker timeout. Expired work is retryable after process/network loss.
 const rows=await db.$queryRawUnsafe(`WITH candidate AS (
 SELECT id FROM "LocalAiRemark" WHERE "orgId" IS NOT DISTINCT FROM $1::integer AND attempts<5
 AND (status='PENDING' OR (status='PROCESSING' AND "leaseUntil"<CURRENT_TIMESTAMP))
 AND ("testKey" IS NOT NULL OR ($3 AND ("expenseRequestId" IS NOT NULL OR "expenseDeletionRequestId" IS NOT NULL)) OR ($4 AND "invoiceId" IS NOT NULL) OR ($5 AND "ledgerDocumentId" IS NOT NULL) OR ($6 AND "workTimeRequestId" IS NOT NULL) OR ($7 AND "inventoryRequestId" IS NOT NULL) OR ($8 AND "materialRequestId" IS NOT NULL) OR EXISTS(SELECT 1 FROM "ChangeApprovalRequest" cr WHERE cr.id="LocalAiRemark"."changeRequestId" AND (($3 AND cr.menu='EXPENSE') OR ($4 AND cr.menu='INVOICE') OR ($5 AND cr.menu='BANK_LEDGER'))))
 ORDER BY "createdAt",id FOR UPDATE SKIP LOCKED LIMIT 1)
 UPDATE "LocalAiRemark" r SET status='PROCESSING',attempts=attempts+1,"leaseToken"=$2,"leaseUntil"=CURRENT_TIMESTAMP+INTERVAL '15 minutes',"errorCode"=NULL
 FROM candidate c WHERE r.id=c.id RETURNING r.*`,orgId,lease,features.includes('OUTSOURCING_RECORD'),features.includes('INVOICE'),features.includes('BANK_LEDGER'),features.includes('WORK_TIME'),features.includes('INVENTORY_MOVEMENTS'),features.includes('INVENTORY_MATERIALS'));
 return rows[0]||null;
}
export async function completeRemark(db:any,orgId:number|null,id:string,body:any){
 if(typeof body?.leaseToken!=='string')throw createHttpError(400,'LOCAL_AI_LEASE_REQUIRED');
 const failure=body.errorCode==='TRANSLATION_FAILED';
 const translations=failure?null:validateRemarkTranslations(body.translations);
 const model=String(body.model||'').slice(0,100);
 if(!failure&&!model)throw createHttpError(400,'LOCAL_AI_MODEL_REQUIRED');
 const count=await db.$executeRawUnsafe(`UPDATE "LocalAiRemark" SET status=$4,translations=$5::jsonb,model=$6,"errorCode"=$7,"completedAt"=CURRENT_TIMESTAMP,"leaseUntil"=NULL
 WHERE id=$1 AND "orgId" IS NOT DISTINCT FROM $2::integer AND status='PROCESSING' AND "leaseToken"=$3 AND "leaseUntil">CURRENT_TIMESTAMP`,id,orgId,body.leaseToken,failure?'FAILED':'READY',translations?JSON.stringify(translations):null,model,failure?'TRANSLATION_FAILED':null);
 if(count!==1)throw createHttpError(409,'LOCAL_AI_LEASE_EXPIRED');
 return {ok:true};
}

// The SYSTEM connector handles all tenants; it cannot authenticate business APIs.
async function changeFeature(db:any,orgId:number,id:string){
 const row=await db.changeApprovalRequest.findFirst({where:{id,orgId},select:{menu:true}});
 return row?.menu==='EXPENSE'?'OUTSOURCING_RECORD':row?.menu==='BANK_LEDGER'?'BANK_LEDGER':row?.menu==='INVOICE'?'INVOICE':null;
}
const workerTables=['PurchaseReview','LocalAiRemark','LocalAiFinancialRemark','LocalAiBillImport','LocalAiBillReview','OrderInstruction'];
const srQueueScope=`"createdAt">now()-interval '1 hour' AND result->>'kind' IS DISTINCT FROM 'DEFERRED'`;
const queueScope=(table:string)=> {
 if(table==='OrderInstruction')return '"workOrderId" IS NULL';
 if(table==='LocalAiBillImport')return `NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"="LocalAiBillImport"."orgId" AND r."sourceKind" IN ('IMPORT','DOCUMENT') AND r."sourceId"="LocalAiBillImport".id)`;
 if(table==='LocalAiBillReview')return `COALESCE("errorCode",'')<>'SUPERSEDED'`;
 return 'TRUE';
};
const workerTarget=(id:string)=>id.startsWith('purchase:')?{table:'PurchaseReview',id:id.slice(9)}:id.startsWith('instruction:')?{table:'OrderInstruction',id:id.slice(12)}:id.startsWith('sr:')?{table:'SrAnalysis',id:id.slice(3)}:id.startsWith('review:')?{table:'LocalAiBillReview',id:id.slice(7)}:id.startsWith('bill:')?{table:'LocalAiBillImport',id:id.slice(5)}:id.startsWith('financial:')?{table:'LocalAiFinancialRemark',id:id.slice(10)}:{table:'LocalAiRemark',id};
export function registerLocalAiWorkerRoutes(app:any,db:any,gates:any){
 app.get('/local-ai/worker.py',(_req:any,res:any)=>{
  res.setHeader('Cache-Control','no-store');res.type('text/plain').send(readFileSync(path.resolve(__dirname,'../../scripts/local-ai-worker.py'),'utf8'));
 });
 const worker=async(req:any)=>{
  const token=String(req.headers['x-local-ai-token']||'');
  if(!/^[a-f0-9]{64}$/.test(token))throw createHttpError(401,'LOCAL_AI_UNAUTHORIZED');
  const [connection]=await db.$queryRawUnsafe(`SELECT id FROM "SystemLocalAiConnection" WHERE id=1 AND "tokenHash"=$1 AND enabled`,digest(token));
  if(!connection)throw createHttpError(401,'LOCAL_AI_UNAUTHORIZED');
  await db.$executeRawUnsafe(`UPDATE "SystemLocalAiConnection" SET "lastSeenAt"=CURRENT_TIMESTAMP WHERE id=1`);
 };
 app.post('/local-ai/worker/heartbeat',async(req:any,res:any)=>{
  await worker(req);
  if(typeof req.body?.jobId==='string'&&typeof req.body?.leaseToken==='string'){
   const target=workerTarget(req.body.jobId);
   const count=await db.$executeRawUnsafe(`UPDATE "${target.table}" SET "leaseUntil"=CURRENT_TIMESTAMP+INTERVAL '15 minutes' WHERE id=$1 AND status='PROCESSING' AND "leaseToken"=$2 AND "leaseUntil">CURRENT_TIMESTAMP`,target.id,req.body.leaseToken);
   if(!count)throw createHttpError(409,'LOCAL_AI_LEASE_EXPIRED');
  }
  res.setHeader('Cache-Control','no-store');res.json({ok:true});
 });
 app.post('/local-ai/worker/backfill-remarks',async(req:any,res:any)=>{
  await worker(req);
  const companies=await db.organization.findMany({where:{isActive:true},select:{id:true}});
  let queued=0;
  for(const company of companies){
   const features:string[]=[];
   for(const feature of ['OUTSOURCING_RECORD','INVOICE','BANK_LEDGER','FREIGHT'])try{await remarkCompanyAccess(db,gates,company.id,feature);features.push(feature);}catch(error:any){if(error.status!==403)throw error;}
   if(features.length)queued+=await db.$transaction((tx:any)=>backfillRemarkTranslations(tx,company.id,features,req.body?.retryFailed===true),{timeout:60000});
  }
  const counts=await db.$queryRawUnsafe(`SELECT status,count(*)::int AS count FROM (SELECT status FROM "LocalAiRemark" UNION ALL SELECT status FROM "LocalAiFinancialRemark") q GROUP BY status`);
  res.setHeader('Cache-Control','no-store');res.json({queued,counts});
 });
 app.post('/local-ai/worker/claim',async(req:any,res:any)=>{
  await worker(req);
  const job=await db.$transaction(async(tx:any)=>{
   const [guard]=await tx.$queryRawUnsafe('SELECT pg_try_advisory_xact_lock(7140214) AS locked');
   if(!guard.locked)return null;
   await purgeSr(tx);
   await tx.$executeRawUnsafe(`DELETE FROM "OrderInstruction" WHERE "workOrderId" IS NULL AND "createdAt"<now()-interval '7 days' AND status<>'PROCESSING'`);
   await tx.$executeRawUnsafe(`UPDATE "SrAnalysis" SET status='PENDING',"leaseUntil"=NULL,"leaseToken"=NULL WHERE status='PROCESSING' AND "leaseUntil"<now()`);
   // Expired execution leases indicate interruption, not a model failure.
   // Reset them without consuming the finite model-error retry budget.
   for(const table of workerTables)await tx.$executeRawUnsafe(`UPDATE "${table}" SET status='PENDING',attempts=0,"leaseToken"=NULL,"leaseUntil"=NULL WHERE status='PROCESSING' AND "leaseUntil"<CURRENT_TIMESTAMP AND ${queueScope(table)}`);
   const [active]=await tx.$queryRawUnsafe(`SELECT EXISTS(SELECT 1 FROM (SELECT status,"leaseUntil" FROM "LocalAiRemark" UNION ALL SELECT status,"leaseUntil" FROM "LocalAiFinancialRemark" UNION ALL SELECT status,"leaseUntil" FROM "LocalAiBillImport" WHERE NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"="LocalAiBillImport"."orgId" AND r."sourceKind" IN ('IMPORT','DOCUMENT') AND r."sourceId"="LocalAiBillImport".id) UNION ALL SELECT status,"leaseUntil" FROM "LocalAiBillReview" UNION ALL SELECT status,"leaseUntil" FROM "PurchaseReview" UNION ALL SELECT status,"leaseUntil" FROM "SrAnalysis" UNION ALL SELECT status,"leaseUntil" FROM "OrderInstruction" WHERE "workOrderId" IS NULL) q WHERE status='PROCESSING' AND "leaseUntil">CURRENT_TIMESTAMP) AS busy`);
   if(active.busy)return null;
  let job=await claimRemark(tx,null,[]);
  if(!job){
   const companies=await tx.$queryRawUnsafe(`SELECT "orgId" FROM (SELECT "orgId",status,"leaseUntil","createdAt" FROM "LocalAiRemark" UNION ALL SELECT "orgId",status,"leaseUntil","createdAt" FROM "LocalAiFinancialRemark" UNION ALL SELECT "orgId",status,"leaseUntil","createdAt" FROM "LocalAiBillImport" WHERE NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"="LocalAiBillImport"."orgId" AND r."sourceKind" IN ('IMPORT','DOCUMENT') AND r."sourceId"="LocalAiBillImport".id) UNION ALL SELECT "orgId",status,"leaseUntil","createdAt" FROM "LocalAiBillReview" UNION ALL SELECT "orgId",status,"leaseUntil","createdAt" FROM "PurchaseReview" UNION ALL SELECT "orgId",status,"leaseUntil","createdAt" FROM "SrAnalysis" UNION ALL SELECT "orgId",status,"leaseUntil","createdAt" FROM "OrderInstruction" WHERE "workOrderId" IS NULL) q WHERE "orgId" IS NOT NULL AND (status='PENDING' OR (status='PROCESSING' AND "leaseUntil"<CURRENT_TIMESTAMP)) GROUP BY "orgId" ORDER BY min("createdAt")`);
   for(const company of companies){
    const features:string[]=[];
    for(const feature of ['OUTSOURCING_RECORD','INVOICE','BANK_LEDGER','WORK_TIME','INVENTORY_MOVEMENTS','INVENTORY_MATERIALS','FREIGHT'])try{await remarkCompanyAccess(tx,gates,company.orgId,feature);features.push(feature);}catch(error:any){if(error.status!==403)throw error;}
    if(Array.isArray(req.body?.capabilities)&&req.body.capabilities.includes('SR_ANALYSIS')){
     try{await remarkCompanyAccess(tx,gates,company.orgId,'SHIPPING_REQUEST');job=await claimSr(tx,company.orgId);}
     catch(error:any){if(error.status!==403)throw error;}
    }
    if(!job&&Array.isArray(req.body?.capabilities)&&req.body.capabilities.includes('ORDER_INSTRUCTION')){
     try{await remarkCompanyAccess(tx,gates,company.orgId,'ORDER');job=await claimInstruction(tx,company.orgId);}
     catch(error:any){if(error.status!==403)throw error;}
    }
    if(!job&&features.length)job=await claimFinancialRemark(tx,company.orgId,features)||await claimRemark(tx,company.orgId,features)||(features.includes('FREIGHT')&&Array.isArray(req.body?.capabilities)&&req.body.capabilities.includes('BILL_IMPORT')?await claimBillAnalysis(tx,company.orgId):null)||(features.includes('FREIGHT')&&Array.isArray(req.body?.capabilities)&&req.body.capabilities.includes('BILL_REVIEW')?await claimBillReview(tx,company.orgId):null)||(features.includes('FREIGHT')&&Array.isArray(req.body?.capabilities)&&req.body.capabilities.includes('PURCHASE_REVIEW')?await claimPurchase(tx,company.orgId):null);
    if(job)break;
   }
  }
   return job;
  },{timeout:30000});
  res.setHeader('Cache-Control','no-store');res.json({job:job?{id:job.id,type:job.type,sourceText:job.sourceText,leaseToken:job.leaseToken,...(job.type==='PURCHASE_REVIEW'?{mime:job.mime,base64:job.base64,context:job.context}:{}),...(['SR_ANALYSIS','BILL_IMPORT','ORDER_INSTRUCTION'].includes(job.type)?{mime:job.mime,base64:job.base64,...(job.kind==='REFERENCE'?{documentKind:job.documentKind}:{})}: {}),...(job.type==='BILL_REVIEW'?{checks:job.snapshot.checks,...(job.file?{file:job.file}:{})}: {})}:null});
 });
 app.post('/local-ai/worker/results/:id',async(req:any,res:any)=>{
  await worker(req);
  if(req.body?.errorCode==='LOCAL_AI_INTERRUPTED'){
   const target=workerTarget(req.params.id);
   const count=await db.$executeRawUnsafe(`UPDATE "${target.table}" SET status='PENDING',attempts=0,"leaseToken"=NULL,"leaseUntil"=NULL,"errorCode"=NULL WHERE id=$1 AND status='PROCESSING' AND "leaseToken"=$2 AND "leaseUntil">CURRENT_TIMESTAMP`,target.id,req.body.leaseToken);
   if(!count)throw createHttpError(409,'LOCAL_AI_LEASE_EXPIRED');
   return res.json({ok:true});
  }
  if(req.params.id.startsWith('instruction:'))return res.json(await finishInstruction(db,req.params.id.slice(12),req.body,(orgId:number)=>remarkCompanyAccess(db,gates,orgId,'ORDER')));
  if(req.params.id.startsWith('sr:'))return res.json(await finishSr(db,req.params.id.slice(3),req.body,orgId=>remarkCompanyAccess(db,gates,orgId,'SHIPPING_REQUEST')));
  if(req.params.id.startsWith('purchase:'))return res.json(await finishPurchase(db,req.params.id.slice(9),req.body,(orgId:number)=>remarkCompanyAccess(db,gates,orgId,'FREIGHT')));
  if(req.params.id.startsWith('review:')){
   const id=req.params.id.slice(7),[row]=await db.$queryRawUnsafe('SELECT "orgId" FROM "LocalAiBillReview" WHERE id=$1',id);
   if(!row)throw createHttpError(404,'LOCAL_AI_JOB_NOT_FOUND');
   await remarkCompanyAccess(db,gates,row.orgId,'FREIGHT');return res.json(await completeBillReview(db,id,req.body));
  }
  if(req.params.id.startsWith('bill:')){
   const id=req.params.id.slice(5);
   const [row]=await db.$queryRawUnsafe('SELECT "orgId" FROM "LocalAiBillImport" WHERE id=$1',id);
   if(!row)throw createHttpError(404,'LOCAL_AI_JOB_NOT_FOUND');
   await remarkCompanyAccess(db,gates,row.orgId,'FREIGHT');
   return res.json(await completeBillAnalysis(db,id,req.body));
  }
  if(req.params.id.startsWith('financial:')){
   const id=req.params.id.slice('financial:'.length);
   const [row]=await db.$queryRawUnsafe('SELECT "orgId","invoiceDraftId","shippingChargeId","ledgerEntryId" FROM "LocalAiFinancialRemark" WHERE id=$1',id);
   if(!row)throw createHttpError(404,'LOCAL_AI_JOB_NOT_FOUND');
   await remarkCompanyAccess(db,gates,row.orgId,row.invoiceDraftId?'INVOICE':row.shippingChargeId?'FREIGHT':'BANK_LEDGER');
   return res.json(await completeFinancialRemark(db,row.orgId,id,req.body));
  }
  const [row]=await db.$queryRawUnsafe(`SELECT * FROM "LocalAiRemark" WHERE id=$1`,req.params.id);
  if(!row)throw createHttpError(404,'LOCAL_AI_JOB_NOT_FOUND');
  if(!row.testKey){
   const feature=row.changeRequestId?await changeFeature(db,row.orgId,row.changeRequestId):row.workTimeRequestId?'WORK_TIME':row.inventoryRequestId?'INVENTORY_MOVEMENTS':row.materialRequestId?'INVENTORY_MATERIALS':row.expenseDeletionRequestId||row.expenseRequestId!=null?'OUTSOURCING_RECORD':row.invoiceId?'INVOICE':'BANK_LEDGER';
   if(!feature)throw createHttpError(403,'LOCAL_AI_ACCESS_DENIED');
   await remarkCompanyAccess(db,gates,row.orgId,feature);
  }
  res.setHeader('Cache-Control','no-store');res.json(await completeRemark(db,row.orgId,row.id,req.body));
 });
}
export function registerLocalAiRemarkRoutes(app:any,db:any,gates:any){
 const admin=(req:any,res:any)=>gates.requireSystemAdmin(req,res);
 app.get('/local-ai/approval-texts/:kind/:id',async(req:any,res:any)=>{
  const {kind,id}=req.params,target=approvalTranslationTargets[kind];
  if(!target||!id||id.length>128||kind==='EXPENSE_REQUEST'&&!/^[1-9]\d{0,8}$/.test(id))throw createHttpError(400,'LOCAL_AI_TARGET_REQUIRED');
  const ctx=await gates.requireOrgRole(req,res,{allowedRoles:kind==='WORK_TIME'?['ADMIN','ACCOUNTANT','OPERATOR','WORKER']:['ADMIN','ACCOUNTANT','OPERATOR'],allowSystemAdmin:false});if(!ctx)return;
  const orgId=ctx.organization.id,actorId=gates.actorId();
  const feature=kind==='CHANGE_APPROVAL'?await changeFeature(db,orgId,id):target.feature;
  if(!feature)throw createHttpError(404,'LOCAL_AI_DOCUMENT_NOT_FOUND');
  await remarkFeatureAccess(db,gates,orgId,actorId,feature);
  await authorizeApprovalTranslation(db,orgId,actorId,kind,id);
  res.setHeader('Cache-Control','no-store');res.json({rows:await readApprovalTranslations(db,orgId,kind,id)});
 });
 app.get('/local-ai/queue',async(req:any,res:any)=>{
  if(!await admin(req,res))return;
  res.setHeader('Cache-Control','no-store');
  const status=req.query.status??'ALL',page=Number(req.query.page??1),pageSize=25;
  if(!['ALL','PENDING','PROCESSING','FAILED'].includes(status)||!Number.isSafeInteger(page)||page<1||page>1000000)
   return res.status(400).json({error:'INVALID_QUEUE_FILTER'});
  // Use only worker-owned table names. Never fetch the payload, lease token or result.
  const sources=[...workerTables,'SrAnalysis'].map(table=>{
   const scope=table==='SrAnalysis'?srQueueScope:queueScope(table);
   return `SELECT '${table}' AS kind,id::text,"orgId",status,"createdAt",attempts,
     CASE WHEN status='FAILED' THEN "errorCode" END AS "errorCode",
     (status='PROCESSING' AND "leaseUntil"<CURRENT_TIMESTAMP) AS expired
     FROM "${table}" WHERE status IN ('PENDING','PROCESSING','FAILED') AND ${scope}`;
  });
  const [result]=await db.$queryRawUnsafe(`
   WITH jobs AS (${sources.join(' UNION ALL ')}),
   visible AS (
    SELECT *,row_number() OVER (ORDER BY CASE status WHEN 'PROCESSING' THEN 0 WHEN 'PENDING' THEN 1 ELSE 2 END,
      CASE WHEN status='FAILED' THEN "createdAt" END DESC,"createdAt",kind,id) AS position
    FROM jobs WHERE $1::text='ALL' OR status=$1
    ORDER BY position LIMIT $3::int OFFSET $2::int
   )
   SELECT (SELECT count(*)::int FROM jobs WHERE status='PROCESSING') AS "PROCESSING",
    (SELECT count(*)::int FROM jobs WHERE status='PENDING') AS "PENDING",
    (SELECT count(*)::int FROM jobs WHERE status='FAILED') AS "FAILED",
    (SELECT "lastSeenAt" FROM "SystemLocalAiConnection" WHERE id=1 AND enabled) AS "lastSeenAt",
    (SELECT COALESCE(jsonb_agg(jsonb_build_object('id',v.id,'kind',v.kind,'orgId',v."orgId",'company',o.name,
      'status',v.status,'createdAt',v."createdAt",'attempts',v.attempts,'expired',v.expired,'errorCode',v."errorCode")
      ORDER BY v.position),'[]'::jsonb) FROM visible v LEFT JOIN "Organization" o ON o.id=v."orgId") AS rows`,status,(page-1)*pageSize,pageSize);
  res.json({...result,page,pageSize});
 });
 app.get('/local-ai/connection',async(req:any,res:any)=>{
  if(!await admin(req,res))return;
  const [connection]=await db.$queryRawUnsafe(`SELECT enabled,"lastSeenAt" FROM "SystemLocalAiConnection" WHERE id=1`);
  const sources=workerTables.map(table=>`SELECT status FROM "${table}" WHERE ${queueScope(table)}`);
  sources.push(`SELECT status FROM "SrAnalysis" WHERE ${srQueueScope}`);
  const counts=await db.$queryRawUnsafe(`SELECT status,count(*)::int AS count FROM (${sources.join(' UNION ALL ')}) q GROUP BY status`);
  const [test]=await db.$queryRawUnsafe(`SELECT status,translations,model,"errorCode",CASE WHEN "completedAt" IS NOT NULL THEN EXTRACT(EPOCH FROM ("completedAt"-"createdAt"))::float END AS "elapsedSeconds" FROM "LocalAiRemark" WHERE "orgId" IS NULL AND "testKey" IS NOT NULL ORDER BY "createdAt" DESC,id DESC LIMIT 1`);
  res.setHeader('Cache-Control','no-store');res.json({configured:Boolean(connection),...connection,counts,test:test||null});
 });
 app.post('/local-ai/connection',async(req:any,res:any)=>{
  if(!await admin(req,res))return;
  const token=randomBytes(32).toString('hex');
  await db.$executeRawUnsafe(`INSERT INTO "SystemLocalAiConnection"(id,"tokenHash") VALUES(1,$1) ON CONFLICT(id) DO UPDATE SET "tokenHash"=$1,enabled=true,"lastSeenAt"=NULL`,digest(token));
  res.setHeader('Cache-Control','no-store');res.json({token});
 });
 app.delete('/local-ai/connection',async(req:any,res:any)=>{
  if(!await admin(req,res))return;
  await db.$executeRawUnsafe(`UPDATE "SystemLocalAiConnection" SET enabled=false WHERE id=1`);res.json({ok:true});
 });
 app.post('/local-ai/retry',async(req:any,res:any)=>{
  if(!await admin(req,res))return;
  await db.$transaction(async(tx:any)=>{
   for(const table of workerTables)await tx.$executeRawUnsafe(`UPDATE "${table}" SET status='PENDING',attempts=0,"leaseToken"=NULL,"leaseUntil"=NULL,"errorCode"=NULL
    WHERE ${queueScope(table)} AND ((status='FAILED' AND COALESCE("errorCode",'')<>'SUPERSEDED') OR (status='PROCESSING' AND "leaseUntil"<CURRENT_TIMESTAMP))`);
   // finishSr clears the worker copy even on failure. Only retry a live, unlinked upload.
   await tx.$executeRawUnsafe(`UPDATE "SrAnalysis" SET status='PENDING',base64=COALESCE(base64,"sourceFile"),attempts=0,"leaseToken"=NULL,"leaseUntil"=NULL,"errorCode"=NULL
    WHERE "sourceJobId" IS NULL AND "createdAt">now()-interval '1 hour' AND COALESCE(base64,"sourceFile") IS NOT NULL
    AND (status='FAILED' OR (status='PROCESSING' AND "leaseUntil"<CURRENT_TIMESTAMP))`);
  });
  res.json({ok:true});
 });
 app.post('/local-ai/test',async(req:any,res:any)=>{
  if(!await admin(req,res))return;
  const [connection]=await db.$queryRawUnsafe(`SELECT id FROM "SystemLocalAiConnection" WHERE id=1 AND enabled`);
  if(!connection)throw createHttpError(409,'LOCAL_AI_NOT_CONFIGURED');
  const [pending]=await db.$queryRawUnsafe(`SELECT id FROM "LocalAiRemark" WHERE "orgId" IS NULL AND "testKey" IS NOT NULL AND status IN ('PENDING','PROCESSING') LIMIT 1`);
  if(!pending)await db.$executeRawUnsafe(`INSERT INTO "LocalAiRemark"("testKey","sourceText","sourceHash") VALUES($1,$2,md5($2))`,randomUUID(),'Freight USD 100');
  res.json({ok:true});
 });
 app.get('/local-ai/remarks/:kind/:id',async(req:any,res:any)=>{
  const target=remarkTargets[req.params.kind]||financialTargets[req.params.kind];if(!target)throw createHttpError(400,'LOCAL_AI_TARGET_REQUIRED');
  const ctx=await gates.requireOrgRole(req,res,{allowedRoles:['ADMIN','ACCOUNTANT','OPERATOR'],allowSystemAdmin:false});if(!ctx)return;
  const orgId=ctx.organization.id;
  const feature=req.params.kind==='CHANGE_REQUEST'?await changeFeature(db,orgId,req.params.id):target.feature;
  if(!feature)throw createHttpError(404,'LOCAL_AI_DOCUMENT_NOT_FOUND');
  await remarkFeatureAccess(db,gates,orgId,gates.actorId(),feature);
  if(req.params.kind==='SHIPPING_CHARGE')await freightForwarder(db,orgId,gates.actorId());
  if(req.params.kind==='CHANGE_REQUEST')await approvalReviewDetail(db,orgId,gates.actorId(),'CHANGE_APPROVAL',req.params.id);
  const sources=await currentRemarkSources(db,orgId,req.params.kind,req.params.id);
  if(!sources)throw createHttpError(404,'LOCAL_AI_DOCUMENT_NOT_FOUND');
  const table=financialTargets[req.params.kind]?'LocalAiFinancialRemark':'LocalAiRemark';
  const stored=await db.$queryRawUnsafe(`SELECT status,"sourceText",translations,model,"errorCode" FROM "${table}" WHERE "orgId"=$1 AND "${target.column}"=$2`,orgId,req.params.kind==='EXPENSE'?Number(req.params.id):req.params.id);
  const rows=sources.texts.map(source=>stored.find((row:any)=>row.sourceText===source)||{status:'NOT_REQUESTED',sourceText:source,translations:null});
  const row=rows.find((item:any)=>item.sourceText===sources.header)||{status:'NOT_REQUESTED',sourceText:sources.header,translations:null};
  res.setHeader('Cache-Control','no-store');res.json({...row,rows});
 });
}
