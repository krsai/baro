-- Separate master requirements from accounting-entry requirements.
CREATE OR REPLACE FUNCTION baro_material_settings_valid(settings JSONB) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT coalesce(jsonb_typeof(settings)='object'
 AND NOT EXISTS(SELECT 1 FROM jsonb_object_keys(CASE WHEN jsonb_typeof(settings)='object' THEN settings ELSE '{}'::jsonb END) k WHERE k NOT IN ('enabled','stockFields','colorInput','unitInput','masterInputs','unitIds','unitCategories'))
 AND (NOT settings ? 'masterInputs' OR (jsonb_typeof(settings->'masterInputs')='object' AND NOT EXISTS(SELECT 1 FROM jsonb_each(settings->'masterInputs') e WHERE e.key NOT IN ('owner','customer','type','color','dimensions') OR e.value NOT IN ('"REQUIRED"'::jsonb,'"HIDDEN"'::jsonb))))
 AND (NOT settings ? 'unitIds' OR (jsonb_typeof(settings->'unitIds')='array' AND jsonb_array_length(settings->'unitIds')>0 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(settings->'unitIds') u WHERE jsonb_typeof(u)<>'number' OR u::text !~ '^[1-9][0-9]*$') AND (SELECT count(*)=count(DISTINCT u) FROM jsonb_array_elements(settings->'unitIds') u)))
 AND (NOT settings ? 'unitCategories' OR (
  NOT settings ? 'unitIds'
  AND jsonb_typeof(settings->'unitCategories')='array'
  AND jsonb_array_length(settings->'unitCategories')>0
  AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(settings->'unitCategories') c WHERE jsonb_typeof(c)<>'string' OR c #>> '{}' NOT IN ('PACKAGING','WINDING','LENGTH','AREA','WEIGHT','VOLUME','COUNT','TIME','SERVICE'))
  AND (SELECT count(*)=count(DISTINCT c) FROM jsonb_array_elements(settings->'unitCategories') c)
 ))
 AND jsonb_typeof(settings->'enabled')='boolean'
 AND settings->>'colorInput' IN ('HIDDEN','OPTIONAL','REQUIRED') AND settings->>'unitInput'='REQUIRED'
 AND jsonb_typeof(settings->'stockFields')='array'
 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(settings->'stockFields')='array' THEN settings->'stockFields' ELSE '[]'::jsonb END) f WHERE jsonb_typeof(f)<>'string' OR f #>> '{}' NOT IN ('customer','type','color','unit','dimensions'))
 AND (SELECT count(*)=count(DISTINCT f) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(settings->'stockFields')='array' THEN settings->'stockFields' ELSE '[]'::jsonb END) f)
 AND (settings->>'enabled'='false' OR settings->'stockFields' ? 'unit'),false)
$$;

-- Convert only fully classified legacy definitions. No material, stock or document is rewritten.
DO $$ DECLARE item record; selected_ids integer[]; categories text[]; before_value jsonb; changes jsonb:='[]'::jsonb; BEGIN
 IF EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='MATERIAL_UNIT_CATEGORIES_V1') THEN RETURN; END IF;
 FOR item IN SELECT * FROM "TransactionCodeBase" WHERE NOT "materialSettings" ? 'unitCategories' ORDER BY id FOR UPDATE LOOP
  selected_ids:=CASE WHEN item."materialSettings" ? 'unitIds' THEN ARRAY(SELECT value::integer FROM jsonb_array_elements_text(item."materialSettings"->'unitIds')) ELSE array_remove(ARRAY[item."materialUnitId"],NULL) END;
  IF cardinality(selected_ids)=0 OR EXISTS(SELECT 1 FROM unnest(selected_ids) selected(id) LEFT JOIN "ExpenseUnit" u ON u.id=selected.id WHERE u.id IS NULL OR cardinality(u.categories)=0 OR NOT u.categories <@ ARRAY['PACKAGING','WINDING','LENGTH','AREA','WEIGHT','VOLUME','COUNT','TIME','SERVICE']::text[]) THEN CONTINUE; END IF;
  SELECT array_agg(DISTINCT category ORDER BY category) INTO categories FROM "ExpenseUnit" u CROSS JOIN LATERAL unnest(u.categories) category WHERE u.id=ANY(selected_ids);
  before_value:=jsonb_build_object('settings',item."materialSettings",'revision',item."materialRevision");
  UPDATE "TransactionCodeBase" SET "materialSettings"=("materialSettings"-'unitIds')||jsonb_build_object('unitCategories',categories),"materialRevision"="materialRevision"+1 WHERE id=item.id;
  changes:=changes||jsonb_build_array(jsonb_build_object('baseId',item.id,'before',before_value,'after',jsonb_build_object('settings',(item."materialSettings"-'unitIds')||jsonb_build_object('unitCategories',categories),'revision',item."materialRevision"+1)));
 END LOOP;
 INSERT INTO "SystemSetting"(key,value,"updatedAt") VALUES('MATERIAL_UNIT_CATEGORIES_V1',jsonb_build_object('actor','migration:20261216040000_material_unit_categories','changes',changes),CURRENT_TIMESTAMP);
END $$;

-- Existing immutable masters remain valid history; new masters must use the current classification.
CREATE OR REPLACE FUNCTION baro_material_unit_category_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE settings jsonb; BEGIN
 SELECT "materialSettings" INTO settings FROM "TransactionCodeBase" WHERE id=NEW."baseId" FOR SHARE;
 IF settings ? 'unitCategories' AND NOT EXISTS(SELECT 1 FROM "ExpenseUnit" u WHERE u.id=NEW."unitId" AND u."isActive" AND EXISTS(SELECT 1 FROM jsonb_array_elements_text(settings->'unitCategories') c WHERE c=ANY(u.categories))) THEN RAISE EXCEPTION 'invalid material unit category'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "MaterialItem_unit_category_guard" ON "MaterialItem";
CREATE TRIGGER "MaterialItem_unit_category_guard" BEFORE INSERT ON "MaterialItem" FOR EACH ROW EXECUTE FUNCTION baro_material_unit_category_guard();
CREATE OR REPLACE FUNCTION baro_material_unit_categories_ready() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='MATERIAL_UNIT_CATEGORIES_V1') $$;
