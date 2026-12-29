import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const service=readFileSync('backend/src/services/materialItems.ts','utf8');
const query=service.slice(service.indexOf('WITH purchases AS ('),service.indexOf('SELECT v.id,prices.entries')).replace('${scope.orgId}','$1');
const db=new PGlite();
try{
 await db.exec(`
 CREATE TABLE "ExpenseRequest"(id int,"orgId" int,version int);
 CREATE TABLE "PartnerTransactionCost"(id text,"orgId" int,"expenseRequestId" int,"materialItemId" text,"materialVariantId" text,currency text,"unitId" int,amount numeric,quantity numeric);
 CREATE TABLE "InventoryStockItem"("orgId" int,"variantId" text,"definitionId" text);
 CREATE TABLE "ExpenseUnit"(id int,"nameKo" text,"nameEn" text,"nameVi" text);
 CREATE FUNCTION baro_inventory_purchase_source(int,text,text,int) RETURNS jsonb LANGUAGE sql AS $$ SELECT CASE WHEN $3 <> 'pending' THEN '{}'::jsonb END $$;
 INSERT INTO "ExpenseRequest" VALUES(1,1,1),(2,2,1);
 INSERT INTO "ExpenseUnit" VALUES(1,'EA','Each','EA'),(2,'PK','Pack','PK');
 INSERT INTO "InventoryStockItem" VALUES(1,'pack','box');
 INSERT INTO "PartnerTransactionCost" VALUES
 ('vat10',1,1,'m','box','VND',1,220,2),
 ('noTax',1,1,'m','box','VND',1,800,10),
 ('pending',1,1,'m','box','VND',1,10,1),
 ('otherCompany',2,2,'m','box','VND',1,10,1),
 ('otherSize',1,1,'m','large','VND',1,100,1),
 ('pack',1,1,'m2','pack','VND',2,800,1),
 ('usd',1,1,'m','box','USD',1,1,3);`);
 const {rows}=await db.query(query+' SELECT * FROM prices ORDER BY variant',[1]);
 assert.deepEqual(rows.map(r=>[r.variant,r.entries.map(e=>[e.currency,e.unit.nameEn,e.price])]),[
  ['box',[['USD','Each','0.3333'],['VND','Each','85.0000'],['VND','Pack','800.0000']]],
  ['large',[['VND','Each','100.0000']]]
 ]);
 console.log('PASS material purchase prices');
}finally{await db.close();}
