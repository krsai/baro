-- The verified BARO/DEX company IDs are inherited from the previous bounded bootstrap.
-- Preserve every old setting; only the effective source changes for this group.
CREATE OR REPLACE FUNCTION baro_approval_is_shared(company integer) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT company IN (1,1845) AND coalesce((SELECT (value->'orgIds') @> '[1,1845]'::jsonb AND jsonb_array_length(value->'orgIds')=2 FROM "SystemSetting" WHERE key='APPROVAL_SHARED_COMPANIES:v1'),false)
$$;

DO $bootstrap$
DECLARE menu text; operation text; picked record; existing jsonb; policy jsonb; source integer; next_revision bigint;
BEGIN
 IF EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='APPROVAL_SHARED_COMPANIES:v1') THEN RETURN; END IF;
 IF NOT EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='APPROVAL_DEFAULT_BOOTSTRAP:v1' AND value->'targetOrgIds' @> '[1,1845]'::jsonb)
 OR (SELECT count(*) FROM "Organization" WHERE id IN (1,1845) AND "isActive" AND type::text IN ('MANUFACTURER','SERVICE'))<>2 THEN RETURN; END IF;
 PERFORM pg_advisory_xact_lock(2026112008);
 FOR menu,operation IN SELECT * FROM (VALUES ('EXPENSE','CREATE'),('EXPENSE','UPDATE'),('EXPENSE','DELETE'),('BANK_LEDGER','CREATE'),('BANK_LEDGER','UPDATE'),('BANK_LEDGER','DELETE'),('INVOICE','DELETE'),('WORK_TIME','CREATE'),('INVENTORY','CREATE'),('INVENTORY','DELETE'),('MATERIAL','CREATE')) p LOOP
  SELECT value INTO existing FROM "SystemSetting" WHERE key='APPROVAL_DEFAULT:'||menu||':'||operation;
  SELECT * INTO picked FROM (
   SELECT s.key,s.value,s."updatedAt",NULL::integer AS company FROM "SystemSetting" s WHERE s.key='APPROVAL_DEFAULT:'||menu||':'||operation
   UNION ALL
   SELECT s.key,s.value,s."updatedAt",c.company FROM (VALUES (1),(1845)) c(company)
    JOIN "SystemSetting" s ON s.key=baro_approval_local_key(c.company,menu,operation)
    LEFT JOIN "SystemSetting" mode ON mode.key='APPROVAL_MODE:'||menu||':'||operation||':'||c.company
    WHERE mode.value->>'mode'='LOCAL' OR mode.key IS NULL
  ) candidates ORDER BY "updatedAt" DESC,key LIMIT 1;
  IF picked.key IS NULL THEN
   IF menu<>'MATERIAL' THEN RAISE EXCEPTION 'APPROVAL_DEFAULT_UNAVAILABLE'; END IF;
   source:=1;policy:='{"version":2,"drafterRoles":["ADMIN","OPERATOR","ACCOUNTANT"],"stages":[{"role":"ADMIN","gradeMatch":"ANY","gradeId":null}]}';
  ELSIF picked.company IS NULL THEN source:=(picked.value->>'sourceOrgId')::integer;policy:=picked.value->'policy';
  ELSE source:=picked.company;policy:=baro_approval_portable(picked.value,source); END IF;
  SELECT greatest(coalesce((existing->>'revision')::bigint,0),coalesce(max((s.value->>'revision')::bigint),0))+1 INTO next_revision
   FROM "SystemSetting" s WHERE s.key IN (baro_approval_local_key(1,menu,operation),baro_approval_local_key(1845,menu,operation));
  INSERT INTO "SystemSetting"(key,value,"updatedAt") VALUES('APPROVAL_SHARED_BOOTSTRAP:'||menu||':'||operation,
   jsonb_build_object('selectedKey',picked.key,'selectedAt',picked."updatedAt",'previousDefault',existing,'originals',(SELECT coalesce(jsonb_object_agg(key,value),'{}') FROM "SystemSetting" WHERE key IN (baro_approval_local_key(1,menu,operation),baro_approval_local_key(1845,menu,operation))),'sourceOrgId',source),now()) ON CONFLICT DO NOTHING;
  INSERT INTO "SystemSetting"(key,value,"updatedAt") VALUES('APPROVAL_DEFAULT:'||menu||':'||operation,jsonb_build_object('revision',next_revision,'sourceOrgId',source,'policy',policy),now())
   ON CONFLICT(key) DO UPDATE SET value=excluded.value,"updatedAt"=excluded."updatedAt";
 END LOOP;
 INSERT INTO "SystemSetting"(key,value,"updatedAt") VALUES('APPROVAL_SHARED_COMPANIES:v1','{"orgIds":[1,1845],"source":"LATEST_EFFECTIVE_SAVE","originalsPreserved":true}',now());
END $bootstrap$;

-- Patch the established resolver in place, retaining its OID and all business guard dependencies.
DO $resolver$
DECLARE definition text;
BEGIN
 definition:=pg_get_functiondef('baro_approval_effective(integer,text,text,boolean)'::regprocedure);
 IF position('baro_approval_is_shared' in definition)=0 THEN
  IF position('IF NOT force_default AND (' in definition)=0 OR position('CASE WHEN force_default THEN' in definition)=0 THEN RAISE EXCEPTION 'APPROVAL_RESOLVER_UNEXPECTED'; END IF;
  definition:=replace(definition,'IF NOT force_default AND (','IF NOT force_default AND NOT baro_approval_is_shared(company) AND (');
  definition:=replace(definition,'CASE WHEN force_default THEN','CASE WHEN force_default OR baro_approval_is_shared(company) THEN');
  definition:=replace(definition,'''source'',''SYSTEM'',''defaultRevision''','''synchronized'',baro_approval_is_shared(company),''source'',''SYSTEM'',''defaultRevision''');
  EXECUTE definition;
 END IF;
END $resolver$;
