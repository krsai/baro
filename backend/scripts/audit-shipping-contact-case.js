// Read-only casing diagnosis. Never prints addresses, names or credentials.
const path=require('node:path');
const {PrismaClient}=require('@prisma/client');
const {normalizeTextField}=require('../dist/utils/humanTextCase');
const fields=value=>Object.fromEntries(['address','contactName'].map(key=>[key,{present:!!value?.[key],canonical:!value?.[key]||value[key]===normalizeTextField(value[key],key)}]));
async function audit(){
 require('dotenv').config({path:path.join(__dirname,'../.env'),quiet:true});
 require('../src/config/databaseTargetGuard').assertSafeApplicationDatabaseEnv(process.env);
 const number=process.argv[2];if(!number)throw Error('DOCUMENT_NUMBER_REQUIRED');
 const db=new PrismaClient({datasources:{db:{url:process.env.DIRECT_URL||process.env.DATABASE_URL}}});
 try{
  const report=await db.$transaction(async tx=>{
   await tx.$executeRawUnsafe('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
   const jobs=await tx.freightJob.findMany({where:{number},select:{id:true,orgId:true,data:true}}),results=[];
   for(const job of jobs){
    const parties=[];
    for(const role of ['shipper','consignee','notify']){
     const saved=job.data[role+'Party']||{},sourceId=job.data[role+'Id']??saved.id;
     const source=Number.isSafeInteger(sourceId)?await tx.organization.findUnique({where:{id:sourceId},select:{address:true,representative:true}}):null;
     const overrides=Number.isSafeInteger(sourceId)?await tx.$queryRawUnsafe('SELECT data FROM "PartnerContact" WHERE "orgId"=$1 AND "entityId"=$2',job.orgId,sourceId):[];
     parties.push({role,sourceId:sourceId??null,stored:fields(saved),master:source?fields({address:source.address,contactName:source.representative}):null,localOverrides:overrides.map(row=>fields(row.data))});
    }
    results.push({id:job.id,orgId:job.orgId,parties});
   }
   return results;
  },{timeout:20000});
  console.log(JSON.stringify(report,null,2));
 }finally{await db.$disconnect();}
}
if(require.main===module)audit().catch(error=>{console.error('[shipping-contact-case] Read-only inspection failed ('+(error.code||'UNAVAILABLE')+'); no data changed.');process.exitCode=1;});
module.exports={fields};
