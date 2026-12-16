import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import metadata from '../backend/dist/services/expenseMetadata.js';

test('SYSTEM saves winding and members can select it by category; unknown categories are rejected',async()=>{
 const handlers=new Map(),app=Object.fromEntries(['get','post','put','delete'].map(method=>[method,(path,fn)=>handlers.set(method+path,fn)]));
 let saved;
 metadata.registerExpenseUnitRoutes(app,{expenseUnit:{create:async({data})=>(saved={id:1,...data}),findMany:async({where})=>{assert.equal(where.categories.has,'WINDING');return [saved];}}},{requireSystemAdmin:async req=>req.system?{}:null,requireOrgRole:async req=>req.member?{}:null});
 const body={code:'cone',nameEn:'Cone',nameKo:'콘',nameVi:'Côn',categories:['WINDING']},response=()=>({json(value){this.body=value;}});
 const create=handlers.get('post/system-setting-defaults/expense-units');
 await create({system:false,body},response());assert.equal(saved,undefined);
 await create({system:true,body},response());assert.deepEqual(saved.categories,['WINDING']);
 const res=response();await handlers.get('get/expense-units')({member:true,query:{category:'WINDING'}},res);assert.equal(res.body[0].code,'cone');
 await assert.rejects(create({system:true,body:{...body,categories:['UNKNOWN']}},response()),/INVALID_EXPENSE_UNIT/);
});

test('cone moves to winding without changing IDs, other attributes, activity or snapshots; replay retains later edits',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`CREATE TABLE "ExpenseUnit"(id serial PRIMARY KEY,code text UNIQUE,"nameKo" text,"isActive" boolean,categories text[]);
   CREATE TABLE "SystemSetting"(key text PRIMARY KEY,value jsonb,"updatedAt" timestamp);
   INSERT INTO "ExpenseUnit"(code,"nameKo","isActive",categories) VALUES
   ('cone','Custom cone',false,ARRAY['COUNT','PACKAGING','SERVICE']),('CONE','Other cone',true,ARRAY['COUNT']),('PCS','Each',true,ARRAY['COUNT']),('roll','Roll',true,ARRAY['PACKAGING']);
   CREATE TABLE history(snapshot jsonb);INSERT INTO history VALUES('{"unitId":1,"unit":"cone","categories":["COUNT"],"quantity":"3"}');`);
  const sql=readFileSync('backend/prisma/migrations/20261216020000_cone_winding_category/migration.sql','utf8');
  await db.exec(`DO $step$ BEGIN EXECUTE '${sql.replaceAll("'","''")}'; END $step$;`);
  const rows=(await db.query('SELECT * FROM "ExpenseUnit" ORDER BY id')).rows;
  assert.deepEqual(rows[0],{id:1,code:'cone',nameKo:'Custom cone',isActive:false,categories:['SERVICE','WINDING']});
  assert.deepEqual(rows[1].categories,['WINDING']);
  assert.deepEqual(rows[2].categories,['COUNT']);assert.deepEqual(rows[3].categories,['PACKAGING']);
  const audit=(await db.query('SELECT value FROM "SystemSetting"')).rows[0].value;
  assert.deepEqual(audit.before[0].categories,['COUNT','PACKAGING','SERVICE']);assert.deepEqual(audit.after[0].categories,['SERVICE','WINDING']);
  await db.exec(`UPDATE "ExpenseUnit" SET categories=ARRAY['SERVICE'] WHERE id=1;DELETE FROM "ExpenseUnit" WHERE id=2;`);
  await db.exec(sql);
  assert.deepEqual((await db.query('SELECT categories FROM "ExpenseUnit" WHERE id=1')).rows[0].categories,['SERVICE']);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM "ExpenseUnit"')).rows[0].n,3);
  assert.deepEqual((await db.query('SELECT snapshot FROM history')).rows[0].snapshot,{unitId:1,unit:'cone',categories:['COUNT'],quantity:'3'});
  assert.equal((await db.query('SELECT baro_cone_winding_category_ready() AS ready')).rows[0].ready,true);
 }finally{await db.close();}
});
