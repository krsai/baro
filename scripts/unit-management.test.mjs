import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);const {registerExpenseUnitRoutes}=require('../backend/dist/services/expenseMetadata.js');
test('unit categories round trip, usage projection, and unused-only deletion',async()=>{
 const routes=new Map(),app={};for(const method of ['get','post','put','delete'])app[method]=(path,handler)=>routes.set(method+path,handler);
 let unit={id:1,code:'box',nameEn:'Box',nameKo:'',nameVi:'',categories:[],isActive:true},used=false,deleted=false;
 const db={expenseUnit:{findMany:async()=>[unit],findUnique:async()=>unit,update:async({data})=>unit={...unit,...data},delete:async()=>{deleted=true;}},$queryRawUnsafe:async(sql)=>[{unused:true,used:sql.includes('baro_record_delete_usage')?used:false}],$transaction:async fn=>fn(db)};
 registerExpenseUnitRoutes(app,db,{requireSystemAdmin:async()=>true,requireOrgRole:async()=>true});let response;const res={json:value=>response=value};
 await routes.get('put/system-setting-defaults/expense-units/:id')({params:{id:'1'},body:{...unit,categories:['PACKAGING','COUNT']}},res);assert.deepEqual(response.categories,['PACKAGING','COUNT']);
 await routes.get('get/system-setting-defaults/expense-units')({},res);assert.deepEqual(response[0].categories,['PACKAGING','COUNT']);assert.equal(response[0].hasUsageHistory,false);
 used=true;await assert.rejects(()=>routes.get('delete/system-setting-defaults/expense-units/:id')({params:{id:'1'}},res),/RECORD_DELETE_IN_USE/);assert.equal(deleted,false);
 used=false;await routes.get('delete/system-setting-defaults/expense-units/:id')({params:{id:'1'}},res);assert.equal(deleted,true);
});

test('code references in saved freight snapshots prevent deletion regardless of casing',async()=>{
 const {PGlite}=await import('@electric-sql/pglite');const pg=new PGlite();try{
 await pg.exec(`CREATE TABLE "TransactionCodeBase"("materialSettings" jsonb);CREATE TABLE "ExpenseUnit"(id int,code text);INSERT INTO "ExpenseUnit" VALUES(1,'box');CREATE FUNCTION baro_record_delete_usage(regclass,jsonb) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;`);
 for(const name of ['FreightJob','FreightBill','ShippingChargeDraft','FreightDocument','ShippingSettlementIssue'])await pg.exec(`CREATE TABLE "${name}"(snapshot jsonb)`);
 const db={$queryRawUnsafe:async(sql,...params)=>(await pg.query(sql,params)).rows};const {expenseUnitUsed}=require('../backend/dist/services/expenseMetadata.js');
 assert.equal(await expenseUnitUsed(db,{id:1,code:'box'}),false);
 await pg.exec(`INSERT INTO "FreightDocument" VALUES('{"lines":[{"unit":"BOX"}]}')`);
 assert.equal(await expenseUnitUsed(db,{id:1,code:'box'}),true);
 }finally{await pg.close();}
});
