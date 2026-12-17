-- Unit derivation preserves a registered owner, including historical owners that
-- are no longer eligible for a new selection. Never relax new owner registration.
CREATE OR REPLACE FUNCTION baro_material_unit_owner_preserved(candidate jsonb)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(
  SELECT 1 FROM "InventoryVariant" source
  JOIN "MaterialItem" original ON original.id=source."masterId" AND original."orgId"=source."orgId"
  JOIN "MaterialItem" target ON target.id=candidate->>'masterId' AND target."orgId"=source."orgId" AND target."baseId"=source."baseId"
  JOIN "Employee" actor ON actor.id=nullif(current_setting('baro.variant_actor',true),'')::integer
   AND actor."orgId"=source."orgId" AND actor.status='ACTIVE' AND actor."orgRole" IN ('ADMIN','OPERATOR','ACCOUNTANT')
  WHERE source.id=nullif(current_setting('baro.variant_unit_source',true),'')
   AND source."orgId"=(candidate->>'orgId')::integer
   AND source."baseId"=(candidate->>'baseId')::integer
   AND source."ownerId"=(candidate->>'ownerId')::integer
   AND to_jsonb(source."typeId") IS NOT DISTINCT FROM nullif(candidate->'typeId','null'::jsonb)
   AND to_jsonb(source."colorId") IS NOT DISTINCT FROM nullif(candidate->'colorId','null'::jsonb)
   AND (source.attributes-ARRAY['winding','bundle'])=((candidate->'attributes')-ARRAY['winding','bundle'])
 )
$$;
CREATE OR REPLACE FUNCTION baro_material_item_owner_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW."ownerId" IS NOT DISTINCT FROM OLD."ownerId" THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' AND baro_material_unit_owner_preserved(to_jsonb(NEW)) THEN RETURN NEW; END IF;
 IF NOT baro_material_item_owner_allowed(NEW."orgId",NEW."ownerId") THEN RAISE EXCEPTION 'INVALID_ITEM_OWNER'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION baro_material_unit_owner_preservation_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
