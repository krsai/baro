import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prismaPGlite } from './helpers/prisma-pglite.mjs';
import guard from '../backend/dist/work-records/outsourcedAssignment.js';

const { assertOutsourcedAssignmentScope: validate, assertOutsourcedAssignmentChanges: protect } = guard;
const row = { assignmentPlanId:10,styleId:1,styleProcessId:20,outsourcingPartnerId:7,quantity:12,outsourceUnitPrice:2500 };
const resolveSnapshot = plan => plan.assignmentCtSnapshot;

test('real Prisma/PostgreSQL enforces factory assignment and retains historical references', async t => {
  const f = await prismaPGlite();
  try {
    await f.pg.exec(`CREATE TABLE "AssignmentPlan"(id INT PRIMARY KEY,"orgId" INT,"factoryId" INT,"styleId" INT,"workOrderId" INT,
      "isCompleted" BOOLEAN DEFAULT FALSE,"closedAt" TIMESTAMP,"ctReviewRequired" BOOLEAN DEFAULT FALSE,
      "styleProcessVersionId" INT,"assignmentCtSnapshot" JSONB,"assignmentProcessRevisionHistory" JSONB);
      CREATE TABLE "OutsourcedWorkRecord"(id INT PRIMARY KEY,"orgId" INT,"assignmentPlanId" INT);
      CREATE TABLE "ScopeWrite"(id INT);
      INSERT INTO "AssignmentPlan"(id,"orgId","factoryId","styleId","workOrderId","assignmentCtSnapshot") VALUES
      (10,1,1,1,100,'{"processes":[{"styleProcessId":20,"name":"Sewing"}]}'),
      (11,1,2,1,100,'{"processes":[{"styleProcessId":20}]}'),
      (12,2,1,1,100,'{"processes":[{"styleProcessId":20}]}'),
      (13,1,1,1,101,'{"processes":[{"styleProcessId":21,"name":"Sewing"}]}');`);
    const args = { db:f.db,orgId:1,factoryId:1,records:[row],workDate:'2026-12-22',resolveSnapshot };
    await t.test('assigned partial process is valid without employee CT or wage',()=>validate(args));
    await t.test('the second factory can subcontract its own allocation of the same order/style',()=>validate({...args,factoryId:2,records:[{...row,assignmentPlanId:11}]}));
    for(const [name,change] of [
      ['no assignment',{assignmentPlanId:null}],['nonexistent assignment',{assignmentPlanId:999}],
      ['other factory',{assignmentPlanId:11}],['other company',{assignmentPlanId:12}],
      ['style mismatch',{styleId:2}],['order mismatch',{workOrderId:101}],['missing process',{styleProcessId:null}],
      ['unassigned process',{styleProcessId:21}],['same-name process from another order',{assignmentPlanId:13}],
    ]) await t.test(name,()=>assert.rejects(()=>validate({...args,records:[{...row,...change}]}),error=>[400,409].includes(error.status)));
    await t.test('factory is mandatory',()=>assert.rejects(()=>validate({...args,factoryId:null}),error=>error.status===400));
    await t.test('all rows are checked and a rejected batch writes nothing',async()=>{
      await assert.rejects(()=>f.db.$transaction(async tx=>{
        await validate({...args,db:tx,lock:true,records:[row,{...row,assignmentPlanId:11}]});
        await tx.$executeRawUnsafe('INSERT INTO "ScopeWrite" VALUES(1)');
      }));
      assert.equal((await f.pg.query('SELECT * FROM "ScopeWrite"')).rows.length,0);
    });
    await t.test('assignment changed after screen/preflight is rejected inside the save transaction',async()=>{
      await validate(args);
      await f.pg.exec('UPDATE "AssignmentPlan" SET "factoryId"=2 WHERE id=10');
      await assert.rejects(()=>f.db.$transaction(tx=>validate({...args,db:tx,lock:true})),error=>error.status===409);
      await f.pg.exec('UPDATE "AssignmentPlan" SET "factoryId"=1 WHERE id=10');
    });
    await t.test('closed plans allow corrections to saved references, not new vendor/process references',async()=>{
      await f.pg.exec('UPDATE "AssignmentPlan" SET "isCompleted"=TRUE,"assignmentCtSnapshot"=NULL WHERE id=10');
      await assert.rejects(()=>validate(args),error=>error.status===409);
      await validate({...args,existingRecords:[row]});
      await assert.rejects(()=>validate({...args,records:[{...row,outsourcingPartnerId:8}],existingRecords:[row]}),error=>error.status===409);
      await f.pg.exec(`UPDATE "AssignmentPlan" SET "isCompleted"=FALSE,"assignmentCtSnapshot"='{"processes":[{"styleProcessId":20}]}' WHERE id=10`);
    });
    await t.test('used assignment factory/style/order cannot be moved; schedule-only edits remain valid',async()=>{
      await f.pg.exec('INSERT INTO "OutsourcedWorkRecord" VALUES(1,1,10)');
      for(const data of [{factoryId:2},{styleId:2},{workOrderId:101}]){
        await assert.rejects(()=>f.db.$transaction(tx=>protect({db:tx,orgId:1,changes:[{id:10,data}]})),error=>error.status===409);
      }
      await f.db.$transaction(tx=>protect({db:tx,orgId:1,changes:[{id:10,data:{factoryId:1,styleId:1,workOrderId:100,startIndex:3}}]}));
      await f.db.$transaction(tx=>protect({db:tx,orgId:1,changes:[{id:11,data:{factoryId:1}}]}));
    });
  } finally { await f.close(); }
});

test('create/update routes recheck scope under locks before writing and changing assignments uses the same guard',()=>{
  const source=readFileSync('backend/src/index.ts','utf8');
  const create=source.slice(source.indexOf('const handleCreateOutsourcedWorkLog ='),source.indexOf('const handleUpdateOutsourcedWorkLog ='));
  const update=source.slice(source.indexOf('const handleUpdateOutsourcedWorkLog ='),source.indexOf('app.post("/work-logs"'));
  for(const handler of [create,update]){
    assert.match(handler,/assertOutsourcedAssignmentScope\(\{ \.\.\.assignmentScope, db: prisma/);
    const locked=handler.indexOf('lock: true');assert.ok(locked>0);
    const write=handler.indexOf('const next = await tx.workLog.');assert.ok(write>locked);
  }
  assert.match(update,/existingRecords: currentRecords, lock: true/);
  assert.ok(source.indexOf('await assertOutsourcedAssignmentChanges(')<source.indexOf('for (const row of updatePlanRows)'));
});
