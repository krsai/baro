import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { PGlite } from '@electric-sql/pglite';
const require = createRequire(import.meta.url);
const { runRailwayPreflight, missingSchema, columns, constraints } = require('../backend/scripts/railway-schema-preflight.js');
const env = { RAILWAY_ENVIRONMENT_ID:'test-environment', RAILWAY_SERVICE_ID:'test-service', DATABASE_URL:'postgresql://test:secret@127.0.0.1/test' };
const quiet = () => {};
const {migrations,migrationSql}=require('../backend/scripts/migrate-expenses.js');
const entityMigration=require('../backend/scripts/migrate-entity-profiles.js');
test('local npm start does not open or modify a database; Railway runs the prestart hook before the pure API command', async () => {
  await runRailwayPreflight({ env: {}, log:quiet, createClient:()=>{throw Error('No local DB access');}, run:()=>{throw Error('No local SQL');} });
  const pkg=JSON.parse(fs.readFileSync('backend/package.json','utf8'));
  assert.equal(pkg.scripts.prestart,'node scripts/railway-schema-preflight.js');
  assert.equal(pkg.scripts.start,'node dist/index.js'); assert.equal(pkg.scripts['start:api'],'node dist/index.js');
});
test('missing Railway URLs and authentication database targets are refused before opening a client', async () => {
  const createClient=()=>{throw Error('No DB access');};
  await assert.rejects(runRailwayPreflight({env:{...env,DATABASE_URL:''},createClient,log:quiet}),/URL is missing/);
  await assert.rejects(runRailwayPreflight({env:{...env,DATABASE_URL:'postgresql://x:x@db.example.supabase.co/postgres'},createClient,log:quiet}),/Refusing Supabase/);
  await assert.rejects(runRailwayPreflight({env:{...env,DIRECT_URL:env.DATABASE_URL,DATABASE_URL:'postgresql://x:x@db.example.supabase.co/postgres'},createClient,log:quiet}),/Refusing Supabase/);
});
test('a complete schema skips SQL and closes the check connection', async () => {
  let closed=false;
  await runRailwayPreflight({env,log:quiet,createClient:()=>({$queryRawUnsafe:async sql=>sql.includes('to_regclass') ? [{present:true}] : sql==='SELECT version,checksum FROM "ExpenseSchemaMigration"' ? migrations() : sql.includes('SELECT version,checksum FROM "EntitySchemaMigration"') ? entityMigration.migrations() : (sql.includes('baro_delete_policy_ready()')||sql.includes('baro_shipping_contact_snapshots_ready()')) ? [{ready:true}] : sql.includes('information_schema') ? columns.map(([table_name,column_name])=>({table_name,column_name})) : constraints.map(name=>({name,definition:name==='TransactionCost_style_scope_fkey'?'FOREIGN KEY ("styleId", "orgId") REFERENCES "Style"(id, "orgId")':name.endsWith('_payType_check')?'OUTPUT_FIXED':undefined})), $disconnect:async()=>{closed=true;}}),run:()=>{throw Error('No repeated migration');}});
  assert.ok(closed);
});

