import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

test('billing completion migration is additive, repeatable, transactional and guards actual order scope',async()=>{
 const db=new PGlite();
 const sql=readFileSync(new URL('../backend/prisma/migrations/20261202060000_order_billing_completion/migration.sql',import.meta.url),'utf8');
 try{
  await db.exec(`CREATE TABLE "WorkOrder"(id int PRIMARY KEY,"orderId" text,"sellerOrgId" int,"buyerOrgId" int);
   CREATE TABLE "Invoice"(id text PRIMARY KEY,status text,"sellerOrgId" int,"buyerOrgId" int,"rootInvoiceId" text,"sequenceNumber" int);
   CREATE TABLE "InvoiceOrder"(id serial PRIMARY KEY,"invoiceId" text,"workOrderId" int,"sourceOrderId" text,"billingPercentage" int);
   INSERT INTO "WorkOrder" VALUES(1,'actual-order',7,8),(2,'other-order',7,8);
   INSERT INTO "Invoice" VALUES('advance','ISSUED',7,8,NULL,1),('final','ISSUED',7,8,NULL,2),('late','ISSUED',7,8,NULL,3),('foreign','ISSUED',9,8,NULL,4);
   INSERT INTO "InvoiceOrder"("invoiceId","workOrderId","sourceOrderId","billingPercentage") VALUES('advance',1,'actual-order',100);`);
  await db.exec('BEGIN');await db.exec(sql);await db.exec('ROLLBACK');
  assert.equal((await db.query(`SELECT 1 FROM information_schema.columns WHERE table_name='InvoiceOrder' AND column_name='billingComplete'`)).rows.length,0);
  await db.exec(sql);await db.exec(sql);
  assert.deepEqual((await db.query('SELECT "billingComplete","billingPercentage" FROM "InvoiceOrder"')).rows,[{billingComplete:false,billingPercentage:100}]);
  await assert.rejects(db.exec(`INSERT INTO "InvoiceOrder"("invoiceId","workOrderId","sourceOrderId","billingComplete") VALUES('foreign',1,'actual-order',true)`),/INVOICE_SOURCE_CHANGED/);
  await assert.rejects(db.exec(`INSERT INTO "InvoiceOrder"("invoiceId","workOrderId","sourceOrderId","billingComplete") VALUES('final',1,'wrong-order',true)`),/INVOICE_SOURCE_CHANGED/);
  await db.exec(`INSERT INTO "InvoiceOrder"("invoiceId","workOrderId","sourceOrderId","billingComplete") VALUES('final',1,'actual-order',true)`);
  await assert.rejects(db.exec(`INSERT INTO "InvoiceOrder"("invoiceId","workOrderId","sourceOrderId") VALUES('late',1,'actual-order')`),/INVOICE_ORDER_BILLING_COMPLETE/);
  await db.exec(`INSERT INTO "InvoiceOrder"("invoiceId","workOrderId","sourceOrderId") VALUES('late',2,'other-order')`);
  await db.exec(`UPDATE "Invoice" SET status='CANCELLED' WHERE id='final';INSERT INTO "InvoiceOrder"("invoiceId","workOrderId","sourceOrderId") VALUES('late',1,'actual-order')`);
  await assert.rejects(db.exec(`UPDATE "InvoiceOrder" SET "billingComplete"=true WHERE "invoiceId"='advance'`),/INVOICE_REVISION_REVERSE_ORDER_REQUIRED/);
 }finally{await db.close();}
});
