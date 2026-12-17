CREATE OR REPLACE FUNCTION baro_bundle_spec_valid(spec jsonb) RETURNS boolean LANGUAGE plpgsql STABLE AS $$
DECLARE u "ExpenseUnit"; dimension text; BEGIN
 IF jsonb_typeof(spec) IS DISTINCT FROM 'object' OR jsonb_typeof(spec->'quantity') IS DISTINCT FROM 'string' OR spec->>'quantity' !~ '^[0-9]{1,12}(\.[0-9]{1,4})?$' OR coalesce(spec->>'unitId','') !~ '^[1-9][0-9]*$' THEN RETURN false; END IF;
 IF (spec ? 'direction' AND spec->>'direction' IS DISTINCT FROM 'INVERSE') OR (spec->>'quantity')::numeric<=0 OR EXISTS(SELECT 1 FROM jsonb_object_keys(spec) k WHERE k NOT IN('quantity','unitId','unit','direction')) THEN RETURN false; END IF;
 SELECT * INTO u FROM "ExpenseUnit" WHERE id=(spec->>'unitId')::integer;
 dimension:=baro_inventory_unit_dimension(to_jsonb(u),'{}'::jsonb);
 RETURN coalesce(u.id IS NOT NULL AND u."isActive" AND dimension IN ('length','area','weight','volume','count') AND (dimension<>'count' OR spec->>'direction'='INVERSE' OR trunc((spec->>'quantity')::numeric)=(spec->>'quantity')::numeric) AND (to_jsonb(u)-'categories')=((spec->'unit')-'categories'),false);
END $$;
CREATE OR REPLACE FUNCTION baro_material_conversion_direction_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
