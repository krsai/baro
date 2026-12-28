import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {companyNumberFixture as fixture} from './helpers/company-number-fixture.mjs';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {readyEvidence} from './helpers/ready-evidence.mjs';
import {documentNumberError} from '../frontend/src/constants/documentNumber.js';
const require=createRequire(import.meta.url);
const migration=await readFile('backend/prisma/migrations/20261129040000_company_document_numbers/migration.sql','utf8')+'\n'+await readFile('backend/prisma/migrations/20261129050000_document_number_continuity/migration.sql','utf8');
const {allocateDocumentNumber}=require('../backend/dist/services/documentNumber');
const {registerExpenseRequest}=require('../backend/dist/services/expenseRequest');
const {retryEditTransaction}=require('../backend/dist/utils/editRevision');
test('company/type/month format, VN rollover, legacy/manual collisions, deletion, rollback, exhaustion and migration retry',async()=>{
 const f=await fixture(),{pg,query,allocate}=f;
 try{
  for(const kind of ['INV','EXP','PAY','JOB','DSP','BNK'])assert.equal(await allocate(1,kind),`DEXL-${kind}-2611001`);
  assert.equal(await allocate(2,'INV'),'BRVN-INV-2611001');
  assert.equal(await allocate(1,'INV','','2026-11-30T17:00:00Z'),'DEXL-INV-2612001');
  assert.equal(await allocate(1,'INV','','2026-12-31T17:00:00Z'),'DEXL-INV-2701001');
  assert.equal(await allocate(1,'INV','CUSTOM/REF'),'CUSTOM/REF');
  await assert.rejects(allocate(1,'INV','custom/ref'),/ALREADY_EXISTS/);
  await assert.rejects(allocate(1,'INV','inv-2026-000001'),/ALREADY_EXISTS/);
  await assert.rejects(allocate(1,'EXP','EXP-000001'),/ALREADY_EXISTS/);
  assert.equal(await allocate(2,'INV','CUSTOM/REF'),'CUSTOM/REF');
  await allocate(1,'INV','DEXL-INV-2611002');
  assert.equal(await allocate(1,'INV'),'DEXL-INV-2611003');
  await pg.exec('BEGIN');assert.equal(await allocate(1,'EXP'),'DEXL-EXP-2611002');await pg.exec('ROLLBACK');
  assert.equal(await allocate(1,'EXP'),'DEXL-EXP-2611002');
  await query('INSERT INTO "FreightJob" VALUES($1,$2,$3)','deleted',1,'DEXL-JOB-2611001');
  await pg.exec('DELETE FROM "FreightJob"');assert.equal(await allocate(1,'JOB'),'DEXL-JOB-2611002');
  await assert.rejects(allocate(1,'JOB','DEXL-JOB-2611001'),/ALREADY_EXISTS/);
  await assert.rejects(pg.exec('DELETE FROM "CompanyDocumentNumberReservation"'),/IMMUTABLE/);
  await assert.rejects(pg.exec('UPDATE "CompanyDocumentNumberCounter" SET "lastNumber"=1'),/IMMUTABLE/);
  await assert.rejects(allocate(3,'INV'),/PREFIX_REQUIRED/);
  await assert.rejects(allocate(1,'BAD'),/INVALID_DOCUMENT_NUMBER/);
  await query('UPDATE "CompanyDocumentNumberCounter" SET "lastNumber"=998 WHERE "orgId"=1 AND kind=\'DSP\'');
  assert.equal(await allocate(1,'DSP'),'DEXL-DSP-2611999');
  await assert.rejects(allocate(1,'DSP'),/EXHAUSTED/);
  assert.equal(await allocate(1,'DSP','','2026-12-01T00:00:00Z'),'DEXL-DSP-2612001');
  const before=await query('SELECT * FROM "CompanyDocumentNumberReservation" ORDER BY number');
  await pg.exec(migration);
  assert.deepEqual(await query('SELECT * FROM "CompanyDocumentNumberReservation" ORDER BY number'),before);
  assert.deepEqual((await query('SELECT * FROM "Invoice"'))[0],{id:'old',sellerOrgId:1,invoiceNumber:'INV-2026-000001',snapshot:{number:'INV-2026-000001'}});
  assert.equal(await allocate(1,'INV'),'DEXL-INV-2611004');
 }finally{await pg.close();}
});
test('real TypeScript allocator uses issuance month, maps errors and preserves manual validation',async()=>{
 const {pg,query}=await fixture();try{
  const tx={$queryRawUnsafe:query};
  const expected=(await query("SELECT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh','YYMM') AS period"))[0].period;
  assert.equal(await allocateDocumentNumber(tx,1,'INV','2020-01-01',''),`DEXL-INV-${expected}001`);
  assert.equal(await allocateDocumentNumber(tx,1,'EXP','2027-01-01',''),`DEXL-EXP-${expected}001`);
  await assert.rejects(allocateDocumentNumber(tx,3,'INV','2026-01-01',''),e=>e.status===409&&e.message==='DOCUMENT_NUMBER_PREFIX_REQUIRED');
  await assert.rejects(allocateDocumentNumber(tx,1,'EXP','2026-01-01','bad\nnumber'),/INVALID_DOCUMENT_NUMBER/);
 }finally{await pg.close();}
});
test('new numbers continue after the highest existing/manual suffix, stay globally unique and retain deleted reservations',async()=>{
 const {pg,query,allocate}=await fixture();try{
  await query('INSERT INTO "Invoice" VALUES($1,$2,$3,$4)','existing',1,'DEXL-INV-2611015','{"number":"DEXL-INV-2611015"}');
  const original=await query('SELECT * FROM "Invoice" ORDER BY id');
  assert.equal(await allocate(1,'INV'),'DEXL-INV-2611016');
  assert.equal(await allocate(1,'INV','DEXL-INV-2611030'),'DEXL-INV-2611030');
  assert.equal(await allocate(1,'INV'),'DEXL-INV-2611031');
  await assert.rejects(allocate(2,'EXP','dexl-inv-2611016'),/ALREADY_EXISTS/);
  await assert.rejects(query('INSERT INTO "CompanyDocumentNumberReservation"("orgId",kind,number) VALUES(2,\'EXP\',\'dexl-inv-2611016\')'),/global_key/);
  await query('INSERT INTO "FreightDispatch" VALUES($1,$2,$3)','foreign-manual',2,'DEXL-INV-2611040');
  assert.equal(await allocate(1,'INV'),'DEXL-INV-2611041');
  await pg.exec('DELETE FROM "FreightDispatch"');
  assert.equal(await allocate(1,'INV'),'DEXL-INV-2611042');
  await pg.exec('BEGIN');assert.equal(await allocate(1,'INV'),'DEXL-INV-2611043');await pg.exec('ROLLBACK');
  assert.equal(await allocate(1,'INV'),'DEXL-INV-2611043');
  assert.deepEqual(await query('SELECT * FROM "Invoice" ORDER BY id'),original);
  await pg.exec(migration);assert.equal(await allocate(1,'INV'),'DEXL-INV-2611044');
  await query('INSERT INTO "FreightJob" VALUES($1,$2,$3)','last',1,'DEXL-JOB-2611999');
  await assert.rejects(allocate(1,'JOB'),/EXHAUSTED/);
  const duplicates=await query('SELECT lower(number),count(*) FROM "CompanyDocumentNumberReservation" GROUP BY lower(number) HAVING count(*)>1');
  assert.deepEqual(duplicates,[]);
 }finally{await pg.close();}
});
test('migration refuses existing canonical duplicates without renumbering or deleting history',async()=>{
 const {pg,query}=await fixture();try{
  await pg.exec('DROP INDEX "CompanyDocumentNumberReservation_global_key"');
  await pg.exec(`INSERT INTO "CompanyDocumentNumberReservation"("orgId",kind,number) VALUES(1,'INV','DEXL-INV-2611015'),(2,'EXP','dexl-inv-2611015')`);
  const original=await query('SELECT * FROM "CompanyDocumentNumberReservation" ORDER BY "orgId"');
  await assert.rejects(pg.exec('BEGIN;'+migration+'COMMIT;'),/unique index|duplicat/i);
  await pg.exec('ROLLBACK');
  assert.deepEqual(await query('SELECT * FROM "CompanyDocumentNumberReservation" ORDER BY "orgId"'),original);
 }finally{await pg.close();}
});
test('bank trigger retains final approval guard and one BNK number; legacy sidecars share the monthly series',async()=>{
 const {pg,query}=await fixture();try{
  await pg.exec('CREATE TRIGGER "LedgerDocument_insert_guard" BEFORE INSERT ON "BankLedgerDocument" FOR EACH ROW EXECUTE FUNCTION baro_ledger_document_insert()');
  await assert.rejects(pg.exec(`INSERT INTO "BankLedgerDocument" VALUES('blocked',1,'','2020-01-01',NULL,'[]')`),/CHANGE_APPROVAL_REQUIRED/);
  await pg.exec(`INSERT INTO "ChangeApprovalRequest" VALUES('approved',1,'BANK_LEDGER','CREATE','APPROVED',7,'{"documentVersion":"1","evidenceFiles":[],"rows":[{"transactionDate":"2020-01-01"}]}');
   BEGIN; SELECT set_config('baro.change_request_id','approved',true),set_config('baro.change_approver','7',true);
   INSERT INTO "BankLedgerDocument" VALUES('new',1,'','2020-01-01',NULL,'[]'); COMMIT;`);
  const number=(await query('SELECT "managementNumber" AS number FROM "BankLedgerDocument"'))[0].number;
  assert.match(number,/^DEXL-BNK-\d{4}001$/);
  await pg.exec(`SELECT baro_assign_ledger_number('legacy-path',1,'2020-01-01','AUTO',NULL)`);
  const identity=(await query('SELECT * FROM "BankLedgerManagementNumber"'))[0];
  assert.equal(identity.managementNumber,number.slice(0,-3)+'002');assert.equal(identity.year,2020);
  await pg.exec(`SELECT baro_assign_ledger_number('legacy-path',1,'2020-01-01','AUTO',NULL)`);
  assert.equal((await query('SELECT count(*)::int AS n FROM "CompanyDocumentNumberReservation"'))[0].n,2);
 }finally{await pg.close();}
});
test('expense registration stores the new number with real evidence and retries once; failed item rolls back number and reservation',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.junior.id;
  const body={approvalSelection:{requestReason:'Approve expense'},partnerOrgId:s.vendor.id,scheduledPaymentDate:'2026-12-15',automaticRequestDate:true,clientKey:randomUUID(),remark:'Numbered expense',evidenceFiles:[await readyEvidence(db,org,actor)],items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'10',vatRate:'0',details:{}}]};
  const save=input=>db.$transaction(tx=>registerExpenseRequest(tx,org,actor,input));
  const doc=await save(body);assert.match(doc.managementNumber,/^TEST-EXP-\d{4}001$/);
  assert.equal((await save(body)).id,doc.id);
  const reservations=()=>db.$queryRawUnsafe('SELECT * FROM "CompanyDocumentNumberReservation" ORDER BY number');
  const before=await reservations();assert.equal(before.length,1);
  await assert.rejects(save({...body,clientKey:randomUUID(),items:[...body.items,{...body.items[0],transactionCodeId:999999}]}));
  assert.deepEqual(await reservations(),before);assert.equal(await db.expenseRequest.count(),1);
  const next=await save({...body,clientKey:randomUUID()});assert.equal(next.managementNumber,doc.managementNumber.slice(0,-3)+'002');
 }finally{await f.close();}
});
test('issuance failures have explicit messages in every supported language',()=>{
 for(const language of ['ko','en','vi']){
  const prefix=documentNumberError('DOCUMENT_NUMBER_PREFIX_REQUIRED',language),exhausted=documentNumberError('DOCUMENT_NUMBER_EXHAUSTED',language);
  assert.ok(prefix?.length>20);assert.match(exhausted,/999/);assert.notEqual(prefix,exhausted);
 }
});
test('raw SQL numbering serialization/deadlock conflicts retry the entire transaction; business errors do not retry',async()=>{
 for(const code of ['40001','40P01']){
  let attempts=0,bodyRuns=0;
  const db={$transaction:async run=>{attempts++;const result=await run({});if(attempts===1)throw Object.assign(new Error('SQL conflict'),{code:'P2010',meta:{code}});return result;}};
  assert.equal(await retryEditTransaction(db,async()=>{bodyRuns++;return 'saved';}),'saved');
  assert.equal(attempts,2);assert.equal(bodyRuns,2);
 }
 let attempts=0;const conflict=Object.assign(new Error('SQL conflict'),{code:'P2010',meta:{code:'40001'}});
 await assert.rejects(retryEditTransaction({$transaction:async()=>{attempts++;throw conflict;}},async()=>{},30000,3),e=>e.status===409&&e.message.startsWith('STALE_EDIT'));
 assert.equal(attempts,3);
 attempts=0;await assert.rejects(retryEditTransaction({$transaction:async()=>{attempts++;throw Object.assign(new Error('DOCUMENT_NUMBER_EXHAUSTED'),{status:409});}},async()=>{}),/EXHAUSTED/);
 assert.equal(attempts,1);
});
