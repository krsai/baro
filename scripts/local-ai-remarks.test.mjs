import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {PGlite} from '@electric-sql/pglite';
import {approvalTranslationFixture} from './helpers/approval-translation-fixture.mjs';
import {financialRemarkFixture} from './helpers/financial-remark-fixture.mjs';
const require=createRequire(import.meta.url);
const {claimRemark,completeRemark,validateRemarkTranslations,registerLocalAiWorkerRoutes,registerLocalAiRemarkRoutes}=require('../backend/dist/services/localAiRemarks');
const express=require('../backend/node_modules/express');
const {createHash}=require('node:crypto');

test('durable remark queue isolates companies, preserves source/snapshots and rejects stale results',async()=>{
 const pg=new PGlite();await pg.waitReady;
 const db={
  $queryRawUnsafe:async(sql,...values)=>(await pg.query(sql,values)).rows,
  $executeRawUnsafe:async(sql,...values)=>(await pg.query(sql,values)).affectedRows,
  employee:{findFirst:async({where})=>(await pg.query('SELECT * FROM "Employee" WHERE id=$1 AND "orgId"=$2 AND status=$3',[where.id,where.orgId,where.status])).rows[0]},
  organization:{findUnique:async({where})=>{const row=(await pg.query('SELECT * FROM "Organization" WHERE id=$1',[where.id])).rows[0];return row?{...row,subscription:{status:'ACTIVE'}}:null;}},
  expenseRequest:{findFirst:async({where})=>(await pg.query('SELECT remark FROM "ExpenseRequest" WHERE id=$1 AND "orgId"=$2',[where.id,where.orgId])).rows[0]},
  changeApprovalRequest:{findFirst:async({where})=>(await pg.query('SELECT * FROM "ChangeApprovalRequest" WHERE id=$1 AND "orgId"=$2',[where.id,where.orgId])).rows[0]},
 };
 try{
  await pg.exec(`CREATE TABLE "Organization"(id int PRIMARY KEY,type text);CREATE TABLE "Employee"(id int PRIMARY KEY,"orgId" int,status text,"orgRole" text,UNIQUE(id,"orgId"));
   CREATE TABLE "ChangeApprovalRequest"(id text PRIMARY KEY,"orgId" int,reason text,menu text,UNIQUE(id,"orgId")); CREATE TABLE "ExpenseRequest"(id int PRIMARY KEY,"orgId" int,remark text,UNIQUE(id,"orgId"));
   CREATE TABLE "Invoice"(id text PRIMARY KEY,"sellerOrgId" int,snapshot jsonb,UNIQUE(id,"sellerOrgId"));
   CREATE TABLE "BankLedgerDocument"(id text PRIMARY KEY,"orgId" int,remark text,UNIQUE(id,"orgId"));
   INSERT INTO "Organization" VALUES(1,'MANUFACTURER'),(2,'MANUFACTURER');
   INSERT INTO "Employee" VALUES(11,1,'ACTIVE','ADMIN'),(22,2,'ACTIVE','ADMIN');`);
  await pg.exec(readFileSync(new URL('../backend/prisma/migrations/20261130030000_local_ai_remarks/migration.sql',import.meta.url),'utf8'));
  const globalSql=readFileSync(new URL('../backend/prisma/migrations/20261201010000_system_local_ai/migration.sql',import.meta.url),'utf8');
  await pg.exec('BEGIN;'+globalSql+'ROLLBACK;');
  assert.equal((await pg.query(`SELECT to_regclass('"SystemLocalAiConnection"') AS name`)).rows[0].name,null);
  await pg.exec(globalSql);await pg.exec(globalSql);
  await pg.exec(approvalTranslationFixture);
  await pg.exec(readFileSync(new URL('../backend/prisma/migrations/20261201060000_all_approval_translations/migration.sql',import.meta.url),'utf8'));
  // No connection means new documents do not create work or touch existing remarks.
  await pg.exec(`INSERT INTO "ExpenseRequest"(id,"orgId",remark) VALUES(1,1,'Before activation');`);
  assert.equal((await pg.query('SELECT * FROM "LocalAiRemark"')).rows.length,0);
  const token='a'.repeat(64),hash=createHash('sha256').update(token).digest('hex');
  await pg.query('INSERT INTO "SystemLocalAiConnection"(id,"tokenHash") VALUES(1,$1)',[hash]);
  await pg.exec(`INSERT INTO "ExpenseRequest"(id,"orgId",remark) VALUES(2,1,'운임 USD 100\nABC-123'),(3,2,'Company two');
   INSERT INTO "Invoice" VALUES('inv',1,'{"fields":{"notes":"Invoice original"}}');
   INSERT INTO "BankLedgerDocument" VALUES('bank',1,'Bank original');`);
  const jobs=(await pg.query('SELECT * FROM "LocalAiRemark" ORDER BY "expenseRequestId" NULLS LAST')).rows;
  assert.equal(jobs.length,4);
  await assert.rejects(pg.query('INSERT INTO "LocalAiRemark"("orgId","expenseRequestId","sourceText","sourceHash") VALUES(1,3,\'x\',md5(\'x\'))'));
  const first=await claimRemark(db,1,['OUTSOURCING_RECORD']);
  assert.equal(first.expenseRequestId,2);assert.equal(first.orgId,1);
  assert.equal(await claimRemark(db,1,['OUTSOURCING_RECORD']),null);
  const translations={ko:'운임 USD 100\nABC-123',en:'Freight USD 100\nABC-123',vi:'Cước USD 100\nABC-123'};
  await assert.rejects(completeRemark(db,2,first.id,{leaseToken:first.leaseToken,model:'test',translations}),e=>e.status===409);
  await assert.rejects(completeRemark(db,1,first.id,{leaseToken:'wrong',model:'test',translations}),e=>e.status===409);
  await completeRemark(db,1,first.id,{leaseToken:first.leaseToken,model:'test',translations});
  await assert.rejects(completeRemark(db,1,first.id,{leaseToken:first.leaseToken,model:'test',translations}),e=>e.status===409);
  assert.equal((await pg.query('SELECT remark FROM "ExpenseRequest" WHERE id=2')).rows[0].remark,first.sourceText);
  await pg.exec(`UPDATE "ExpenseRequest" SET remark='Revised' WHERE id=2;UPDATE "ExpenseRequest" SET remark='Revised' WHERE id=2;`);
  assert.equal((await pg.query('SELECT * FROM "LocalAiRemark" WHERE "expenseRequestId"=2')).rows.length,2);
  const revised=await claimRemark(db,1,['OUTSOURCING_RECORD']);
  await pg.query(`UPDATE "LocalAiRemark" SET "leaseUntil"=CURRENT_TIMESTAMP-INTERVAL '1 second' WHERE id=$1`,[revised.id]);
  const retried=await claimRemark(db,1,['OUTSOURCING_RECORD']);
  assert.equal(retried.id,revised.id);assert.notEqual(retried.leaseToken,revised.leaseToken);
  await assert.rejects(completeRemark(db,1,revised.id,{leaseToken:revised.leaseToken,model:'test',translations}),e=>e.status===409);
  await completeRemark(db,1,retried.id,{leaseToken:retried.leaseToken,errorCode:'TRANSLATION_FAILED',model:'test'});
  assert.equal((await pg.query('SELECT status FROM "LocalAiRemark" WHERE id=$1',[retried.id])).rows[0].status,'FAILED');
  await pg.exec('BEGIN; INSERT INTO "ExpenseRequest"(id,"orgId",remark) VALUES(99,1,\'Rollback\'); ROLLBACK;');
  assert.equal((await pg.query('SELECT * FROM "LocalAiRemark" WHERE "expenseRequestId"=99')).rows.length,0);
  // Exercise real HTTP machine authentication: no company id supplied by the worker is trusted.
  await pg.exec(financialRemarkFixture+readFileSync('backend/prisma/migrations/20261207010000_financial_remark_translations/migration.sql','utf8').split('CREATE OR REPLACE FUNCTION baro_financial_remark_texts')[0]);
  db.invoiceDraft={findFirst:async({where})=>(await pg.query('SELECT content FROM "InvoiceDraft" WHERE id=$1 AND "sellerOrgId"=$2',[where.id,where.sellerOrgId])).rows[0]};
  await pg.exec(`INSERT INTO "InvoiceDraft" VALUES('draft-1',1,'{"fields":{"notes":"Draft header"},"lines":[{"remark":"Draft line"}]}'),('draft-2',2,'{"fields":{"notes":"Other company"}}');
   INSERT INTO "LocalAiFinancialRemark"("orgId","invoiceDraftId","sourceText","sourceHash") VALUES(1,'draft-1','Draft header',md5('Draft header')),(1,'draft-1','Draft line',md5('Draft line')),(2,'draft-2','Other company',md5('Other company'));`);
  db.$transaction=async work=>work(db); // Single-connection HTTP fixture; production uses an advisory-locked transaction.
  await pg.exec(`CREATE TABLE "FreightJob"(id text,"orgId" int,UNIQUE(id,"orgId"));CREATE TABLE "FreightBill"(id text,"orgId" int,"jobId" text,kind text,data jsonb,UNIQUE(id,"orgId"));`);
  await pg.exec(readFileSync(new URL('../backend/prisma/migrations/20261214010000_local_ai_bill_import/migration.sql',import.meta.url),'utf8'));
  await pg.exec(readFileSync(new URL('../backend/prisma/migrations/20261222050000_shipping_document_review_queue/migration.sql',import.meta.url),'utf8'));
  await pg.exec('CREATE TABLE "ShippingDocumentRemoval"("orgId" integer,"sourceKind" text,"sourceId" text)');
  await pg.exec(readFileSync('backend/prisma/migrations/20261227010000_sr_analysis/migration.sql','utf8'));
  await pg.exec('ALTER TABLE "SrAnalysis" ADD COLUMN "sourceFile" text, ADD COLUMN "sourceJobId" text');
  await pg.exec('CREATE TABLE "WorkOrder"(id integer PRIMARY KEY,"orgId" int,"buyerOrgId" int,"sellerOrgId" int)');
  await pg.exec(readFileSync('backend/prisma/migrations/20261228040000_order_instructions/migration.sql','utf8'));
  const namesSql=readFileSync("backend/prisma/migrations/20261230010000_document_file_names/migration.sql","utf8");
  await pg.exec(namesSql.slice(0,namesSql.indexOf("CREATE OR REPLACE FUNCTION baro_reserve_name")));
  await pg.exec('CREATE TABLE "EvidenceAttachment"(id text PRIMARY KEY)');
  await pg.exec(readFileSync('backend/prisma/migrations/20261229010000_purchase_review/migration.sql','utf8'));
  const app=express();app.use(express.json());registerLocalAiWorkerRoutes(app,db,{canAccess:async()=>true});
  db.organization.findFirst=async({where})=>(await pg.query('SELECT * FROM "Organization" WHERE id=$1',[where.id])).rows[0];
  registerLocalAiRemarkRoutes(app,db,{requireSystemAdmin:async(req,res)=>{if(req.headers['x-test-system']==='yes')return true;res.status(403).json({error:'SYSTEM_ADMIN_REQUIRED'});return false;},canAccess:async()=>true,actorId:()=>11,requireOrgRole:async(req,res,options)=>{assert.equal(options.allowSystemAdmin,false);return{organization:{id:1}};}});
  app.use((error,req,res,next)=>res.status(error.status||500).json({error:error.message}));
  const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  try{
   const base=`http://127.0.0.1:${server.address().port}`;
   const call=(key)=>fetch(base+'/local-ai/worker/claim',{method:'POST',headers:{'Content-Type':'application/json','x-local-ai-token':key},body:JSON.stringify({orgId:2})});
   const visible=await fetch(base+'/local-ai/remarks/EXPENSE/2');assert.equal(visible.status,200);
   const shown=await visible.json();assert.equal(shown.sourceText,'Revised');assert.equal(shown.status,'FAILED');assert.equal(shown.translations,null);
   assert.equal((await fetch(base+'/local-ai/remarks/EXPENSE/3')).status,404);
   assert.equal((await fetch(base+'/local-ai/remarks/EXPENSE/not-a-number')).status,400);
   assert.equal((await call('invalid')).status,401);
   const draftView=await fetch(base+'/local-ai/remarks/INVOICE_DRAFT/draft-1');assert.equal(draftView.status,200);
   assert.equal((await draftView.json()).rows.length,2);
   assert.equal((await fetch(base+'/local-ai/remarks/INVOICE_DRAFT/draft-2')).status,404);
   await pg.exec(`INSERT INTO "SrAnalysis"(id,"orgId","employeeId",mime,base64,"createdAt") VALUES('test-sr',1,11,'application/pdf','JVBERi0=',now()-interval '1 minute')`);
   const srPost=(path,body)=>fetch(base+'/local-ai/worker/'+path,{method:'POST',headers:{'Content-Type':'application/json','x-local-ai-token':token},body:JSON.stringify(body)});
   const {registerOrderInstructions,attachInstructions}=require('../backend/dist/services/orderInstructions');
   const routes={};
   registerOrderInstructions({post:(p,h)=>routes[p]=h,get:(p,h)=>routes[p]=h},db,async req=>({orgId:req.orgId||1,actor:11}));
   const run=(p,request)=>routes['/orders/instructions/'+p](request,{json:x=>x,setHeader(){}});
   const docs=[];
   for(const name of ['one.xlsx','two.xlsx']){
    const data={fileName:name,base64:'UEsDBA==',analyze:name==='one.xlsx'};
    let row;
    await routes['/orders/instructions/upload']({body:data},{json:x=>{row=x;}});
    docs.push(row.id);
   }
   const instruction=(await (await srPost('claim',{capabilities:['ORDER_INSTRUCTION']})).json()).job;
   assert.equal(instruction.id,'instruction:'+docs[0]);
   assert.equal((await srPost('results/'+instruction.id,{leaseToken:instruction.leaseToken,result:{orderNumber:'T1',rows:[]}})).status,200);
   await pg.exec('INSERT INTO "WorkOrder" VALUES(99,1,2,1)');
   await attachInstructions(db,{id:99,orgId:1},1,11,docs);
   await attachInstructions(db,{id:99,orgId:1},1,11,docs,true);
   let files;
   await routes['/orders/instructions/files']({query:{order:99}},{json:x=>{files=x;},setHeader(){}});
   assert.equal(files.length,2);
   assert.equal(files[0].result.orderNumber,'T1');
   await assert.rejects(run('files/:id',{orgId:2,params:{id:docs[0]}}));
   await pg.exec(`UPDATE "OrderInstruction" SET "createdAt"=now()-interval '8 days';
    INSERT INTO "OrderInstruction"(id,"orgId","employeeId","fileName",mime,content,status,"createdAt") VALUES ('unused',1,11,'old.xls','application/vnd.ms-excel','x','ATTACHED',now()-interval '8 days')`);
   const sr=(await (await srPost('claim',{capabilities:['SR_ANALYSIS']})).json()).job;
   assert.deepEqual((await pg.query('SELECT "workOrderId" FROM "OrderInstruction"')).rows.map(r=>r.workOrderId),[99,99]);
   assert.equal(sr.id,'sr:test-sr');assert.equal(sr.base64,'JVBERi0=');
   assert.equal((await srPost('results/'+sr.id,{leaseToken:sr.leaseToken,result:{kind:'MASTER',shipper:'Agent'}})).status,200);
   assert.deepEqual((await pg.query('SELECT result FROM "SrAnalysis"')).rows[0].result,{kind:'MASTER',data:{}});
   const financial=(await (await call(token)).json()).job;assert.ok(financial.id.startsWith('financial:'));
   const finalBody={leaseToken:financial.leaseToken,translations,model:'nemotron-test'};
   const financialResult=await fetch(base+'/local-ai/worker/results/'+financial.id,{method:'POST',headers:{'Content-Type':'application/json','x-local-ai-token':token},body:JSON.stringify(finalBody)});
   assert.equal(financialResult.status,200);
   assert.equal((await pg.query('SELECT status FROM "LocalAiFinancialRemark" WHERE id=$1',[financial.id.slice(10)])).rows[0].status,'READY');
   await pg.exec(`UPDATE "InvoiceDraft" SET content='{"fields":{"notes":"Changed header"}}' WHERE id='draft-1'`);
   const changedView=await (await fetch(base+'/local-ai/remarks/INVOICE_DRAFT/draft-1')).json();
   assert.deepEqual(changedView.rows.map(row=>row.sourceText),['Changed header']);assert.equal(changedView.status,'NOT_REQUESTED');
   const response=await call(token);assert.equal(response.status,200);const {job}=await response.json();
   assert.ok(job);assert.notEqual(job.sourceText,'Company two');
   for(const [path,method] of [['connection','GET'],['connection','POST'],['connection','DELETE'],['retry','POST'],['test','POST']]){
    assert.equal((await fetch(base+'/local-ai/'+path+'?orgId=1',{method})).status,403);
   }
   assert.equal((await fetch(base+'/local-ai/test',{method:'POST',headers:{'x-test-system':'yes'}})).status,200);
   assert.equal((await pg.query('SELECT * FROM "LocalAiRemark" WHERE "orgId" IS NULL AND "testKey" IS NOT NULL')).rows.length,1);
   assert.equal((await (await call(token)).json()).job,null,'active translation holds the shared model slot');
   await pg.exec(`UPDATE "LocalAiRemark" SET "leaseUntil"=CURRENT_TIMESTAMP-INTERVAL '1 second' WHERE status='PROCESSING';UPDATE "LocalAiFinancialRemark" SET "leaseUntil"=CURRENT_TIMESTAMP-INTERVAL '1 second' WHERE status='PROCESSING'`);
   const probe=await (await call(token)).json();assert.ok(probe.job);
   const body={leaseToken:probe.job.leaseToken,translations,model:'test'};
   assert.equal((await fetch(base+'/local-ai/worker/results/'+probe.job.id,{method:'POST',headers:{'Content-Type':'application/json','x-local-ai-token':token},body:JSON.stringify(body)})).status,200);
   assert.equal((await fetch(base+'/local-ai/worker/heartbeat',{method:'POST',headers:{'x-local-ai-token':'invalid'}})).status,401);
   assert.equal((await fetch(base+'/local-ai/worker/heartbeat',{method:'POST',headers:{'x-local-ai-token':token}})).status,200);
   const connection=await (await fetch(base+'/local-ai/connection',{headers:{'x-test-system':'yes'}})).json();
   assert.equal(connection.test.model,'test');assert.ok(connection.test.elapsedSeconds>=0);
   const adminHeaders={'x-test-system':'yes'};
   const count=(data,status)=>data.counts.find(r=>r.status===status)?.count||0;
   const statusView=async()=>await (await fetch(base+'/local-ai/connection',{headers:adminHeaders})).json();
   await pg.exec(`INSERT INTO "SrAnalysis"(id,"orgId","employeeId",mime,"sourceFile",status) VALUES
    ('retry-sr',1,11,'application/pdf','JVBERi0=','FAILED'),('missing-sr',1,11,'application/pdf',NULL,'FAILED');
    INSERT INTO "OrderInstruction"(id,"orgId","employeeId","fileName",mime,content,status,"workOrderId") VALUES
    ('saved',1,11,'saved.xls','application/vnd.ms-excel','x','FAILED',99),('draft',1,11,'draft.xls','application/vnd.ms-excel','x','FAILED',NULL)`);
   assert.equal(count(await statusView(),'FAILED'),count(connection,'FAILED')+3);
   await pg.exec(`ALTER TABLE "Organization" ADD COLUMN name text DEFAULT 'Demo'`);
   const queue=(query='')=>fetch(base+'/local-ai/queue'+query,{headers:adminHeaders});
   assert.equal((await fetch(base+'/local-ai/queue')).status,403);
   assert.equal((await queue('?status=READY')).status,400);
   assert.equal((await queue('?page=-1')).status,400);
   const failed=await (await queue('?status=FAILED')).json();
   assert.equal(failed.FAILED,count(await statusView(),'FAILED'));
   assert.ok(failed.rows.every(row=>row.status==='FAILED'&&row.id!=='saved'));
   assert.equal(failed.rows.find(row=>row.id==='draft').company,'Demo');
   assert.deepEqual(Object.keys(failed.rows.find(row=>row.id==='retry-sr')).sort(),
    ['attempts','company','createdAt','errorCode','expired','id','kind','orgId','status']);
   await pg.exec(`INSERT INTO "OrderInstruction"(id,"orgId","employeeId","fileName",mime,content,status,"leaseUntil")
    SELECT 'queue-'||i,1,11,'private.xls','application/vnd.ms-excel','x',
      CASE WHEN i=0 THEN 'PROCESSING' ELSE 'PENDING' END, now()-interval '1 minute' FROM generate_series(0,26) i`);
   const first=await (await queue()).json(),next=await (await queue('?page=2')).json();
   assert.equal(first.rows.length,25);
   assert.equal(first.rows[0].status,'PROCESSING');
   assert.ok(first.rows.some(row=>row.id==='queue-0'&&row.expired));
   assert.ok(next.rows.length>0);
   assert.ok(!first.rows.some(row=>next.rows.some(other=>row.kind===other.kind&&row.id===other.id)));
   await pg.exec(`DELETE FROM "OrderInstruction" WHERE id LIKE 'queue-%'`);
   assert.equal((await fetch(base+'/local-ai/retry',{method:'POST',headers:adminHeaders})).status,200);
   assert.deepEqual((await pg.query(`SELECT status FROM "OrderInstruction" WHERE id IN ('draft','saved') ORDER BY id`)).rows.map(r=>r.status),['PENDING','FAILED']);
   assert.deepEqual((await pg.query(`SELECT status,base64 FROM "SrAnalysis" WHERE id IN ('missing-sr','retry-sr') ORDER BY id`)).rows,[{status:'FAILED',base64:null},{status:'PENDING',base64:'JVBERi0='}]);
   assert.ok(count(await statusView(),'PENDING')>=2);
   assert.ok((await (await queue('?status=PENDING')).json()).rows.some(row=>row.id==='retry-sr'));
   await pg.exec(`DELETE FROM "OrderInstruction" WHERE id IN ('draft','saved');DELETE FROM "SrAnalysis" WHERE id IN ('retry-sr','missing-sr')`);
   await pg.exec('UPDATE "SystemLocalAiConnection" SET enabled=false WHERE id=1');
   assert.equal((await call(token)).status,401);
   await pg.exec('UPDATE "SystemLocalAiConnection" SET enabled=true WHERE id=1; UPDATE "Employee" SET status=\'TERMINATED\' WHERE id=11');
   assert.equal((await call(token)).status,200);
   await pg.exec(`INSERT INTO "Organization" VALUES(3,'MANUFACTURER');INSERT INTO "ExpenseRequest"(id,"orgId",remark) VALUES(31,3,'New SaaS company');INSERT INTO "ChangeApprovalRequest" VALUES('change-3',3,'Sai Giao Dich','EXPENSE');`);
   const reason=(await pg.query('SELECT * FROM "LocalAiRemark" WHERE "changeRequestId"=\'change-3\'')).rows[0];assert.equal(reason.orgId,3);assert.equal(reason.sourceText,'Sai Giao Dich');
   assert.equal((await fetch(base+'/local-ai/remarks/CHANGE_REQUEST/change-3')).status,404);
   await assert.rejects(pg.query(`INSERT INTO "LocalAiRemark"("orgId","changeRequestId","sourceText","sourceHash") VALUES(1,'change-3','x',md5('x'))`));
   const newJob=await claimRemark(db,3,['OUTSOURCING_RECORD']);assert.ok(newJob);
   const reasonJob=await claimRemark(db,3,['OUTSOURCING_RECORD']);assert.ok(reasonJob);
   const actualReason=[newJob,reasonJob].find(row=>row.changeRequestId);await completeRemark(db,3,actualReason.id,{leaseToken:actualReason.leaseToken,translations,model:'test'});
   const stored=(await pg.query('SELECT * FROM "LocalAiRemark" WHERE id=$1',[actualReason.id])).rows[0];assert.deepEqual(stored.translations,translations);
   assert.equal((await pg.query('SELECT reason FROM "ChangeApprovalRequest" WHERE id=\'change-3\'')).rows[0].reason,'Sai Giao Dich');
  }finally{await new Promise(resolve=>server.close(resolve));}
  assert.deepEqual((await pg.query('SELECT snapshot FROM "Invoice" WHERE id=\'inv\'')).rows[0].snapshot,{fields:{notes:'Invoice original'}});
  assert.equal((await pg.query('SELECT remark FROM "BankLedgerDocument" WHERE id=\'bank\'')).rows[0].remark,'Bank original');
  // The migration is replay-safe and does not reset stored translations.
  await pg.exec(readFileSync(new URL('../backend/prisma/migrations/20261130030000_local_ai_remarks/migration.sql',import.meta.url),'utf8'));
  assert.deepEqual((await pg.query('SELECT translations FROM "LocalAiRemark" WHERE id=$1',[first.id])).rows[0].translations,translations);
 }finally{await pg.close();}
});
test('all three complete translations are required; extra output is rejected',()=>{
 for(const value of [null,[],{ko:'a',en:'b'},{ko:'a',en:'b',vi:''},{ko:'a',en:'b',vi:'c',extra:'d'}])assert.throws(()=>validateRemarkTranslations(value));
 assert.deepEqual(validateRemarkTranslations({ko:'a',en:'b',vi:'c'}),{ko:'a',en:'b',vi:'c'});
});
