import {nextExpenseEvidenceName,ExpenseEvidenceContext} from './expenseEvidenceNaming';
import {expenseApplicationDate} from './expensePayee';
import {createHash} from 'node:crypto';
import {createHttpError} from '../utils/http';

export const EVIDENCE_MAX_BYTES=5*1024*1024;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const fail=(code:string,status=400):never=>{throw createHttpError(status,code);};
export const attachmentPath=(id:string,fileName:string)=>`/nas-evidence/${id}/${encodeURIComponent(fileName)}`;
export function evidenceStorageConfig(orgId:number,env:NodeJS.ProcessEnv=process.env,companyCode?:string|null){
 if(!Number.isSafeInteger(orgId)||orgId<1)return fail('EVIDENCE_STORAGE_CONFIG',503);
 let all:any;try{all=JSON.parse(env.EVIDENCE_NAS_COMPANIES_JSON||'{}');}catch{return fail('EVIDENCE_STORAGE_CONFIG',503);}
 if(!all||typeof all!=='object'||Array.isArray(all))return fail('EVIDENCE_STORAGE_CONFIG',503);
 const validate=(key:string,value:any)=>{
  let url:URL;try{url=new URL(value.baseUrl);}catch{return fail('EVIDENCE_STORAGE_CONFIG',503);}
  if(!/^[1-9]\d*$/.test(key)||url.protocol!=='https:'||url.username||url.password||url.search||url.hash||!url.pathname.endsWith('/')||url.pathname==='/'||!value.username||!value.password)return fail('EVIDENCE_STORAGE_CONFIG',503);
  const access=value.cloudflareAccess;
  if(access!==undefined&&(!access||typeof access!=='object'||Array.isArray(access)||
   typeof access.clientId!=='string'||typeof access.clientSecret!=='string'||
   !/^[\x21-\x7e]{1,512}$/.test(access.clientId)||!/^[\x21-\x7e]{1,512}$/.test(access.clientSecret)))return fail('EVIDENCE_STORAGE_CONFIG',503);
  return {orgId:Number(key),baseUrl:url.href,username:String(value.username),password:String(value.password),
   sharedBaseUrl:undefined as string|undefined,legacyBaseUrl:undefined as string|undefined,
   ...(access===undefined?{}:{cloudflareAccess:{clientId:access.clientId as string,clientSecret:access.clientSecret as string}})};
 };
 const validated=Object.entries(all).map(([key,value])=>validate(key,value));
 for(const a of validated)for(const b of validated)if(a.orgId!==b.orgId&&(a.baseUrl.startsWith(b.baseUrl)||b.baseUrl.startsWith(a.baseUrl)||a.username===b.username))fail('EVIDENCE_STORAGE_CONFIG',503);
 const selected=validated.find(row=>row.orgId===orgId);if(selected)return selected;
 if(!env.EVIDENCE_NAS_SHARED_JSON)return null;
 let shared:any;try{shared=JSON.parse(env.EVIDENCE_NAS_SHARED_JSON);}catch{return fail('EVIDENCE_STORAGE_CONFIG',503);}
 const config=validate(String(orgId),shared);
 const folder=companyCode?.trim();
 if(folder&&!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(folder))return fail('EVIDENCE_STORAGE_CONFIG',503);
 const legacyBaseUrl=new URL(`${orgId}/`,config.baseUrl).href;
 const baseUrl=new URL(`${folder||orgId}/`,config.baseUrl).href;
 // Never mix a legacy company's root with another tenant's generated namespace.
 if(validated.some(row=>[baseUrl,legacyBaseUrl].some(root=>row.baseUrl.startsWith(root)||root.startsWith(row.baseUrl))))return fail('EVIDENCE_STORAGE_CONFIG',503);
 return {...config,sharedBaseUrl:config.baseUrl,baseUrl,legacyBaseUrl};
}
// Resolve the actual company code on the server; request input never controls folders.
export async function companyEvidenceStorageConfig(db:any,orgId:number,env:NodeJS.ProcessEnv=process.env){
 const company=await db.organization.findUnique({where:{id:orgId},select:{code:true}});
 const code=company?.code?.trim();
 const config=evidenceStorageConfig(orgId,env,code);
 if(config?.sharedBaseUrl&&code&&await db.organization.findFirst({where:{id:{not:orgId},code:{equals:code,mode:'insensitive'}},select:{id:true}}))fail('EVIDENCE_STORAGE_CONFIG',503);
 return config;
}
export function evidenceStorageForRoot(config:NonNullable<ReturnType<typeof evidenceStorageConfig>>,storageRoot:string){
 if(storageRoot===config.baseUrl)return config;
 if(config.sharedBaseUrl&&storageRoot===config.legacyBaseUrl)return {...config,baseUrl:storageRoot};
 return fail('EVIDENCE_STORAGE_CONFIG',503);
}
export function evidenceUploadInput(input:any){
 if(!uuid.test(input?.clientKey||'')||typeof input.fileName!=='string'||!input.fileName.trim()||input.fileName.length>180||/[\\/\u0000-\u001f\u007f]/.test(input.fileName)||['.','..'].includes(input.fileName)||attachmentPath(input.clientKey,input.fileName).length>500)fail('EVIDENCE_FILE_INVALID');
 const name=input.fileName,extension=name.split('.').pop()?.toLowerCase();
 const types:Record<string,string>={pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
 if(!extension||!types[extension])fail('EVIDENCE_FILE_TYPE');
 const raw=input.contentBase64;
 if(typeof raw!=='string'||!raw.length||raw.length>Math.ceil(EVIDENCE_MAX_BYTES/3)*4||raw.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(raw))fail('EVIDENCE_FILE_SIZE');
 const bytes=Buffer.from(raw,'base64');if(!bytes.length||bytes.length>EVIDENCE_MAX_BYTES||bytes.toString('base64')!==raw)fail('EVIDENCE_FILE_SIZE');
 const matches=extension==='xls'?bytes.subarray(0,8).equals(Buffer.from([208,207,17,224,161,177,26,225])):extension==='xlsx'?bytes.subarray(0,4).equals(Buffer.from([80,75,3,4]))&&bytes.includes(Buffer.from('[Content_Types].xml'))&&bytes.includes(Buffer.from('xl/workbook.xml')):extension==='pdf'?bytes.subarray(0,5).toString()==='%PDF-':extension==='png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):extension==='webp'?bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP':bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 if(!matches)fail('EVIDENCE_FILE_TYPE');
 return {id:input.clientKey.toLowerCase(),fileName:name,extension,contentType:types[extension],byteSize:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),bytes};
}
export function attachmentEvidence(row:any){return {path:attachmentPath(row.id,row.originalFileName),reference:''};}
export function evidenceHistoryKey(row:any){
 const match=/^(\d{4}\/\d{2})\/(?:\.history\/)?[A-Za-z0-9_-]+\.(pdf|png|jpe?g|webp|xlsx|xls)$/.exec(row.storageKey);
 if(!match||!uuid.test(row.id))return fail('EVIDENCE_FILE_INVALID');
 return `${match[1]}/.history/${row.id}.${match[2]}`;
}
export async function readOptionalStoredEvidence(row:any,store:any):Promise<Buffer|null>{
 // Named legacy files may have moved out of the active folder. Never return
 // the replacement bytes now occupying the same human-readable filename.
 const named=/^\d{4}\/\d{2}\/[A-Za-z0-9_-]+\.(pdf|png|jpe?g|webp|xlsx|xls)$/.test(row.storageKey);
 const archived=named&&store.readOptional?await store.readOptional(evidenceHistoryKey(row)):null;
 const bytes=archived??(store.readOptional?await store.readOptional(row.storageKey):await store.read(row.storageKey));
 if(bytes===null)return null;
 if(bytes.length!==row.byteSize||createHash('sha256').update(bytes).digest('hex')!==row.sha256)fail('EVIDENCE_STORAGE_MISMATCH',409);
 return bytes;
}
export async function readStoredEvidence(row:any,store:any):Promise<Buffer>{
 const bytes=await readOptionalStoredEvidence(row,store);
 if(bytes===null)return fail('EVIDENCE_FILE_NOT_FOUND',404);
 return bytes;
}
// The endpoint and credentials are server configuration; no request may supply a NAS URL.
export function webdavEvidenceStore(config:NonNullable<ReturnType<typeof evidenceStorageConfig>>,fetcher:typeof fetch=fetch){
 const headers:Record<string,string>={Authorization:'Basic '+Buffer.from(config.username+':'+config.password).toString('base64')};
 if(config.cloudflareAccess){
  headers['CF-Access-Client-Id']=config.cloudflareAccess.clientId;
  headers['CF-Access-Client-Secret']=config.cloudflareAccess.clientSecret;
 }
 const request=async(key:string,method:string,bytes?:Buffer)=>{
  if(!/^\d{4}\/\d{2}\/(?:\.history\/)?[A-Za-z0-9_-]{1,220}\.(pdf|png|jpe?g|webp|xlsx|xls)$/.test(key))fail('EVIDENCE_FILE_INVALID');
  try{return await fetcher(new URL(key,config.baseUrl),{method,headers:{...headers,...(method==='PUT'?{'If-None-Match':'*','Content-Type':'application/octet-stream'}:{})},body:bytes as any,redirect:'error',signal:AbortSignal.timeout(25000)});}catch{return fail('EVIDENCE_STORAGE_UNAVAILABLE',503);}
 };
 const readOptional=async(key:string)=>{
  const response=await request(key,'GET');if(response.status===404)return null;if(!response.ok)fail('EVIDENCE_STORAGE_UNAVAILABLE',503);
  if(Number(response.headers.get('content-length'))>EVIDENCE_MAX_BYTES)fail('EVIDENCE_STORAGE_UNAVAILABLE',503);
  const reader=response.body?.getReader();if(!reader)fail('EVIDENCE_STORAGE_UNAVAILABLE',503);
  const chunks:Buffer[]=[];let size=0;
  try{while(true){const item=await reader!.read();if(item.done)break;size+=item.value.length;if(size>EVIDENCE_MAX_BYTES){await reader!.cancel();fail('EVIDENCE_STORAGE_UNAVAILABLE',503);}chunks.push(Buffer.from(item.value));}}catch{return fail('EVIDENCE_STORAGE_UNAVAILABLE',503);}
  return Buffer.concat(chunks);
 };
 const read=async(key:string)=>{const bytes=await readOptional(key);if(bytes===null)return fail('EVIDENCE_STORAGE_UNAVAILABLE',503);return bytes;};
 return {read,readOptional,async remove(key:string,hashes:string[]){
  const bytes=await readOptional(key);if(bytes===null)return;
  if(!hashes.includes(createHash('sha256').update(bytes).digest('hex')))fail('EVIDENCE_STORAGE_MISMATCH',409);
  const response=await request(key,'DELETE');if(!response.ok&&response.status!==404)fail('EVIDENCE_STORAGE_UNAVAILABLE',503);
  if(await readOptional(key)!==null)fail('EVIDENCE_STORAGE_MISMATCH',409);
 },async write(key:string,bytes:Buffer){
  if(!/^\d{4}\/\d{2}\/(?:\.history\/)?[A-Za-z0-9_-]{1,220}\.(pdf|png|jpe?g|webp|xlsx|xls)$/.test(key))fail('EVIDENCE_FILE_INVALID');
  if(config.sharedBaseUrl){
   let r:Response;try{r=await fetcher(config.baseUrl,{method:'MKCOL',headers:{...headers},redirect:'error',signal:AbortSignal.timeout(10000)});}catch{return fail('EVIDENCE_STORAGE_UNAVAILABLE',503);}
   if(!r.ok&&r.status!==405)fail('EVIDENCE_STORAGE_UNAVAILABLE',503);
  }
  // Create only the server-generated year/month folders. Existing collections return 405.
  const parts=key.split('/');for(let i=1;i<parts.length;i++){
   let r:Response;try{r=await fetcher(new URL(parts.slice(0,i).join('/')+'/',config.baseUrl),{method:'MKCOL',headers:{...headers},redirect:'error',signal:AbortSignal.timeout(10000)});}catch{return fail('EVIDENCE_STORAGE_UNAVAILABLE',503);}
   if(!r.ok&&r.status!==405)fail('EVIDENCE_STORAGE_UNAVAILABLE',503);
  }
  const response=await request(key,'PUT',bytes);if(!response.ok&&response.status!==412)fail('EVIDENCE_STORAGE_UNAVAILABLE',503);
  // Verify actual bytes, including after an uncertain or concurrent PUT retry.
  const saved=await read(key);if(!saved.equals(bytes))fail('EVIDENCE_STORAGE_MISMATCH',409);
 }};
}
export async function uploadEvidence(db:any,scope:{orgId:number,actorId:number,purpose:string},input:any,storeFactory=webdavEvidenceStore,env:NodeJS.ProcessEnv=process.env,naming?:ExpenseEvidenceContext){
 const config=await companyEvidenceStorageConfig(db,scope.orgId,env);if(!config)fail('EVIDENCE_STORAGE_NOT_CONFIGURED',503);
 const file=evidenceUploadInput(input);
 const {orgId,actorId,purpose}=scope;
 if(!['EXPENSE','BANK_LEDGER','WORK_REPORT','SICK_LEAVE'].includes(purpose))fail('EVIDENCE_FILE_INVALID');
 const employee=await db.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE'}});if(!employee)fail('ACTIVE_EMPLOYEE_REQUIRED',403);
 const createdAt=new Date();
 const folderDate=purpose==='EXPENSE'?(naming?.requestDate||expenseApplicationDate()):createdAt.toISOString().slice(0,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(folderDate)||Number.isNaN(Date.parse(folderDate+'T00:00:00Z'))||new Date(folderDate+'T00:00:00Z').toISOString().slice(0,10)!==folderDate)fail('EVIDENCE_FILE_INVALID');
 const year=folderDate.slice(0,4),month=folderDate.slice(5,7);
 const create=async(tx:any)=>{
  if(naming)await tx.$queryRawUnsafe('SELECT pg_advisory_xact_lock($1::integer,hashtext($2::text))::text',orgId,'expense-evidence-key:'+naming.documentKey);
  const existing=await tx.evidenceAttachment.findUnique({where:{id:file.id}});
  if(existing)return existing;
  const name=naming&&purpose==='EXPENSE'?await nextExpenseEvidenceName(tx,orgId,actorId,naming):null;
  const storageKey=`${year}/${month}/${name?'.history/':''}${file.id}.${file.extension}`;
  const row=await tx.evidenceAttachment.upsert({where:{id:file.id},create:{id:file.id,orgId,createdByEmployeeId:actorId,purpose,originalFileName:file.fileName,contentType:file.contentType,byteSize:file.byteSize,sha256:file.sha256,storageRoot:config!.baseUrl,storageKey,createdAt},update:{}});
  if(name&&(row.orgId!==orgId||row.createdByEmployeeId!==actorId||row.sha256!==file.sha256||row.storageRoot!==config!.baseUrl||row.storageKey!==storageKey))fail('EVIDENCE_UPLOAD_RETRY_MISMATCH',409);
  if(name)await tx.$executeRawUnsafe('INSERT INTO "ExpenseEvidenceName"("attachmentId","orgId","actorId","documentKey","sourceKind","sourceId","managementNumber",ordinal) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',file.id,orgId,actorId,naming!.documentKey,naming!.sourceKind,naming!.sourceId,name.managementNumber,name.ordinal);
  return row;
 };
 // Locks serialize each document and number; READ COMMITTED sees the preceding writer after waiting.
 let row=naming?await db.$transaction(create,{isolationLevel:'ReadCommitted',timeout:30000}):await create(db);
 if(naming){
  const [receipt]=await db.$queryRawUnsafe('SELECT * FROM "ExpenseEvidenceName" WHERE "attachmentId"=$1',file.id);
  if(receipt&&(receipt.documentKey!==naming.documentKey||receipt.sourceKind!==naming.sourceKind||receipt.sourceId!==naming.sourceId||naming.managementNumber&&receipt.managementNumber!==naming.managementNumber))fail('EVIDENCE_UPLOAD_RETRY_MISMATCH',409);
 }
 if(row.orgId!==orgId||row.createdByEmployeeId!==actorId||row.purpose!==purpose||row.originalFileName!==file.fileName||row.sha256!==file.sha256)fail('EVIDENCE_UPLOAD_RETRY_MISMATCH',409);
 const storedConfig=evidenceStorageForRoot(config!,row.storageRoot);
 if(row.status!=='READY'){
  await storeFactory(storedConfig).write(row.storageKey,file.bytes);
  // Recheck employment after the network request; incomplete uploads never become evidence.
  if(!await db.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE'}}))fail('ACTIVE_EMPLOYEE_REQUIRED',403);
  await db.evidenceAttachment.updateMany({where:{id:row.id,orgId,status:'PENDING'},data:{status:'READY',readyAt:new Date()}});
  row=await db.evidenceAttachment.findUnique({where:{id:row.id}});
 }
 return attachmentEvidence(row);
}
