import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {uploadEvidence,webdavEvidenceStore,readStoredEvidence,readOptionalStoredEvidence,evidenceHistoryKey}=require('../backend/dist/services/evidenceStorage');
const {publishNextExpenseEvidence}=require('../backend/dist/services/expenseEvidencePublication');
const {registerExpenseRequest}=require('../backend/dist/services/expenseRequest');
const {loadExpenseEditorSource,expenseEditorRevision}=require('../backend/dist/services/expenseRequestEditor');
const {requestChangeApproval,decideChangeApproval}=require('../backend/dist/services/changeApprovals');
const env={EVIDENCE_NAS_SHARED_JSON:JSON.stringify({baseUrl:'https://nas.test/lineos/',username:'app',password:'test'})};

function nas(){
 const files=new Map(),calls=[],failures=new Set();
 const factory=config=>webdavEvidenceStore(config,async(url,options)=>{
  const key=String(url);calls.push([options.method,key]);
  if(failures.has(options.method+':'+key))throw Error('NAS connection lost');
  if(options.method==='MKCOL')return new Response(null,{status:201});
  if(options.method==='GET')return files.has(key)?new Response(files.get(key)):new Response(null,{status:404});
  if(options.method==='PUT'){
   if(files.has(key))return new Response(null,{status:412});
   files.set(key,Buffer.from(options.body));return new Response(null,{status:201});
  }
  if(options.method==='DELETE'){files.delete(key);return new Response(null,{status:204});}
  throw Error('Unexpected NAS method');
 });
 return {files,calls,failures,factory};
}

