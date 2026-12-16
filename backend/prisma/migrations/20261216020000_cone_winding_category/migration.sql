-- Classify the unit catalogue only; retain IDs, names, active state and document snapshots.
DO $$ DECLARE before_value jsonb; after_value jsonb; BEGIN
 IF EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='EXPENSE_UNITS_AUDIT:cone-winding-v1') THEN RETURN; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(u) ORDER BY id),'[]'::jsonb) INTO before_value FROM "ExpenseUnit" u WHERE lower(code)='cone';
 UPDATE "ExpenseUnit" SET categories=ARRAY(
  SELECT DISTINCT category FROM unnest(array_remove(array_remove(categories,'COUNT'),'PACKAGING') || ARRAY['WINDING']) category ORDER BY category
 ) WHERE lower(code)='cone';
 SELECT coalesce(jsonb_agg(to_jsonb(u) ORDER BY id),'[]'::jsonb) INTO after_value FROM "ExpenseUnit" u WHERE lower(code)='cone';
 INSERT INTO "SystemSetting"(key,value,"updatedAt") VALUES('EXPENSE_UNITS_AUDIT:cone-winding-v1',jsonb_build_object('actor','migration:20261216020000_cone_winding_category','before',before_value,'after',after_value),CURRENT_TIMESTAMP);
END $$;
CREATE OR REPLACE FUNCTION baro_cone_winding_category_ready() RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='EXPENSE_UNITS_AUDIT:cone-winding-v1')
$$;
