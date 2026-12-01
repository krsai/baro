import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {PGlite} from '@electric-sql/pglite';
import {approvalTranslationFixture} from './helpers/approval-translation-fixture.mjs';
const require=createRequire(import.meta.url);
const {claimRemark,completeRemark}=require('../backend/dist/services/localAiRemarks');
const {readApprovalTranslations,authorizeApprovalTranslation}=require('../backend/dist/services/approvalTranslations');
const migration=name=>readFileSync(`backend/prisma/migrations/${name}/migration.sql`,'utf8');

test('every approval family queues remarks and request/decision reasons without changing originals',async()=>{
 const pg=new PGlite();await pg.waitReady;
 const db={$queryRawUnsafe:async(sql,...values)=>(await pg.query(sql,values)).rows,$executeRawUnsafe:async(sql,...values)=>(await pg.query(sql,values)).affectedRows};
 try{
  await pg.exec(`CREATE TABLE "Organization"(id int PRIMARY KEY);INSERT INTO "Organization" VALUES(1),(2);
   CREATE TABLE "Employee"(id int PRIMARY KEY,"orgId" int,status text,"orgRole" text,UNIQUE(id,"orgId"));
   CREATE TABLE "ExpenseRequest"(id int PRIMARY KEY,"orgId" int,remark text,UNIQUE(id,"orgId"));
   CREATE TABLE "Invoice"(id text PRIMARY KEY,"sellerOrgId" int,snapshot jsonb,UNIQUE(id,"sellerOrgId"));
   CREATE TABLE "BankLedgerDocument"(id text PRIMARY KEY,"orgId" int,remark text,UNIQUE(id,"orgId"));
   CREATE TABLE "ChangeApprovalRequest"(id text PRIMARY KEY,"orgId" int,reason text,menu text,payload jsonb,"beforeSnapshot" jsonb,"decisionReason" text,UNIQUE(id,"orgId"));`);
  await pg.exec(migration('20261130030000_local_ai_remarks'));
  await pg.exec(migration('20261201010000_system_local_ai'));
  await pg.exec(approvalTranslationFixture);
  const sql=migration('20261201060000_all_approval_translations');
  await pg.exec('BEGIN;'+sql+'ROLLBACK;');await pg.exec(sql);await pg.exec(sql);
  await pg.exec(`INSERT INTO "WorkTimeRequest" VALUES('old',1,'Before activation');`);
  assert.equal((await pg.query('SELECT count(*)::int n FROM "LocalAiRemark"')).rows[0].n,0);
  await pg.exec(`INSERT INTO "SystemLocalAiConnection"(id,"tokenHash") VALUES(1,'test');
   INSERT INTO "ExpenseRequest"(id,"orgId",remark) VALUES(1,1,'Expense remark');
   INSERT INTO "ExpenseApprovalDecision" VALUES('expense-decision',1,1,1,'Expense rejection');
   INSERT INTO "ChangeApprovalRequest" VALUES('change',1,'Change reason','BANK_LEDGER','{"rows":[{"remark":"Pending bank remark"}]}','{"document":{"remark":"Original remark"}}',NULL);
   INSERT INTO "ChangeApprovalDecision" VALUES('change-decision',1,'change','Change rejection');
   INSERT INTO "ExpenseDeletionRequest" VALUES('delete',1,'Delete reason','Deletion rejection','{"document":{"remark":"Deletion snapshot remark"}}');
   INSERT INTO "WorkTimeRequest" VALUES('leave',1,'Leave reason'),('leave-other',2,'Other company leave');
   INSERT INTO "WorkTimeDecision" VALUES('leave-decision',1,'leave','Leave rejection');
   INSERT INTO "InventoryMovement" VALUES('movement',1,'Inventory remark');
   INSERT INTO "InventoryApprovalRequest" VALUES('inventory',1,'movement');
   INSERT INTO "MaterialRegistrationRequest" VALUES('material',1,'{"note":"Material note","typeText":"Do not translate identity"}');
   INSERT INTO "MaterialRegistrationStep" VALUES('material',1,0,'{"reason":"Material rejection"}');`);
  const expected={EXPENSE_REQUEST:['1',['Expense remark','Expense rejection']],CHANGE_APPROVAL:['change',['Change reason','Pending bank remark','Original remark','Change rejection']],EXPENSE_DELETION:['delete',['Delete reason','Deletion rejection','Deletion snapshot remark']],WORK_TIME:['leave',['Leave reason','Leave rejection']],INVENTORY:['inventory',['Inventory remark']],MATERIAL:['material',['Material note','Material rejection']]};
  for(const [kind,[id,texts]] of Object.entries(expected)){
   const rows=await readApprovalTranslations(db,1,kind,id);
   assert.deepEqual(rows.map(row=>row.sourceText).sort(),texts.sort(),kind);
   assert.ok(rows.every(row=>row.status==='PENDING'));
   assert.deepEqual(await readApprovalTranslations(db,2,kind,id),[]);
  }
  assert.equal(await claimRemark(db,1,[]),null);
  let count=0,job;
  const features=['OUTSOURCING_RECORD','BANK_LEDGER','INVOICE','WORK_TIME','INVENTORY_MOVEMENTS','INVENTORY_MATERIALS'];
  while(job=await claimRemark(db,1,features)){
   await completeRemark(db,1,job.id,{leaseToken:job.leaseToken,model:'local-test',translations:{ko:'KO '+job.sourceText,en:'EN '+job.sourceText,vi:'VI '+job.sourceText}});count++;
  }
  assert.equal(count,14);
  assert.equal((await readApprovalTranslations(db,1,'WORK_TIME','leave'))[0].status,'READY');
  // Business transactions commit without an AI process, including while another
  // translation is in flight. No network/model call is part of these saves.
  await pg.exec(`BEGIN;INSERT INTO "WorkTimeRequest" VALUES('slow-ai',1,'Slow AI original');COMMIT;`);
  assert.equal((await pg.query(`SELECT reason FROM "WorkTimeRequest" WHERE id='slow-ai'`)).rows[0].reason,'Slow AI original');
  assert.equal((await readApprovalTranslations(db,1,'WORK_TIME','slow-ai'))[0].status,'PENDING');
  const slow=await claimRemark(db,1,features);assert.equal(slow.workTimeRequestId,'slow-ai');
  await pg.exec(`BEGIN;INSERT INTO "WorkTimeRequest" VALUES('during-ai',1,'Saved while AI is busy');COMMIT;`);
  assert.equal((await readApprovalTranslations(db,1,'WORK_TIME','slow-ai'))[0].status,'PROCESSING');
  assert.equal((await pg.query(`SELECT reason FROM "WorkTimeRequest" WHERE id='during-ai'`)).rows[0].reason,'Saved while AI is busy');
  await completeRemark(db,1,slow.id,{leaseToken:slow.leaseToken,model:'timeout-test',errorCode:'TRANSLATION_FAILED'});
  assert.equal((await readApprovalTranslations(db,1,'WORK_TIME','slow-ai'))[0].status,'FAILED');
  assert.equal((await pg.query(`SELECT reason FROM "WorkTimeRequest" WHERE id='slow-ai'`)).rows[0].reason,'Slow AI original');
  await pg.query(`UPDATE "LocalAiRemark" SET status='PENDING',attempts=0,"leaseToken"=NULL,"leaseUntil"=NULL,"errorCode"=NULL WHERE id=$1`,[slow.id]);
  const retry=await claimRemark(db,1,features);assert.equal(retry.id,slow.id);
  await completeRemark(db,1,retry.id,{leaseToken:retry.leaseToken,model:'retry-test',translations:{ko:'재시도 번역',en:'Retry translation',vi:'Bản dịch thử lại'}});
  assert.equal((await readApprovalTranslations(db,1,'WORK_TIME','slow-ai'))[0].status,'READY');
  assert.equal((await pg.query(`SELECT reason FROM "WorkTimeRequest" WHERE id='slow-ai'`)).rows[0].reason,'Slow AI original');
  await pg.exec(`UPDATE "WorkTimeRequest" SET reason='Changed leave reason' WHERE id='leave'`);
  assert.ok(!(await readApprovalTranslations(db,1,'WORK_TIME','leave')).some(row=>row.sourceText==='Leave reason'));
  assert.equal((await pg.query(`SELECT status FROM "LocalAiRemark" WHERE "sourceText"='Leave reason'`)).rows[0].status,'READY');
  await assert.rejects(pg.exec(`DELETE FROM "LocalAiRemark" WHERE "sourceText"='Leave reason'`),/LOCAL_AI_HISTORY_PRESERVED/);
  await assert.rejects(pg.exec(`UPDATE "LocalAiRemark" SET "sourceText"='forged',"sourceHash"=md5('forged') WHERE "sourceText"='Leave reason'`),/LOCAL_AI_SOURCE_IMMUTABLE/);
  await pg.exec(`BEGIN;INSERT INTO "WorkTimeRequest" VALUES('rollback',1,'Rollback reason');ROLLBACK;`);
  assert.equal((await pg.query(`SELECT count(*)::int n FROM "LocalAiRemark" WHERE "sourceText"='Rollback reason'`)).rows[0].n,0);
  await assert.rejects(pg.query(`INSERT INTO "LocalAiRemark"("orgId","workTimeRequestId","sourceText","sourceHash") VALUES(2,'leave','x',md5('x'))`));
  assert.equal((await pg.query(`SELECT remark FROM "ExpenseRequest" WHERE id=1`)).rows[0].remark,'Expense remark');
  assert.equal((await pg.query(`SELECT payload->>'typeText' value FROM "MaterialRegistrationRequest" WHERE id='material'`)).rows[0].value,'Do not translate identity');
 }finally{await pg.close();}
});

