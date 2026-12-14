import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import path from 'node:path';
const require=createRequire(import.meta.url);

// Match the isolated PGlite fixture's rollout ordering on native PostgreSQL.
// This initializer is only for a newly created, disposable empty database.
export function currentPostgresSchema(backend,env){
 const cli=path.join(backend,'node_modules/prisma/build/index.js');
 let sql=execFileSync(process.execPath,[cli,'migrate','diff','--from-empty','--to-schema-datamodel','prisma/schema.prisma','--script'],{cwd:backend,env,encoding:'utf8',maxBuffer:20*1024*1024});
 sql+='\n'+require('../../backend/scripts/migrate-expenses.js').migrationSql();
 for(const migration of require('../../backend/scripts/migrate-entity-profiles.js').migrations()){
  const {version}=migration;
  if(version==='20261110020000_general_invoices')sql+='\nALTER TABLE "Invoice" DROP COLUMN IF EXISTS "documentKind" CASCADE;';
  if(version==='20261108010000_style_product_ownership')sql+='\nALTER TABLE "Style" DROP COLUMN IF EXISTS "productStyleId" CASCADE, DROP COLUMN IF EXISTS "productOwnerOrgId" CASCADE, DROP COLUMN IF EXISTS "appliedProductRevision" CASCADE;';
  for(const match of migration.sql.matchAll(/CREATE TABLE "([^"]+)"/g))sql+='\nDROP TABLE IF EXISTS "'+match[1]+'" CASCADE;';
  for(const match of migration.sql.matchAll(/CREATE (?:UNIQUE )?INDEX "([^"]+)"/g))sql+='\nDROP INDEX IF EXISTS "'+match[1]+'";';
  for(const match of migration.sql.matchAll(/ALTER TABLE "([^"]+)" ADD CONSTRAINT "([^"]+)"/g)){
   if(migration.sql.includes('DROP CONSTRAINT "'+match[2]+'"')||migration.sql.includes('DROP CONSTRAINT IF EXISTS "'+match[2]+'"'))continue;
   sql+='\nALTER TABLE IF EXISTS "'+match[1]+'" DROP CONSTRAINT IF EXISTS "'+match[2]+'";';
  }
  sql+='\n'+migration.sql;
 }
 execFileSync(process.execPath,[cli,'db','execute','--stdin','--schema','prisma/schema.prisma'],{cwd:backend,env,input:sql,stdio:'pipe',maxBuffer:20*1024*1024});
}
