import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {changeApprovalFixture} from './helpers/change-approval-fixture.mjs';
const require=createRequire(import.meta.url);

const missingTrackers=`SELECT DISTINCT c.relname FROM pg_constraint fk JOIN pg_class p ON p.oid=fk.confrelid JOIN pg_class c ON c.oid=fk.conrelid WHERE fk.contype='f' AND p.relname=ANY(baro_delete_tables()) AND NOT EXISTS(SELECT 1 FROM pg_trigger t WHERE t.tgrelid=c.oid AND t.tgname=c.relname||'_record_usage_track' AND t.tgenabled IN ('O','A')) ORDER BY c.relname`;
test('payroll upgrade reproduces failed startup then repairs deletion readiness without weakening checks',async()=>{
 let reproduced=false,baseline=[];
 const f=await changeApprovalFixture({beforeMigration:async(f,migration)=>{
  if(migration.version==='20261210010000_payroll_payment_lock'){
   baseline=(await require('../backend/scripts/railway-schema-preflight').missingSchema(f.db)).filter(reason=>!reason.startsWith('Payroll')&&!reason.startsWith('baro_payroll_')&&reason!=='baro_approval_all_companies_enabled'&&reason!=='baro_approval_payroll_excluded');
  }
  if(migration.version!=='20261210020000_payroll_payment_usage')return;
  assert.equal((await f.pg.query('SELECT baro_delete_policy_ready() AS ready')).rows[0].ready,false);
  assert.deepEqual((await f.pg.query(missingTrackers)).rows.map(row=>row.relname),['PayrollLockEvent','PayrollPaymentBasis']);
  reproduced=true;
 }});
 try{
  assert.equal(reproduced,true);
  assert.equal((await f.pg.query('SELECT baro_delete_policy_ready() AS ready')).rows[0].ready,true);
  assert.deepEqual((await f.pg.query(missingTrackers)).rows,[]);
  // This fixture's Prisma baseline omits some old hand-written constraint names.
  // Run the full gate and require no new failures beyond that measured baseline.
  const remaining=await require('../backend/scripts/railway-schema-preflight').missingSchema(f.db);
  assert.deepEqual(remaining.filter(reason=>!baseline.includes(reason)),[],'the full deployment schema gate has no new drift; later migrations may repair baseline omissions');
  const sql=readFileSync('backend/prisma/migrations/20261210020000_payroll_payment_usage/migration.sql','utf8');
  const before=(await f.pg.query('SELECT * FROM "RecordUsage" ORDER BY "tableName","recordKey"::text')).rows;
  await f.pg.exec(sql);await f.pg.exec(sql);
  assert.deepEqual((await f.pg.query('SELECT * FROM "RecordUsage" ORDER BY "tableName","recordKey"::text')).rows,before);
  await f.pg.exec('ALTER TABLE "PayrollLockEvent" DISABLE TRIGGER "PayrollLockEvent_record_usage_track"');
  assert.equal((await f.pg.query('SELECT baro_delete_policy_ready() AS ready')).rows[0].ready,false);
  await f.pg.exec(sql);
  assert.equal((await f.pg.query('SELECT baro_delete_policy_ready() AS ready')).rows[0].ready,true);
 }finally{await f.close();}
});