test('approval translation authorization reuses parent participant checks',async()=>{
 const db={employee:{findFirst:async()=>null},systemSetting:{findUnique:async()=>null},organization:{findUnique:async()=>({type:'MANUFACTURER'})},$queryRawUnsafe:async()=>[]};
 for(const kind of ['EXPENSE_REQUEST','CHANGE_APPROVAL','EXPENSE_DELETION','WORK_TIME','INVENTORY','MATERIAL']){
  await assert.rejects(authorizeApprovalTranslation(db,1,999,kind,'missing'),error=>[403,404].includes(error.status),kind);
 }
});

test('a WORKER can read their own leave translations but cannot read another employee request',async()=>{
 const db={
  employee:{findFirst:async({where})=>({id:where.id,orgId:1,status:'ACTIVE',orgRole:'WORKER'})},
  organization:{findUnique:async()=>({type:'MANUFACTURER'})},
  systemSetting:{findUnique:async({where})=>where.key==='ROLE_ACCESS_POLICY'?{value:{MANUFACTURER:{WORKER:['WORK_TIME']}}}:null},
  payrollSnapshot:{findMany:async()=>[]},
  workTimeRequest:{findFirst:async()=>({id:'own',orgId:1,employeeId:7,drafterId:7,status:'PENDING',kind:'ANNUAL',startDate:'2026-12-02',endDate:'2026-12-02',reason:'Leave reason',employee:{id:7},drafter:{id:7},policy:{},days:[],steps:[],decisions:[]})},
 };
 await authorizeApprovalTranslation(db,1,7,'WORK_TIME','own');
 await assert.rejects(authorizeApprovalTranslation(db,1,8,'WORK_TIME','own'),error=>error.status===404);
});
