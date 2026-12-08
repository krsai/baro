import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
test('unit categories seed packaging, retain IDs and snapshots, and run once',async()=>{
 const db=new PGlite();try{
 await db.exec(`CREATE TABLE "ExpenseUnit"(id serial PRIMARY KEY,code text UNIQUE,"nameKo" text,"nameEn" text,"nameVi" text,"sortOrder" int);CREATE TABLE "SystemSetting"(key text PRIMARY KEY,value jsonb,"updatedAt" timestamp);INSERT INTO "ExpenseUnit"(code) VALUES('KG'),('CBM'),('CWT'),('PKG'),('BOX');CREATE TABLE history(snapshot jsonb);INSERT INTO history VALUES('{"unit":"BOX"}');`);
 const sql=readFileSync('backend/prisma/migrations/20261209010000_unit_categories/migration.sql','utf8');assert.notEqual(sql.charCodeAt(0),65279);await db.exec(`DO $step$ BEGIN EXECUTE '${sql.replaceAll("'","''")}'; END $step$;`);
 const rows=(await db.query('SELECT * FROM "ExpenseUnit" ORDER BY id')).rows;
 assert.equal(rows[0].code,'kg');assert.deepEqual(rows[0].categories,['WEIGHT']);assert.equal(rows[1].code,'CBM');assert.equal(rows[2].code,'CWT');assert.equal(rows[4].code,'box');assert.deepEqual(rows[4].categories,['PACKAGING']);assert.ok(rows.some(r=>r.code==='CTN'));
 await db.exec(sql);assert.equal((await db.query('SELECT * FROM "ExpenseUnit"')).rows.length,rows.length);assert.deepEqual((await db.query('SELECT snapshot FROM history')).rows,[{snapshot:{unit:'BOX'}}]);
 }finally{await db.close();}
});
