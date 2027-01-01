import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { migrations } from '../backend/scripts/migrate-entity-profiles.js';

test('only BARO and DEXLOG local 8% defaults change once', async () => {
  const db = new PGlite();
  const { sql } = migrations().find(m => m.version === '20270101010000_baro_dex_default_vat');
  try {
    await db.exec(`CREATE TABLE "Organization"(id int PRIMARY KEY, code text, type text,
        "isActive" boolean DEFAULT true, "ownerOrgId" int);
      CREATE TABLE "SystemSetting"(key text PRIMARY KEY, value jsonb, "updatedAt" timestamp, "updatedByEmployeeId" int);
      INSERT INTO "Organization"(id,code,type) VALUES
        (1,'BARO','MANUFACTURER'),(1845,'DEXLOG','SERVICE'),(1846,'DEX','SERVICE');
      INSERT INTO "SystemSetting"(key,value) VALUES
        ('APP_SETTINGS:DEFAULT','{"defaultVatRate":"8"}'),
        ('APP_SETTINGS:1','{"defaultVatRate":"8","latenessGraceMinutes":5}'),
        ('APP_SETTINGS:1845','{"defaultVatRate":8}'),
        ('APP_SETTINGS:1846','{"defaultVatRate":"8"}');`);
    const values = async () => (await db.query('SELECT value FROM "SystemSetting" ORDER BY key')).rows.map(r=>r.value);
    const original = await values();
    await db.exec('BEGIN; '+sql+' ROLLBACK;');
    assert.deepEqual(await values(),original);
    await db.exec(sql);
    assert.deepEqual(await values(), [
      {defaultVatRate:'10',latenessGraceMinutes:5},{defaultVatRate:'10'},
      original[2],original[3],{orgIds:[1,1845],from:'8',to:'10'}
    ]);
    await db.exec(`UPDATE "SystemSetting" SET value='{"defaultVatRate":"8"}' WHERE key='APP_SETTINGS:1';`);
    const edited = await values();
    await db.exec(sql);
    assert.deepEqual(await values(),edited);
  } finally { await db.close(); }
});
