// Read-only by default. --apply runs only the registered package/reporting migration,
// verifies immutable business rows in the same transaction, and rolls back on drift.
const path = require('node:path');
require('dotenv').config({path:path.join(__dirname,'../.env'),quiet:true});
require('../src/config/databaseTargetGuard').assertSafeApplicationDatabaseEnv();
const {PrismaClient} = require('@prisma/client');
const db = new PrismaClient();
const {physicalUnitMeasure,unitMeasure,representativeStock}=require('../dist/services/materialConversion');
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const baselinePath=path.join(require('node:os').tmpdir(),'baro-material-package-reporting-baseline.json');
const protectedTables=['BankLedgerEntry','BankLedgerDocument','BankLedgerEvidenceAllocation','PartnerTransactionCost','ExpenseRequest','ExpenseRequestAudit','MaterialItem','InventoryVariant','InventoryMovement','InventoryStockItem','InventoryApprovalRequest'];
async function fingerprints(query){
 const result={};
 for(const table of protectedTables){
  const rows=await query(`SELECT count(*)::integer AS count,md5(coalesce(string_agg(md5(to_jsonb(t)::text),'' ORDER BY md5(to_jsonb(t)::text)),'')) AS hash FROM "${table}" t`);
  result[table]=rows[0];
 }
 return result;
}
async function apply(){
 const {Client}=require('pg'),client=new Client({connectionString:process.env.DIRECT_URL||process.env.DATABASE_URL});
 await client.connect();try{
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ; SET LOCAL lock_timeout='15s'; SET LOCAL statement_timeout='60s'; SELECT pg_advisory_xact_lock(2026102002)");
  const migrations=require('./migrate-entity-profiles').migrations(),version=process.argv.includes('--metric')?'20261216100000_material_metric_reporting':'20261216090000_material_package_reporting',target=migrations.find(m=>m.version===version);
  const rows=(await client.query('SELECT version,checksum FROM "EntitySchemaMigration"')).rows;
  if(migrations.some(m=>m.version!==version&&!rows.some(r=>r.version===m.version&&r.checksum===m.checksum)))throw Error('Other migrations are pending or mismatched; use the common migration runner first.');
  const prior=rows.find(r=>r.version===version);if(prior&&prior.checksum!==target.checksum)throw Error('Migration checksum mismatch');
  const before=await fingerprints(async sql=>(await client.query(sql)).rows);
  if(!prior){await client.query(target.sql);await client.query('INSERT INTO "EntitySchemaMigration"(version,checksum) VALUES($1,$2)',[version,target.checksum]);}
  const after=await fingerprints(async sql=>(await client.query(sql)).rows);
  if(JSON.stringify(before)!==JSON.stringify(after))throw Error('Business rows changed; rolling back');
  await client.query('COMMIT');console.log(JSON.stringify({migration:version,applied:!prior,businessRowsUnchanged:true,protectedTables:before}));
 }catch(e){await client.query('ROLLBACK');throw e;}finally{await client.end();}
}
async function main(){
 if(process.argv.includes('--apply'))await apply();
 const result=await db.$transaction(async tx=>{
  await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
  return {
   units:await tx.expenseUnit.findMany({orderBy:{id:'asc'},select:{id:true,code:true,nameKo:true,categories:true,isActive:true}}),
   codes:await tx.transactionCodeBase.findMany({where:{materialSettings:{path:['enabled'],equals:true}},select:{id:true,code:true,nameKo:true,nameEn:true,materialUnitId:true,materialSettings:true,materialRevision:true}}),
   variants:await tx.$queryRawUnsafe(`SELECT v.id,v."orgId",v."baseId",v."masterId",v.attributes,i."unitId",i.data->'unit' AS unit,i.data AS master FROM "InventoryVariant" v JOIN "MaterialItem" i ON i.id=v."masterId" AND i."orgId"=v."orgId" ORDER BY v."orgId",v."baseId",v.id`),
   ledger:await tx.$queryRawUnsafe(`SELECT id,"orgId","materialItemId","materialVariantId","materialItemSnapshot" FROM "BankLedgerEntry" WHERE "materialItemId" IS NOT NULL ORDER BY "orgId",id`),
   expenses:await tx.$queryRawUnsafe(`SELECT id,"orgId","materialItemId","materialVariantId",quantity,"unitId","materialItemSnapshot" FROM "PartnerTransactionCost" WHERE "materialItemId" IS NOT NULL ORDER BY "orgId",id`),
   payments:await tx.$queryRawUnsafe(`SELECT c.id AS "expenseItemId",a."entryId",a."orgId",e."voidedAt" IS NOT NULL AS voided FROM "BankLedgerEvidenceAllocation" a JOIN "PartnerTransactionCost" c ON c.id=a."expenseItemId" AND c."orgId"=a."orgId" JOIN "BankLedgerEntry" e ON e.id=a."entryId" AND e."orgId"=a."orgId" WHERE c."materialItemId" IS NOT NULL ORDER BY c.id,a."entryId"`),
   legacyUnlinked:await tx.$queryRawUnsafe(`SELECT 'expense' AS source,b.code,count(*)::integer AS count FROM "PartnerTransactionCost" c JOIN "TransactionCode" code ON code.id=c."transactionCodeId" AND code."ownerOrgId"=c."orgId" JOIN "TransactionCodeBase" b ON b.id=code."baseId" WHERE b."materialSettings"->>'enabled'='true' AND c."materialItemId" IS NULL GROUP BY b.code UNION ALL SELECT 'ledger',b.code,count(*)::integer FROM "BankLedgerEntry" e JOIN "TransactionCode" code ON code.id=e."accountingCodeId" AND code."ownerOrgId"=e."orgId" JOIN "TransactionCodeBase" b ON b.id=code."baseId" WHERE b."materialSettings"->>'enabled'='true' AND e."materialItemId" IS NULL GROUP BY b.code`),
   legacyInputs:await tx.$queryRawUnsafe(`SELECT 'expense' AS source,c.id,b.code,c.quantity::text,u.code AS unit,to_jsonb(c)->'details' AS details FROM "PartnerTransactionCost" c JOIN "TransactionCode" code ON code.id=c."transactionCodeId" AND code."ownerOrgId"=c."orgId" JOIN "TransactionCodeBase" b ON b.id=code."baseId" LEFT JOIN "ExpenseUnit" u ON u.id=c."unitId" WHERE b."materialSettings"->>'enabled'='true' AND c."materialItemId" IS NULL UNION ALL SELECT 'ledger',e.id,b.code,NULL,NULL,jsonb_build_object('purpose',e.purpose,'comparison',e."expenseComparison",'policy',e."noEvidencePolicy") FROM "BankLedgerEntry" e JOIN "TransactionCode" code ON code.id=e."accountingCodeId" AND code."ownerOrgId"=e."orgId" JOIN "TransactionCodeBase" b ON b.id=code."baseId" WHERE b."materialSettings"->>'enabled'='true' AND e."materialItemId" IS NULL`),
   stock:await tx.$queryRawUnsafe(`SELECT v.id,v."orgId",v."baseId",v.attributes,i.data AS master,b.quantity::text AS quantity FROM "InventoryVariant" v JOIN "MaterialItem" i ON i.id=v."masterId" AND i."orgId"=v."orgId" JOIN LATERAL baro_inventory_stock_balances(v."orgId") b ON b.id=v.id ORDER BY v."orgId",v."baseId",v.id`),
   fingerprints:await fingerprints(sql=>tx.$queryRawUnsafe(sql))
  };
 },{timeout:60000});
 if(process.argv.includes('--capture'))fs.writeFileSync(baselinePath,JSON.stringify(result.fingerprints));
 const baseline=process.argv.includes('--verify-baseline')?JSON.parse(fs.readFileSync(baselinePath,'utf8')):null;
 if(baseline&&JSON.stringify(baseline)!==JSON.stringify(result.fingerprints))throw Error('Stored business rows differ from the captured baseline');
 if(process.argv.includes('--legacy-inputs'))return console.log(JSON.stringify(result.legacyInputs,null,2));
 if(process.argv.includes('--details'))return console.log(JSON.stringify(result,null,2));
 const codes=result.codes.map(base=>({...base,reportingUnit:result.units.find(u=>u.id===base.materialSettings.representativeUnitId)?.code||null}));
 const conversions=result.expenses.map(row=>{
  const snapshot=row.materialItemSnapshot,base=codes.find(b=>b.id===snapshot.baseId),target=result.units.find(u=>u.id===base?.materialSettings.representativeUnitId);
  const measure=unitMeasure(snapshot.unit,snapshot),to=physicalUnitMeasure(target);
  const variant=result.variants.find(v=>v.id===row.materialVariantId&&v.orgId===row.orgId);
  return {id:row.id,code:base?.code,quantity:row.quantity,unit:snapshot.unit.code,reportingUnit:target?.code,reportingQuantity:measure&&to&&measure.dimension===to.dimension?measure.factor.mul(row.quantity).div(to.factor).toFixed():null,variantMatches:Boolean(variant&&variant.masterId===row.materialItemId&&snapshot.id===row.materialItemId&&variant.baseId===snapshot.baseId&&variant.unitId===row.unitId),ledgerPayments:result.payments.filter(p=>p.expenseItemId===row.id&&!p.voided).length};
 });
 const stock=[];for(const orgId of new Set(result.stock.map(row=>row.orgId)))stock.push(...await representativeStock(db,orgId,result.stock.filter(row=>row.orgId===orgId)));
 const incompatibleVariants=result.variants.filter(row=>{
  const base=codes.find(b=>b.id===row.baseId),target=result.units.find(u=>u.id===base?.materialSettings.representativeUnitId),from=unitMeasure(row.unit,row.attributes),to=physicalUnitMeasure(target);
  return !from||!to||from.dimension!==to.dimension;
 }).map(row=>({id:row.id,baseId:row.baseId,unit:row.unit.code}));
 const legacyConversions=result.legacyInputs.filter(row=>row.source==='expense').map(row=>{
  const base=codes.find(b=>b.code===row.code),target=result.units.find(u=>u.id===base?.materialSettings.representativeUnitId),unit=result.units.find(u=>u.code.toUpperCase()===row.unit?.toUpperCase()),from=physicalUnitMeasure(unit),to=physicalUnitMeasure(target);
  return {id:row.id,code:row.code,quantity:row.quantity,unit:row.unit,reportingUnit:target?.code,reportingQuantity:from&&to&&from.dimension===to.dimension?from.factor.mul(row.quantity).div(to.factor).toFixed():null,materialLinked:false};
 });
 console.log(JSON.stringify({codes:codes.map(b=>({id:b.id,code:b.code,name:b.nameKo,reportingUnit:b.reportingUnit,revision:b.materialRevision})),units:result.units.map(u=>({id:u.id,code:u.code,categories:u.categories})),variantCount:result.variants.length,incompatibleVariants,legacyUnlinked:result.legacyUnlinked,legacyConversions,directMaterialLedgerCount:result.ledger.length,conversions,stock:stock.map(row=>({code:row.master.baseSnapshot?.code,quantity:row.quantity,unit:row.master.unit.code,sourceCount:row.sources?.length,conversionUnavailable:Boolean(row.conversionUnavailable)})),baselineUnchanged:baseline?true:undefined,businessFingerprint:createHash('sha256').update(JSON.stringify(result.fingerprints)).digest('hex')},null,2));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>db.$disconnect());