test('snapshot readiness refuses a reactivated live-contact linkage even when its marker exists',async()=>{
 const missing=await missingSchema({$queryRawUnsafe:async sql=>
  sql.includes('baro_shipping_contact_snapshots_ready()')?[{ready:false}]:
  sql.includes('baro_delete_policy_ready()')?[{ready:true}]:
  sql.includes('information_schema')?columns.map(([table_name,column_name])=>({table_name,column_name})):
  constraints.map(name=>({name}))});
 assert.ok(missing.includes('SHIPPING_CONTACT_SNAPSHOTS'));
});
test('preflight applies the bounded additive transaction, preserves legacy costs, verifies constraints and skips the next launch', async () => {
  const db=new PGlite();let runs=0,closed=0;
  try {
    await db.exec(`CREATE TYPE "OrganizationType" AS ENUM ('MANUFACTURER','BRAND','PROCESS_OUTSOURCING','MATERIAL_SUPPLIER'); CREATE TABLE "SystemSetting"(key TEXT PRIMARY KEY,value JSONB,"updatedByEmployeeId" INT,"createdAt" TIMESTAMP DEFAULT now(),"updatedAt" TIMESTAMP DEFAULT now());
      CREATE TABLE "Organization"(id INT PRIMARY KEY,code TEXT,name TEXT,"nameKo" TEXT,"nameVi" TEXT,country TEXT,address TEXT,type "OrganizationType" DEFAULT 'MANUFACTURER',"ownerOrgId" INT,"dataOwnerOrgId" INT,"businessNumber" TEXT,"isActive" BOOL DEFAULT true,UNIQUE(id,"ownerOrgId"));
      CREATE TABLE "SettingServiceDefault"(id SERIAL PRIMARY KEY,code TEXT UNIQUE); CREATE TABLE "ExpenseType"(id INT PRIMARY KEY,code TEXT,"isActive" BOOL DEFAULT true); CREATE TABLE "TransactionCodeBase"("serviceTypeId" INT,"expenseTypeId" INT);
      CREATE TABLE "Currency"(id INT PRIMARY KEY,code TEXT UNIQUE); CREATE TABLE "OrgRelationship"("manufacturerOrgId" INT,"brandOrgId" INT);
      CREATE TABLE "InvoicePayment"(id TEXT PRIMARY KEY,"invoiceId" TEXT,amount NUMERIC,kind TEXT,"voidedAt" TIMESTAMP); CREATE TABLE "InvoiceCredit"(id TEXT PRIMARY KEY,"invoiceId" TEXT,amount NUMERIC,"voidedAt" TIMESTAMP);
      CREATE TABLE "SystemUser"(id INT PRIMARY KEY,email TEXT,"systemRole" TEXT);
      CREATE TABLE "Employee"(id INT PRIMARY KEY,"orgId" INT,name TEXT,email TEXT,status TEXT DEFAULT 'ACTIVE',"orgRole" TEXT DEFAULT 'ADMIN',"gradeId" INT,"leftAt" TIMESTAMP(3),UNIQUE(id,"orgId"));
      CREATE TABLE "PayrollSnapshot"(id SERIAL PRIMARY KEY,"orgId" INT,"factoryId" INT,month TEXT,data JSONB,"isProvisional" BOOLEAN DEFAULT true,revision INT DEFAULT 1,"updatedByEmployeeId" INT);
      CREATE TABLE "OutsourcedWorkRecord"(id INT PRIMARY KEY,"orgId" INT,"assignmentPlanId" INT); CREATE TABLE "WorkRecord"(id INT PRIMARY KEY,"orgId" INT,"assignmentPlanId" INT);
      CREATE TABLE "Style"(id INT PRIMARY KEY,"orgId" INT,"customerOrgId" INT);
      CREATE TABLE "PartnerTransactionCost"("transactionCodeId" INT,id TEXT PRIMARY KEY,"orgId" INT,"partnerOrgId" INT,"styleId" INT,currency TEXT,amount NUMERIC,"outsourcedWorkRecordId" INT);
      INSERT INTO "Organization"(id,"ownerOrgId") VALUES(1,NULL),(11,1); INSERT INTO "Employee"(id,"orgId") VALUES(20,1);
      INSERT INTO "PartnerTransactionCost" VALUES(NULL,'legacy',1,11,NULL,'VND',123,NULL);`);
    await db.exec(`ALTER TABLE "SettingServiceDefault" ADD COLUMN "nameKo" TEXT,ADD COLUMN "nameEn" TEXT,ADD COLUMN "nameVi" TEXT,ADD COLUMN "entryMode" TEXT,ADD COLUMN "requiredFields" TEXT[],ADD COLUMN "orderInput" TEXT,ADD COLUMN "styleInput" TEXT,ADD COLUMN "processInput" TEXT,ADD COLUMN "isActive" BOOL,ADD COLUMN "sortOrder" INT;
      ALTER TABLE "TransactionCodeBase" ADD COLUMN id INT PRIMARY KEY,ADD COLUMN "orderInput" TEXT,ADD COLUMN "styleInput" TEXT,ADD COLUMN "processInput" TEXT,ADD COLUMN "requiredFields" TEXT[],ADD COLUMN "isActive" BOOL DEFAULT true,ADD COLUMN code TEXT,ADD COLUMN "nameKo" TEXT,ADD COLUMN "nameEn" TEXT,ADD COLUMN "nameVi" TEXT;
      CREATE TABLE "OutsourcingServiceType"(id SERIAL PRIMARY KEY,"ownerOrgId" INT,code TEXT,"nameKo" TEXT,"nameEn" TEXT,"nameVi" TEXT,"entryMode" TEXT,"requiredFields" TEXT[],"orderInput" TEXT,"styleInput" TEXT,"processInput" TEXT,"isActive" BOOL,"sortOrder" INT,"systemDefaultId" INT,"isOverridden" BOOL,"updatedAt" TIMESTAMP,UNIQUE("ownerOrgId","systemDefaultId"));
      CREATE TABLE "TransactionCode"(id INT,"ownerOrgId" INT,"serviceTypeId" INT,"baseId" INT,"systemDefaultId" INT,"isActive" BOOL DEFAULT true);
      CREATE TABLE "SettingTransactionCodeDefault"(id INT,"serviceTypeId" INT,"baseId" INT,"taxTreatmentId" INT,code TEXT,"nameKo" TEXT,"nameEn" TEXT,"nameVi" TEXT,"vatEnabled" BOOL,"isActive" BOOL DEFAULT true,"isEnabled" BOOL DEFAULT true,UNIQUE("baseId","taxTreatmentId"));
      CREATE TABLE "OrganizationOutsourcingServiceType"("partnerOrgId" INT,"ownerOrgId" INT,"serviceTypeId" INT,"createdAt" TIMESTAMP,PRIMARY KEY("partnerOrgId","serviceTypeId"));
      ${['WorkLog','WorkOrder','AssignmentPlan'].map(table=>`CREATE TABLE "${table}"(id INT);`).join('\n')}`);
    await db.exec('ALTER TABLE "WorkLog" ADD COLUMN "orgId" INT');
    await db.exec('ALTER TABLE "AssignmentPlan" ADD COLUMN "orgId" INT; CREATE UNIQUE INDEX "AssignmentPlan_id_orgId_key" ON "AssignmentPlan"(id,"orgId"); ALTER TABLE "WorkOrder" ADD PRIMARY KEY(id), ADD COLUMN "createdAt" TIMESTAMP DEFAULT now(), ADD COLUMN "orgId" INT, ADD COLUMN "sellerOrgId" INT; CREATE UNIQUE INDEX "WorkOrder_id_orgId_key" ON "WorkOrder"(id,"orgId"); CREATE UNIQUE INDEX "Style_id_orgId_key" ON "Style"(id,"orgId");');
    await db.exec('CREATE TABLE "WorkOrderItem"(id INT PRIMARY KEY,"workOrderId" INT,"styleId" INT,"colorId" INT,gender TEXT,"sizeQuantities" JSONB)');
    await db.exec(`CREATE TYPE "InvoiceStatus" AS ENUM ('ISSUED','CANCELLED','SUPERSEDED'); CREATE TABLE "Invoice"(id TEXT PRIMARY KEY,"sellerOrgId" INT,"invoiceNumber" TEXT,status TEXT,"currencyCode" TEXT,total NUMERIC,"receivableAdded" NUMERIC DEFAULT 0,"pricingBasis" TEXT NOT NULL DEFAULT 'MANUFACTURING_SERVICE_PRICE'); CREATE TABLE "InvoiceDraft"(id TEXT PRIMARY KEY,"sellerOrgId" INT,content JSONB)`);
    await db.exec('ALTER TABLE "Invoice" ADD COLUMN snapshot JSONB');
    await db.exec('CREATE TABLE "InvoiceOrder"(id INT PRIMARY KEY,"invoiceId" TEXT); CREATE TABLE "InvoiceLine"(id INT PRIMARY KEY,"invoiceId" TEXT)');
    await db.exec('CREATE TABLE "StyleProcess"(id INT PRIMARY KEY,"styleId" INT,"orgId" INT,UNIQUE(id,"styleId","orgId"))');
    await db.exec('ALTER TABLE "Style" ADD COLUMN IF NOT EXISTS "customerOrgId" INT, ADD COLUMN IF NOT EXISTS code TEXT, ADD COLUMN IF NOT EXISTS name TEXT, ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP DEFAULT now(), ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP DEFAULT now()');
    await db.exec(['SalaryItemRate','EmployeeCompensationPolicy','EmployeePayTypePolicy'].map(table=>`CREATE TABLE "${table}"(id INT PRIMARY KEY,"payType" TEXT);`).join('\n'));
    await db.exec(['ProcessMasterOption','Factory','Warehouse','EmployeeGrade','SalaryItem','AttrColor','AttrCategory','AttrProcess','PriorCompletionReason','TaxTreatment'].map(table=>`CREATE TABLE "${table}"(id INT PRIMARY KEY,name TEXT);`).join('\n'));
    await db.exec('ALTER TABLE "Factory" ADD COLUMN "orgId" INT, ADD UNIQUE(id,"orgId")');
    await db.exec('ALTER TABLE "EmployeeGrade" ADD COLUMN "orgId" INT, ADD COLUMN "setId" INT, ADD COLUMN "sortOrder" INT,ADD COLUMN "isActive" BOOL DEFAULT true,ADD UNIQUE(id,"orgId"); CREATE TABLE "EmployeeGradeSet"("orgId" INT,id INT PRIMARY KEY,"isActive" BOOL DEFAULT true)');
    await db.exec('ALTER TABLE "TaxTreatment" ADD COLUMN code TEXT,ADD COLUMN suffix TEXT');
    await db.exec(`UPDATE "Organization" SET name='Fixture organization '||id WHERE name IS NULL`);
    await db.exec('ALTER TABLE \"PartnerTransactionCost\" ADD COLUMN description TEXT, ADD COLUMN quantity NUMERIC');
    const dependencies={env,log:quiet,createClient:()=>({$queryRawUnsafe:async (sql,...params)=>(await db.query(sql,params)).rows,$disconnect:async()=>{closed++;}}),run:async(_exe,args,options)=>{
      runs++;assert.ok(!args.includes(env.DATABASE_URL));assert.equal(options.shell,undefined);
      assert.match(options.input,/BEGIN;[\s\S]*pg_advisory_xact_lock[\s\S]*COMMIT;/);
      assert.ok([migrationSql(),entityMigration.migrationSql()].includes(options.input));
      // This preflight fixture deliberately models only the historical rollout
      // columns. Complete missing baseline record tables before the new policy
      // registration, without creating any business rows or skipping its checks.
      const baseline=require('../backend/src/config/deletionPolicy.json').ordinary.map(name=>'CREATE TABLE IF NOT EXISTS "'+name+'"(id integer PRIMARY KEY);').join('\n')+`
ALTER TABLE "Employee" ADD COLUMN IF NOT EXISTS "payrollExcluded" boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS "EmployeePayrollManagementVersion"(id serial PRIMARY KEY,"orgId" integer,"employeeId" integer,"effectiveMonth" text,"payrollExcluded" boolean);
ALTER TABLE "WorkLog" ADD COLUMN IF NOT EXISTS "factoryId" integer,ADD COLUMN IF NOT EXISTS "workDate" text,ADD COLUMN IF NOT EXISTS "createdAt" timestamp;
ALTER TABLE "AttendanceEntry" ADD COLUMN IF NOT EXISTS "orgId" integer,ADD COLUMN IF NOT EXISTS "factoryId" integer,ADD COLUMN IF NOT EXISTS "workDate" text,ADD COLUMN IF NOT EXISTS "createdAt" timestamp;
ALTER TABLE "OrganizationHoliday" ADD COLUMN IF NOT EXISTS "orgId" integer,ADD COLUMN IF NOT EXISTS "holidayDate" text,ADD COLUMN IF NOT EXISTS "createdAt" timestamp;
ALTER TABLE "PayrollSnapshot" ADD COLUMN IF NOT EXISTS "orgId" integer,ADD COLUMN IF NOT EXISTS "factoryId" integer,ADD COLUMN IF NOT EXISTS month text,ADD COLUMN IF NOT EXISTS "lockedAt" timestamp;
ALTER TABLE "SalaryItem" ADD COLUMN IF NOT EXISTS category text;
ALTER TABLE "SalaryItemRate" ADD COLUMN IF NOT EXISTS "orgId" integer,ADD COLUMN IF NOT EXISTS "factoryId" integer;
ALTER TABLE "CustomerSalesPrice" ADD COLUMN IF NOT EXISTS "salesPriceListId" integer;
ALTER TABLE "CustomerSalesPriceList" ADD COLUMN IF NOT EXISTS "manufacturerOrgId" integer, ADD COLUMN IF NOT EXISTS "brandOrgId" integer;
ALTER TABLE "InvoiceLine" ADD COLUMN IF NOT EXISTS "priceId" integer;
ALTER TABLE "Invoice" ADD COLUMN IF NOT EXISTS "buyerOrgId" integer, ADD COLUMN IF NOT EXISTS "rootInvoiceId" text;
ALTER TABLE "InvoiceOrder" ADD COLUMN IF NOT EXISTS "workOrderId" integer;
CREATE TABLE IF NOT EXISTS "SalarySystemVersion"(id integer PRIMARY KEY,"orgId" integer,"factoryId" integer,snapshot jsonb);`;
      await db.exec(options.input.replace('-- Ordinary records are unused-only.',baseline+'\n-- Ordinary records are unused-only.'));
      if(options.input===entityMigration.migrationSql())assert.deepEqual(await missingSchema({$queryRawUnsafe:async (sql,...params)=>(await db.query(sql,params)).rows}),[]);
      return {status:0};
    }};
    await runRailwayPreflight(dependencies); await runRailwayPreflight(dependencies);
    assert.equal(runs,2);assert.equal(closed,2);
    assert.deepEqual((await db.query(`SELECT amount::text,"expenseRequestId","expenseRequestLine" FROM "PartnerTransactionCost" WHERE id='legacy'`)).rows,[{amount:'123',expenseRequestId:null,expenseRequestLine:null}]);
  }finally{await db.close();}
});
test('migration failure stops launch, disconnects and never exposes subprocess credentials', async () => {
  let closed=false;const logs=[];
  const db={$queryRawUnsafe:async()=>[],$disconnect:async()=>{closed=true;}};
  await assert.rejects(runRailwayPreflight({env,createClient:()=>db,log:value=>logs.push(value),run:()=>({status:1,stderr:env.DATABASE_URL})}),/Migration failed/);
  assert.ok(closed); assert.ok(!logs.join('').includes('secret'));
});

