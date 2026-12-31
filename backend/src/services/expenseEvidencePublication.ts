import { startWorker } from './serverLifecycle';
import {createHash} from 'node:crypto';
import {companyEvidenceStorageConfig,evidenceStorageForRoot,evidenceHistoryKey,readStoredEvidence,readOptionalStoredEvidence,webdavEvidenceStore} from './evidenceStorage';
import {createHttpError} from '../utils/http';

const mismatch=():never=>{throw createHttpError(409,'EVIDENCE_STORAGE_MISMATCH');};
export function expensePublishedKey(job:any,file:any,index:number){
 if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/.test(job.managementNumber)||!/^\d{4}-\d{2}-\d{2}$/.test(job.requestDate))mismatch();
 const extension=/\.(pdf|png|jpe?g|webp|xlsx|xls)$/.exec(file.storageKey)?.[1];if(!extension)mismatch();
 return `${job.requestDate.slice(0,7).replace('-','/')}/${job.managementNumber}-DOC-${String(index+1).padStart(2,'0')}.${extension}`;
}

// A durable, committed job precedes all NAS operations. The row lock serializes
// publishers across API replicas. Immutable originals make every step replayable
// even if NAS succeeds and the following DB transaction/connection fails.
export async function publishNextExpenseEvidence(db:any,storeFactory:any=webdavEvidenceStore,env:NodeJS.ProcessEnv=process.env){
 let failed:any;
 try{return await db.$transaction(async(tx:any)=>{
  const [job]=await tx.$queryRawUnsafe('SELECT * FROM "ExpenseEvidencePublication" WHERE (pending OR ("nameVersion"=1 AND jsonb_array_length(files)>0)) AND "retryAt"<=CURRENT_TIMESTAMP ORDER BY "retryAt","orgId","requestId" LIMIT 1 FOR UPDATE SKIP LOCKED');
  if(!job)return false;
  failed=job;
  const config=await companyEvidenceStorageConfig(tx,job.orgId,env);if(!config)throw createHttpError(503,'EVIDENCE_STORAGE_NOT_CONFIGURED');
  const stores=new Map<string,any>();
  const store=(root:string)=>{if(!stores.has(root))stores.set(root,storeFactory(evidenceStorageForRoot(config,root)));return stores.get(root);};
  const currentIds=new Set(job.files.map((file:any)=>file.id)),missingSources:any[]=[];
  // A manually deleted obsolete file is already removed. A current file must
  // still have verified bytes before any active filename is changed.
  for(const file of job.sources){
   if(file.orgId!==job.orgId||file.purpose!=='EXPENSE')mismatch();
   const target=evidenceHistoryKey(file),storage=store(file.storageRoot);
   let bytes:Buffer|null,recovered=false;
   try{bytes=await readOptionalStoredEvidence(file,storage);}catch(error:any){
    // After numbering restarts, a legacy -1 key may legitimately contain a
    // later publication. If its private original was manually deleted, those
    // replacement bytes are not the missing old file (nor unknown corruption).
    if(error?.message!=='EVIDENCE_STORAGE_MISMATCH'||target===file.storageKey||await storage.readOptional(target)!==null)throw error;
    const replacement=await storage.readOptional(file.storageKey);
    if(replacement!==null&&!job.cleanup.some((candidate:any)=>candidate.root===file.storageRoot&&candidate.key===file.storageKey&&candidate.sha256===createHash('sha256').update(replacement).digest('hex')))throw error;
    bytes=null;
   }
   if(bytes===null){
    // A user may delete the private original while leaving a published copy.
    // Recover only from a recorded key with the exact original digest/size.
    for(const candidate of job.cleanup){
     if(candidate.root!==file.storageRoot||candidate.sha256!==file.sha256)continue;
     const saved=await storage.readOptional(candidate.key);
     if(saved!==null&&saved.length===file.byteSize&&createHash('sha256').update(saved).digest('hex')===file.sha256){bytes=saved;recovered=true;break;}
    }
   }
   if(bytes===null){
    if(currentIds.has(file.id))throw createHttpError(404,'EVIDENCE_FILE_NOT_FOUND');
    missingSources.push({attachmentId:file.id,alreadyMissing:true});continue;
   }
   // Also restore a missing private original from its verified published copy.
   if(target!==file.storageKey||recovered)await storage.write(target,bytes);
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
  await tx.$executeRawUnsafe('INSERT INTO "ExpenseEvidencePublicationEvent"("orgId","requestId",revision,files,cleanup) VALUES($1,$2,$3,$4::jsonb,$5::jsonb) ON CONFLICT("orgId","requestId",revision) DO NOTHING',job.orgId,job.requestId,job.revision,JSON.stringify(published),JSON.stringify([...job.cleanup,...missingSources]));
  await tx.$executeRawUnsafe('UPDATE "ExpenseEvidencePublication" SET pending=false,"nameVersion"=2 WHERE "orgId"=$1 AND "requestId"=$2',job.orgId,job.requestId);
  return true;
 },{timeout:600000,maxWait:5000});}catch(error){
  if(failed)await db.$executeRawUnsafe('UPDATE "ExpenseEvidencePublication" SET "retryAt"=CURRENT_TIMESTAMP+interval \'30 seconds\' WHERE "orgId"=$1 AND "requestId"=$2 AND revision=$3 AND (pending OR "nameVersion"=1)',failed.orgId,failed.requestId,failed.revision);
  throw error;
 }
}

// Non-expense originals were uploaded under UUIDs. A retry may find the
// original already archived, a verified publication, or both.
export async function publishNextEvidenceName(db:any,storeFactory=webdavEvidenceStore,env:NodeJS.ProcessEnv=process.env){
 let failed:any;
 try{
  return await db.$transaction(async(tx:any)=>{
   const [file]=await tx.$queryRawUnsafe(`SELECT a.*,baro_evidence_name(a."orgId",a.id) AS name
    FROM "EvidenceNamePublication" p JOIN "EvidenceAttachment" a ON a.id=p."attachmentId" AND a."orgId"=p."orgId"
    WHERE p."publishedKey" IS NULL AND p."retryAt"<=now() AND a.status='READY' AND a.purpose<>'EXPENSE'
    ORDER BY p."retryAt",a.id LIMIT 1 FOR UPDATE OF p SKIP LOCKED`);
   if(!file)return false;
   failed=file;
   const config=await companyEvidenceStorageConfig(tx,file.orgId,env);
   if(!config)throw createHttpError(503,'EVIDENCE_STORAGE_NOT_CONFIGURED');
   const store=storeFactory(evidenceStorageForRoot(config,file.storageRoot));
   const history=evidenceHistoryKey(file);
   const target=history.slice(0,8)+file.name;
   const bytes=await readStoredEvidence(file,store);
   await store.write(history,bytes);
   await store.write(target,bytes);
   // Only the generated UUID key can be retired. Never rename an external path.
   if(file.storageKey===history.replace('/.history/','/'))await store.remove(file.storageKey,[file.sha256]);
   await tx.$executeRawUnsafe('UPDATE "EvidenceNamePublication" SET "publishedKey"=$3 WHERE "orgId"=$1 AND "attachmentId"=$2',file.orgId,file.id,target);
   return true;
  },{timeout:120000,maxWait:5000});
 }catch(error){
  if(failed)await db.$executeRawUnsafe(`UPDATE "EvidenceNamePublication" SET "retryAt"=now()+interval '5 minutes'
    WHERE "orgId"=$1 AND "attachmentId"=$2 AND "publishedKey" IS NULL`,failed.orgId,failed.id);
  throw error;
 }
}

export function startExpenseEvidencePublication(db:any){
  let stopped = false;
  const stop = startWorker(async () => {
    let processed = 0;
    for (const publish of [publishNextEvidenceName,publishNextExpenseEvidence]) {
      try {
        for(let i=0;!stopped && i<5;i++){
          if(!await publish(db))break;
          processed++;
        }
      } catch(error:any) {
        console.error('[document-file-names] NAS retry',error?.code||'NAS_PUBLICATION_RETRY');
      }
    }
    if(processed && !stopped)try{
      const [counts]=await db.$queryRawUnsafe(`SELECT
        (SELECT count(*)::int FROM "EvidenceNamePublication" WHERE "publishedKey" IS NULL) AS receipts,
        (SELECT count(*)::int FROM "ExpenseEvidencePublication" WHERE pending OR ("nameVersion"=1 AND jsonb_array_length(files)>0)) AS expenses`);
      console.log('[document-file-names] NAS pending '+JSON.stringify(counts));
    }catch{
      console.warn('[document-file-names] NAS counts unavailable');
    }
  }, 5000);
  return () => { stopped = true; return stop(); };
}