test('replacement publishes contiguous -01/-02, deletes obsolete business files only after approval, and replays partial NAS failures',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const {db}=f,s=await seedChangeApproval(db),orgId=s.company.id,actorId=s.people.admin.id,storage=nas();
  const config={...require('../backend/dist/services/evidenceStorage').evidenceStorageConfig(orgId,env,'TEST')};
  const root=config.baseUrl,scope={orgId,actorId,purpose:'EXPENSE'};
  const upload=async(context,label)=>{
   const bytes=Buffer.from('%PDF-1.7\n'+label),input={clientKey:randomUUID(),fileName:label+'.pdf',contentBase64:bytes.toString('base64')};
   const proof=await uploadEvidence(db,scope,input,storage.factory,env,context);
   return {proof,bytes,row:await db.evidenceAttachment.findUnique({where:{id:input.clientKey}})};
  };
  const context={documentKey:randomUUID(),sourceKind:'',sourceId:'',requestDate:'2026-11-03'};
  await upload(context,'abandoned-before-document-save');
  const [reservation]=await db.$queryRawUnsafe('SELECT "managementNumber" FROM "ExpenseEvidenceName" WHERE "orgId"=$1 AND "documentKey"=$2',orgId,context.documentKey);
  const shadowId=randomUUID(),shadowBytes=Buffer.from('%PDF-1.7\npreviously-published');
  const shadow=await db.evidenceAttachment.create({data:{id:shadowId,orgId,createdByEmployeeId:actorId,purpose:'EXPENSE',originalFileName:'previous.pdf',contentType:'application/pdf',byteSize:shadowBytes.length,sha256:require('node:crypto').createHash('sha256').update(shadowBytes).digest('hex'),storageRoot:root,storageKey:'2026/11/'+reservation.managementNumber+'-1.pdf',status:'READY',readyAt:new Date()}});
  await db.$executeRawUnsafe('INSERT INTO "ExpenseEvidenceName"("attachmentId","orgId","actorId","documentKey","managementNumber",ordinal) VALUES($1,$2,$3,$4,$5,2)',shadowId,orgId,actorId,context.documentKey,reservation.managementNumber);
  storage.files.set(root+shadow.storageKey,shadowBytes);
  // A pre-upgrade file numbered -3 in the upload month must disappear from that
  // folder and publish as -1 in the actual November application folder.
  const legacyId=randomUUID(),legacyBytes=Buffer.from('%PDF-1.7\noriginal');
  const legacyRow=await db.evidenceAttachment.create({data:{id:legacyId,orgId,createdByEmployeeId:actorId,purpose:'EXPENSE',originalFileName:'original.pdf',contentType:'application/pdf',byteSize:legacyBytes.length,sha256:require('node:crypto').createHash('sha256').update(legacyBytes).digest('hex'),storageRoot:root,storageKey:'2026/12/'+reservation.managementNumber+'-3.pdf',status:'READY',readyAt:new Date()}});
  storage.files.set(root+legacyRow.storageKey,legacyBytes);
  const first={proof:{path:'/nas-evidence/'+legacyId+'/original.pdf',reference:''},bytes:legacyBytes,row:legacyRow};
  const doc=await db.$transaction(tx=>registerExpenseRequest(tx,orgId,actorId,{clientKey:context.documentKey,evidenceFiles:[first.proof],requestDate:'2026-11-03',scheduledPaymentDate:'2026-11-03',remark:'Publication test',partnerOrgId:s.vendor.id,items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'10',vatRate:'0',details:{}}]}));
  const base=root+'2026/11/'+doc.managementNumber;
  assert.deepEqual(storage.files.get(base+'-1.pdf'),shadowBytes,'uploads do not replace the old publication before the document commits');
  assert.equal(await publishNextExpenseEvidence(db,storage.factory,env),true);
  assert.equal(storage.files.has(base+"-1.pdf"),false);
  assert.equal((await db.$queryRawUnsafe("SELECT baro_evidence_name($1::integer,$2) AS name",orgId,legacyId))[0].name,doc.managementNumber+"-DOC-01.pdf");
  assert.deepEqual(storage.files.get(base+'-DOC-01.pdf'),first.bytes);
  assert.equal(storage.files.has(base+'-DOC-02.pdf'),false,'an abandoned upload must not consume a visible number');
  assert.equal(storage.files.has(root+legacyRow.storageKey),false,'the obsolete December -3 file is removed');
  assert.deepEqual(await readStoredEvidence(first.row,storage.factory(config)),first.bytes);
  assert.equal(await publishNextExpenseEvidence(db,storage.factory,env),false);

  // Require an independent reviewer for the replacement (not maintenance auto approval).
  await db.employeeGrade.create({data:{orgId,setId:(await db.employeeGrade.findUnique({where:{id:s.people.admin.gradeId}})).setId,code:'HIGHER',name:'Higher',nameKo:'Higher',nameEn:'Higher',nameVi:'Higher',sortOrder:99}});
  const reviewer=await db.employee.create({data:{orgId,name:'Reviewer',orgRole:'ADMIN',gradeId:s.people.admin.gradeId,status:'ACTIVE'}});
  const source=await loadExpenseEditorSource(db,orgId,'request',String(doc.id));
  const edit={documentKey:randomUUID(),sourceKind:'request',sourceId:String(doc.id),managementNumber:doc.managementNumber,requestDate:doc.requestDate};
  const second=await upload(edit,'replacement'),third=await upload(edit,'additional');
  const change={menu:'EXPENSE',operation:'UPDATE',sourceKind:'request',sourceId:String(doc.id),clientKey:randomUUID(),reason:'Replace the original file',selection:{changeAdminEmployeeId:reviewer.id},payload:{evidenceOnly:true,evidenceFiles:[second.proof,third.proof],clientKey:edit.documentKey,version:doc.version,revision:expenseEditorRevision(source)}};
  const rejected=await requestChangeApproval(db,orgId,actorId,change);
  assert.equal(rejected.status,'PENDING');
  assert.equal(await publishNextExpenseEvidence(db,storage.factory,env),false);
  assert.deepEqual(storage.files.get(base+'-DOC-01.pdf'),first.bytes,'pending changes cannot remove the current original');
  await decideChangeApproval(db,orgId,reviewer.id,rejected.id,{decision:'REJECTED',reason:'Review again'});
  assert.equal(await publishNextExpenseEvidence(db,storage.factory,env),false);
  const pending=await requestChangeApproval(db,orgId,actorId,{...change,clientKey:randomUUID()});
  await decideChangeApproval(db,orgId,reviewer.id,pending.id,{decision:'APPROVED'});
  assert.deepEqual(storage.files.get(base+'-DOC-01.pdf'),first.bytes,'the DB commits before NAS replacement');
  // Lose NAS after -1 is written but before -2. Recovery must use archived bytes,
  // not try to read the replacement from the former human-readable filename.
  storage.failures.add('PUT:'+base+'-DOC-02.pdf');
  await assert.rejects(publishNextExpenseEvidence(db,storage.factory,env),/EVIDENCE_STORAGE_UNAVAILABLE/);
  assert.deepEqual(storage.files.get(base+'-DOC-01.pdf'),second.bytes);
  assert.deepEqual(await readStoredEvidence(first.row,storage.factory(config)),first.bytes);
  storage.failures.clear();
  await db.$executeRawUnsafe('UPDATE "ExpenseEvidencePublication" SET "retryAt"=CURRENT_TIMESTAMP WHERE "orgId"=$1',orgId);
  await publishNextExpenseEvidence(db,storage.factory,env);
  assert.deepEqual(storage.files.get(base+'-DOC-01.pdf'),second.bytes);assert.deepEqual(storage.files.get(base+'-DOC-02.pdf'),third.bytes);
  assert.equal(storage.files.has(base+'-DOC-03.pdf'),false);

  // Remove the first of two files: the remaining file becomes -1, and -2 is deleted.
  const current=await loadExpenseEditorSource(db,orgId,'request',String(doc.id));
  const removal=await requestChangeApproval(db,orgId,actorId,{...change,clientKey:randomUUID(),payload:{evidenceOnly:true,evidenceFiles:[third.proof],clientKey:randomUUID(),version:current.document.version,revision:expenseEditorRevision(current)}});
  await decideChangeApproval(db,orgId,reviewer.id,removal.id,{decision:'APPROVED'});
  await publishNextExpenseEvidence(db,storage.factory,env);
  assert.deepEqual(storage.files.get(base+'-DOC-01.pdf'),third.bytes);assert.equal(storage.files.has(base+'-DOC-02.pdf'),false);
  assert.deepEqual(await readStoredEvidence(second.row,storage.factory(config)),second.bytes,'past approvals retain their own bytes');
  assert.equal((await db.$queryRawUnsafe('SELECT * FROM "ExpenseEvidencePublicationEvent" WHERE "orgId"=$1',orgId)).length,3);
  // A NAS administrator removes old files, including their internal originals.
  // Replacing them must not leave the new document permanently waiting on 404s.
  for(const file of [first,second,third])storage.files.delete(root+evidenceHistoryKey(file.row));
  storage.files.delete(root+evidenceHistoryKey(shadow));
  storage.files.delete(base+'-DOC-01.pdf');
  const latest=await loadExpenseEditorSource(db,orgId,'request',String(doc.id));
  const fourth=await upload({...edit,documentKey:randomUUID()},'after-manual-NAS-deletion');
  const replacement=await requestChangeApproval(db,orgId,actorId,{...change,clientKey:randomUUID(),payload:{evidenceOnly:true,evidenceFiles:[fourth.proof],clientKey:randomUUID(),version:latest.document.version,revision:expenseEditorRevision(latest)}});
  await decideChangeApproval(db,orgId,reviewer.id,replacement.id,{decision:'APPROVED'});
  assert.equal(await publishNextExpenseEvidence(db,storage.factory,env),true);
  assert.deepEqual(storage.files.get(base+'-DOC-01.pdf'),fourth.bytes);
  const [receipt]=await db.$queryRawUnsafe('SELECT * FROM "ExpenseEvidencePublicationEvent" WHERE "orgId"=$1 AND revision=$2',orgId,latest.document.version+1);
  assert.ok(receipt.cleanup.some(item=>item.attachmentId===third.row.id&&item.alreadyMissing));
  // If only the private original is deleted, a verified published copy restores it.
  storage.files.delete(root+fourth.row.storageKey);
  await db.$executeRawUnsafe('UPDATE "ExpenseEvidencePublication" SET pending=true,"retryAt"=CURRENT_TIMESTAMP WHERE "orgId"=$1',orgId);
  await publishNextExpenseEvidence(db,storage.factory,env);
  assert.deepEqual(storage.files.get(root+fourth.row.storageKey),fourth.bytes);
  // Missing bytes for a file that is still current cannot be fabricated. No
  // cleanup is started, and the job can recover after the original is supplied.
  storage.files.delete(root+fourth.row.storageKey);storage.files.delete(base+'-DOC-01.pdf');
  await db.$executeRawUnsafe('UPDATE "ExpenseEvidencePublication" SET pending=true,"retryAt"=CURRENT_TIMESTAMP WHERE "orgId"=$1',orgId);
  const deletions=storage.calls.filter(([method])=>method==='DELETE').length;
  await assert.rejects(publishNextExpenseEvidence(db,storage.factory,env),/EVIDENCE_FILE_NOT_FOUND/);
  assert.equal(storage.calls.filter(([method])=>method==='DELETE').length,deletions);
  storage.files.set(root+fourth.row.storageKey,fourth.bytes);
  await db.$executeRawUnsafe('UPDATE "ExpenseEvidencePublication" SET "retryAt"=CURRENT_TIMESTAMP WHERE "orgId"=$1',orgId);
  await publishNextExpenseEvidence(db,storage.factory,env);
  await assert.rejects(db.$executeRawUnsafe('DELETE FROM "ExpenseEvidencePublicationEvent" WHERE "orgId"=$1',orgId),/EVIDENCE_LINK_IMMUTABLE/);
  const migration=readFileSync('backend/prisma/migrations/20261205010000_expense_evidence_publication/migration.sql','utf8');
  await f.pg.exec(migration);await f.pg.exec(migration);
  assert.equal(await publishNextExpenseEvidence(db,storage.factory,env),false);
 }finally{await f.close();}
});

