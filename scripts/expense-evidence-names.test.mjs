import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {changeApprovalFixture,seedStagedLedgerApproval} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);
const {uploadEvidence,webdavEvidenceStore,evidenceStorageConfig}=require('../backend/dist/services/evidenceStorage');
const {expenseEvidenceContext}=require('../backend/dist/services/expenseEvidenceNaming');
const {registerExpenseRequest}=require('../backend/dist/services/expenseRequest');
const {expenseEvidenceSource}=require('../backend/dist/services/expenseEvidenceSource');
const {loadExpenseEditorSource,expenseEditorRevision}=require('../backend/dist/services/expenseRequestEditor');
const bytes=Buffer.from('%PDF-1.7\nOriginal receipt');
const file=()=>({clientKey:randomUUID(),fileName:'Original receipt.pdf',contentBase64:bytes.toString('base64')});
const env={EVIDENCE_NAS_SHARED_JSON:JSON.stringify({baseUrl:'https://nas.test/lineos/',username:'app',password:'test'})};

test('expense uploads reserve one document number and immutable internal identities independently of published filenames',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const {db}=f,s=await seedStagedLedgerApproval(db),orgId=s.company.id,actorId=s.people.junior.id;
  const scope={orgId,actorId,purpose:'EXPENSE'},context=expenseEvidenceContext({documentKey:randomUUID()}),keys=[];
  context.requestDate='2026-11-09';
  const store=()=>({write:async(key,data)=>{keys.push(key);assert.deepEqual(data,bytes);}});
  const first=file(),second=file();
  const proof=await uploadEvidence(db,scope,first,store,env,context);
  assert.ok(keys[0].startsWith('2026/11/'));
  await uploadEvidence(db,scope,second,store,env,context);
  const receipts=await db.$queryRawUnsafe('SELECT * FROM "ExpenseEvidenceName" WHERE "orgId"=$1 ORDER BY ordinal',orgId);
  const number=receipts[0].managementNumber;
  assert.match(number,/^TEST-EXP-\d{7}$/);assert.deepEqual(receipts.map(r=>r.ordinal),[1,2]);
  assert.equal(receipts[1].managementNumber,number);assert.ok(keys[0].endsWith('/.history/'+first.clientKey+'.pdf'));assert.ok(keys[1].endsWith('/.history/'+second.clientKey+'.pdf'));
  const before=keys.length;assert.deepEqual(await uploadEvidence(db,scope,first,store,env,context),proof);assert.equal(keys.length,before);
  await assert.rejects(uploadEvidence(db,scope,first,store,env,{...context,documentKey:randomUUID()}),/EVIDENCE_UPLOAD_RETRY_MISMATCH/);
  const document=await db.$transaction(tx=>registerExpenseRequest(tx,orgId,actorId,{approvalSelection:{requestReason:'Approve expense'},clientKey:context.documentKey,evidenceFiles:[proof],scheduledPaymentDate:'2026-12-15',remark:'Named proof',automaticRequestDate:true,partnerOrgId:s.vendor.id,items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'10',vatRate:'0',details:{}}]}));
  assert.equal(document.managementNumber,number);
  const edit={documentKey:randomUUID(),sourceKind:'request',sourceId:String(document.id),managementNumber:number};
  const source=await loadExpenseEditorSource(db,orgId,'request',String(document.id)),revision=expenseEditorRevision(source);
  assert.equal(await expenseEvidenceSource(db,orgId,edit,{revision,version:document.version}),number);
  assert.equal(edit.requestDate,document.requestDate);
  await assert.rejects(expenseEvidenceSource(db,orgId,edit,{revision,version:document.version+1}),/EXPENSE_REQUEST_CHANGED/);
  await assert.rejects(expenseEvidenceSource(db,s.other.id,edit,{revision,version:document.version}),/EXPENSE_SOURCE_NOT_FOUND/);
  const pending=file();await assert.rejects(uploadEvidence(db,scope,pending,()=>({write:async()=>{throw Error('network');}}),env,edit),/network/);
  await uploadEvidence(db,scope,file(),store,env,{...edit,documentKey:randomUUID()});assert.ok(keys.at(-1).includes('/.history/'));
  await uploadEvidence(db,scope,pending,store,env,edit);assert.ok(keys.at(-1).endsWith('/.history/'+pending.clientKey+'.pdf'));
  const originalKey=(await db.evidenceAttachment.findUnique({where:{id:pending.clientKey}})).storageKey;
  await uploadEvidence(db,scope,pending,store,env,{...edit,requestDate:'2027-01-01'});
  assert.equal((await db.evidenceAttachment.findUnique({where:{id:pending.clientKey}})).storageKey,originalKey);
  await Promise.all([file(),file()].map(input=>uploadEvidence(db,scope,input,store,env,{...edit,documentKey:randomUUID()})));
  const ordinals=await db.$queryRawUnsafe('SELECT ordinal FROM "ExpenseEvidenceName" WHERE "orgId"=$1 ORDER BY ordinal',orgId);
  assert.deepEqual(ordinals.map(row=>row.ordinal),[1,2,3,4,5,6]);
  const repeated=file(),sameContext={...edit,documentKey:randomUUID()};
  const duplicateResults=await Promise.all([1,2].map(()=>uploadEvidence(db,scope,repeated,store,env,sameContext)));
  assert.deepEqual(duplicateResults[0],duplicateResults[1]);
  assert.equal((await db.evidenceAttachment.findUnique({where:{id:first.clientKey}})).originalFileName,first.fileName);
  await assert.rejects(db.$executeRawUnsafe('DELETE FROM "ExpenseEvidenceName" WHERE "attachmentId"=$1',first.clientKey),/EVIDENCE_LINK_IMMUTABLE/);
  const sql=readFileSync('backend/prisma/migrations/20261204020000_expense_evidence_names/migration.sql','utf8');await f.pg.exec(sql);await f.pg.exec(sql);
  assert.equal((await db.$queryRawUnsafe('SELECT count(*)::integer AS n FROM "ExpenseEvidenceName"'))[0].n,7);
 }finally{await f.close();}
});

test('WebDAV accepts named and earlier UUID files and prevents unsafe filename paths',async()=>{
 const config=evidenceStorageConfig(1,env,'BARO'),calls=[];
 const store=webdavEvidenceStore(config,async(url,o)=>{calls.push([String(url),o.method]);return o.method==='GET'?new Response(bytes):new Response(null,{status:201});});
 await store.write('2026/12/BARO-EXP-2611001-1.pdf',bytes);assert.equal(calls.at(-2)[0],config.baseUrl+'2026/12/BARO-EXP-2611001-1.pdf');
 await store.read('2026/12/'+randomUUID()+'.pdf');
 for(const key of ['../secret.pdf','2026/12/../secret.pdf','2026/12/BARO%2fsecret.pdf','2026/12/file.exe'])await assert.rejects(store.read(key),/EVIDENCE_FILE_INVALID/);
 for(const value of [{documentKey:'bad'}, {documentKey:randomUUID(),sourceKind:'request',sourceId:'../1'}])assert.throws(()=>expenseEvidenceContext(value),/EVIDENCE_FILE_INVALID/);
  assert.equal(expenseEvidenceContext({documentKey:randomUUID(),managementNumber:'FORGED-EXP-1234567'}).managementNumber,undefined);
  assert.equal(expenseEvidenceContext({documentKey:randomUUID(),requestDate:'2020-01-01'}).requestDate,undefined);
});
