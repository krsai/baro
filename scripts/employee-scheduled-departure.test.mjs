import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import departures from '../backend/dist/employees/scheduledDeparture.js';
import actors from '../backend/dist/requestActor.js';

const {departureFields,scheduledDepartures}=departures;
const end=new Date('2026-12-31T00:00:00Z');
const midnight=Date.parse('2026-12-31T17:00:00Z');

test('a last working day includes the entire Vietnam calendar day',()=>{
 for(const status of ['ACTIVE','SUSPENDED']){
  assert.deepEqual(departureFields(end,status,midnight-1),{departureScheduled:true});
  assert.deepEqual(departureFields(end,status,midnight),{status:'TERMINATED',departureScheduled:false});
  assert.deepEqual(departureFields(null,status,midnight),{departureScheduled:false});
 }
 assert.deepEqual(departureFields(end,'TERMINATED',midnight-1),{departureScheduled:false});
});

test('rollover catches up after downtime, preserves dates, and skips cancelled or legacy schedules',async()=>{
 const db=new PGlite();
 try{
  await db.exec('CREATE TABLE "Employee" (id integer PRIMARY KEY,status text,"leftAt" timestamp);');
  await db.exec(`INSERT INTO "Employee" VALUES (1,'ACTIVE','2026-12-31'),(2,'SUSPENDED','2026-12-31'),(3,'ACTIVE','2026-12-01'),(4,'ACTIVE',NULL),(5,'ACTIVE','2027-01-10'),(6,'TERMINATED','2026-12-31')`);
  const migration=readFileSync('backend/prisma/migrations/20261204010000_employee_scheduled_departure/migration.sql','utf8');
  await db.exec(migration);await db.exec(migration);
  await db.exec('UPDATE "Employee" SET "departureScheduled"=true WHERE id IN (1,2,5)');
  let now=midnight-1,calls=0,fail=false;
  const events=[];
  const refresh=scheduledDepartures({$transaction:work=>work({$queryRawUnsafe:async(_sql,_channel,event)=>events.push(JSON.parse(event)),employee:{updateManyAndReturn:async({where,data})=>{
   assert.equal(actors.getCurrentRequestActor(),'system@baro.local');calls++;
   if(fail)throw Error('unavailable');
   const changed=await db.query('UPDATE "Employee" SET status=$1,"departureScheduled"=$2 WHERE "departureScheduled"=$3 AND status=ANY($4) AND "leftAt"<$5 RETURNING 7 AS "orgId"',[data.status,data.departureScheduled,where.departureScheduled,where.status.in,where.leftAt.lt.toISOString()]);
   return changed.rows;
  }}})},()=>now);
  await Promise.all([refresh(),refresh()]);assert.equal(calls,1);
  assert.equal((await db.query('SELECT status FROM "Employee" WHERE id=1')).rows[0].status,'ACTIVE');
  now=midnight+3600000;fail=true;await assert.rejects(refresh(),/unavailable/);
  fail=false;await actors.runWithRequestActor('viewer@example.test',refresh);await refresh();assert.equal(calls,3);
  assert.deepEqual(events.map(event=>event.orgId),[7]);
  const result=await db.query(`SELECT id,status,"departureScheduled",to_char("leftAt",'YYYY-MM-DD') AS day FROM "Employee" ORDER BY id`);
  assert.deepEqual(result.rows.map(row=>row.status),['TERMINATED','TERMINATED','ACTIVE','ACTIVE','ACTIVE','TERMINATED']);
  assert.deepEqual(result.rows.map(row=>row.departureScheduled),[false,false,false,false,true,false]);
  assert.equal(result.rows[0].day,'2026-12-31');
 }finally{await db.close();}
});
