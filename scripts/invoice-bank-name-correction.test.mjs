import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {buildIssuedInvoicePrintHtml} from '../frontend/src/utils/issuedInvoicePrint.mjs';
const sql=readFileSync(new URL('../backend/prisma/migrations/20261222060000_invoice_bank_full_names/migration.sql',import.meta.url),'utf8');
const full='MILITARY COMMERCIAL JOINT STOCK BANK';

test('authorized repair copies exact own-bank names, preserves financial originals and guards, and is idempotent',async()=>{
 const pg=new PGlite();try{
  await pg.exec(`CREATE TABLE "Organization"(id integer PRIMARY KEY,code text,"ownerOrgId" integer);INSERT INTO "Organization" VALUES(1,'BARO',NULL),(2,'OTHER',NULL);CREATE TABLE "Currency"(id int PRIMARY KEY,code text);INSERT INTO "Currency" VALUES(1,'USD'),(2,'VND');
   CREATE TABLE "OrganizationBankAccount"(id text PRIMARY KEY,"orgId" int,"entityId" int,"accountKind" text,"bankName" text,"accountNumber" text,"currencyId" int);
   CREATE TABLE "Invoice"(id text PRIMARY KEY,"sellerOrgId" int,"bankAccountId" text,"invoiceNumber" text,"clientKey" text,total numeric,snapshot jsonb);
   CREATE TABLE "InvoiceDraft"(id text PRIMARY KEY,"sellerOrgId" int,"bankAccountId" text,revision int,"updatedAt" timestamp,content jsonb);
   CREATE TABLE "Payment"(id int,amount numeric);INSERT INTO "Payment" VALUES(1,8664);
   CREATE FUNCTION immutable_invoice_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'ISSUED_IMMUTABLE'; END $$;
   CREATE TRIGGER "Invoice_test_guard" BEFORE UPDATE ON "Invoice" FOR EACH ROW EXECUTE FUNCTION immutable_invoice_test();`);
  await pg.query('INSERT INTO "OrganizationBankAccount" VALUES($1,1,1,\'BANK\',$2,\'00123\',1),(\'foreign\',2,2,\'BANK\',\'OTHER BANK\',\'00123\',1)', ['own',full]);
  const bank={bankName:'MB',accountNumber:'00123',accountHolder:'BARO GARMENT',currencyCode:'USD',swiftCode:'MSCBVNVX'},fields={bankAccountId:'own',bankAccountRevision:'original',bankAccountSnapshot:bank,bankAccounts:[{id:'own',revision:'original',snapshot:bank}],bank:'Bank Name: MB\r\nAccount Number: 00123\r\nAccount Holder: BARO GARMENT\r\nCurrency: USD\r\nSWIFT Code: MSCBVNVX',notes:'MB remains unchanged in the remark'},snapshot={templateVersion:'BARO_INVOICE_V1',documentKind:'GENERAL',fields,orders:[],lines:[],currencyCode:'USD',subtotal:'8664',vatAmount:'0',total:'8664'};
  await pg.query('INSERT INTO "Invoice" VALUES(\'invoice\',1,\'own\',\'BARO-INV-2612003\',NULL,8664,$1),(\'other\',2,\'foreign\',\'OTHER-INV-1\',NULL,8664,$1)',[snapshot]);
  await pg.query('INSERT INTO "InvoiceDraft" VALUES(\'draft\',1,\'own\',7,CURRENT_TIMESTAMP,$1)',[snapshot]);
  const legacy={...snapshot,fields:{bank:'MB / 00123 / BARO GARMENT / USD',notes:'Original'}};
  await pg.query('INSERT INTO "Invoice" VALUES(\'legacy\',1,NULL,\'BARO-INV-OLD\',NULL,10,$1)',[legacy]);
  const mismatch={...snapshot,fields:{...fields,bankAccountSnapshot:{...bank,accountNumber:'UNKNOWN'},bankAccounts:[],bank:''}};
  await pg.query('INSERT INTO "Invoice" VALUES(\'mismatch\',1,\'own\',\'BARO-INV-UNKNOWN\',NULL,5,$1)',[mismatch]);
  const guards=()=>pg.query('SELECT tgname,tgenabled FROM pg_trigger WHERE NOT tgisinternal AND tgrelid=\'"Invoice"\'::regclass ORDER BY tgname');
  const beforeGuards=(await guards()).rows;
  await pg.exec('BEGIN;'+sql+'COMMIT;');
  const issued=(await pg.query('SELECT * FROM "Invoice" WHERE id=\'invoice\'')).rows[0],draft=(await pg.query('SELECT * FROM "InvoiceDraft" WHERE id=\'draft\'')).rows[0];
  assert.equal(issued.snapshot.fields.bankAccountSnapshot.bankName,full);assert.equal(issued.snapshot.fields.bankAccounts[0].snapshot.bankName,full);assert.ok(issued.snapshot.fields.bank.includes('Bank Name: '+full+'\r\n'));assert.equal(issued.snapshot.fields.notes,fields.notes);assert.equal(issued.total,'8664');assert.equal(draft.revision,8);
  const expected=structuredClone(snapshot);expected.fields.bankAccountSnapshot.bankName=full;expected.fields.bankAccounts[0].snapshot.bankName=full;expected.fields.bank=fields.bank.replace('Bank Name: MB','Bank Name: '+full);assert.deepEqual(issued.snapshot,expected);
  assert.match((await pg.query('SELECT snapshot FROM "Invoice" WHERE id=\'legacy\'')).rows[0].snapshot.fields.bank,new RegExp('^'+full));
  assert.deepEqual((await pg.query('SELECT snapshot FROM "Invoice" WHERE id=\'other\'')).rows[0].snapshot,snapshot);assert.deepEqual((await pg.query('SELECT snapshot FROM "Invoice" WHERE id=\'mismatch\'')).rows[0].snapshot,mismatch);
  assert.deepEqual((await guards()).rows,beforeGuards);await assert.rejects(pg.exec('UPDATE "Invoice" SET total=1 WHERE id=\'invoice\''),/ISSUED_IMMUTABLE/);
  const journal=(await pg.query('SELECT * FROM "InvoiceBankNameCorrection" WHERE "documentId"=\'invoice\'')).rows[0];assert.deepEqual(journal.beforeDocument,snapshot);assert.deepEqual(journal.afterDocument,expected);await assert.rejects(pg.exec('DELETE FROM "InvoiceBankNameCorrection"'),/AUDIT_IMMUTABLE/);
  assert.match(buildIssuedInvoicePrintHtml(issued),new RegExp(full));assert.equal((await pg.query('SELECT amount FROM "Payment"')).rows[0].amount,'8664');
  await pg.exec('BEGIN;'+sql+'COMMIT;');assert.equal((await pg.query('SELECT revision FROM "InvoiceDraft"')).rows[0].revision,8);assert.equal((await pg.query('SELECT count(*)::int AS n FROM "InvoiceBankNameCorrection"')).rows[0].n,3);
 }finally{await pg.close();}
});
