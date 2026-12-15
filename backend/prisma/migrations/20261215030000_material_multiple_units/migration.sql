-- Separate master requirements from accounting-entry requirements.
CREATE OR REPLACE FUNCTION baro_material_settings_valid(settings JSONB) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT coalesce(jsonb_typeof(settings)='object'
 AND NOT EXISTS(SELECT 1 FROM jsonb_object_keys(CASE WHEN jsonb_typeof(settings)='object' THEN settings ELSE '{}'::jsonb END) k WHERE k NOT IN ('enabled','stockFields','colorInput','unitInput','masterInputs','unitIds'))
 AND (NOT settings ? 'masterInputs' OR (jsonb_typeof(settings->'masterInputs')='object' AND NOT EXISTS(SELECT 1 FROM jsonb_each(settings->'masterInputs') e WHERE e.key NOT IN ('owner','customer','type','color','dimensions') OR e.value NOT IN ('"REQUIRED"'::jsonb,'"HIDDEN"'::jsonb))))
 AND (NOT settings ? 'unitIds' OR (jsonb_typeof(settings->'unitIds')='array' AND jsonb_array_length(settings->'unitIds')>0 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(settings->'unitIds') u WHERE jsonb_typeof(u)<>'number' OR u::text !~ '^[1-9][0-9]*$') AND (SELECT count(*)=count(DISTINCT u) FROM jsonb_array_elements(settings->'unitIds') u)))
 AND jsonb_typeof(settings->'enabled')='boolean'
 AND settings->>'colorInput' IN ('HIDDEN','OPTIONAL','REQUIRED') AND settings->>'unitInput'='REQUIRED'
 AND jsonb_typeof(settings->'stockFields')='array'
 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(settings->'stockFields')='array' THEN settings->'stockFields' ELSE '[]'::jsonb END) f WHERE jsonb_typeof(f)<>'string' OR f #>> '{}' NOT IN ('customer','type','color','unit','dimensions'))
 AND (SELECT count(*)=count(DISTINCT f) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(settings->'stockFields')='array' THEN settings->'stockFields' ELSE '[]'::jsonb END) f)
 AND (settings->>'enabled'='false' OR settings->'stockFields' ? 'unit'),false)
$$;

CREATE OR REPLACE FUNCTION baro_material_multiple_units_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
