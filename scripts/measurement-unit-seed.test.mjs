import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {PGlite} from '@electric-sql/pglite';

const require=createRequire(import.meta.url);
const version='20261202080000_missing_measurement_units';
const sql=readFileSync(`backend/prisma/migrations/${version}/migration.sql`,'utf8');

test('missing units are registered, idempotent and preserve existing master data and references',async()=>{
 const db=new PGlite();
 try{
  await db.exec('CREATE TABLE "ExpenseUnit"(id serial PRIMARY KEY,code text UNIQUE,"nameKo" text,"nameEn" text,"nameVi" text,"isActive" boolean DEFAULT true,"sortOrder" int); CREATE TABLE usage(unit_id int REFERENCES "ExpenseUnit"(id));');
  await db.exec(`INSERT INTO "ExpenseUnit"(code,"nameKo","nameEn","nameVi","isActive","sortOrder") VALUES ('M','미터','Meter','Mét',true,20),('cm','기존','Custom','Custom',false,100); INSERT INTO usage VALUES(1),(2);`);
  const before=(await db.query('SELECT * FROM "ExpenseUnit" ORDER BY id')).rows;
  await db.exec('BEGIN');await db.exec(sql);await db.exec('ROLLBACK');
  assert.deepEqual((await db.query('SELECT * FROM "ExpenseUnit" ORDER BY id')).rows,before);
  await db.exec(sql);
  const after=(await db.query('SELECT * FROM "ExpenseUnit" ORDER BY id')).rows;
  assert.deepEqual(after.slice(0,2),before);
  assert.deepEqual(after.slice(2).map(row=>[row.code,row.nameKo,row.nameEn,row.nameVi,row.isActive]),[['MM','밀리미터','Millimeter','Milimét',true],['G','그램','Gram','Gam',true]]);
  await db.exec(sql);
  assert.deepEqual((await db.query('SELECT * FROM "ExpenseUnit" ORDER BY id')).rows,after);
  assert.equal((await db.query('SELECT * FROM usage')).rows.length,2);
  assert.ok(require('../backend/scripts/migrate-entity-profiles.js').migrations().some(row=>row.version===version));
 }finally{await db.close();}
});