test('legacy named file is preserved internally before deletion; unsafe paths and unknown NAS content cannot be removed',async()=>{
 const storage=nas(),config=require('../backend/dist/services/evidenceStorage').evidenceStorageConfig(1,env,'BARO'),store=storage.factory(config);
 const bytes=Buffer.from('old bytes'),row={id:randomUUID(),storageKey:'2026/11/BARO-EXP-2611001-3.pdf',byteSize:bytes.length,sha256:require('node:crypto').createHash('sha256').update(bytes).digest('hex')};
 storage.files.set(config.baseUrl+row.storageKey,bytes);
 await store.write(evidenceHistoryKey(row),await readStoredEvidence(row,store));
 await store.remove(row.storageKey,[row.sha256]);
 assert.equal(storage.files.has(config.baseUrl+row.storageKey),false);
 assert.deepEqual(await readStoredEvidence(row,store),bytes);
 storage.files.set(config.baseUrl+row.storageKey,Buffer.from('externally replaced'));
 await assert.rejects(store.remove(row.storageKey,[row.sha256]),/EVIDENCE_STORAGE_MISMATCH/);
 for(const key of ['../secret.pdf','2026/11/.history/../secret.pdf','2026/11/.history/%2fsecret.pdf'])await assert.rejects(store.remove(key,[row.sha256]),/EVIDENCE_FILE_INVALID/);
});

