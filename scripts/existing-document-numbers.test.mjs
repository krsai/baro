import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {prismaPGlite} from './helpers/prisma-pglite.mjs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {randomUUID} from 'node:crypto';
const require=createRequire(import.meta.url);
const {inspect,renumber}=require('../backend/scripts/lib/document-number-maintenance');
async function fixture(){
 const f=await prismaPGlite();
 await f.pg.exec(`CREATE TABLE "Organization"(id int PRIMARY KEY,code text);
 INSERT INTO "Organization" VALUES(1,'BARO'),(2,'DEXL'),(3,'THES');
 CREATE TABLE "Invoice"(id text PRIMARY KEY,"sellerOrgId" int,"invoiceNumber" text,"issuedAt" timestamp,snapshot jsonb,total numeric,UNIQUE("sellerOrgId","invoiceNumber"));
 CREATE TABLE "ExpenseRequest"(id serial PRIMARY KEY,"orgId" int,"managementNumber" text,"createdAt" timestamp,version int,amount numeric,UNIQUE("orgId","managementNumber"));
 CREATE TABLE "PayrollPayableDocument"(id text PRIMARY KEY,"orgId" int,"managementNumber" text,"createdAt" timestamp,snapshot jsonb);
 CREATE TABLE "FreightJob"(id text PRIMARY KEY,"orgId" int,number text,"createdAt" timestamp,data jsonb,version int);
 CREATE TABLE "FreightDispatch"(id text PRIMARY KEY,"orgId" int,number text,"createdAt" timestamp,data jsonb);
 CREATE TABLE "BankLedgerDocument"(id text PRIMARY KEY,"orgId" int,"managementNumber" text,"createdAt" timestamp,snapshot jsonb);
 CREATE TABLE "BankLedgerEntry"(id text PRIMARY KEY,"orgId" int,"createdAt" timestamp,amount numeric,"documentId" text);
 CREATE TABLE "BankLedgerManagementNumber"("entryId" text PRIMARY KEY,"orgId" int,"managementNumber" text,"originalRow" jsonb,year int,sequence int,origin text);
 CREATE TABLE "Proof"(id int PRIMARY KEY,"invoiceId" text REFERENCES "Invoice"(id),amount numeric);
 INSERT INTO "Invoice" VALUES('invoice',1,'INV-2026-000001','2026-10-31 17:00:00','{"fields":{"number":"INV-2026-000001"},"accounts":["001"]}',9999999999999999.0001);
 INSERT INTO "Proof" VALUES(1,'invoice',9999999999999999.0001);
 INSERT INTO "ExpenseRequest" VALUES(1,1,NULL,'2026-11-01',7,12.3456),(2,1,'EXP-2026-000002','2026-11-02',2,100),(3,3,'KEEP','2026-11-01',1,300);
 INSERT INTO "PayrollPayableDocument" VALUES('pay',1,'PAY-2026-000001','2026-11-01','{"net":"100"}');
 INSERT INTO "FreightJob" VALUES('job',2,'JOB-000001','2026-11-01','{"shipper":"Original"}',3);
 INSERT INTO "FreightDispatch" VALUES('dispatch',2,'DSP-ABC','2026-11-01','{}');
 INSERT INTO "BankLedgerDocument" VALUES('document',1,'BNK-2026-000001','2026-11-01','{"proof":"original"}');
 INSERT INTO "BankLedgerEntry" VALUES('legacy',2,'2026-11-01',20,NULL);
 INSERT INTO "BankLedgerManagementNumber" VALUES('legacy',2,'BNK-2026-000001','{"original":"unchanged"}',2026,1,'BACKFILL');
 CREATE FUNCTION prevent_change() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'DOCUMENT_LOCKED'; END $$;
 CREATE TRIGGER invoice_guard BEFORE UPDATE OR DELETE ON "Invoice" FOR EACH ROW EXECUTE FUNCTION prevent_change();
 CREATE TRIGGER expense_guard BEFORE UPDATE OR DELETE ON "ExpenseRequest" FOR EACH ROW EXECUTE FUNCTION prevent_change();`);
 await f.pg.exec('CREATE TYPE "InvoiceStatus" AS ENUM (\'ISSUED\',\'CANCELLED\',\'SUPERSEDED\'); ALTER TABLE "Invoice" ADD COLUMN status "InvoiceStatus" DEFAULT \'ISSUED\'');
 for(const name of ['20261129040000_company_document_numbers','20261129050000_document_number_continuity','20261129060000_existing_document_number_changes'])await f.pg.exec(await readFile(`backend/prisma/migrations/${name}/migration.sql`,'utf8'));
 return f;
}
test('scoped existing numbers: verified rollback, immutable former-number links, original snapshots/decimal/FKs and triggers, idempotent apply and next sequence',async()=>{
 const f=await fixture();try{
  const before=(await f.pg.query('SELECT to_jsonb(t) AS row FROM "Invoice" t')).rows;
  const plan=await inspect(f.db,[1,2]);assert.equal(plan.documents,8);
  const dry=await renumber({db:f.db,orgIds:[1,2]});assert.equal(dry.action,'rollback-verified');assert.equal(dry.changed,8);
  assert.deepEqual((await f.pg.query('SELECT to_jsonb(t) AS row FROM "Invoice" t')).rows,before);
  assert.equal((await f.pg.query('SELECT count(*)::int AS n FROM "DocumentNumberChange"')).rows[0].n,0);
  const done=await renumber({db:f.db,orgIds:[1,2],apply:true});assert.equal(done.changed,8);
  const {isFormerDocumentNumber,formerDocumentIds,invoiceByManagementNumber}=require('../backend/dist/services/documentNumber');
  assert.equal(await isFormerDocumentNumber(f.db,1,'Invoice','invoice','INV-2026-000001'),true);
  assert.equal(await isFormerDocumentNumber(f.db,2,'Invoice','invoice','INV-2026-000001'),false);
  assert.equal(await isFormerDocumentNumber(f.db,1,'ExpenseRequest',1,'EXP-000001'),true);
  assert.deepEqual(await formerDocumentIds(f.db,1,'ExpenseRequest','EXP-2026-000002',true),['2']);
  assert.equal((await invoiceByManagementNumber(f.db,1,'INV-2026-000001',{select:{id:true}})).id,'invoice');
  assert.equal(await invoiceByManagementNumber(f.db,2,'INV-2026-000001',{select:{id:true}}),null);
  const invoice=(await f.pg.query('SELECT "invoiceNumber",snapshot,total::text FROM "Invoice"')).rows[0];
  assert.equal(invoice.invoiceNumber,'BARO-INV-2611001');assert.equal(invoice.snapshot.fields.number,'INV-2026-000001');assert.equal(invoice.total,'9999999999999999.0001');
  assert.equal((await f.pg.query('SELECT "managementNumber" FROM "ExpenseRequest" WHERE id=3')).rows[0].managementNumber,'KEEP');
  assert.equal((await f.pg.query('SELECT "invoiceId" FROM "Proof"')).rows[0].invoiceId,'invoice');
  await assert.rejects(f.pg.exec('UPDATE "Invoice" SET total=1'),/DOCUMENT_LOCKED/);
  await assert.rejects(f.pg.exec('DELETE FROM "DocumentNumberChange"'),/IMMUTABLE/);
  const again=await renumber({db:f.db,orgIds:[1,2],apply:true});assert.equal(again.changed,0);assert.equal(again.preserved,8);
  const [next]=await f.db.$queryRawUnsafe("SELECT baro_allocate_document_number(1,'EXP','','2026-11-15'::timestamptz) AS number");assert.equal(next.number,'BARO-EXP-2611003');
 }finally{await f.close();}
});
test('issued original number survives renumbering and later content edits from either former or current management label',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const {saveInvoiceDraft}=require('../backend/dist/services/invoiceDraftStore');
  const {issueInvoiceDraft}=require('../backend/dist/services/invoiceIssueStore');
  const {updateIssuedInvoice,invoiceEditRevision}=require('../backend/dist/services/invoiceEdit');
  const content={clientKey:randomUUID(),documentKind:'GENERAL',buyerOrgId:s.vendor.id,orders:[],currency:'USD',fields:{date:'2026-11-27',expectedCollectionDate:'2026-12-15',seller:{name:'Seller'},buyer:{name:'Buyer'},notes:'Original'},lines:[{key:randomUUID(),transactionCodeId:s.code.id,description:'Service',unit:'pcs',quantity:'1',unitPrice:'100',vatRate:'0'}]};
  const draft=await saveInvoiceDraft(db,org,'actor',content);
  // Seed a genuinely issued pre-change document through the ordinary issue
  // transaction, with only its historical number allocator represented here.
  const historicalDb=new Proxy(db,{get:(target,key)=>key==='$transaction'?((run,options)=>target.$transaction(tx=>run(new Proxy(tx,{get:(client,k)=>k==='$queryRawUnsafe'?((sql,...args)=>sql.includes('baro_allocate_document_number')?Promise.resolve([{number:'INV-2026-OLD'}]):client.$queryRawUnsafe(sql,...args)):Reflect.get(client,k)})),options)):Reflect.get(target,key)});
  const issued=await issueInvoiceDraft(historicalDb,org,'actor',draft.id,draft.revision);
  assert.equal(issued.invoiceNumber,'INV-2026-OLD');
  await renumber({db,orgIds:[org],apply:true});
  let row=await db.invoice.findUnique({where:{id:issued.id}});
  assert.match(row.invoiceNumber,/^TEST-INV-\d{7}$/);assert.equal(row.snapshot.fields.number,'INV-2026-OLD');
  for(const number of ['INV-2026-OLD',row.invoiceNumber]){
   const input={...content,clientKey:randomUUID(),editRevision:invoiceEditRevision(row),fields:{...content.fields,number,notes:'Edited using '+number}};
   await updateIssuedInvoice(db,org,actor,'actor',row.id,input);
   row=await db.invoice.findUnique({where:{id:row.id}});
   assert.equal(row.snapshot.fields.number,'INV-2026-OLD');
  }
 }finally{await f.close();}
});
test('business-data tampering fails verification and atomically restores numbers, reservations and guard states',async()=>{
 const f=await fixture();try{
  await assert.rejects(renumber({db:f.db,orgIds:[1,2],apply:true,afterNumberUpdates:tx=>tx.$executeRawUnsafe('UPDATE "Proof" SET amount=1')}),/BUSINESS_DATA_CHANGED/);
  assert.equal((await f.pg.query('SELECT "invoiceNumber" FROM "Invoice"')).rows[0].invoiceNumber,'INV-2026-000001');
  assert.equal((await f.pg.query('SELECT count(*)::int AS n FROM "CompanyDocumentNumberReservation"')).rows[0].n,0);
  await assert.rejects(f.pg.exec('UPDATE "Invoice" SET total=1'),/DOCUMENT_LOCKED/);
 }finally{await f.close();}
});
