// Explicit maintenance only; never called by an API route or normal startup.
const quote=value=>'"'+value.replaceAll('"','""')+'"';
const literal=value=>"'"+value.replaceAll("'","''")+"'";
const sources=[
 ['INV','Invoice','sellerOrgId','id','invoiceNumber','issuedAt'],
 ['EXP','ExpenseRequest','orgId','id','managementNumber','createdAt'],
 ['PAY','PayrollPayableDocument','orgId','id','managementNumber','createdAt'],
 ['JOB','FreightJob','orgId','id','number','createdAt'],
 ['DSP','FreightDispatch','orgId','id','number','createdAt'],
 ['BNK','BankLedgerDocument','orgId','id','managementNumber','createdAt'],
 ['BNK','BankLedgerManagementNumber','orgId','entryId','managementNumber','createdAt'],
];
const sourceSql=sources.map(([kind,table,org,id,number,date])=>`SELECT ${literal(kind)} AS kind,${literal(table)} AS "sourceTable",t.${quote(id)}::text AS "sourceId",t.${quote(org)} AS "orgId",t.${quote(number)} AS number,${table==='BankLedgerManagementNumber'?'b': 't'}.${quote(date)} AT TIME ZONE 'UTC' AS "issuedAt",o.code FROM ${quote(table)} t JOIN "Organization" o ON o.id=t.${quote(org)} ${table==='BankLedgerManagementNumber'?'JOIN "BankLedgerEntry" b ON b.id=t."entryId" AND b."orgId"=t."orgId"':''}`).join(' UNION ALL ');
const key=row=>`${row.orgId}:${row.sourceTable}:${row.sourceId}`;
const validIds=ids=>Array.isArray(ids)&&ids.length>0&&new Set(ids).size===ids.length&&ids.every(id=>Number.isSafeInteger(id)&&id>0);
const counts=rows=>{
 const groups=new Map();for(const row of rows){const period=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit'}).format(new Date(row.issuedAt));const id=`${row.orgId}:${row.kind}:${period}`;const group=groups.get(id)||{orgId:row.orgId,code:row.code,kind:row.kind,period,count:0};group.count++;groups.set(id,group);}return [...groups.values()];
};
async function inventory(tx,orgIds){
 if(!validIds(orgIds))throw Error('DOCUMENT_NUMBER_ORG_SCOPE_REQUIRED');
 const rows=await tx.$queryRawUnsafe(sourceSql+' ORDER BY "orgId",kind,"issuedAt","sourceTable","sourceId"');
 const selected=rows.filter(row=>orgIds.includes(row.orgId));
 if(selected.some(row=>!row.code||!/^[A-Z0-9]{2,20}$/.test(row.code)||!Number.isFinite(new Date(row.issuedAt).getTime())))throw Error('DOCUMENT_NUMBER_SOURCE_INVALID');
 return {rows,selected};
}
async function fingerprints(tx){
 const tables=await tx.$queryRawUnsafe("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename");
 const exclude=new Set(['CompanyDocumentNumberCounter','CompanyDocumentNumberReservation','DocumentNumberChange','EntitySchemaMigration','ExpenseSchemaMigration','_prisma_migrations']);
 const sql=tables.filter(({tablename})=>!exclude.has(tablename)).map(({tablename})=>{
  const number=sources.find(s=>s[1]===tablename)?.[4],row=number?`to_jsonb(t)-${literal(number)}`:'to_jsonb(t)';
  return `SELECT ${literal(tablename)} AS table,count(*)::int AS count,md5(coalesce(string_agg((${row})::text,'' ORDER BY (${row})::text),'')) AS digest FROM ${quote(tablename)} t`;
 }).join(' UNION ALL ');
 return tx.$queryRawUnsafe('SELECT * FROM ('+sql+') fingerprints ORDER BY "table"');
}
async function inspect(db,orgIds){
 return db.$transaction(async tx=>{await tx.$executeRawUnsafe('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');const {selected}=await inventory(tx,orgIds);return {action:'inspect',documents:selected.length,groups:counts(selected)};},{timeout:60000});
}
async function renumber({db,orgIds,apply=false,afterNumberUpdates}){
 if(!validIds(orgIds))throw Error('DOCUMENT_NUMBER_ORG_SCOPE_REQUIRED');
 return db.$transaction(async tx=>{
  await tx.$executeRawUnsafe("SET LOCAL lock_timeout='10s'");
  await tx.$executeRawUnsafe("SET LOCAL statement_timeout='90s'");
  // Lock metadata first, then all document tables in a fixed order. Internal FK
  // and unique constraints remain enabled throughout this transaction.
  await tx.$queryRawUnsafe('SELECT pg_advisory_xact_lock(2026112906)::text');
  for(const table of [...new Set(sources.map(s=>s[1]))].sort())await tx.$executeRawUnsafe(`LOCK TABLE ${quote(table)} IN SHARE ROW EXCLUSIVE MODE`);
  const {rows,selected}=await inventory(tx,orgIds),frequency=new Map();
  for(const row of rows)if(row.number)frequency.set(row.number.toLowerCase(),(frequency.get(row.number.toLowerCase())||0)+1);
  const prior=await tx.$queryRawUnsafe('SELECT "orgId","sourceTable","sourceId",number FROM "DocumentNumberChange"');
  const previous=new Map(prior.map(row=>[key(row),row.number]));
  const targets=[],keep=[];
  for(const row of selected){
   if(previous.has(key(row))){if(previous.get(key(row))!==row.number)throw Error('DOCUMENT_NUMBER_PREVIOUS_RUN_CHANGED');keep.push(row);continue;}
   const canonical=new RegExp('^'+row.code+'-'+row.kind+'-\\d{7}$').test(row.number||'');
   if(canonical&&frequency.get(row.number.toLowerCase())===1)keep.push(row);else targets.push(row);
  }
  const before=await fingerprints(tx);
  const triggers=await tx.$queryRawUnsafe('SELECT c.relname AS table,t.tgname AS name,t.tgenabled AS enabled FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=\'public\' AND NOT t.tgisinternal ORDER BY c.relname,t.tgname');
  if(keep.length){
   const labels=JSON.stringify(keep.map(({orgId,kind,number})=>({orgId,kind,number})));
   await tx.$executeRawUnsafe('INSERT INTO "CompanyDocumentNumberReservation"("orgId",kind,number) SELECT "orgId",kind,number FROM jsonb_to_recordset($1::jsonb) AS r("orgId" integer,kind text,number text) ON CONFLICT DO NOTHING',labels);
   const [scope]=await tx.$queryRawUnsafe('SELECT count(*)::int AS invalid FROM jsonb_to_recordset($1::jsonb) AS r("orgId" integer,kind text,number text) LEFT JOIN "CompanyDocumentNumberReservation" n ON lower(n.number)=lower(r.number) WHERE n."orgId" IS DISTINCT FROM r."orgId" OR n.kind IS DISTINCT FROM r.kind',labels);
   if(scope.invalid)throw Error('DOCUMENT_NUMBER_RESERVATION_SCOPE_CHANGED');
  }
  const targetTables=new Set(targets.map(row=>row.sourceTable));
  for(const trigger of triggers.filter(t=>targetTables.has(t.table)&&t.enabled!=='D'))await tx.$executeRawUnsafe(`ALTER TABLE ${quote(trigger.table)} DISABLE TRIGGER ${quote(trigger.name)}`);
  const changes=[];
  if(targets.length){
   // Keep the bounded ordered batch inside PostgreSQL instead of hundreds of
   // round trips while document tables are locked. Only IDs/labels/times travel.
   await tx.$executeRawUnsafe('CREATE TEMP TABLE baro_number_targets ON COMMIT DROP AS SELECT value AS row,ordinality AS position,NULL::text AS result_number FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY',JSON.stringify(targets));
   await tx.$executeRawUnsafe(`DO $batch$
   DECLARE r record; data jsonb; company_id integer; source_id text; table_name text; company_field text; id_field text; number_field text; assigned text; changed integer;
   BEGIN
    FOR r IN SELECT * FROM baro_number_targets ORDER BY position LOOP
     data=r.row;company_id=(data->>'orgId')::integer;source_id=data->>'sourceId';table_name=data->>'sourceTable';
     IF table_name NOT IN ('Invoice','ExpenseRequest','PayrollPayableDocument','FreightJob','FreightDispatch','BankLedgerDocument','BankLedgerManagementNumber') THEN RAISE EXCEPTION 'DOCUMENT_NUMBER_CHANGE_INVALID'; END IF;
     company_field=CASE WHEN table_name='Invoice' THEN 'sellerOrgId' ELSE 'orgId' END;
     id_field=CASE WHEN table_name='BankLedgerManagementNumber' THEN 'entryId' ELSE 'id' END;
     number_field=CASE WHEN table_name='Invoice' THEN 'invoiceNumber' WHEN table_name IN ('FreightJob','FreightDispatch') THEN 'number' ELSE 'managementNumber' END;
     assigned=baro_allocate_document_number(company_id,data->>'kind','',(data->>'issuedAt')::timestamptz);
     EXECUTE format('INSERT INTO "DocumentNumberChange"("orgId",kind,"sourceTable","sourceId","previousNumber",number,"sourceIssuedAt","originalFingerprint") SELECT $1,$2,$3,$4,t.%I,$5,$6::timestamptz,md5((to_jsonb(t)-$7::text)::text) FROM %I t WHERE t.%I::text=$4 AND t.%I=$1',number_field,table_name,id_field,company_field)
     USING company_id,data->>'kind',table_name,source_id,assigned,data->>'issuedAt',number_field;
     EXECUTE format('UPDATE %I SET %I=$1 WHERE %I::text=$2 AND %I=$3 AND %I IS NOT DISTINCT FROM $4::text',table_name,number_field,id_field,company_field,number_field)
     USING assigned,source_id,company_id,data->>'number';
     GET DIAGNOSTICS changed=ROW_COUNT;
     IF changed<>1 THEN RAISE EXCEPTION 'DOCUMENT_NUMBER_SOURCE_CHANGED'; END IF;
     UPDATE baro_number_targets SET result_number=assigned WHERE position=r.position;
    END LOOP;
   END $batch$;`);
   const assigned=await tx.$queryRawUnsafe('SELECT result_number AS number FROM baro_number_targets ORDER BY position');
   assigned.forEach((row,index)=>changes.push({...targets[index],number:row.number}));
  }
  for(const trigger of triggers.filter(t=>targetTables.has(t.table)&&t.enabled!=='D'))await tx.$executeRawUnsafe(`ALTER TABLE ${quote(trigger.table)} ENABLE ${trigger.enabled==='A'?'ALWAYS ':trigger.enabled==='R'?'REPLICA ':''}TRIGGER ${quote(trigger.name)}`);
  if(afterNumberUpdates)await afterNumberUpdates(tx);
  const actual=await inventory(tx,orgIds);
  const expected=new Map([...keep,...changes].map(row=>[key(row),row.number]));
  if(actual.selected.length!==selected.length||actual.selected.some(row=>expected.get(key(row))!==row.number))throw Error('DOCUMENT_NUMBER_VERIFY_FAILED');
  const occupied=new Set();for(const row of actual.rows){if(!/^[A-Z0-9]{2,20}-(INV|EXP|PAY|JOB|DSP|BNK)-\d{7}$/i.test(row.number||''))continue;const n=row.number.toLowerCase();if(occupied.has(n))throw Error('DOCUMENT_NUMBER_GLOBAL_DUPLICATE');occupied.add(n);}
  if(JSON.stringify(before)!==JSON.stringify(await fingerprints(tx)))throw Error('DOCUMENT_NUMBER_BUSINESS_DATA_CHANGED');
  const afterTriggers=await tx.$queryRawUnsafe('SELECT c.relname AS table,t.tgname AS name,t.tgenabled AS enabled FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=\'public\' AND NOT t.tgisinternal ORDER BY c.relname,t.tgname');
  if(JSON.stringify(triggers)!==JSON.stringify(afterTriggers))throw Error('DOCUMENT_NUMBER_TRIGGER_STATE_CHANGED');
  const summary={action:apply?'applied':'rollback-verified',documents:selected.length,changed:changes.length,preserved:keep.length,groups:counts(changes),businessDataPreserved:true,triggerStatesPreserved:true};
  if(!apply){const error=Error('DOCUMENT_NUMBER_ROLLBACK_VERIFIED');error.summary=summary;throw error;}
  return summary;
 },{isolationLevel:'Serializable',timeout:180000}).catch(error=>{if(error.summary)return error.summary;throw error;});
}
module.exports={inspect,renumber,sources};
