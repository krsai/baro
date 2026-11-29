import {createHash,randomUUID} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {normalizeDocumentEvidence} from './documentEvidence';
import {validateAttachmentEvidence} from './evidenceAttachments';
const fail=(code:string,status=400):never=>{throw createHttpError(status,code);};
export async function createEvidenceSource(db:any,orgId:number,actorId:number,input:any){
 const [file]=normalizeDocumentEvidence([{path:input?.path,reference:input?.reference||''}]);
 if(!['KRW','USD','VND'].includes(input.currency)||typeof input.total!=='string'||!/^\d{1,20}(\.\d{1,4})?$/.test(input.total)||!/[1-9]/.test(input.total))fail('EVIDENCE_SOURCE_INVALID');
 await validateAttachmentEvidence(db,orgId,[file],'EXPENSE');
 let identity=file.path;
 if(file.path.startsWith('/nas-evidence/')){
  const attachment=await db.evidenceAttachment.findFirst({where:{id:file.path.split('/')[2],orgId,status:'READY',purpose:'EXPENSE'}});
  if(!attachment||attachment.createdByEmployeeId!==actorId&&!await db.evidenceAttachmentLink.findFirst({where:{orgId,attachmentId:attachment.id}}))fail('EVIDENCE_FILE_NOT_FOUND',404);
  identity='sha256:'+attachment.sha256;
 }
 const identityKey=createHash('sha256').update(identity).digest('hex');
 const rows=await db.$queryRawUnsafe(`INSERT INTO "EvidenceSource"(id,"orgId","createdByEmployeeId",path,reference,"identityKey",currency,total) VALUES($1,$2,$3,$4,$5,$6,$7,$8::numeric) ON CONFLICT("orgId","identityKey") DO NOTHING RETURNING id`,randomUUID(),orgId,actorId,file.path,file.reference,identityKey,input.currency,input.total);
 const [source]=await db.$queryRawUnsafe(`SELECT s.id,s.path,s.reference,s.currency,s.total::text,s.used::text,(s.total-s.used)::text AS remaining FROM "EvidenceSource" s WHERE s."orgId"=$1 AND s."identityKey"=$2 AND (s."createdByEmployeeId"=$3 OR EXISTS(SELECT 1 FROM "ExpenseRequest" r WHERE r."orgId"=s."orgId" AND r."evidenceFiles" @> jsonb_build_array(jsonb_build_object('sourceId',s.id))))`,orgId,identityKey,actorId);
 if(!source)fail('EVIDENCE_SOURCE_CHANGED',409);
 const [same]=await db.$queryRawUnsafe(`SELECT 1 FROM "EvidenceSource" WHERE id=$1 AND currency=$2 AND total=$3::numeric`,source.id,input.currency,input.total);
 if(!same)fail('EVIDENCE_SOURCE_CHANGED',409);
 return {...source,created:rows.length>0};
}
export async function listEvidenceSources(db:any,orgId:number,actorId:number,query:any){
 const search=String(query.search||'').slice(0,200);
 return db.$queryRawUnsafe(`SELECT s.id,s.path,s.reference,s.currency,s.total::text,s.used::text,(s.total-s.used)::text AS remaining FROM "EvidenceSource" s WHERE s."orgId"=$1 AND (s."createdByEmployeeId"=$3 OR EXISTS(SELECT 1 FROM "ExpenseRequest" r WHERE r."orgId"=s."orgId" AND r."evidenceFiles" @> jsonb_build_array(jsonb_build_object('sourceId',s.id)))) AND ($2='' OR strpos(lower(s.path||' '||s.reference),lower($2))>0) ORDER BY s."createdAt" DESC,s.id LIMIT 100`,orgId,search,actorId);
}
export async function validateEvidenceSources(db:any,orgId:number,files:any[]|undefined){
 for(const file of files||[]){if(!file.sourceId)continue;
  const [source]=await db.$queryRawUnsafe(`SELECT id FROM "EvidenceSource" WHERE id=$1 AND "orgId"=$2 AND path=$3 AND $4::numeric>0 AND $4::numeric<=total`,file.sourceId,orgId,file.path,file.allocationAmount);
  if(!source)fail('EVIDENCE_SOURCE_SCOPE');
 }
}
