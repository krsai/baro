import {expenseEvidenceContext} from './expenseEvidenceNaming';
import {createHash} from 'node:crypto';
import {createEvidenceSource,listEvidenceSources,validateEvidenceSources} from './evidenceSources';
import {createHttpError} from '../utils/http';
import {companyIndustryMenuFeatures} from './industryMenuPolicy';
import {attachmentPath,companyEvidenceStorageConfig,evidenceStorageForRoot,EVIDENCE_MAX_BYTES,uploadEvidence,webdavEvidenceStore,readStoredEvidence} from './evidenceStorage';

export async function evidenceAttachmentActor(db:any,orgId:number,actorId:number,purpose:string,gates:any,orgType:string){
 const employee=await db.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE'}});
 const feature=purpose==='EXPENSE'?'OUTSOURCING_RECORD':purpose==='BANK_LEDGER'?'BANK_LEDGER':purpose==='WORK_REPORT'?'DASHBOARD':purpose==='SICK_LEAVE'?'WORK_TIME':'';
 if(!feature||!employee||!(['WORK_REPORT','SICK_LEAVE'].includes(purpose)?['ADMIN','ACCOUNTANT','OPERATOR','WORKER']:purpose==='BANK_LEDGER'?['ADMIN','ACCOUNTANT']:['ADMIN','ACCOUNTANT','OPERATOR']).includes(employee.orgRole))throw createHttpError(403,'EVIDENCE_ACCESS_DENIED');
 if(!await gates.canAccess({orgType,orgRole:employee.orgRole,feature})||!(await companyIndustryMenuFeatures(db,orgId,orgType)).includes(feature))throw createHttpError(403,'EVIDENCE_ACCESS_DENIED');
 return {orgId,actorId,purpose};
}
export function registerEvidenceAttachmentRoutes(app:any,db:any,gates:any){
 const access=async(req:any,res:any,purpose:string)=>{
  const ctx=await gates.requireOrgRole(req,res,{allowedRoles:['ADMIN','ACCOUNTANT','OPERATOR','WORKER'],allowSystemAdmin:false});if(!ctx)return null;
  return evidenceAttachmentActor(db,ctx.organization.id,gates.actorId(),purpose,gates,ctx.organization.type);
 };
 app.get('/evidence-sources',async(req:any,res:any)=>{
  const scope=await access(req,res,'EXPENSE');if(!scope)return;
  res.setHeader('Cache-Control','no-store');res.json(await listEvidenceSources(db,scope.orgId,scope.actorId,req.query));
 });
 app.post('/evidence-sources',async(req:any,res:any)=>{
  const scope=await access(req,res,'EXPENSE');if(!scope)return;
  res.setHeader('Cache-Control','no-store');res.json(await createEvidenceSource(db,scope.orgId,scope.actorId,req.body));
 });
 app.get('/evidence-sources/:id',async(req:any,res:any)=>{
  const scope=await access(req,res,'EXPENSE');if(!scope)return;
  const [source]=await db.$queryRawUnsafe(`SELECT s.id,s.path,s.reference,s.currency,s.total::text,s.used::text,(s.total-s.used)::text AS remaining FROM "EvidenceSource" s WHERE s.id=$1 AND s."orgId"=$2 AND (s."createdByEmployeeId"=$3 OR EXISTS(SELECT 1 FROM "ExpenseRequest" r WHERE r."orgId"=s."orgId" AND r."evidenceFiles" @> jsonb_build_array(jsonb_build_object('sourceId',s.id))))`,req.params.id,scope.orgId,scope.actorId);
  if(!source)throw createHttpError(404,'EVIDENCE_FILE_NOT_FOUND');
  res.setHeader('Cache-Control','no-store');res.json(source);
 });
 app.get('/evidence-attachments/status',async(req:any,res:any)=>{
  const scope=await access(req,res,String(req.query.purpose));if(!scope)return;
  res.setHeader('Cache-Control','no-store');res.json({configured:Boolean(await companyEvidenceStorageConfig(db,scope.orgId)),maxBytes:EVIDENCE_MAX_BYTES});
 });
 app.post('/evidence-attachments',async(req:any,res:any)=>{
  const scope=await access(req,res,String(req.query.purpose));if(!scope)return;
  let naming;
  if(scope.purpose==='EXPENSE'&&req.body.expenseDocument!==undefined){
   naming=expenseEvidenceContext(req.body.expenseDocument);
   if(naming.sourceKind){
    if(!gates.expenseEvidenceSource)throw createHttpError(503,'EVIDENCE_STORAGE_CONFIG');
    naming.managementNumber=await gates.expenseEvidenceSource(scope.orgId,naming,req.body.expenseDocument);
   }
  }
  res.setHeader('Cache-Control','no-store');res.json(await uploadEvidence(db,scope,req.body,webdavEvidenceStore,process.env,naming));
 });
 app.get('/evidence-attachments/:id/content',async(req:any,res:any)=>{
  // Resolve company membership before touching an attachment or its storage configuration.
  const ctx=await gates.requireOrgRole(req,res,{allowedRoles:['ADMIN','ACCOUNTANT','OPERATOR','WORKER'],allowSystemAdmin:false});if(!ctx)return;
  const orgId=ctx.organization.id,actorId=gates.actorId();
  const viewer=await db.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE'},select:{orgRole:true}});
  if(!viewer)throw createHttpError(404,'EVIDENCE_FILE_NOT_FOUND');
  const row=await db.evidenceAttachment.findFirst({where:{id:req.params.id,orgId,status:'READY',...(viewer?.orgRole==='WORKER'?{purpose:{in:['WORK_REPORT','SICK_LEAVE']}}:{})}});
  if(!row)throw createHttpError(404,'EVIDENCE_FILE_NOT_FOUND');
  await evidenceAttachmentActor(db,orgId,actorId,row.purpose,gates,ctx.organization.type);
  // Unsubmitted files are private to their uploader. Actual document FKs unlock company review.
  if(row.purpose==='SICK_LEAVE'){
   if(row.createdByEmployeeId!==actorId&&!(await db.$queryRawUnsafe(`SELECT 1 FROM "EvidenceAttachmentLink" l JOIN "WorkTimeRequest" r ON r.id=l."workTimeRequestId" AND r."orgId"=l."orgId" WHERE l."attachmentId"=$1 AND l."orgId"=$2 AND (r."employeeId"=$3 OR r."drafterId"=$3 OR EXISTS(SELECT 1 FROM "WorkTimeStep" s WHERE s."requestId"=r.id AND s."orgId"=r."orgId" AND s."employeeId"=$3) OR EXISTS(SELECT 1 FROM "Employee" e WHERE e.id=$3 AND e."orgId"=r."orgId" AND e.status='ACTIVE' AND e."orgRole"='ADMIN')) LIMIT 1`,row.id,orgId,actorId)).length)throw createHttpError(404,'EVIDENCE_FILE_NOT_FOUND');
  }else if(row.purpose==='WORK_REPORT'){
   if(row.createdByEmployeeId!==actorId&&!(await db.$queryRawUnsafe(`SELECT 1 FROM "EvidenceAttachmentLink" l JOIN "WorkTaskReport" r ON r.id=l."workReportId" AND r."orgId"=l."orgId" JOIN "DashboardWorkRequest" t ON t.id=r."requestId" AND t."orgId"=r."orgId" WHERE l."attachmentId"=$1 AND l."orgId"=$2 AND (t."senderId"=$3 OR t."recipientId"=$3) LIMIT 1`,row.id,orgId,actorId)).length)throw createHttpError(404,'EVIDENCE_FILE_NOT_FOUND');
  }else if(row.createdByEmployeeId!==actorId&&!await db.evidenceAttachmentLink.findFirst({where:{attachmentId:row.id,orgId}}))throw createHttpError(404,'EVIDENCE_FILE_NOT_FOUND');
  const config=await companyEvidenceStorageConfig(db,orgId);if(!config)throw createHttpError(503,'EVIDENCE_STORAGE_NOT_CONFIGURED');
  const storedConfig=evidenceStorageForRoot(config,row.storageRoot);
  const bytes=await readStoredEvidence(row,webdavEvidenceStore(storedConfig));
  if(bytes.length!==row.byteSize||createHash('sha256').update(bytes).digest('hex')!==row.sha256)throw createHttpError(409,'EVIDENCE_STORAGE_MISMATCH');
  const [named]=await db.$queryRawUnsafe('SELECT baro_evidence_name($1::integer,$2::text) AS name',orgId,row.id);
  res.setHeader('Cache-Control','no-store');res.json({originalFileName:row.originalFileName,fileName:named?.name||row.originalFileName,contentType:row.contentType,contentBase64:bytes.toString('base64')});
 });
}
// Called before approval preview/save. NAS paths cannot masquerade as legacy external paths.
export async function validateAttachmentEvidence(db:any,orgId:number,items:any[]|undefined,purpose:string){
 if(purpose==='EXPENSE')await validateEvidenceSources(db,orgId,items);
 else if((items||[]).some(item=>item.sourceId))throw createHttpError(400,'EVIDENCE_SOURCE_SCOPE');
 for(const item of items||[]){
  if(!/^\/nas-evidence(?:\/|$)/i.test(item.path||''))continue;
  const id=item.path.split('/')[2];
  const row=await db.evidenceAttachment.findFirst({where:{id,orgId,status:'READY',purpose}});
  if(!row||item.path!==attachmentPath(row.id,row.originalFileName))throw createHttpError(400,'EVIDENCE_FILE_NOT_FOUND');
 }
 return items;
}
