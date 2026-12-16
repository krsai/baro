import test from 'node:test';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {PGlite} from '@electric-sql/pglite';
const require=createRequire(import.meta.url);
const {validateGeneralInvoiceCodes,calculateGeneralInvoice}=require('../backend/dist/services/generalInvoice');
const migration=await readFile(new URL('../backend/prisma/migrations/20261125020000_general_invoice_material_selection/migration.sql',import.meta.url),'utf8');

test('startup accepts the generated client and still rejects missing invoice material fields',async()=>{
 const {Prisma}=require('../backend/node_modules/@prisma/client');
 const built=await readFile(new URL('../backend/dist/runtime/clientShape.js',import.meta.url),'utf8');
 const start=built.indexOf('function assertGeneratedPrismaClientShape()');
 const end=built.length;
 assert.ok(start>=0&&end>start);
 const check=built.slice(start,end)+'\nassertGeneratedPrismaClientShape();';
 assert.doesNotThrow(()=>runInNewContext(check,{client_1:{Prisma}}));
 const broken=structuredClone(Prisma.dmmf.datamodel);
 const model=broken.models.find(row=>row.name==='InvoiceGeneralLine');
 model.fields=model.fields.filter(row=>row.name!=='materialItemId');
 assert.throws(()=>runInNewContext(check,{client_1:{Prisma:{dmmf:{datamodel:broken}}}}),/InvoiceGeneralLine.materialItemId is missing/);
 const source=await readFile(new URL('../backend/src/runtime/schemaCatalog.ts',import.meta.url),'utf8');
 for(const column of ['materialBaseId','materialVariantId'])assert.ok(source.includes('"tableName":"InvoiceGeneralLine","columnName":"'+column+'"'),'SQL generated columns remain in database startup checks');
});

test('invoice material migration retries preserve historical lines and protect company, code, variant and unit FKs',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`CREATE TABLE "ExpenseUnit"(id int PRIMARY KEY);INSERT INTO "ExpenseUnit" VALUES(9);
   CREATE TABLE "MaterialItem"(id text,"orgId" int,"baseId" int,"unitId" int,UNIQUE(id,"orgId","baseId"));
   INSERT INTO "MaterialItem" VALUES('master',1,20,9),('foreign',2,20,9);
   CREATE TABLE "InventoryVariant"(id text,"orgId" int,"masterId" text,UNIQUE(id,"orgId","masterId"));INSERT INTO "InventoryVariant" VALUES('variant',1,'master'),('foreign-variant',2,'foreign');
   CREATE TABLE "TransactionCode"(id int PRIMARY KEY,"ownerOrgId" int,"baseId" int);INSERT INTO "TransactionCode" VALUES(1,1,20),(2,1,21);
   CREATE TABLE "InvoiceGeneralLine"(id text PRIMARY KEY,"sellerOrgId" int,"transactionCodeId" int,description text);INSERT INTO "InvoiceGeneralLine" VALUES('old',1,1,'Original snapshot');`);
  await db.exec(migration);await db.exec(migration);
  assert.deepEqual((await db.query(`SELECT description,"materialItemId" FROM "InvoiceGeneralLine" WHERE id='old'`)).rows,[{description:'Original snapshot',materialItemId:null}]);
  const insert=(id,code=1,master='master',variant='variant',company=1,unit=9)=>db.query(`INSERT INTO "InvoiceGeneralLine"(id,"sellerOrgId","transactionCodeId","unitId","materialItemId","materialItemSnapshot") VALUES($1,$2,$3,$4,$5,$6)`,[id,company,code,unit,master,{id:master,baseId:20,unitId:unit,variantId:variant}]);
  await insert('valid');
  await assert.rejects(insert('bad-code',2),/INVALID_MATERIAL_ITEM/);
  await assert.rejects(insert('foreign',1,'foreign','foreign-variant'),/INVALID_MATERIAL_ITEM|foreign key/);
  await assert.rejects(insert('bad-variant',1,'master','foreign-variant'),/foreign key/);
  await assert.rejects(insert('bad-unit',1,'master','variant',1,10),/INVALID_MATERIAL_ITEM|foreign key/);
  await assert.rejects(db.exec(`DELETE FROM "InventoryVariant" WHERE id='variant'`),/foreign key/);
  await assert.rejects(db.exec(`DELETE FROM "MaterialItem" WHERE id='master'`),/foreign key/);
 }finally{await db.close();}
});

