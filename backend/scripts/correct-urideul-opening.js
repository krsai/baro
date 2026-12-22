// User-authorized correction, pinned to the verified company, source and receipt.
// Default is read-only. --apply requires the fingerprint from the read-only run.
const {createHash}=require('node:crypto');
const {correctOpeningBalance,withOpeningCorrections}=require('../dist/services/openingBalanceCorrection');
const {outstandingReport,cashPlanRows}=require('../dist/services/accountOverview');
const {ledgerScale4}=require('../dist/services/bankLedger');
const ITEM='93f549f5-1f19-421c-87f2-59cdef7f0cbc',ENTRY='3f53a16a-5b73-43d9-a77a-412f4adbd935';
const KEY='CORRECT_URIDEUL_OPENING_20261222';
const body={revision:0,clientKey:KEY,amount:'5227.70',expectedRemaining:'5227.70',effectiveDate:'2026-12-22',reason:'2026년 9월 이미 수령한 USD 5,227.70이 기초 채권에 잘못 포함되어 정정. 2026-12-07 MB(USD) 입금 USD 5,167.90과 연결 이력은 보존.'};
async function snapshot(db){
 return db.$transaction(async tx=>{
  await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
  const source=await tx.accountingOpeningItem.findFirst({where:{id:ITEM,orgId:1},include:{allocations:true}});
  const entry=await tx.bankLedgerEntry.findFirst({where:{id:ENTRY,orgId:1},include:{account:true,settlementLines:true,allocations:true,openingAllocations:true}});
  const actor=await tx.employee.findFirst({where:{id:1,orgId:1,status:'ACTIVE',orgRole:'ADMIN'},select:{id:true,name:true,orgId:true,orgRole:true}});
  const events=await tx.$queryRawUnsafe(`SELECT *,amount::text AS amount FROM "AccountingOpeningCorrection" WHERE "openingItemId"=$1 AND "orgId"=1 ORDER BY revision`,ITEM);
  if(!actor||!source||source.partyOrgId!==3||source.kind!=='OPENING'||source.currencyCode!=='USD'||String(source.amount)!=='10395.6'||source.invoiceId||source.voidedAt||source.allocations.length!==1||source.allocations[0].entryId!==ENTRY||String(source.allocations[0].amount)!=='5167.9'||!entry||entry.voidedAt||entry.direction!=='IN'||entry.transactionDate!=='2026-12-07'||String(entry.amount)!=='5167.9'||entry.account.currencyCode!=='USD')throw Error('CORRECTION_TARGET_CHANGED');
  return {source,entry,actor,events};
 });
}
async function run(db,{apply=false,revision}={}){
 const before=await snapshot(db),fingerprint=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
 if(before.events.length){
  if(before.events.length!==1||before.events[0].clientKey!==KEY||before.events[0].reason!==body.reason||ledgerScale4(before.events[0].amount)!==ledgerScale4(body.amount)||before.events[0].actorId!==1||before.events[0].revision!==1||before.events[0].effectiveDate!==body.effectiveDate)throw Error('CORRECTION_TARGET_CHANGED');
  return {alreadyCorrected:true,eventId:before.events[0].id,remaining:'0.00'};
 }
 const expected=fingerprint(before);
 if(!apply)return {mode:'READ_ONLY',revision:expected,actor:before.actor,openingItemId:ITEM,originalAmount:'10395.60',receipt:{id:ENTRY,date:before.entry.transactionDate,amount:'5167.90'},correction:body.amount,remainingAfter:'0.00'};
 if(revision!==expected)throw Error('CORRECTION_REVISION_CHANGED');
 const event=await correctOpeningBalance(db,1,1,ITEM,body);
 const after=await snapshot(db);
 if(fingerprint(before.source)!==fingerprint(after.source)||fingerprint(before.entry)!==fingerprint(after.entry))throw Error('CORRECTION_SOURCE_PRESERVATION_FAILED');
 const [corrected]=await withOpeningCorrections(db,1,[{...after.source,allocations:[{amount:'5167.90'}]}],'2026-12-22');
 const report=outstandingReport([],[],[],[corrected]),plan=cashPlanRows([],[],[],[corrected],[],[]);
 if(report.receivableRows.length||plan.length)throw Error('CORRECTION_REMAINING_NOT_ZERO');
 return {mode:'APPLIED',eventId:event.id,correction:body.amount,remaining:'0.00',originalAndReceiptPreserved:true};
}
module.exports={run};
if(require.main===module){
 require('dotenv').config({path:require('node:path').join(__dirname,'../.env'),quiet:true});
 require('../src/config/databaseTargetGuard').assertSafeApplicationDatabaseEnv(process.env);
 const db=new (require('@prisma/client').PrismaClient)();
 run(db,{apply:process.argv.includes('--apply'),revision:process.argv.find(value=>value.startsWith('--revision='))?.slice(11)}).then(result=>console.log(JSON.stringify(result,null,2))).catch(error=>{console.error(error.message?.startsWith('CORRECTION_')?error.message:'Correction did not complete.');process.exitCode=1;}).finally(()=>db.$disconnect());
}
