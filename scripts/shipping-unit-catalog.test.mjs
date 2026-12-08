import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const sql=readFileSync('backend/prisma/migrations/20261208050000_shipping_unit_catalog/migration.sql','utf8');
test('shipping units add missing CBM/CWT and correct RTON in place while preserving history and custom choices',async()=>{
 const db=new PGlite();try{
  await db.exec(`CREATE TABLE "ExpenseUnit"(id serial PRIMARY KEY,code text UNIQUE,"nameKo" text,"nameEn" text,"nameVi" text,"isActive" boolean DEFAULT true,"sortOrder" int);
   CREATE TABLE "SystemSetting"(key text PRIMARY KEY,value jsonb,"updatedAt" timestamp);
   CREATE TABLE usage(unit_id int REFERENCES "ExpenseUnit"(id),snapshot jsonb);
   INSERT INTO "ExpenseUnit"(code,"nameEn","isActive","sortOrder") VALUES('RTON','Custom revenue ton',false,90),('mm','Millimeter',true,100),('cwt','Custom chargeable kg',false,110);
   INSERT INTO usage VALUES(1,'{"unit":"RTON","amount":"123"}');`);
  await db.exec(sql);
  const rows=(await db.query('SELECT * FROM "ExpenseUnit" ORDER BY id')).rows;
  assert.equal(rows[0].id,1);assert.equal(rows[0].code,'R.TON');assert.equal(rows[0].nameEn,'Custom revenue ton');assert.equal(rows[0].isActive,false);
  assert.equal(rows[1].code,'mm');assert.equal(rows[2].code,'cwt');assert.equal(rows[2].isActive,false);
  assert.equal(rows.filter(row=>row.code==='CBM').length,1);assert.equal(rows.length,4);
  assert.deepEqual((await db.query('SELECT * FROM usage')).rows,[{unit_id:1,snapshot:{unit:'RTON',amount:'123'}}]);
  const receipt=(await db.query('SELECT value FROM "SystemSetting"')).rows[0].value;
  assert.equal(receipt.before[0].code,'RTON');assert.equal(receipt.after[0].code,'R.TON');
  await db.exec(`UPDATE "ExpenseUnit" SET code='customCBM',"isActive"=false WHERE code='CBM'`);await db.exec(sql);
  assert.equal((await db.query('SELECT * FROM "ExpenseUnit"')).rows.length,4,'reruns never recreate an intentionally renamed or inactive unit');
  assert.deepEqual((await db.query('SELECT value FROM "SystemSetting"')).rows[0].value,receipt);
  assert.equal((await db.query('SELECT baro_shipping_units_catalog_ready() AS ready')).rows[0].ready,true);
 }finally{await db.close();}
});
