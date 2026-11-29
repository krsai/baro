import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
const migration=await readFile('backend/prisma/migrations/20261129040000_company_document_numbers/migration.sql','utf8');
export async function companyNumberFixture(){
 const pg=new PGlite();
 await pg.exec(`CREATE TABLE "Organization"(id integer PRIMARY KEY,code text);
 INSERT INTO "Organization" VALUES(1,'DEXL'),(2,'BRVN'),(3,NULL);
 CREATE TABLE "Invoice"(id text PRIMARY KEY,"sellerOrgId" int,"invoiceNumber" text,snapshot jsonb);
 CREATE TABLE "ExpenseRequest"(id serial PRIMARY KEY,"orgId" int,"managementNumber" text,remark text);
 CREATE TABLE "PayrollPayableDocument"(id text PRIMARY KEY,"orgId" int,"managementNumber" text);
 CREATE TABLE "FreightJob"(id text PRIMARY KEY,"orgId" int,number text);
 CREATE TABLE "FreightDispatch"(id text PRIMARY KEY,"orgId" int,number text);
 CREATE TABLE "BankLedgerDocument"(id text PRIMARY KEY,"orgId" int,"managementNumber" text,"transactionDate" text,"changeRequestId" text,"evidenceFiles" jsonb);
 CREATE TABLE "BankLedgerManagementNumber"("entryId" text PRIMARY KEY,"orgId" int,"managementNumber" text,year int,sequence int,origin text,"originalRow" jsonb,UNIQUE("orgId",year,sequence));
 CREATE TABLE "BankLedgerNumberCounter"("orgId" int,year int,"lastNumber" int,PRIMARY KEY("orgId",year));
 CREATE TABLE "ChangeApprovalRequest"(id text,"orgId" int,menu text,operation text,status text,"decidedByEmployeeId" int,payload jsonb);
 INSERT INTO "Invoice" VALUES('old',1,'INV-2026-000001','{"number":"INV-2026-000001"}');
 INSERT INTO "ExpenseRequest"("orgId",remark) VALUES(1,'Legacy');`);
 await pg.exec(migration);
 await pg.exec(await readFile('backend/prisma/migrations/20261129050000_document_number_continuity/migration.sql','utf8'));
 const query=async(sql,...args)=>(await pg.query(sql,args)).rows;
 const allocate=async(org,kind,manual='',at='2026-11-30T16:59:59Z')=>(await query('SELECT baro_allocate_document_number($1,$2,$3,$4) AS number',org,kind,manual,at))[0].number;
 return {pg,query,allocate};
}
