-- Add missing transport party spellings while preserving all custom entries and audit snapshots.
CREATE OR REPLACE FUNCTION baro_shipping_party_acronyms_v1(entries jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
 SELECT coalesce(entries,'[]'::jsonb)||coalesce(jsonb_agg(item ORDER BY item->>'acronym'),'[]'::jsonb)
 FROM jsonb_array_elements('[
  {"acronym":"SHPR","expansion":"Shipper","meaning":"송하인","meaningKo":"송하인","meaningEn":"Shipper","meaningVi":"Người Gửi Hàng"},
  {"acronym":"CNEE","expansion":"Consignee","meaning":"수하인","meaningKo":"수하인","meaningEn":"Consignee","meaningVi":"Người Nhận Hàng"},
  {"acronym":"NOTIFY","expansion":"Notify Party","meaning":"착하 통지처","meaningKo":"착하 통지처","meaningEn":"Notify Party","meaningVi":"Bên Nhận Thông Báo"}
 ]'::jsonb) AS defaults(item)
 WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(entries,'[]'::jsonb)) AS existing(entry) WHERE upper(entry->>'acronym')=item->>'acronym');
$$;
DO $$ DECLARE before_value jsonb; after_value jsonb; entries jsonb; BEGIN
 IF EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='TEXT_ACRONYMS_AUDIT:shipping-parties-v1') THEN RETURN; END IF;
 SELECT value INTO before_value FROM "SystemSetting" WHERE key='TEXT_ACRONYMS:1' FOR UPDATE;
 IF before_value IS NULL THEN RETURN; END IF;
 entries:=baro_shipping_party_acronyms_v1(before_value->'entries');
 IF entries=before_value->'entries' THEN RETURN; END IF;
 after_value:=before_value||jsonb_build_object('revision',coalesce((before_value->>'revision')::integer,0)+1,'entries',entries);
 INSERT INTO "SystemSetting"(key,value,"updatedAt") VALUES('TEXT_ACRONYMS_AUDIT:shipping-parties-v1',
 jsonb_build_object('baseRevision',coalesce((before_value->>'revision')::integer,0),'actor','migration:20261202070000_shipping_party_acronyms','before',before_value,'after',after_value),CURRENT_TIMESTAMP);
 UPDATE "SystemSetting" SET value=after_value,"updatedAt"=CURRENT_TIMESTAMP WHERE key='TEXT_ACRONYMS:1';
END $$;
