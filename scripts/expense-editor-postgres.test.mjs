import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {createRequire} from 'node:module';
import {PrismaClient} from '../backend/node_modules/@prisma/client/default.js';
const require=createRequire(import.meta.url);
const {loadExpenseEditorSource,expenseEditorForm,saveExpenseEditor}=require('../backend/dist/services/expenseRequestEditor.js');
const {registerExpenseRequest}=require('../backend/dist/services/expenseRequest.js');
const base=process.env.INVOICE_TEST_DATABASE_URL;
if(!base)throw Error('INVOICE_TEST_DATABASE_URL must target dedicated local PostgreSQL');
const url=new URL(base);if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw Error('Refusing non-local PostgreSQL');
const adminUrl=new URL(url);adminUrl.pathname='/postgres';adminUrl.search='';
const name=`expense_test_${randomUUID().replaceAll('-','')}`;url.pathname=`/${name}`;url.search='';
const admin=new PrismaClient({datasources:{db:{url:adminUrl.toString()}}}),db=new PrismaClient({datasources:{db:{url:url.toString()}}});
const backend=path.resolve('backend'),env={...process.env,DATABASE_URL:url.toString(),DIRECT_URL:url.toString()};
const key=()=>randomUUID();let count=0;
const check=async(label,run)=>{await run();console.log(`PASS ${++count}: ${label}`);};
// Exercise today's complete schema. The previous fixture combined 2026-10 SQL
// with current service code and failed on missing later functions/tables before
// reaching its editor checks. Historical source-preservation regressions remain
// in expense-request-editor.test.mjs; this suite verifies native DB integration.
const {currentPostgresSchema}=await import('./helpers/current-postgres-schema.mjs');
const {seedChangeApproval}=await import('./helpers/change-approval-fixture.mjs');
const {currentExpenseInput}=await import('./helpers/ready-evidence.mjs');
const {requestChangeApproval,decideChangeApproval}=require('../backend/dist/services/changeApprovals.js');
try{
 await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
 currentPostgresSchema(backend,env);
 const s=await seedChangeApproval(db),orgId=s.company.id,actor=s.people.admin;
 const originalInput=currentExpenseInput(s,{clientKey:key(),requestDate:'2026-12-01',partnerOrgId:s.vendor.id,remark:'Native expense review',items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'2',unitPrice:'50',vatRate:'0',details:{reference:'Native expense'}}]});
 let document;
 const form=async()=>expenseEditorForm(await loadExpenseEditorSource(db,orgId,'request',String(document.id)));
 await check('current schema creates a real NAS-backed expense with actual financial FKs',async()=>{
  document=await db.$transaction(tx=>registerExpenseRequest(tx,orgId,actor.id,originalInput),{isolationLevel:'Serializable'});
  assert.equal(document.items.length,1);assert.equal(String(document.items[0].amount),'100');
  assert.equal(document.items[0].expenseRequestId,document.id);assert.equal(document.items[0].partnerOrgId,s.vendor.id);
  assert.ok(document.managementNumber);assert.equal(document.evidenceFiles[0].attachmentId,s.expenseEvidence.attachmentId);
 });
 await check('same registration retry returns the same document, items and number',async()=>{
  const repeated=await db.$transaction(tx=>registerExpenseRequest(tx,orgId,actor.id,originalInput),{isolationLevel:'Serializable'});
  assert.equal(repeated.id,document.id);assert.equal(repeated.managementNumber,document.managementNumber);
  assert.equal(repeated.items[0].id,document.items[0].id);
  assert.equal(await db.expenseRequest.count({where:{orgId,clientKey:originalInput.clientKey}}),1);
 });
 await check('changed retry payload cannot overwrite the saved document',async()=>{
  await assert.rejects(db.$transaction(tx=>registerExpenseRequest(tx,orgId,actor.id,{...originalInput,remark:'Changed retry'})),/RETRY_MISMATCH/);
  assert.equal((await db.expenseRequest.findUnique({where:{id:document.id}})).remark,document.remark);
 });
 await check('editor restores saved evidence, schedule, amounts and item identities',async()=>{
  const loaded=await form();assert.equal(loaded.managementNumber,document.managementNumber);
  assert.equal(loaded.scheduledPaymentDate,originalInput.scheduledPaymentDate);assert.equal(loaded.partnerOrgId,s.vendor.id);
  assert.equal(loaded.items[0].itemId,document.items[0].id);assert.equal(String(loaded.items[0].quantity),'2');
  assert.equal(loaded.evidenceFiles[0].attachmentId,s.expenseEvidence.attachmentId);assert.ok(loaded.revision);
 });
 await check('foreign company cannot read the source or its expense evidence',async()=>{
  await assert.rejects(loadExpenseEditorSource(db,s.other.id,'request',String(document.id)),/NOT_FOUND/);
 });
 await check('stale editor revision leaves the document and audit history unchanged',async()=>{
  const loaded=await form(),before=await db.expenseRequest.findUnique({where:{id:document.id}}),audits=await db.expenseRequestAudit.count();
  await assert.rejects(db.$transaction(tx=>saveExpenseEditor(tx,orgId,actor.id,'request',String(document.id),{...loaded,clientKey:key(),revision:'stale',remark:'Forbidden stale edit'})),/EXPENSE_REQUEST_CHANGED/);
  assert.deepEqual(await db.expenseRequest.findUnique({where:{id:document.id}}),before);assert.equal(await db.expenseRequestAudit.count(),audits);
 });
 await check('invalid later line rolls back the header, costs and reserved document number',async()=>{
  const counts=await Promise.all([db.expenseRequest.count(),db.partnerTransactionCost.count(),db.expenseRequestAudit.count()]);
  const reservations=await db.$queryRawUnsafe('SELECT count(*)::integer AS count FROM "CompanyDocumentNumberReservation"');
  await assert.rejects(db.$transaction(tx=>registerExpenseRequest(tx,orgId,actor.id,{...originalInput,clientKey:key(),items:[originalInput.items[0],{...originalInput.items[0],transactionCodeId:2147483647}]})));
  assert.deepEqual(await Promise.all([db.expenseRequest.count(),db.partnerTransactionCost.count(),db.expenseRequestAudit.count()]),counts);
  assert.deepEqual(await db.$queryRawUnsafe('SELECT count(*)::integer AS count FROM "CompanyDocumentNumberReservation"'),reservations);
 });
 await check('an actual change approval updates one source and preserves its author, number and attachments',async()=>{
  const before=await db.expenseRequest.findUnique({where:{id:document.id}}),loaded=await form();
  const body={menu:'EXPENSE',operation:'UPDATE',sourceKind:'request',sourceId:String(document.id),reason:'Correct native expense',clientKey:key(),payload:{...loaded,clientKey:key(),remark:'Reviewed native expense',items:loaded.items.map(item=>({...item,quantity:'3'}))}};
  const changed=await requestChangeApproval(db,orgId,actor.id,body);
  if(changed.status==='PENDING'){
   const pending=await db.changeApprovalRequest.findUnique({where:{id:changed.id},include:{steps:true}});
   for(const step of pending.steps.sort((a,b)=>a.position-b.position))await decideChangeApproval(db,orgId,step.employeeId,changed.id,{decision:'APPROVED'});
  }
  const after=await db.expenseRequest.findUnique({where:{id:document.id},include:{items:true}});
  assert.equal(after.remark,'Reviewed native expense');assert.equal(after.createdByEmployeeId,before.createdByEmployeeId);
  assert.equal(after.managementNumber,before.managementNumber);assert.deepEqual(after.evidenceFiles,before.evidenceFiles);
  assert.equal(after.items[0].id,document.items[0].id);assert.equal(String(after.items[0].amount),'150');
  const again=await requestChangeApproval(db,orgId,actor.id,body);assert.equal(again.id,changed.id);
  assert.equal((await db.expenseRequest.findUnique({where:{id:document.id}})).version,after.version);
 });
 await check('rejected direct source mutation cannot bypass expense approval and audit guards',async()=>{
  const before=await db.expenseRequest.findUnique({where:{id:document.id}});
  await assert.rejects(db.expenseRequest.update({where:{id:document.id},data:{remark:'Unapproved mutation'}}));
  assert.deepEqual(await db.expenseRequest.findUnique({where:{id:document.id}}),before);
 });
 console.log(`Expense editor PostgreSQL passed ${count} current-schema scenarios.`);
}finally{
 await db.$disconnect();await admin.$executeRawUnsafe('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1',name).catch(()=>{});
 await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}"`);await admin.$disconnect();
}