test('server resolves material from actual company and code, checks revision, and snapshots the registered unit',async()=>{
 const code={id:1,ownerOrgId:1,baseId:20,isActive:true,taxTreatmentId:2,taxTreatment:{code:'EXEMPT',suffix:'E'},base:{id:20,code:'PBG',isActive:true,nameEn:'Poly Bag',materialSettings:{enabled:true},variants:[{id:7,taxTreatmentId:2,isActive:true,isEnabled:true}]}};
 const db={transactionCodeBase:{findUnique:async()=>code.base},transactionCode:{findFirst:async({where})=>{assert.equal(where.ownerOrgId,1);return code;}},materialItem:{findFirst:async({where})=>where.orgId===1&&where.baseId===20&&where.id==='master'?{id:'master',baseId:20,orgId:1,unitId:9,data:{unit:{id:9,nameEn:'Pcs'}}}:null},$queryRaw:async()=>[{id:'variant',revision:2,attributes:{owner:{id:1,name:'BARO'}}}],expenseUnit:{findFirst:async({where})=>where.id===9?{id:9,isActive:true,nameEn:'Pcs'}:null}};
 const line={key:'line-00001',transactionCodeId:1,description:'Poly Bag',unit:'Fake',unitId:9,quantity:'2',unitPrice:'5',vatRate:'0',materialItemId:'master',materialVariantId:'variant',materialVariantRevision:2};
 const codes=await validateGeneralInvoiceCodes(db,1,[line]);
 assert.equal(line.unit,'Pcs');assert.equal(line.materialItemSnapshot.variantId,'variant');
 const issued=calculateGeneralInvoice({currency:'USD',fields:{date:'2026-11-25',expectedCollectionDate:'2026-12-15'},lines:[line]},codes);
 assert.equal(issued.lines[0].materialItemId,'master');assert.equal(issued.snapshot.lines[0].materialItemSnapshot.variantRevision,2);assert.equal(issued.lines[0].unitId,9);
 await assert.rejects(validateGeneralInvoiceCodes(db,1,[{...line,materialItemId:'foreign'}]),/INVALID_MATERIAL_ITEM/);
 await assert.rejects(validateGeneralInvoiceCodes(db,1,[{...line,materialVariantRevision:1}]),/ACCOUNTING_INDUSTRY_CHANGED/);
 await assert.rejects(validateGeneralInvoiceCodes(db,1,[{...line,unitId:10}]),/INVALID_MATERIAL_ITEM/);
 const cone={id:9,isActive:true,code:'cone',nameEn:'Cone',categories:['WINDING']};
 db.expenseUnit.findFirst=async()=>cone;db.materialItem.findFirst=async()=>({id:'master',baseId:20,orgId:1,unitId:9,data:{unit:cone}});
 db.$queryRaw=async()=>[{id:'variant',revision:2,attributes:{owner:{id:1,name:'BARO'},winding:{lengthMeters:'100'}}}];
 const coneLine={...line};const coneCodes=await validateGeneralInvoiceCodes(db,1,[coneLine]);
 assert.equal(coneLine.unit,'cone(100m)');assert.equal(coneLine.unitId,9);
 const coneInvoice=calculateGeneralInvoice({currency:'USD',fields:{date:'2026-11-25',expectedCollectionDate:'2026-12-15'},lines:[coneLine]},coneCodes);
 assert.equal(coneInvoice.snapshot.lines[0].unit,'cone(100m)');assert.equal(coneInvoice.snapshot.lines[0].quantity,'2');
});
