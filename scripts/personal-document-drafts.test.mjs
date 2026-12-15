import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {normalizeHumanPayload} from '../frontend/src/utils/humanTextCase.mjs';
import {personalDraftSummary,personalDraftInput,personalDraftFileNames} from '../frontend/src/utils/personalDraftPresentation.mjs';
const require=createRequire(import.meta.url);
const accessModule=require('../backend/dist/services/localAiRemarks');
accessModule.remarkFeatureAccess=async(db,gates,orgId,employeeId)=>{if(!gates.allowed)throw Error('DENIED');};
const {registerPersonalDocumentDraftRoutes}=require('../backend/dist/services/personalDocumentDrafts');

test('draft transaction lock returns a Prisma-supported PostgreSQL type',async()=>{
 const pg=new PGlite();
 const routes=new Map(),app=Object.fromEntries(['get','put','delete'].map(method=>[method,(path,fn)=>routes.set(method+' '+path,fn)]));
 let checked=false;
 const stop=Error('lock checked');
 const db={$transaction:async fn=>fn({$queryRawUnsafe:async(sql,...params)=>{
  const result=await pg.query(sql,params);
  assert.equal(result.fields[0].dataTypeID,25,'Prisma cannot deserialize PostgreSQL void (OID 2278)');
  checked=true;throw stop;
 }})};
 registerPersonalDocumentDraftRoutes(app,db,{allowed:true,requireOrgRole:async()=>({organization:{id:1}}),actorId:()=>10});
 try{
  await assert.rejects(routes.get('put /personal-document-drafts/:kind/:id')({params:{kind:'EXPENSE',id:randomUUID()},body:{revision:0,mutationId:randomUUID(),scope:'',content:{remark:'unfinished'}}},{setHeader(){}}),error=>error===stop);
  assert.ok(checked);
 }finally{await pg.close();}
});

test('private editor content preserves exact spelling and file names',()=>{
 const value={content:{remark:'DO NOT RECASE',pendingFile:{name:'my original file.txt',data:'data:text/plain;base64,ABCxyz=='}}};
 assert.deepEqual(normalizeHumanPayload(value,{path:'/personal-document-drafts/EXPENSE/id'}),value);
});

test('draft presentation preserves saved text, zeroes, duplicate rows and file names without exposing bytes',()=>{
 const content={fields:{buyer:{name:'MiXeD buyer'},date:'2026-12-11',notes:'Original NOTE'},lines:[{description:'same',quantity:'0',currencyCode:'USD'},{description:'same',quantity:'2',currencyCode:'VND'}],file:{__personalDraftFile:true,name:'Actual File.txt',data:'data:text/plain;base64,SECRET'}};
 const summary=personalDraftSummary(content);
 assert.deepEqual(summary,{party:'MiXeD buyer',date:'2026-12-11',remark:'Original NOTE',lineCount:2});
 assert.deepEqual(personalDraftFileNames(content),['Actual File.txt']);
 assert.deepEqual(personalDraftInput({...content,__personalDraftSummary:summary}),content);
 assert.ok(!JSON.stringify(summary).includes('SECRET'));
 assert.deepEqual(personalDraftFileNames({evidenceFiles:[{path:'/nas-evidence/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/Actual%20NAS.pdf'},{path:'/nas-evidence/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/Pending.txt',pendingFile:{__personalDraftFile:true,name:'Pending.txt',data:'SECRET'}}]}),['Actual NAS.pdf','Pending.txt']);
});

