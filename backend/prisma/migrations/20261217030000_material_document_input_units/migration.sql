CREATE OR REPLACE FUNCTION baro_material_unit_allowed(settings jsonb,u jsonb) RETURNS boolean LANGUAGE plpgsql STABLE AS $$
DECLARE target jsonb; BEGIN
 IF settings ? 'representativeUnitId' THEN
  SELECT to_jsonb(t) INTO target FROM "ExpenseUnit" t WHERE id=(settings->>'representativeUnitId')::integer AND "isActive";
  RETURN target IS NOT NULL;
 END IF;
 IF settings ? 'unitCategories' THEN RETURN EXISTS(SELECT 1 FROM jsonb_array_elements_text(settings->'unitCategories') c WHERE u->'categories' ? c OR c='WINDING' AND u->'categories' ? 'LENGTH' OR c='BUNDLE' AND u->'categories' ? 'PACKAGING'); END IF;
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION baro_material_document_input_units_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
