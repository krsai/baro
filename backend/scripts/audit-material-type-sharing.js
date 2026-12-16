// Inspect real shared name candidates without creating or changing company types.
const path=require('node:path');
require('dotenv').config({path:path.join(__dirname,'../.env'),quiet:true});
require('../src/config/databaseTargetGuard').assertSafeApplicationDatabaseEnv();
const {PrismaClient}=require('@prisma/client');
const {sharedMaterialTypeSuggestions}=require('../dist/services/materialTypeSuggestions');
const db=new PrismaClient();
async function main(){
 const report=await db.$transaction(async tx=>{
  await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
  const bases=await tx.transactionCodeBase.findMany({where:{isActive:true,materialSettings:{path:['enabled'],equals:true}},select:{id:true,code:true},orderBy:{code:'asc'}});
  const result=[];
  for(const base of bases){
   const names=await sharedMaterialTypeSuggestions(tx,base.id,[]);
   if(names.length)result.push({code:base.code,sharedTypes:names});
  }
  return result;
 },{timeout:60000});
 console.log(JSON.stringify({readOnly:true,codes:report},null,2));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>db.$disconnect());
