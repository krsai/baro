-- Ownership is the company that owns the material, independent of payee/contact.
CREATE OR REPLACE FUNCTION baro_material_item_owner_allowed(company integer,owner_id integer)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM "Organization" o WHERE o.id=owner_id AND o."isActive"
 AND (o.id=company OR o."partyKind" IS DISTINCT FROM 'INDIVIDUAL' AND
  (o."ownerOrgId"=company OR EXISTS(SELECT 1 FROM "OrgRelationship" r WHERE
   (r."manufacturerOrgId"=company AND r."brandOrgId"=o.id) OR
   (r."brandOrgId"=company AND r."manufacturerOrgId"=o.id)))))
$$;
CREATE OR REPLACE FUNCTION baro_material_item_owner_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW."ownerId" IS NOT DISTINCT FROM OLD."ownerId" THEN RETURN NEW; END IF;
 IF NOT baro_material_item_owner_allowed(NEW."orgId",NEW."ownerId") THEN RAISE EXCEPTION 'INVALID_ITEM_OWNER'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "InventoryVariant_owner_company_guard" ON "InventoryVariant";
CREATE TRIGGER "InventoryVariant_owner_company_guard" BEFORE INSERT OR UPDATE ON "InventoryVariant"
FOR EACH ROW EXECUTE FUNCTION baro_material_item_owner_guard();

-- Narrow correction exception: only current ownership and its identity/revision.
-- Existing financial, registration, approval and movement snapshots stay unchanged.
CREATE OR REPLACE FUNCTION baro_variant_owner_correction(old_row jsonb,new_row jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE AS $$
DECLARE actor integer; owner_data jsonb; BEGIN
 IF current_setting('baro.variant_owner_correction',true) IS DISTINCT FROM old_row->>'id' THEN RETURN false; END IF;
 actor:=nullif(current_setting('baro.variant_actor',true),'')::integer;
 IF NOT EXISTS(SELECT 1 FROM "Employee" e JOIN "Organization" o ON o.id=e."orgId"
  WHERE e.id=actor AND e."orgId"=(old_row->>'orgId')::integer AND e.status='ACTIVE'
  AND e."orgRole" IN ('ADMIN','OPERATOR','ACCOUNTANT') AND o."isActive") THEN RETURN false; END IF;
 IF (new_row-ARRAY['ownerId','attributes','identity','revision','managed']) IS DISTINCT FROM (old_row-ARRAY['ownerId','attributes','identity','revision','managed'])
  OR (new_row->>'revision')::integer<>(old_row->>'revision')::integer+1 OR new_row->>'managed'<>'true'
  OR new_row->'ownerId' IS NOT DISTINCT FROM old_row->'ownerId'
  OR ((new_row->'attributes')-'owner') IS DISTINCT FROM ((old_row->'attributes')-'owner')
  OR new_row->'attributes'->'owner'->>'id' IS DISTINCT FROM new_row->>'ownerId'
  OR new_row->>'identity' !~ '^[a-f0-9]{64}$'
  OR NOT baro_material_item_owner_allowed((old_row->>'orgId')::integer,(new_row->>'ownerId')::integer)
 THEN RETURN false; END IF;
 SELECT jsonb_build_object('id',o.id,'code',o.code,'name',o.name,'nameKo',o."nameKo",'nameVi',o."nameVi") INTO owner_data
 FROM "Organization" o WHERE o.id=(new_row->>'ownerId')::integer;
 RETURN new_row->'attributes'->'owner'=owner_data;
END $$;
DO $$ DECLARE fn text; definition text; BEGIN
 FOREACH fn IN ARRAY ARRAY['baro_inventory_variant_management_guard','baro_expense_variant_guard'] LOOP
  SELECT pg_get_functiondef(to_regprocedure(fn||'()')) INTO definition;
  IF definition IS NULL THEN RAISE EXCEPTION 'VARIANT_CORRECTION_GUARD_MISSING'; END IF;
  IF position('baro_variant_owner_correction' in definition)=0 THEN
   definition:=regexp_replace(definition,'BEGIN',
    'BEGIN IF TG_TABLE_NAME=''InventoryVariant'' AND TG_OP=''UPDATE'' THEN IF baro_variant_owner_correction(to_jsonb(OLD),to_jsonb(NEW)) THEN RETURN NEW; END IF; END IF;','i');
   EXECUTE definition;
  END IF;
 END LOOP;
END $$;

-- All actual stock-unit/color links must agree when the transaction commits.
CREATE OR REPLACE FUNCTION baro_material_owner_family_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM "InventoryStockItem" link
  JOIN "InventoryVariant" a ON a.id=link."variantId" AND a."orgId"=link."orgId"
  JOIN "InventoryVariant" b ON b.id=link."definitionId" AND b."orgId"=link."orgId"
  WHERE link."orgId"=NEW."orgId" AND (a.id=NEW.id OR b.id=NEW.id) AND a."ownerId"<>b."ownerId")
 THEN RAISE EXCEPTION 'MATERIAL_OWNER_FAMILY_CHANGED'; END IF;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "InventoryVariant_owner_family_guard" ON "InventoryVariant";
CREATE CONSTRAINT TRIGGER "InventoryVariant_owner_family_guard" AFTER UPDATE ON "InventoryVariant"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (OLD."ownerId" IS DISTINCT FROM NEW."ownerId")
EXECUTE FUNCTION baro_material_owner_family_guard();
CREATE OR REPLACE FUNCTION baro_material_owner_correction_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
