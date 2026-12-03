// Aggregate-only, read-only audit. No names, addresses, IDs or credentials leave the DB process.
const path=require('node:path');
const {PrismaClient}=require('@prisma/client');
const {normalizeTextValue,companyNameCase,setTextAcronyms,setTextUnits,setProtectedTextCodes}=require('../dist/utils/humanTextCase');
const {readTextNormalizationSettings}=require('../dist/services/textAcronyms');
const sources=[
 ['Organization',{name:'company',nameKo:'company',nameVi:'company',address:'title',representative:'person'}],
 ['Employee',{name:'person',requestedName:'person'}],
 ['Factory',{address:'title',manager:'person'}],
 ['FreightTransportTask',{driver:'person'}],
 ['CompanyIdentity',{address:'title'}],
 ['OrgRelationship',{managerName:'person'}],
 ['OnboardingRequest',{companyAddress:'title',contactName:'person'}],
];
const jsonSources=[['PartnerContact','data'],['PartnerContact','base'],['CompanyProfileDefault','data'],['CompanyProfileDefault','registrationData'],['ShippingPreset','data']];
function record(counts,key,value,policy){
 const count=counts[key]??= {present:0,noncanonical:0};
 if(typeof value!=='string'||!value.trim())return;
 count.present++;if(normalizeTextValue(value,policy)!==value)count.noncanonical++;
}
async function audit(db){
 return db.$transaction(async tx=>{
  await tx.$executeRawUnsafe('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const settings=await readTextNormalizationSettings(tx);setTextAcronyms(settings.entries);setTextUnits(settings.units);setProtectedTextCodes(settings.protectedCodes);
  const columns=await tx.$queryRawUnsafe('SELECT table_name,column_name FROM information_schema.columns WHERE table_schema=current_schema()'),has=(table,key)=>columns.some(row=>row.table_name===table&&row.column_name===key),results=[];
  for(const [table,policies]of sources){
   const keys=Object.keys(policies).filter(key=>has(table,key));if(!keys.length)continue;
   const metadata=table==='Organization'?['partyKind','businessLegalForm'].filter(key=>has(table,key)):[];
   const counts={},rows=await tx.$queryRawUnsafe('SELECT '+[...keys,...metadata].map(key=>'"'+key+'"').join(',')+' FROM "'+table+'"');
   for(const row of rows)for(const key of keys)record(counts,key,row[key],policies[key]==='company'?companyNameCase(row):policies[key]);
   results.push({source:table,records:rows.length,fields:counts});
  }
  for(const [table,column]of jsonSources){
   if(!has(table,column))continue;
   const counts={},rows=await tx.$queryRawUnsafe('SELECT "'+column+'"'+(table==='ShippingPreset'?',kind':'')+' FROM "'+table+'"');
   for(const row of rows){const value=row[column];record(counts,'address',value?.address,'title');record(counts,'contactName',value?.contactName,'person');if(row.kind==='REQUESTER')record(counts,'name',value?.name,'person');}
   results.push({source:table+'.'+column,records:rows.length,preservedBaseline:['base','registrationData'].includes(column),fields:counts});
  }
  // Current document text is reported separately; it is intentionally frozen on copy.
  const counts={},jobs=await tx.freightJob.findMany({select:{data:true}});
  for(const {data}of jobs){
   for(const role of ['shipper','consignee','notify']){record(counts,role+'.address',data?.[role+'Party']?.address,'title');record(counts,role+'.contactName',data?.[role+'Party']?.contactName,'person');}
   record(counts,'actualRequesterName',data?.actualRequesterName,'person');record(counts,'actualRequesterAddress',data?.actualRequesterAddress,'title');record(counts,'recipient',data?.recipient,'person');
  }
  results.push({source:'FreightJob.data',records:jobs.length,preservedDocumentText:true,fields:counts});
  return results;
 },{timeout:60000});
}
async function main(){
 require('dotenv').config({path:path.join(__dirname,'../.env'),quiet:true});
 require('../src/config/databaseTargetGuard').assertSafeApplicationDatabaseEnv(process.env);
 const db=new PrismaClient({datasources:{db:{url:process.env.DIRECT_URL||process.env.DATABASE_URL}}});
 try{console.log(JSON.stringify(await audit(db),null,2));}finally{await db.$disconnect();}
}
if(require.main===module)main().catch(error=>{console.error('[human-text-case-audit] Read-only inspection failed ('+(error.code||'UNAVAILABLE')+'); no data changed.');process.exitCode=1;});
module.exports={audit,record};