test('private drafts isolate owners, preserve incomplete input, reject stale edits, and retry deletion without resurrection',async()=>{
 const pg=new PGlite();
 await pg.exec('CREATE TABLE "Organization"(id INTEGER PRIMARY KEY);CREATE TABLE "Employee"(id INTEGER PRIMARY KEY,"orgId" INTEGER,UNIQUE(id,"orgId"));INSERT INTO "Organization" VALUES(1),(2);INSERT INTO "Employee" VALUES(10,1),(20,1);');
 await pg.exec('CREATE FUNCTION baro_record_usage_track() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;');
 await pg.exec(readFileSync('backend/prisma/migrations/20261210060000_personal_document_drafts/migration.sql','utf8'));
 const db={$queryRawUnsafe:async(sql,...params)=>(await pg.query(sql,params)).rows,$executeRawUnsafe:async(sql,...params)=>(await pg.query(sql,params)).affectedRows,$transaction:async fn=>pg.transaction(async tx=>fn({...db,$queryRawUnsafe:async(sql,...params)=>(await tx.query(sql,params)).rows,$executeRawUnsafe:async(sql,...params)=>(await tx.query(sql,params)).affectedRows}))};
 const routes=new Map(),app=Object.fromEntries(['get','put','delete'].map(method=>[method,(path,fn)=>routes.set(method+' '+path,fn)]));
 const gates={allowed:true,requireOrgRole:async req=>({organization:{id:req.orgId}}),actorId:()=>actor};let actor=10;
 registerPersonalDocumentDraftRoutes(app,db,gates);
 const id=randomUUID(),body={revision:0,mutationId:randomUUID(),scope:'',content:{rows:[{amount:'',description:'unfinished',transactionDate:'2026-12-11',counterparty:{name:'Saved party'}}],remark:'unfinished note',file:{data:'original bytes'}}};
 async function call(method,{orgId=1,kind='BANK_LEDGER',draft=id,payload=body}={}){let result;await routes.get(method+' /personal-document-drafts/:kind'+(method==='get-list'?'':'/:id'))?.({orgId,params:{kind,id:draft},query:{scope:''},body:payload},{setHeader(){},json(value){result=value;}});return result;}
 async function list(orgId=1){let result;await routes.get('get /personal-document-drafts/:kind')({orgId,params:{kind:'BANK_LEDGER'},query:{scope:''}},{setHeader(){},json(x){result=x;}});return result;}
 try{
  assert.equal((await call('put')).revision,1);assert.equal((await call('put')).revision,1);
  assert.deepEqual((await call('get')).content,body.content);
  const listed=(await list()).rows[0];assert.deepEqual(listed.summary,{party:'Saved party',date:'2026-12-11',remark:'unfinished note',lineCount:1});assert.ok(!JSON.stringify(listed).includes('original bytes'));assert.equal(listed.content,undefined);
  actor=20;assert.deepEqual((await list()).rows,[]);await assert.rejects(call('get'),/DRAFT_NOT_FOUND/);await assert.rejects(call('put'),/DRAFT_NOT_FOUND/);
  actor=10;assert.deepEqual((await list(2)).rows,[]);await assert.rejects(call('get',{orgId:2}),/DRAFT_NOT_FOUND/);
  await assert.rejects(call('get',{kind:'EXPENSE'}),/DRAFT_NOT_FOUND/);
  const next={...body,revision:1,mutationId:randomUUID(),content:{rows:[]}};
  assert.equal((await call('put',{payload:next})).revision,2);
  await assert.rejects(call('put',{payload:{...next,mutationId:randomUUID()}}),/DRAFT_REVISION_CONFLICT/);
  const removal={...next,revision:2,mutationId:randomUUID()};
  assert.equal((await call('delete',{payload:removal})).revision,3);assert.equal((await call('delete',{payload:removal})).revision,3);
  assert.deepEqual((await list()).rows,[]);await assert.rejects(call('get'),/DRAFT_NOT_FOUND/);
  await assert.rejects(call('put',{payload:{...body,mutationId:randomUUID()}}),/DRAFT_REVISION_CONFLICT/);
  const batchDraft=randomUUID(),batchContent={bulkMode:true,bulkPayeeIds:['EMP:31','EMP:32'],bulkApprovalSelections:{first:{seniorEmployeeId:20}},items:[{key:'first',payeeKey:'EMP:31',transactionCodeId:7,quantity:'1',unitPrice:'100'},{key:'second',payeeKey:'EMP:32',transactionCodeId:7,quantity:'1',unitPrice:''}],remark:'Payroll draft',evidenceFiles:[{pendingFile:{name:'payroll.pdf',data:'original file bytes'}}]};
  await call('put',{kind:'EXPENSE',draft:batchDraft,payload:{revision:0,mutationId:randomUUID(),scope:'',content:batchContent}});
  assert.deepEqual((await call('get',{kind:'EXPENSE',draft:batchDraft})).content,batchContent,'private restore preserves batch payees, row amounts, approval selections and original files');
  gates.allowed=false;await assert.rejects(list(),/DENIED/);
 }finally{await pg.close();}
});
