-- Reporting settings only: purchase units, quantities and stored snapshots stay intact.
DO $$ DECLARE item record; target_id integer; desired text; changes jsonb:='[]'::jsonb; before_value jsonb; BEGIN
 IF EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='MATERIAL_METRIC_REPORTING_V1') THEN RETURN; END IF;
 FOR item IN SELECT b.*,baro_inventory_unit_dimension(to_jsonb(u),'{}'::jsonb) AS dimension
  FROM "TransactionCodeBase" b JOIN "ExpenseUnit" u ON u.id=(b."materialSettings"->>'representativeUnitId')::integer
  WHERE b."materialSettings"->>'enabled'='true' ORDER BY b.id FOR UPDATE OF b LOOP
  desired:=CASE item.dimension WHEN 'length' THEN 'm' WHEN 'weight' THEN 'kg' ELSE NULL END;
  IF desired IS NULL THEN CONTINUE; END IF;
  SELECT id INTO target_id FROM "ExpenseUnit" WHERE lower(code)=desired AND "isActive" ORDER BY id LIMIT 1;
  IF target_id IS NULL THEN RAISE EXCEPTION 'MATERIAL_METRIC_REPORTING_UNIT_REQUIRED'; END IF;
  IF (item."materialSettings"->>'representativeUnitId')::integer=target_id AND item."materialUnitId"=target_id THEN CONTINUE; END IF;
  before_value:=jsonb_build_object('settings',item."materialSettings",'materialUnitId',item."materialUnitId",'revision',item."materialRevision");
  UPDATE "TransactionCodeBase" SET "materialSettings"=jsonb_set("materialSettings",'{representativeUnitId}',to_jsonb(target_id)),"materialUnitId"=target_id,"materialRevision"="materialRevision"+1 WHERE id=item.id;
  changes:=changes||jsonb_build_array(jsonb_build_object('baseId',item.id,'code',item.code,'before',before_value,'after',jsonb_build_object('settings',jsonb_set(item."materialSettings",'{representativeUnitId}',to_jsonb(target_id)),'materialUnitId',target_id,'revision',item."materialRevision"+1)));
 END LOOP;
 INSERT INTO "SystemSetting"(key,value,"updatedAt") VALUES('MATERIAL_METRIC_REPORTING_V1',jsonb_build_object('actor','migration:20261216100000_material_metric_reporting','changes',changes),CURRENT_TIMESTAMP);
END $$;
CREATE OR REPLACE FUNCTION baro_material_metric_reporting_ready() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='MATERIAL_METRIC_REPORTING_V1') $$;
