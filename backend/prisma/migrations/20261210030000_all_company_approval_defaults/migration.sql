-- Adopt BARO's current effective approval rules once, preserving local originals
-- and every pending/issued approval snapshot. All future companies inherit too.
DO $bootstrap$
DECLARE menu text; operation text; before_value jsonb; current_policy jsonb; next_value jsonb; next_revision bigint;
BEGIN
 IF EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='APPROVAL_ALL_COMPANIES:v1') THEN RETURN; END IF;
 IF NOT EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='APPROVAL_DEFAULT_BOOTSTRAP:v1' AND value->>'sourceOrgId'='1')
 OR NOT EXISTS(SELECT 1 FROM "Organization" WHERE id=1 AND "isActive" AND type::text='MANUFACTURER') THEN RETURN; END IF;
 PERFORM pg_advisory_xact_lock(2026112008);
 PERFORM id FROM "Organization" WHERE id=1 FOR UPDATE;
 FOR menu,operation IN SELECT * FROM (VALUES
 ('EXPENSE','CREATE'),('EXPENSE','UPDATE'),('EXPENSE','DELETE'),
 ('BANK_LEDGER','CREATE'),('BANK_LEDGER','UPDATE'),('BANK_LEDGER','DELETE'),
 ('INVOICE','CREATE'),('INVOICE','UPDATE'),('INVOICE','DELETE'),
 ('WORK_TIME','CREATE'),('INVENTORY','CREATE'),('INVENTORY','DELETE'),('MATERIAL','CREATE'),('SHIPPING','DELETE')) subjects LOOP
  SELECT value INTO before_value FROM "SystemSetting" WHERE key='APPROVAL_DEFAULT:'||menu||':'||operation FOR UPDATE;
  IF before_value IS NULL THEN RAISE EXCEPTION 'APPROVAL_DEFAULT_UNAVAILABLE'; END IF;
  -- BARO already shares the system source; force_default keeps the role/grade
  -- template rather than choosing employee IDs for the WORK_TIME runtime route.
  current_policy:=baro_approval_effective(1,menu,operation,true);
  IF current_policy IS NULL THEN RAISE EXCEPTION 'APPROVAL_DEFAULT_UNAVAILABLE'; END IF;
  next_revision:=(before_value->>'revision')::bigint+1;
  next_value:=jsonb_build_object('revision',next_revision,'sourceOrgId',1,'policy',baro_approval_portable(current_policy,1));
  INSERT INTO "SystemSetting"(key,value,"updatedAt") VALUES('APPROVAL_ALL_BOOTSTRAP:'||menu||':'||operation,
   jsonb_build_object('sourceOrgId',1,'before',before_value,'after',next_value,'originalLocals',(SELECT coalesce(jsonb_object_agg(key,value),'{}') FROM "SystemSetting" WHERE key=baro_approval_local_key(1,menu,operation))),now());
  INSERT INTO "SystemSetting"(key,value,"updatedAt") VALUES('APPROVAL_DEFAULT:'||menu||':'||operation||':REV:'||next_revision,
   jsonb_build_object('source','ALL_COMPANIES_BOOTSTRAP','sourceOrgId',1,'before',before_value,'after',next_value),now());
  UPDATE "SystemSetting" SET value=next_value,"updatedAt"=now() WHERE key='APPROVAL_DEFAULT:'||menu||':'||operation;
 END LOOP;
 INSERT INTO "SystemSetting"(key,value,"updatedAt") VALUES('APPROVAL_ALL_COMPANIES:v1','{"enabled":true,"sourceOrgId":1,"originalLocalsPreserved":true}',now());
END $bootstrap$;

CREATE OR REPLACE FUNCTION baro_approval_is_shared(company integer) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT company>0 AND (coalesce((SELECT value->>'enabled'='true' FROM "SystemSetting" WHERE key='APPROVAL_ALL_COMPANIES:v1'),false)
 OR company IN (1,1845) AND coalesce((SELECT (value->'orgIds') @> '[1,1845]'::jsonb AND jsonb_array_length(value->'orgIds')=2 FROM "SystemSetting" WHERE key='APPROVAL_SHARED_COMPANIES:v1'),false))
$$;
CREATE OR REPLACE FUNCTION baro_approval_all_companies_enabled() RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT coalesce((SELECT value->>'enabled'='true' FROM "SystemSetting" WHERE key='APPROVAL_ALL_COMPANIES:v1'),false)
$$;
