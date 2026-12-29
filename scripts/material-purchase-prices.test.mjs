import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const service=readFileSync('backend/src/services/materialItems.ts','utf8');
const query=service.slice(service.indexOf('WITH purchases AS ('),service.indexOf('SELECT v.id,prices.entries')).replaceAll('${scope.orgId}','$1');
const db=new PGlite();
try{
 await db.exec(`
 CREATE TABLE "ExpenseRequest"(id int,"orgId" int,version int,"partnerOrgId" int);
 CREATE TABLE "Organization"(id int,"ownerOrgId" int,name text,"nameKo" text,"nameVi" text);
 INSERT INTO "Organization" VALUES(11,1,'Alpha'),(12,1,'Beta'),(13,2,'Outside');
 CREATE TABLE "PartnerTransactionCost"(id text,"orgId" int,"expenseRequestId" int,"materialItemId" text,"materialVariantId" text,currency text,"unitId" int,amount numeric,quantity numeric,"transactionDate" text DEFAULT '2026-01-01');
 CREATE TABLE "InventoryStockItem"("orgId" int,"variantId" text,"definitionId" text);
 CREATE TABLE "ExpenseUnit"(id int,"nameKo" text,"nameEn" text,"nameVi" text);
 CREATE FUNCTION baro_inventory_purchase_source(int,text,text,int) RETURNS jsonb LANGUAGE sql AS $$ SELECT CASE WHEN $3 <> 'pending' THEN '{}'::jsonb END $$;
 INSERT INTO "ExpenseRequest" VALUES(1,1,1,11),(2,2,1,13),(3,1,1,12);
 INSERT INTO "ExpenseUnit" VALUES(1,'EA','Each','EA'),(2,'PK','Pack','PK');
 INSERT INTO "InventoryStockItem" VALUES(1,'pack','box');
 INSERT INTO "PartnerTransactionCost" VALUES
 ('vat10',1,1,'m','box','VND',1,220,2),
 ('noTax',1,3,'m','box','VND',1,800,10),
 ('pending',1,1,'m','box','VND',1,10,1),
 ('otherCompany',2,2,'m','box','VND',1,10,1),
 ('otherSize',1,1,'m','large','VND',1,100,1),
 ('pack',1,1,'m2','pack','VND',2,800,1),
 ('krw',1,1,'m','box','KRW',1,201,2),
 ('usd',1,1,'m','box','USD',1,1,3);
 UPDATE "PartnerTransactionCost" SET "transactionDate"='2026-02-02' WHERE id='noTax';`);
 const {rows}=await db.query(query+' SELECT * FROM prices ORDER BY variant',[1]);
 assert.deepEqual(rows.map(r=>[r.variant,r.entries.map(e=>[e.currency,e.unit.nameEn,e.price])]),[
  ['box',[['KRW','Each','101'],['USD','Each','0.3333'],['VND','Each','85'],['VND','Pack','800']]],
  ['large',[['VND','Each','100']]]
 ]);
 assert.deepEqual(rows[0].entries[2].history,[{date:'2026-01-01',price:'110'},{date:'2026-02-02',price:'80'}]);
 const suppliers=rows[0].entries[2].suppliers;
 assert.deepEqual(suppliers.map(s=>[s.id,s.nameEn,s.price,s.history]),[
  [11,'Alpha','110',[{date:'2026-01-01',price:'110'}]],
  [12,'Beta','80',[{date:'2026-02-02',price:'80'}]]
 ]);
 await db.exec(`UPDATE "PartnerTransactionCost" SET "transactionDate"='2026-01-01' WHERE id='noTax'`);
 const sameDay=(await db.query(query+' SELECT * FROM prices ORDER BY variant',[1])).rows[0].entries[2];
 assert.deepEqual(sameDay.history,[{date:'2026-01-01',price:'85'}]);
 assert.deepEqual(sameDay.suppliers.map(s=>s.price),['110','80']);
 console.log('PASS material purchase prices');
}finally{await db.close();}
