import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {prismaPGlite} from './helpers/prisma-pglite.mjs';
const require=createRequire(import.meta.url),{changeFactoryLifecycle:change}=require('../backend/dist/factories/factoryLifecycle');
const migration=readFileSync('backend/prisma/migrations/20261130040000_factory_lifecycle/migration.sql','utf8');
test('factory deletion and deactivation preserve independent business records',async t=>{
 const schema=execFileSync(process.execPath,[path.resolve('backend/node_modules/prisma/build/index.js'),'migrate','diff','--from-empty','--to-schema-datamodel',path.resolve('backend/prisma/schema.prisma'),'--script'],{encoding:'utf8',env:{...process.env,DIRECT_URL:'postgresql://test:local@127.0.0.1:5432/test'},maxBuffer:20*1024*1024});
 const f=await prismaPGlite(),db=f.db;
 try{
  await f.pg.exec(schema);await f.pg.exec(migration);await f.pg.exec(migration);
  const org=await db.organization.create({data:{name:'Factory company',type:'MANUFACTURER'}}),other=await db.organization.create({data:{name:'Other',type:'MANUFACTURER'}});
  const set=await db.employeeGradeSet.create({data:{orgId:org.id,code:'GRADES',name:'Grades'}});
  const grade=await db.employeeGrade.create({data:{orgId:org.id,setId:set.id,code:'DEFAULT',name:'Default',nameKo:'Default',nameEn:'Default',nameVi:'Default',sortOrder:1,isDefault:true}});
  const actor=await db.employee.create({data:{gradeId:grade.id,orgId:org.id,name:'Admin',orgRole:'ADMIN',status:'ACTIVE'}});
  const factory=name=>db.factory.create({data:{orgId:org.id,name}});
  const remove=row=>change(db,org.id,actor.id,row.id,{updatedAt:row.updatedAt.toISOString()},true);
  const status=(row,isActive)=>change(db,org.id,actor.id,row.id,{updatedAt:row.updatedAt.toISOString(),isActive});
  await t.test('empty factory removes only its empty warehouse and allowance configuration',async()=>{
   const row=await factory('Empty');await db.warehouse.create({data:{orgId:org.id,factoryId:row.id,name:'Default',isDefault:true}});
   await db.factoryProductionAllowanceRate.create({data:{orgId:org.id,factoryId:row.id,versionNumber:1,wagePerSecond:1}});
   assert.equal((await remove(row)).ok,true);assert.equal(await db.factory.findUnique({where:{id:row.id}}),null);
   assert.equal(await db.employee.count(),1);assert.equal((await db.$queryRawUnsafe('SELECT action FROM "FactoryLifecycleEvent" WHERE "factoryId"=$1',row.id))[0].action,'DELETE');
  });
  await t.test('active and departed employees block deletion without changing their assignments',async()=>{
   for(const state of ['ACTIVE','TERMINATED']){
    const row=await factory(state);const employee=await db.employee.create({data:{gradeId:grade.id,orgId:org.id,factoryId:row.id,name:state,status:state}});
    const result=await remove(row);assert.equal(result.error,'FACTORY_IN_USE');assert.equal(result.usage.Employee,1);
    assert.deepEqual(await db.employee.findUnique({where:{id:employee.id}}),employee);
   }
  });
  await t.test('moving all employees away does not erase prior factory usage',async()=>{
   const row=await factory('Previously used');
   const employee=await db.employee.create({data:{gradeId:grade.id,orgId:org.id,factoryId:row.id,name:'Moved worker',status:'ACTIVE'}});
   await db.employee.update({where:{id:employee.id},data:{factoryId:null}});
   const result=await remove(row);assert.equal(result.error,'FACTORY_IN_USE');assert.equal(result.usage.FactoryUsageHistory,1);
   await assert.rejects(db.factory.update({where:{id:row.id},data:{hasBeenUsed:false}}),/FACTORY_USAGE_IMMUTABLE/);
  });
  await t.test('any real FK blocks deletion, even SetNull and Cascade references',async()=>{
   await f.pg.exec('CREATE TABLE "FactoryTestHistory"(id serial PRIMARY KEY,"factoryId" integer REFERENCES "Factory"(id) ON DELETE SET NULL); CREATE TABLE "WarehouseTestHistory"(id serial PRIMARY KEY,"warehouseId" integer REFERENCES "Warehouse"(id) ON DELETE CASCADE)');
   const row=await factory('History');await f.pg.query('INSERT INTO "FactoryTestHistory"("factoryId") VALUES($1)',[row.id]);
   assert.equal((await remove(row)).usage.FactoryTestHistory,1);
   const warehouse=await db.warehouse.create({data:{orgId:org.id,factoryId:row.id,name:'Warehouse'}});
   await f.pg.query('INSERT INTO "WarehouseTestHistory"("warehouseId") VALUES($1)',[warehouse.id]);
   assert.equal((await remove(row)).usage.WarehouseTestHistory,1);
   assert.equal((await f.pg.query('SELECT * FROM "WarehouseTestHistory"')).rows.length,1);
  });
  await t.test('deactivation preserves history and blocks new assignments, including direct SQL',async()=>{
   const row=await factory('Closed'),old=await db.employee.create({data:{gradeId:grade.id,orgId:org.id,factoryId:row.id,name:'Old worker',status:'ACTIVE'}});
   const stopped=await status(row,false);assert.equal(stopped.isActive,false);
   await assert.rejects(db.employee.create({data:{gradeId:grade.id,orgId:org.id,factoryId:row.id,name:'New worker'}}),/FACTORY_INACTIVE/);
   await assert.rejects(db.warehouse.create({data:{orgId:org.id,factoryId:row.id,name:'New warehouse'}}),/FACTORY_INACTIVE/);
   // A minimal SQL plan tests that the lifecycle guard runs before later FK checks.
   await assert.rejects(f.pg.query('INSERT INTO "AssignmentPlan"(id,"orgId","factoryId") VALUES($1,$2,$3)',[9999,org.id,row.id]),/FACTORY_INACTIVE/);
   await db.employee.update({where:{id:old.id},data:{name:'Historical correction'}});
   assert.equal((await db.employee.findUnique({where:{id:old.id}})).factoryId,row.id);
   const current=await db.factory.findUnique({where:{id:row.id}});await status(current,true);
   await db.employee.create({data:{gradeId:grade.id,orgId:org.id,factoryId:row.id,name:'New after reactivation'}});
   await assert.rejects(f.pg.exec('DELETE FROM "FactoryLifecycleEvent"'),/FACTORY_EVENT_IMMUTABLE/);
  });
  await t.test('stale screens, foreign companies and inactive actors cannot delete',async()=>{
   const row=await factory('Stale');await db.factory.update({where:{id:row.id},data:{name:'Changed',updatedAt:new Date(row.updatedAt.getTime()+1000)}});
   await assert.rejects(remove(row),e=>e.status===409&&e.message==='FACTORY_CHANGED');
   const foreign=await db.factory.create({data:{orgId:other.id,name:'Foreign'}});await assert.rejects(remove(foreign),e=>e.status===404);
   await assert.rejects(change(db,org.id,99999,row.id,{updatedAt:row.updatedAt.toISOString()},true),e=>e.status===403);
   await assert.rejects(db.factory.delete({where:{id:row.id}}),/FACTORY_ACTOR_REQUIRED/);
  });
  await t.test('a failed lifecycle transaction rolls status and audit back together',async()=>{
   const row=await factory('Rollback');await assert.rejects(db.$transaction(async tx=>{
    await tx.$queryRawUnsafe("SELECT set_config('baro.factory_actor',$1,true)",String(actor.id));
    await tx.$executeRawUnsafe('UPDATE "Factory" SET "isActive"=false WHERE id=$1',row.id);throw Error('rollback');
   }),/rollback/);
   assert.equal((await db.factory.findUnique({where:{id:row.id}})).isActive,true);
   assert.equal((await db.$queryRawUnsafe('SELECT count(*)::int AS n FROM "FactoryLifecycleEvent" WHERE "factoryId"=$1',row.id))[0].n,0);
  });
 }finally{await f.close();}
});