test('only actual NAS 404s mean absent; permission errors, outages and corrupt originals remain errors',async()=>{
 const storage=nas(),config=require('../backend/dist/services/evidenceStorage').evidenceStorageConfig(1,env,'BARO');
 const bytes=Buffer.from('proof'),row={id:randomUUID(),storageKey:'2026/11/BARO-EXP-2611001-1.pdf',byteSize:bytes.length,sha256:require('node:crypto').createHash('sha256').update(bytes).digest('hex')};
 const store=storage.factory(config);
 assert.equal(await readOptionalStoredEvidence(row,store),null);
 await store.remove(row.storageKey,[row.sha256]);
 assert.equal(storage.calls.filter(([method])=>method==='DELETE').length,0);
 let reads=0,deletes=0;
 const removedBetweenRequests=webdavEvidenceStore(config,async(_url,options)=>{
  if(options.method==='GET')return reads++===0?new Response(bytes):new Response(null,{status:404});
  assert.equal(options.method,'DELETE');deletes++;return new Response(null,{status:404});
 });
 await removedBetweenRequests.remove(row.storageKey,[row.sha256]);
 assert.equal(deletes,1,'a file removed between verification and DELETE is also already gone');
 for(const status of [401,403,500,503]){
  const unavailable=webdavEvidenceStore(config,async()=>new Response(null,{status}));
  await assert.rejects(readOptionalStoredEvidence(row,unavailable),/EVIDENCE_STORAGE_UNAVAILABLE/);
 }
 storage.failures.add('GET:'+config.baseUrl+evidenceHistoryKey(row));
 await assert.rejects(readOptionalStoredEvidence(row,store),/EVIDENCE_STORAGE_UNAVAILABLE/);
 storage.failures.clear();storage.files.set(config.baseUrl+evidenceHistoryKey(row),Buffer.from('corrupt'));
 await assert.rejects(readOptionalStoredEvidence(row,store),/EVIDENCE_STORAGE_MISMATCH/);
});

