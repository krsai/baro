import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import conversion from '../backend/dist/services/materialConversion.js';
const migration=readFileSync('backend/prisma/migrations/20261216100000_material_metric_reporting/migration.sql','utf8');
test('reporting defaults use metres and kilograms without changing source rows or repeating the update',async()=>{
 const db=new PGlite();try{
  await db.exec(`CREATE TABLE "ExpenseUnit"(id integer PRIMARY KEY,code text,"isActive" boolean,categories text[]);
   CREATE TABLE "TransactionCodeBase"(id integer PRIMARY KEY,code text,"materialUnitId" integer,"materialSettings" jsonb,"materialRevision" integer);
   CREATE TABLE "SystemSetting"(key text PRIMARY KEY,value jsonb,"updatedAt" timestamp);
   CREATE TABLE source_documents(id integer,quantity numeric,unit text,snapshot jsonb);
   INSERT INTO "ExpenseUnit" VALUES(1,'m',true,ARRAY['LENGTH']),(2,'yard',true,ARRAY['LENGTH']),(3,'kg',true,ARRAY['WEIGHT']),(4,'g',true,ARRAY['WEIGHT']),(5,'pcs',true,ARRAY['COUNT']);
   INSERT INTO "TransactionCodeBase" VALUES(1,'ILN',2,'{"enabled":true,"representativeUnitId":2}',5),(2,'WGT',4,'{"enabled":true,"representativeUnitId":4}',7),(3,'CNT',5,'{"enabled":true,"representativeUnitId":5}',2);
   INSERT INTO source_documents VALUES(1,624,'yard','{"unit":"yard","quantity":"624"}'),(2,2500,'g','{"unit":"g","quantity":"2500"}');`);
  const packageSql=readFileSync('backend/prisma/migrations/20261216090000_material_package_reporting/migration.sql','utf8');
  await db.exec(packageSql.slice(0,packageSql.indexOf('CREATE OR REPLACE FUNCTION baro_bundle_spec_valid')));
  const before=(await db.query('SELECT * FROM source_documents ORDER BY id')).rows;
  await db.exec(migration);
  const rows=(await db.query('SELECT * FROM "TransactionCodeBase" ORDER BY id')).rows;
  assert.deepEqual(rows.map(r=>[r.materialUnitId,r.materialSettings.representativeUnitId,r.materialRevision]),[[1,1,6],[3,3,8],[5,5,2]]);
  assert.deepEqual((await db.query('SELECT * FROM source_documents ORDER BY id')).rows,before);
  const audit=(await db.query('SELECT value FROM "SystemSetting"')).rows[0].value;assert.equal(audit.changes.length,2);
  await db.exec(migration);assert.deepEqual((await db.query('SELECT * FROM "TransactionCodeBase" ORDER BY id')).rows,rows);
  const yard=conversion.physicalUnitMeasure({id:2,code:'yard'}),m=conversion.physicalUnitMeasure({id:1,code:'m'}),g=conversion.physicalUnitMeasure({id:4,code:'g'}),kg=conversion.physicalUnitMeasure({id:3,code:'kg'});
  assert.equal(yard.factor.mul('624').div(m.factor).toFixed(),'570.5856');assert.equal(g.factor.mul('2500').div(kg.factor).toFixed(),'2.5');
  for(const file of ['backend/scripts/migrate-entity-profiles.js','backend/scripts/railway-schema-preflight.js','backend/src/runtime/schemaCatalog.ts'])assert.match(readFileSync(file,'utf8'),file.includes('migrate-entity')?/20261216100000_material_metric_reporting/:/baro_material_metric_reporting_ready/);
 }finally{await db.close();}
});