test('expense style FK repairs customer scope, preserves rows, rejects other manufacturers and refuses orphan repair',async()=>{
  const db=new PGlite();
  const repair=fs.readFileSync('backend/prisma/migrations/20261020120000_expense_style_manufacturer_fk/migration.sql','utf8');
  try{
    await db.exec(`CREATE TABLE "Style"(id INT PRIMARY KEY,"orgId" INT,"customerOrgId" INT,UNIQUE(id,"customerOrgId"));
      CREATE TABLE "PartnerTransactionCost"(id TEXT PRIMARY KEY,"orgId" INT,"styleId" INT,amount NUMERIC,
        CONSTRAINT "TransactionCost_style_scope_fkey" FOREIGN KEY("styleId","orgId") REFERENCES "Style"(id,"customerOrgId"));
      INSERT INTO "Style" VALUES(34,1,2); INSERT INTO "PartnerTransactionCost" VALUES('legacy',1,NULL,510000);`);
    await assert.rejects(db.exec(`INSERT INTO "PartnerTransactionCost" VALUES('valid',1,34,510000)`),/TransactionCost_style_scope_fkey/);
    await db.exec(repair);await db.exec(repair);
    await db.exec(`INSERT INTO "PartnerTransactionCost" VALUES('valid',1,34,510000)`);
    await assert.rejects(db.exec(`INSERT INTO "PartnerTransactionCost" VALUES('foreign',2,34,510000)`),/TransactionCost_style_scope_fkey/);
    assert.deepEqual((await db.query(`SELECT amount::text FROM "PartnerTransactionCost" ORDER BY id`)).rows,[{amount:'510000'},{amount:'510000'}]);
    await db.exec(`DELETE FROM "PartnerTransactionCost" WHERE id='valid'; ALTER TABLE "PartnerTransactionCost" DROP CONSTRAINT "TransactionCost_style_scope_fkey";
      ALTER TABLE "PartnerTransactionCost" ADD CONSTRAINT "TransactionCost_style_scope_fkey" FOREIGN KEY("styleId","orgId") REFERENCES "Style"(id,"customerOrgId");
      INSERT INTO "PartnerTransactionCost" VALUES('needs-review',2,34,42);`);
    await assert.rejects(db.exec(repair),/EXPENSE_STYLE_OWNER_MISMATCH/);
  }finally{await db.close();}
});