test('non-expense publication archives UUID bytes before retiring the key, refuses collisions, and retries',async()=>{
 const {publishNextEvidenceName}=require('../backend/dist/services/expenseEvidencePublication');
 const f=await changeApprovalFixture();
 try{
  const {db}=f,s=await seedChangeApproval(db),orgId=s.company.id,actorId=s.people.admin.id,storage=nas();
  const bytes=Buffer.from('%PDF-1.4 medical original'),id=randomUUID();
  const original=await uploadEvidence(db,{orgId,actorId,purpose:'SICK_LEAVE'},{clientKey:id,fileName:'진단서.PDF',contentBase64:bytes.toString('base64')},storage.factory,env);
  const row=await db.evidenceAttachment.findUnique({where:{id}});
  assert.equal(await publishNextEvidenceName(db,storage.factory,env),false);
  await db.$executeRawUnsafe('INSERT INTO "EvidenceNamePublication"("orgId","attachmentId") VALUES($1,$2)',orgId,id);
  const [name]=await db.$queryRawUnsafe('SELECT baro_evidence_name($1::integer,$2) AS name',orgId,id);
  assert.match(name.name,/^TEST-SLV-[0-9]{4}-DOC-01\.pdf$/);
  const target=row.storageRoot+row.storageKey.slice(0,8)+name.name;
  storage.files.set(target,Buffer.from('unrelated'));
  await assert.rejects(publishNextEvidenceName(db,storage.factory,env),/EVIDENCE_STORAGE_MISMATCH/);
  assert.deepEqual(storage.files.get(row.storageRoot+row.storageKey),bytes);
  assert.equal(storage.files.get(target).toString(),'unrelated');
  storage.files.delete(target);
  await db.$executeRawUnsafe('UPDATE "EvidenceNamePublication" SET "retryAt"=now()');
  assert.equal(await publishNextEvidenceName(db,storage.factory,env),true);
  assert.equal(await publishNextEvidenceName(db,storage.factory,env),false);
  assert.deepEqual(storage.files.get(target),bytes);
  assert.equal(storage.files.has(row.storageRoot+row.storageKey),false);
  const config=require('../backend/dist/services/evidenceStorage').evidenceStorageConfig(orgId,env,'TEST');
  assert.deepEqual(await readStoredEvidence(row,storage.factory(config)),bytes);
  assert.equal(original.path,'/nas-evidence/'+id+'/'+encodeURIComponent(row.originalFileName));
 }finally{await f.close();}
});
