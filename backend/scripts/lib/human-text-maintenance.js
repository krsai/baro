// Explicit, audited correction of stored names/addresses, never an API/startup hook.
const {randomUUID,createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {normalizeTextValue,companyNameCase,setTextAcronyms,setTextUnits,setProtectedTextCodes}=require('../../dist/utils/humanTextCase');
const {readTextNormalizationSettings}=require('../../dist/services/textAcronyms');
const quote=s=>'"'+s.replaceAll('"','""')+'"';
const literal=s=>"'"+s.replaceAll("'","''")+"'";
const clone=value=>value==null?value:JSON.parse(JSON.stringify(value));
const journal='HumanTextCaseCorrection';
const scalarPolicies={
 Organization:{name:'company',nameKo:'company',nameVi:'company',address:'title',representative:'person'},
 CompanyIdentity:{name:'upper',nameKo:'upper',nameVi:'upper',address:'title'},
 Employee:{name:'person',requestedName:'person',bankName:'upper'},
 Factory:{address:'title',manager:'person'},OrgRelationship:{managerName:'person'},
 OnboardingRequest:{companyAddress:'title',contactName:'person'},FreightTransportTask:{driver:'person'},
 OrganizationBankAccount:{displayName:'upper',bankName:'upper',accountHolder:'upper',swiftCode:'upper'},
 BankLedgerAccount:{bankName:'upper',accountHolder:'upper'},EmployeeExpenseBankAccount:{bankName:'upper',accountHolder:'upper'},
};
const jsonColumns={PartnerContact:['data','base'],CompanyProfileDefault:['data','registrationData'],ShippingPreset:['data'],FreightJob:['data','requestSnapshot'],FreightBill:['data'],FreightDocument:['snapshot'],InvoiceDraft:['content'],Invoice:['snapshot'],PartnerTransactionCost:['itemOwnerSnapshot'],BankLedgerEntry:['materialItemSnapshot']};
const tables=[...new Set([...Object.keys(scalarPolicies),...Object.keys(jsonColumns)])].sort();
const nameKeys=new Set(['name','nameKo','nameEn','nameVi']);
const personKeys=new Set(['representative','representativeName','contactName','employeeName','requestedName','manager','managerName','driver','driverName','recipient','recipientName','actualRequesterName']);
const addressKeys=new Set(['address','addressEn','companyAddress','pickupAddress','deliveryAddress','actualRequesterAddress','placeOfReceipt','placeOfDelivery','finalDestination','issuePlace']);
const bankKeys=new Set(['bankName','accountHolder','accountName','swiftCode']);
const caseValue=(value,policy)=>normalizeTextValue(value,policy);
function location(value){
 if(typeof value!=='string')return value;
 // A selected UN/LOCODE is an identifier, not an address word.
 return value.split(/(\([A-Z]{2}[A-Z0-9]{3}\))/g).map(part=>/^\([A-Z]{2}[A-Z0-9]{3}\)$/.test(part)?part:caseValue(part,'title')).join('');
}
function party(value,source){
 if(!value||typeof value!=='object'||Array.isArray(value))return value;
 const result=clone(value),policy=source?companyNameCase(source):value.partyKind||value.businessLegalForm?companyNameCase(value):null;
 for(const key of Object.keys(result)){
  if(nameKeys.has(key)&&policy)result[key]=caseValue(result[key],policy);
  else if(personKeys.has(key))result[key]=caseValue(result[key],'person');
  else if(addressKeys.has(key))result[key]=location(result[key]);
 }
 return result;
}
function composite(value,original,corrected){
 if(typeof value!=='string'||!original||!corrected)return value;
 const replacements=['name','address','contactName'].filter(key=>typeof original[key]==='string'&&original[key]&&original[key]!==corrected[key]).map(key=>[original[key],corrected[key]]).sort((a,b)=>b[0].length-a[0].length);
 if(!replacements.length)return value;
 // Match all old fragments in one pass; never cascade replacements or recase emails.
 const escaped=replacements.map(([old])=>old.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
 const pattern=new RegExp(escaped.join('|'),'g');
 return value.replace(pattern,(matched,offset)=>{
  const before=offset?value[offset-1]:'',after=value[offset+matched.length]||'';
  if(/[\p{L}\p{N}]/u.test(before)||/[\p{L}\p{N}]/u.test(after))return matched;
  return replacements.find(([old])=>old===matched)[1];
 });
}
function genericTree(value,orgs,key='',source){
 if(Array.isArray(value))return value.map(item=>genericTree(item,orgs,key,source));
 if(value&&typeof value==='object'){
  const result={};
  const owner=orgs.get(value.entityId??value.orgId??value.id)||source;
  for(const [child,item]of Object.entries(value)){
   if(['file','files','evidenceFiles','signature','metadata','rawRow','originalRow'].includes(child))result[child]=clone(item);
   else if(['seller','buyer','customer','shipperParty','consigneeParty','notifyParty','issuer','itemOwnerSnapshot','company'].includes(child))result[child]=party(item,orgs.get(item?.entityId??item?.orgId??item?.id)||source);
   else if(nameKeys.has(child)&&['bankAccountSnapshot','snapshot'].includes(key)&&value.bankName!==undefined)result[child]=item;
   else if(personKeys.has(child))result[child]=caseValue(item,'person');
   else if(addressKeys.has(child))result[child]=location(item);
   else if(bankKeys.has(child))result[child]=caseValue(item,'upper');
   else result[child]=genericTree(item,orgs,child,owner);
  }
  return result;
 }
 return value;
}
function shippingData(value,row,orgs){
 if(!value||typeof value!=='object')return value;
 const result=genericTree(value,orgs),pairs=[];
 for(const role of ['shipper','consignee','notify','customer']){
  const key=role==='customer'?'customer':role+'Party',old=value[key];
  const id=value[role+'Id']??old?.id??row.data?.[role+'Id']??(role==='customer'?row.customerId:null);
  const personal=(value.generalCustomer??row.data?.generalCustomer)&&(value.actualRequesterRole??row.data?.actualRequesterRole)===role;
  if(old){result[key]=party(old,personal?{partyKind:'INDIVIDUAL'}:orgs.get(id));pairs.push([old,result[key]]);}
 }
 for(const container of [result,result.workDetails].filter(Boolean)){
  for(const key of ['shipper','consignee','notify','billTo'])if(typeof container[key]==='string')for(const [old,next]of pairs)container[key]=composite(container[key],old,next);
  for(const key of ['origin','destination','pickupAddress','placeOfReceipt','placeOfDelivery'])if(typeof container[key]==='string')container[key]=location(container[key]);
 }
 for(const locations of [result.routeLocations,result.workDetails?.routeLocations].filter(Boolean))for(const key of Object.keys(locations))locations[key]=location(locations[key]);
 for(const details of [result.routeLocationDetails,result.workDetails?.routeLocationDetails].filter(Boolean))for(const item of Object.values(details))if(item&&typeof item==='object'&&typeof item.label==='string'){
  for(const [old,next]of pairs)item.label=composite(item.label,old,next);
  // Address-book company labels with an inline address need separate policies.
  const match=item.label.match(/^(.*?)\s(\([^()]*\))$/);
  if(match)item.label=match[1]+' ('+location(match[2].slice(1,-1))+')';
 }
 return result;
}
function correctedRow(table,row,orgs,jobs=new Map()){
 const result=clone(row);
 for(const [key,policy]of Object.entries(scalarPolicies[table]||{}))if(Object.hasOwn(result,key))result[key]=caseValue(result[key],policy==='company'?companyNameCase(row):policy);
 if(['PartnerContact','CompanyProfileDefault'].includes(table))for(const key of jsonColumns[table])if(result[key])result[key]=party(result[key],orgs.get(row.entityId));
 if(table==='ShippingPreset'){
  if(result.data)result.data=party(result.data,row.kind==='REQUESTER'?{partyKind:'INDIVIDUAL'}:orgs.get(row.partyId));
  if(row.kind==='REQUESTER')result.label=caseValue(row.label,'person');
  else if(row.kind==='PARTY'&&orgs.has(row.partyId))result.label=caseValue(row.label,companyNameCase(orgs.get(row.partyId)));
 }
 if(table==='FreightJob'){
  result.data=shippingData(row.data,row,orgs);
  if(row.requestSnapshot?.data)result.requestSnapshot={...clone(row.requestSnapshot),data:shippingData(row.requestSnapshot.data,row,orgs)};
 }
 if(['Invoice','InvoiceDraft'].includes(table)){
  const key=table==='Invoice'?'snapshot':'content',value=row[key];
  if(value){result[key]=genericTree(value,orgs);for(const role of ['seller','buyer'])if(value.fields?.[role])result[key].fields[role]=party(value.fields[role],orgs.get(row[role+'OrgId']));}
 }
 if(table==='FreightBill'&&row.data){
  const job=jobs.get(row.jobId),original=job?.data||{};
  result.data=genericTree(row.data,orgs);
  for(const role of ['shipper','consignee','notify'])if(row.data[role])result.data[role]=composite(row.data[role],original[role+'Party'],party(original[role+'Party'],orgs.get(original[role+'Id'])));
 }
 if(table==='FreightDocument'&&row.snapshot){
  result.snapshot=genericTree(row.snapshot,orgs);
  if(row.snapshot.source?.data)result.snapshot.source.data=shippingData(row.snapshot.source.data,jobs.get(row.sourceId)||{},orgs);
 }
 if(['PartnerTransactionCost','BankLedgerEntry'].includes(table))for(const key of jsonColumns[table])if(row[key])result[key]=genericTree(row[key],orgs);
 return result;
}
function changes(before,after,prefix='',result=[]){
 if(isDeepStrictEqual(before,after))return result;
 if(before&&after&&typeof before==='object'&&typeof after==='object'){
  if(Array.isArray(before)!==Array.isArray(after)||Object.keys(before).join('|')!==Object.keys(after).join('|'))throw Error('TEXT_CASE_STRUCTURE_CHANGED');
  for(const key of Object.keys(before))changes(before[key],after[key],prefix?prefix+'.'+key:key,result);
 }else{
  if(typeof before!=='string'||typeof after!=='string'||before.toLocaleLowerCase('en-US')!==after.toLocaleLowerCase('en-US'))throw Error('TEXT_CASE_NON_CASE_CHANGE');
  result.push(prefix);
 }
 return result;
}
async function inventory(tx){
 const metadata=await tx.$queryRawUnsafe(`SELECT c.table_name,c.column_name FROM information_schema.columns c WHERE c.table_schema='public' ORDER BY c.table_name,c.ordinal_position`);
 const primary=await tx.$queryRawUnsafe(`SELECT c.relname AS table,a.attname AS column FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid JOIN pg_namespace n ON n.oid=c.relnamespace JOIN LATERAL unnest(i.indkey) WITH ORDINALITY k(attnum,ord) ON true JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=k.attnum WHERE i.indisprimary AND n.nspname='public' ORDER BY c.relname,k.ord`);
 const rows=new Map();for(const table of tables)if(metadata.some(c=>c.table_name===table))rows.set(table,(await tx.$queryRawUnsafe('SELECT to_jsonb(t) AS row FROM '+quote(table)+' t')).map(r=>r.row));
 const orgs=new Map((rows.get('Organization')||[]).map(row=>[row.id,row])),jobs=new Map((rows.get('FreightJob')||[]).map(row=>[row.id,row]));
 const now=(await tx.$queryRawUnsafe('SELECT to_jsonb(CURRENT_TIMESTAMP::timestamp(3)) AS value'))[0].value,plan=[];
 for(const [table,records]of rows)for(const before of records){
  const after=correctedRow(table,before,orgs,jobs),paths=changes(before,after);if(!paths.length)continue;
  const keys=primary.filter(k=>k.table===table).map(k=>k.column);if(!keys.length)throw Error('TEXT_CASE_PRIMARY_KEY_REQUIRED');
  if(Object.hasOwn(after,'updatedAt'))after.updatedAt=now;
  if(Object.hasOwn(after,'version'))after.version=before.version+1;
  else if(Object.hasOwn(after,'revision'))after.revision=before.revision+1;
  const columns=Object.keys(before).filter(key=>!isDeepStrictEqual(before[key],after[key]));
  plan.push({table,key:Object.fromEntries(keys.map(key=>[key,before[key]])),before,after,paths,columns});
 }
 return plan;
}
const summarize=plan=>{const groups={};for(const row of plan){const group=groups[row.table]??={rows:0,fields:0};group.rows++;group.fields+=row.paths.length;}return {rows:plan.length,fields:plan.reduce((n,row)=>n+row.paths.length,0),tables:groups};};
async function configure(tx){const s=await readTextNormalizationSettings(tx);setTextAcronyms(s.entries);setTextUnits(s.units);setProtectedTextCodes(s.protectedCodes);}
async function inspect(db){return db.$transaction(async tx=>{await tx.$executeRawUnsafe('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');await configure(tx);return summarize(await inventory(tx));},{timeout:120000});}
async function fingerprint(tx,expected=false){
 const all=await tx.$queryRawUnsafe("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename");
 const sql=all.filter(r=>r.tablename!==journal).map(({tablename})=>{
  const value=expected?`COALESCE((SELECT p."afterRow" FROM pg_temp.baro_text_case_plan p WHERE p."sourceTable"=${literal(tablename)} AND p."beforeRow"=to_jsonb(t)),to_jsonb(t))`:'to_jsonb(t)';
  return `SELECT ${literal(tablename)} AS table,count(*)::int AS count,md5(coalesce(string_agg(md5((${value})::text),'' ORDER BY md5((${value})::text)),'')) AS digest FROM ${quote(tablename)} t`;
 });
 return tx.$queryRawUnsafe('SELECT * FROM ('+sql.join(' UNION ALL ')+') f ORDER BY "table"');
}
async function correct({db,apply=false,rollbackRunId,expectedPlan,afterUpdates,onProgress=()=>{}}){
 const runId=randomUUID(),rolledBack=Error('TEXT_CASE_VERIFIED_ROLLBACK');let report;
 try{return await db.$transaction(async tx=>{
  await tx.$executeRawUnsafe("SET LOCAL lock_timeout='10s'");await tx.$executeRawUnsafe("SET LOCAL statement_timeout='120s'");
  await tx.$queryRawUnsafe('SELECT pg_advisory_xact_lock(2026120304)::text');
  for(const table of tables)if((await tx.$queryRawUnsafe('SELECT to_regclass($1)::text AS name',quote(table)))[0].name)await tx.$executeRawUnsafe('LOCK TABLE '+quote(table)+' IN SHARE ROW EXCLUSIVE MODE');
  onProgress('locks-acquired');
  await configure(tx);
  let plan;
  if(rollbackRunId){
   if(!/^[a-f0-9-]{36}$/.test(rollbackRunId))throw Error('TEXT_CASE_INVALID_RUN');
   const originals=await tx.$queryRawUnsafe('SELECT * FROM '+quote(journal)+' WHERE "runId"=$1 ORDER BY "sourceTable","sourceKey"::text',rollbackRunId);
   if(!originals.length)throw Error('TEXT_CASE_RUN_NOT_FOUND');
   plan=originals.map(r=>({table:r.sourceTable,key:r.sourceKey,before:r.afterRow,after:r.beforeRow,paths:r.changedPaths,columns:Object.keys(r.beforeRow).filter(key=>!isDeepStrictEqual(r.beforeRow[key],r.afterRow[key]))}));
  }else plan=await inventory(tx);
  const stable=plan.map(p=>({table:p.table,key:p.key,before:p.before,edits:p.paths.map(path=>{let value=p.after;for(const key of path.split('.'))value=value[key];return {path,value};})})).sort((a,b)=>(a.table+JSON.stringify(a.key)).localeCompare(b.table+JSON.stringify(b.key)));
  const planHash=createHash('sha256').update(JSON.stringify(stable)).digest('hex');
  if(expectedPlan&&planHash!==expectedPlan)throw Error('TEXT_CASE_PLAN_CHANGED');
  report={action:apply?'applied':'verified-rollback',runId,planHash,...summarize(plan)};if(!plan.length)return {...report,runId:null};
  onProgress('plan-verified');
  await tx.$executeRawUnsafe('CREATE TEMP TABLE baro_text_case_plan ("sourceTable" text NOT NULL,"sourceKey" jsonb NOT NULL,"beforeRow" jsonb NOT NULL,"afterRow" jsonb NOT NULL,"changedPaths" jsonb NOT NULL) ON COMMIT DROP');
  for(const p of plan){
   if(!tables.includes(p.table))throw Error('TEXT_CASE_INVALID_SOURCE');
   // Patch string leaves inside PostgreSQL. A JS JSON round trip must not alter
   // the scale/precision of an untouched numeric value anywhere in the row.
   const args=[p.table,JSON.stringify(p.key),JSON.stringify(p.paths),JSON.stringify(p.after),JSON.stringify(p.before)];let expression='to_jsonb(t)';
   for(const path of p.paths){const parts=path.split('.');let value=p.after;for(const part of parts)value=value[part];args.push(parts,JSON.stringify(value));expression=`jsonb_set(${expression},$${args.length-1}::text[],$${args.length}::jsonb,false)`;}
   for(const key of p.columns.filter(key=>['updatedAt','version','revision'].includes(key)))expression=`jsonb_set(${expression},ARRAY[${literal(key)}],(SELECT to_jsonb(r.${quote(key)}) FROM jsonb_populate_record(NULL::${quote(p.table)},$4::jsonb) r),false)`;
   if(await tx.$executeRawUnsafe(`INSERT INTO pg_temp.baro_text_case_plan SELECT $1,$2::jsonb,to_jsonb(t),${expression},$3::jsonb FROM ${quote(p.table)} t WHERE to_jsonb(t)=$5::jsonb`,...args)!==1)throw Error('TEXT_CASE_SOURCE_CHANGED');
  }
  const before=await fingerprint(tx);onProgress('originals-fingerprinted');
  const expected=await fingerprint(tx,true);onProgress('expected-fingerprinted');
  const guards=await tx.$queryRawUnsafe(`SELECT DISTINCT p.oid::int AS oid,pg_get_functiondef(p.oid) AS definition,p.prosrc AS source,l.lanname AS language FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_language l ON l.oid=p.prolang JOIN pg_class c ON c.oid=t.tgrelid WHERE NOT t.tgisinternal AND c.relname=ANY($1::text[]) ORDER BY oid`,[...new Set(plan.map(p=>p.table))]);
  const triggers=await tx.$queryRawUnsafe("SELECT tgrelid::text,tgname,tgenabled FROM pg_trigger WHERE NOT tgisinternal ORDER BY tgrelid,tgname");
  await tx.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS ${quote(journal)} ("runId" text NOT NULL,"sourceTable" text NOT NULL,"sourceKey" jsonb NOT NULL,"beforeRow" jsonb NOT NULL,"afterRow" jsonb NOT NULL,"changedPaths" jsonb NOT NULL,"reversesRunId" text,"createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY("runId","sourceTable","sourceKey"))`);
  await tx.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION baro_human_text_case_audit_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'TEXT_CASE_AUDIT_IMMUTABLE'; END $$`);
  await tx.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "HumanTextCaseCorrection_immutable" ON ${quote(journal)}`);
  await tx.$executeRawUnsafe(`CREATE TRIGGER "HumanTextCaseCorrection_immutable" BEFORE UPDATE OR DELETE ON ${quote(journal)} FOR EACH ROW EXECUTE FUNCTION baro_human_text_case_audit_immutable()`);
  await tx.$executeRawUnsafe('INSERT INTO '+quote(journal)+'("runId","sourceTable","sourceKey","beforeRow","afterRow","changedPaths","reversesRunId") SELECT $1,"sourceTable","sourceKey","beforeRow","afterRow","changedPaths",$2 FROM pg_temp.baro_text_case_plan',runId,rollbackRunId||null);
  onProgress('originals-journaled');
  for(const guard of guards){
   if(guard.language!=='plpgsql'||!guard.source.match(/\bBEGIN\b/i)||!guard.definition.includes(guard.source))throw Error('TEXT_CASE_UNSUPPORTED_GUARD');
   const source=guard.source.replace(/\bBEGIN\b/i,`BEGIN
 IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM pg_temp.baro_text_case_plan p WHERE p."sourceTable"=TG_TABLE_NAME AND p."beforeRow"=to_jsonb(OLD) AND p."afterRow"=to_jsonb(NEW)) THEN RETURN NEW; END IF;`);
   await tx.$executeRawUnsafe(guard.definition.replace(guard.source,()=>source));
  }
  for(const p of plan){
   const columns=p.columns.map(quote).join(','),filter='p."sourceTable"=$1 AND p."sourceKey"=$2::jsonb',sql=`UPDATE ${quote(p.table)} t SET (${columns})=(SELECT ${p.columns.map(c=>'r.'+quote(c)).join(',')} FROM pg_temp.baro_text_case_plan p CROSS JOIN LATERAL jsonb_populate_record(NULL::${quote(p.table)},p."afterRow") r WHERE ${filter}) WHERE to_jsonb(t)=(SELECT p."beforeRow" FROM pg_temp.baro_text_case_plan p WHERE ${filter})`;
   if(await tx.$executeRawUnsafe(sql,p.table,JSON.stringify(p.key))!==1)throw Error('TEXT_CASE_SOURCE_CHANGED');
  }
  onProgress('rows-updated');
  if(afterUpdates)await afterUpdates(tx,report);
  await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE');
  const actual=await fingerprint(tx);
  if(!isDeepStrictEqual(actual,expected)){
   const error=Error('TEXT_CASE_UNRELATED_DATA_CHANGED');error.tables=actual.filter((row,index)=>!isDeepStrictEqual(row,expected[index])).map(row=>row.table);
   error.fields=[];
   const diff=(a,b,p='')=>isDeepStrictEqual(a,b)?[]:a&&b&&typeof a==='object'&&typeof b==='object'?[...new Set([...Object.keys(a),...Object.keys(b)])].flatMap(key=>diff(a[key],b[key],p?p+'.'+key:key)):[p];
   for(const p of plan.filter(p=>error.tables.includes(p.table))){const current=await tx.$queryRawUnsafe('SELECT to_jsonb(t) AS row FROM '+quote(p.table)+' t WHERE to_jsonb(t) @> $1::jsonb',JSON.stringify(p.key));error.fields.push({table:p.table,paths:diff(p.after,current[0]?.row)});}
   throw error;
  }
  if(!rollbackRunId&&(await inventory(tx)).length)throw Error('TEXT_CASE_INCOMPLETE');
  onProgress('all-tables-verified');
  for(const guard of guards)await tx.$executeRawUnsafe(guard.definition);
  for(const guard of guards)if((await tx.$queryRawUnsafe('SELECT pg_get_functiondef($1::oid) AS definition',guard.oid))[0].definition!==guard.definition)throw Error('TEXT_CASE_GUARD_RESTORE_FAILED');
  const restored=await tx.$queryRawUnsafe("SELECT tgrelid::text,tgname,tgenabled FROM pg_trigger WHERE NOT tgisinternal AND tgname<>'HumanTextCaseCorrection_immutable' ORDER BY tgrelid,tgname");
  if(!isDeepStrictEqual(restored,triggers.filter(r=>r.tgname!=='HumanTextCaseCorrection_immutable')))throw Error('TEXT_CASE_TRIGGER_CHANGED');
  onProgress('guards-restored');
  report.unrelatedDataPreserved=true;report.guardsRestored=true;report.originalsStored=plan.length;
  report.beforeFingerprint=createHash('sha256').update(JSON.stringify(before)).digest('hex');
  if(!apply)throw rolledBack;
  return report;
 },{isolationLevel:'Serializable',timeout:240000,maxWait:15000});}catch(error){if(error===rolledBack)return report;throw error;}
}
module.exports={inspect,correct,correctedRow,changes,location,composite,scalarPolicies,jsonColumns};
