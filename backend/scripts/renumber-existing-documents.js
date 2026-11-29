const path=require('node:path');
require('dotenv').config({path:path.resolve(__dirname,'../.env'),quiet:true});
const {assertSafeApplicationDatabaseEnv,resolveDatabaseHost}=require('../src/config/databaseTargetGuard');
const {PrismaClient}=require('@prisma/client');
const {inspect,renumber}=require('./lib/document-number-maintenance');
const {migrations,runEntityProfileMigrations}=require('./migrate-entity-profiles');
const {missingSchema}=require('./railway-schema-preflight');
async function main(){
 assertSafeApplicationDatabaseEnv(process.env);
 const url=process.env.DIRECT_URL||process.env.DATABASE_URL,host=resolveDatabaseHost(url);
 if(!host||!/(?:^|\.)(?:rlwy\.net|railway\.app|railway\.internal)$/.test(host))throw Error('RAILWAY_APPLICATION_DATABASE_REQUIRED');
 const args=process.argv.slice(2),orgIds=(args.find(v=>v.startsWith('--org-ids='))||'').slice(10).split(',').filter(Boolean).map(Number);
 const modes=['--inspect','--prepare','--verify','--apply'];
 if(args.some(v=>!modes.includes(v)&&!v.startsWith('--org-ids='))||args.filter(v=>modes.includes(v)).length!==1)throw Error('EXPLICIT_MAINTENANCE_MODE_REQUIRED');
 const db=new PrismaClient({datasources:{db:{url}}});
 try{
  if(args.includes('--inspect'))return console.log(JSON.stringify(await inspect(db,orgIds)));
  const applied=await db.$queryRawUnsafe('SELECT version,checksum FROM "EntitySchemaMigration"');
  const required=migrations(),pending=required.filter(m=>!applied.some(row=>row.version===m.version));
  if(required.some(m=>applied.some(row=>row.version===m.version&&row.checksum!==m.checksum)))throw Error('MIGRATION_CHECKSUM_MISMATCH');
  if(args.includes('--prepare')){
   if(pending.some(m=>m.version!=='20261129060000_existing_document_number_changes'))throw Error('UNRELATED_MIGRATIONS_PENDING');
   await runEntityProfileMigrations({env:process.env,db,log:()=>{}});
   if((await missingSchema(db)).length)throw Error('APPLICATION_SCHEMA_NOT_READY');
   return console.log(JSON.stringify({action:'metadata-prepared',businessRowsChanged:0}));
  }
  if(pending.length||(await missingSchema(db)).length)throw Error('APPLICATION_SCHEMA_NOT_READY');
  console.log(JSON.stringify(await renumber({db,orgIds,apply:args.includes('--apply')})));
 }finally{await db.$disconnect();}
}
if(require.main===module)main().catch(error=>{const reason=String(error?.message||'').match(/^(?:DOCUMENT_NUMBER|MIGRATION|APPLICATION_SCHEMA|UNRELATED_MIGRATIONS|RAILWAY_APPLICATION|EXPLICIT_MAINTENANCE)[A-Z_]*/)?.[0]||error?.code||'FAILED';console.error('[document-number-maintenance] '+reason+': no partial number changes were committed. Credentials and original document contents are not logged.');process.exitCode=1;});
module.exports={main};
