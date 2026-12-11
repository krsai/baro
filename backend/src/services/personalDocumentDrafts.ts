import {createHttpError} from '../utils/http';
import {remarkFeatureAccess} from './localAiRemarks';

const features:any={EXPENSE:'OUTSOURCING_RECORD',BANK_LEDGER:'BANK_LEDGER',GENERAL_INVOICE:'INVOICE',ORDER_INVOICE:'INVOICE'};
// These rows are private editor state. They never enter business document queries.
export function registerPersonalDocumentDraftRoutes(app:any,db:any,gates:any){
 const access=async(req:any,res:any)=>{
  const ctx=await gates.requireOrgRole(req,res,{allowedRoles:['ADMIN','ACCOUNTANT','OPERATOR'],allowSystemAdmin:false});if(!ctx)return;
  const kind=req.params.kind,orgId=ctx.organization.id,employeeId=gates.actorId();
  if(!features[kind])throw createHttpError(400,'DRAFT_KIND_INVALID');
  await remarkFeatureAccess(db,gates,orgId,employeeId,features[kind]);
  res.setHeader('Cache-Control','no-store');return {kind,orgId,employeeId};
 };
 app.get('/personal-document-drafts/:kind',async(req:any,res:any)=>{
  const a=await access(req,res);if(!a)return;
  const scope=String(req.query.scope||'');if(scope.length>300)throw createHttpError(400,'DRAFT_SCOPE_INVALID');
  // Bounded display fields only: list responses never carry saved file bytes.
  const rows=await db.$queryRawUnsafe(`SELECT id,revision,"updatedAt",jsonb_build_object(
   'party',left(coalesce(content->'__personalDraftSummary'->>'party',content->'fields'->'buyer'->>'name',content->'fields'->>'buyerName',content->'fields'->>'customerName',content->'rows'->0->'counterparty'->>'name',''),200),
   'date',left(coalesce(content->>'requestDate',content->>'entryDate',content->'fields'->>'date',content->'rows'->0->>'transactionDate',''),30),
   'remark',left(coalesce(content->>'remark',content->'fields'->>'notes',content->'fields'->>'remark',''),240),
   'lineCount',CASE WHEN jsonb_typeof(content->'items')='array' THEN jsonb_array_length(content->'items') WHEN jsonb_typeof(content->'rows')='array' THEN jsonb_array_length(content->'rows') WHEN jsonb_typeof(content->'lines')='array' THEN jsonb_array_length(content->'lines') ELSE 0 END
  ) AS summary FROM "PersonalDocumentDraft" WHERE "orgId"=$1 AND "employeeId"=$2 AND kind=$3 AND scope=$4 AND "deletedAt" IS NULL ORDER BY "updatedAt" DESC LIMIT 100`,a.orgId,a.employeeId,a.kind,scope);
  res.json({rows});
 });
 app.get('/personal-document-drafts/:kind/:id',async(req:any,res:any)=>{
  const a=await access(req,res);if(!a)return;
  const [row]=await db.$queryRawUnsafe('SELECT id,scope,content,revision FROM "PersonalDocumentDraft" WHERE id=$1 AND "orgId"=$2 AND "employeeId"=$3 AND kind=$4 AND "deletedAt" IS NULL',req.params.id,a.orgId,a.employeeId,a.kind);
  if(!row)throw createHttpError(404,'DRAFT_NOT_FOUND');res.json(row);
 });
 for(const method of ['put','delete'])app[method]('/personal-document-drafts/:kind/:id',async(req:any,res:any)=>{
  const a=await access(req,res);if(!a)return;
  const {revision,mutationId,scope,content}=req.body||{},id=req.params.id;
  if(!/^[a-f0-9-]{36}$/i.test(id)||!/^[a-f0-9-]{36}$/i.test(mutationId)||!Number.isSafeInteger(revision)||revision<0||typeof scope!=='string'||scope.length>300)throw createHttpError(400,'DRAFT_INPUT_INVALID');
  const json=JSON.stringify(content??null);
  if(method==='put'&&(!content||typeof content!=='object'||Buffer.byteLength(json)>8*1024*1024))throw createHttpError(400,'DRAFT_CONTENT_INVALID');
  const result=await db.$transaction(async(tx:any)=>{
   // Serialize creation, deletion and uncertain retries for this immutable ID.
   // Prisma cannot deserialize PostgreSQL void; retain the lock with a supported result type.
   await tx.$queryRawUnsafe('SELECT pg_advisory_xact_lock(hashtextextended($1,0))::text AS locked',id);
   const [old]=await tx.$queryRawUnsafe('SELECT * FROM "PersonalDocumentDraft" WHERE id=$1 FOR UPDATE',id);
   if(old&&(old.orgId!==a.orgId||old.employeeId!==a.employeeId||old.kind!==a.kind||old.scope!==scope))throw createHttpError(404,'DRAFT_NOT_FOUND');
   if(old?.mutationId===mutationId)return {id,revision:old.revision};
   if(old?.deletedAt||old&&old.revision!==revision||!old&&revision!==0)throw createHttpError(409,'DRAFT_REVISION_CONFLICT');
   if(!old){
    if(method==='delete')throw createHttpError(404,'DRAFT_NOT_FOUND');
    await tx.$executeRawUnsafe('INSERT INTO "PersonalDocumentDraft"(id,"orgId","employeeId",kind,scope,content,"mutationId") VALUES($1,$2,$3,$4,$5,$6::jsonb,$7)',id,a.orgId,a.employeeId,a.kind,scope,json,mutationId);
    return {id,revision:1};
   }
   await tx.$executeRawUnsafe('UPDATE "PersonalDocumentDraft" SET content=$2::jsonb,revision=revision+1,"mutationId"=$3,"updatedAt"=CURRENT_TIMESTAMP,"deletedAt"=$4 WHERE id=$1',id,method==='delete'?'null':json,mutationId,method==='delete'?new Date():null);
   return {id,revision:old.revision+1};
  });res.json(result);
 });
}
