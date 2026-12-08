-- Preserve actual unit IDs/FKs and all saved document spellings/snapshots.
DO $$ DECLARE before_value jsonb; after_value jsonb; alias_id integer; BEGIN
 IF EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='EXPENSE_UNITS_AUDIT:shipping-units-v1') THEN RETURN; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(u) ORDER BY id),'[]'::jsonb) INTO before_value FROM "ExpenseUnit" u WHERE upper(code) IN('RTON','R/TON','R.TON','CBM','CWT');
 IF NOT EXISTS(SELECT 1 FROM "ExpenseUnit" WHERE code='R.TON') THEN
  SELECT id INTO alias_id FROM "ExpenseUnit" WHERE upper(code) IN('RTON','R/TON','R.TON') ORDER BY CASE WHEN upper(code)='R.TON' THEN 0 ELSE 1 END,id LIMIT 1;
  IF alias_id IS NOT NULL THEN UPDATE "ExpenseUnit" SET code='R.TON' WHERE id=alias_id; END IF;
 END IF;
 INSERT INTO "ExpenseUnit"(code,"nameKo","nameEn","nameVi","sortOrder")
 SELECT unit.code,unit.ko,unit.en,unit.vi,(SELECT coalesce(max("sortOrder"),0) FROM "ExpenseUnit")+unit.position
 FROM (VALUES
  ('R.TON','운임톤','Revenue Ton','Tấn tính cước',10),
  ('CBM','세제곱미터','Cubic Metre','Mét khối',20),
  ('CWT','과금중량 (kg)','Chargeable Weight (kg)','Khối lượng tính cước (kg)',30)
 ) AS unit(code,ko,en,vi,position)
 WHERE NOT EXISTS(SELECT 1 FROM "ExpenseUnit" u WHERE upper(u.code)=unit.code)
 ORDER BY unit.position ON CONFLICT(code) DO NOTHING;
 SELECT coalesce(jsonb_agg(to_jsonb(u) ORDER BY id),'[]'::jsonb) INTO after_value FROM "ExpenseUnit" u WHERE upper(code) IN('RTON','R/TON','R.TON','CBM','CWT');
 INSERT INTO "SystemSetting"(key,value,"updatedAt") VALUES('EXPENSE_UNITS_AUDIT:shipping-units-v1',jsonb_build_object('actor','migration:20261208050000_shipping_unit_catalog','before',before_value,'after',after_value),CURRENT_TIMESTAMP);
END $$;
CREATE OR REPLACE FUNCTION baro_shipping_units_catalog_ready() RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='EXPENSE_UNITS_AUDIT:shipping-units-v1')
$$;
