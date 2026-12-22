import test from 'node:test';
import assert from 'node:assert/strict';
import editing from '../backend/dist/work-records/outsourcedRecordEditing.js';
import { prismaPGlite } from './helpers/prisma-pglite.mjs';

const { saveOutsourcedRecordEdits: save } = editing;
test('outsourced edits preserve actual row IDs, financial FKs and snapshots in PostgreSQL',async t=>{
  const f=await prismaPGlite();
  try{
    await f.pg.exec(`CREATE TABLE "WorkLog"(id INT PRIMARY KEY,"orgId" INT,"factoryId" INT,"workDate" TEXT,"coverageStartDate" TEXT,"coverageEndDate" TEXT);
      CREATE TABLE "OutsourcedWorkRecord"(id SERIAL PRIMARY KEY,"orgId" INT,"workLogId" INT,"outsourcingPartnerId" INT,
      "outsourceVendorName" TEXT,"outsourceUnitPrice" NUMERIC(18,4),"styleId" INT,"styleProcessId" INT,"assignmentPlanId" INT,quantity INT,
      "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),"updatedAt" TIMESTAMP NOT NULL DEFAULT NOW(),"createdBy" TEXT DEFAULT 'system',"createdByEmployeeId" INT,"updatedByEmployeeId" INT,
      UNIQUE(id,"orgId"));
      CREATE TABLE "PartnerTransactionCost"(id TEXT PRIMARY KEY,"orgId" INT,"outsourcedWorkRecordId" INT UNIQUE,
      FOREIGN KEY("outsourcedWorkRecordId","orgId") REFERENCES "OutsourcedWorkRecord"(id,"orgId") ON DELETE RESTRICT);
      INSERT INTO "WorkLog" VALUES(50,1,1,'2026-12-21','2026-12-21','2026-12-21');
      INSERT INTO "OutsourcedWorkRecord"("orgId","workLogId","outsourcingPartnerId","outsourceVendorName","outsourceUnitPrice","styleId","styleProcessId","assignmentPlanId",quantity)
      VALUES(1,50,7,'Original vendor',2500.1,1,20,10,12),(1,50,8,'Vendor B',100,1,20,10,3);
      INSERT INTO "PartnerTransactionCost" VALUES('cost-1',1,1);
      CREATE FUNCTION linked_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF EXISTS(SELECT 1 FROM "PartnerTransactionCost" WHERE "outsourcedWorkRecordId"=OLD.id) THEN RAISE EXCEPTION 'linked production write forbidden';END IF;
      RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;END $$;
      CREATE TRIGGER linked_guard BEFORE UPDATE OR DELETE ON "OutsourcedWorkRecord" FOR EACH ROW EXECUTE FUNCTION linked_guard();`);
    const a={orgId:1,workLogId:50,outsourcingPartnerId:7,outsourceVendorName:'Renamed vendor',outsourceUnitPrice:2500.1,styleId:1,styleProcessId:20,assignmentPlanId:10,quantity:12,sourceRecordId:1};
    const b={...a,outsourcingPartnerId:8,outsourceVendorName:'Vendor B',outsourceUnitPrice:100,quantity:3,sourceRecordId:2};
    const log={factoryId:1,displayDate:'2026-12-21',coverageStartDate:'2026-12-21',coverageEndDate:'2026-12-21'};
    const run=(rows,nextLog=log)=>f.db.$transaction(db=>save({db,orgId:1,workLogId:50,rows,nextLog}));
    const read=()=>f.pg.query('SELECT id,"outsourceVendorName","outsourceUnitPrice"::text,quantity,"updatedAt" FROM "OutsourcedWorkRecord" ORDER BY id');
    await t.test('note-only edit never updates/deletes a linked source, even after the vendor is renamed',async()=>{
      const before=(await read()).rows;await run([a,b]);assert.deepEqual((await read()).rows,before);
      assert.equal((await f.pg.query('SELECT "outsourcedWorkRecordId" FROM "PartnerTransactionCost"')).rows[0].outsourcedWorkRecordId,1);
    });
    await t.test('editing an unlinked quantity keeps its ID and does not touch its linked sibling',async()=>{
      await run([a,{...b,quantity:4}]);assert.deepEqual((await read()).rows.map(row=>[row.id,row.quantity]),[[1,12],[2,4]]);
      await run([a,b]);
    });
    await t.test('old clients without source IDs match exact vendor/assignment/process identities',async()=>{
      await run([ {...a,sourceRecordId:undefined},{...b,sourceRecordId:undefined} ]);
      assert.deepEqual((await read()).rows.map(row=>row.id),[1,2]);
    });
    for(const [name,rows,nextLog] of [
      ['linked quantity',[{...a,quantity:13},b],log],['linked price',[{...a,outsourceUnitPrice:2500.2},b],log],
      ['linked deletion',[b],log],['source ID from another record',[{...a,sourceRecordId:999},b],log],
      ['duplicate source ID',[a,a],log],['work date change',[a,b],{...log,displayDate:'2026-12-22'}],
      ['factory change',[a,b],{...log,factoryId:2}],
    ])await t.test(name+' is rejected and all previous writes roll back',async()=>{
      const before=(await read()).rows;await assert.rejects(()=>run(rows,nextLog),error=>error.status===409);assert.deepEqual((await read()).rows,before);
    });
    await t.test('a later linked-row failure rolls back an earlier sibling edit',async()=>{
      const before=(await read()).rows;await assert.rejects(()=>run([{...b,quantity:9},{...a,quantity:99}]));assert.deepEqual((await read()).rows,before);
    });
    await t.test('only unused rows can be removed, without recreating retained sources',async()=>{
      await run([a]);assert.deepEqual((await read()).rows.map(row=>row.id),[1]);
    });
  }finally{await f.close();}
});
