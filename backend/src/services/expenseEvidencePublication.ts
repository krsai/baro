import {createHash} from 'node:crypto';
import {companyEvidenceStorageConfig,evidenceStorageForRoot,evidenceHistoryKey,readStoredEvidence,webdavEvidenceStore} from './evidenceStorage';
import {createHttpError} from '../utils/http';

const mismatch=():never=>{throw createHttpError(409,'EVIDENCE_STORAGE_MISMATCH');};
export function expensePublishedKey(job:any,file:any,index:number){
 if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/.test(job.managementNumber)||!/^\d{4}-\d{2}-\d{2}$/.test(job.requestDate))mismatch();
 const extension=/\.(pdf|png|jpe?g|webp)$/.exec(file.storageKey)?.[1];if(!extension)mismatch();
 return `${job.requestDate.slice(0,7).replace('-','/')}/${job.managementNumber}-${index+1}.${extension}`;
}

// A durable, committed job precedes all NAS operations. The row lock serializes
// publishers across API replicas. Immutable originals make every step replayable
// even if NAS succeeds and the following DB transaction/connection fails.
export async function publishNextExpenseEvidence(db:any,storeFactory:any=webdavEvidenceStore,env:NodeJS.ProcessEnv=process.env){
 let failed:any;
 try{return await db.$transaction(async(tx:any)=>{
  const [job]=await tx.$queryRawUnsafe('SELECT * FROM "ExpenseEvidencePublication" WHERE pending AND "retryAt"<=CURRENT_TIMESTAMP ORDER BY "retryAt","orgId","requestId" LIMIT 1 FOR UPDATE SKIP LOCKED');
  if(!job)return false;
  failed=job;
  const config=await companyEvidenceStorageConfig(tx,job.orgId,env);if(!config)throw createHttpError(503,'EVIDENCE_STORAGE_NOT_CONFIGURED');
  const stores=new Map<string,any>();
  const store=(root:string)=>{if(!stores.has(root))stores.set(root,storeFactory(evidenceStorageForRoot(config,root)));return stores.get(root);};
  // Preserve every source before removing or replacing any active filename.
  for(const file of job.sources){
   if(file.orgId!==job.orgId||file.purpose!=='EXPENSE')mismatch();
   const target=evidenceHistoryKey(file),storage=store(file.storageRoot);
   const bytes=await readStoredEvidence(file,storage);
   if(target!==file.storageKey)await storage.write(target,bytes);
  }
  const cleanup=new Map<string,{root:string,key:string,hashes:string[]}>();
  for(const item of job.cleanup){
   if(item.key.includes('/.history/'))continue;
   const identity=JSON.stringify([item.root,item.key]),entry=cleanup.get(identity)||{root:item.root,key:item.key,hashes:[] as string[]};
   entry.hashes.push(item.sha256);cleanup.set(identity,entry);
  }
  // Validate the entire cleanup plan before deleting the first file. Unknown or
  // externally replaced content is never overwritten or silently discarded.
  for(const item of cleanup.values()){
   const bytes=await store(item.root).readOptional(item.key);
   if(bytes!==null&&!item.hashes.includes(createHash('sha256').update(bytes).digest('hex')))mismatch();
  }
  for(const item of cleanup.values())await store(item.root).remove(item.key,item.hashes);
  const published=[];
  for(const [index,file] of job.files.entries()){
   const key=expensePublishedKey(job,file,index),storage=store(file.storageRoot);
   const bytes=await readStoredEvidence(file,storage);
   await storage.write(key,bytes);published.push({attachmentId:file.id,root:file.storageRoot,key,sha256:file.sha256});
  }
  await tx.$executeRawUnsafe('INSERT INTO "ExpenseEvidencePublicationEvent"("orgId","requestId",revision,files,cleanup) VALUES($1,$2,$3,$4::jsonb,$5::jsonb) ON CONFLICT("orgId","requestId",revision) DO NOTHING',job.orgId,job.requestId,job.revision,JSON.stringify(published),JSON.stringify(job.cleanup));
  await tx.$executeRawUnsafe('UPDATE "ExpenseEvidencePublication" SET pending=false WHERE "orgId"=$1 AND "requestId"=$2',job.orgId,job.requestId);
  return true;
 },{timeout:600000,maxWait:5000});}catch(error){
  if(failed)await db.$executeRawUnsafe('UPDATE "ExpenseEvidencePublication" SET "retryAt"=CURRENT_TIMESTAMP+interval \'30 seconds\' WHERE "orgId"=$1 AND "requestId"=$2 AND revision=$3 AND pending',failed.orgId,failed.requestId,failed.revision);
  throw error;
 }
}

export function startExpenseEvidencePublication(db:any){
 let running=false;
 const tick=async()=>{if(running)return;running=true;try{for(let i=0;i<5;i++)if(!await publishNextExpenseEvidence(db))break;}catch(error:any){console.error('[expense-evidence-publication]',error?.code||'NAS_PUBLICATION_RETRY');}finally{running=false;}};
 const timer=setInterval(()=>{void tick();},5000);timer.unref();void tick();return()=>clearInterval(timer);
}
