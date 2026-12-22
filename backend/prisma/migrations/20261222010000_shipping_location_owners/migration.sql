-- Existing unassigned facilities and document snapshots stay unchanged.
ALTER TABLE "ShippingPreset" ADD COLUMN IF NOT EXISTS "ownerPresetId" text;
CREATE UNIQUE INDEX IF NOT EXISTS "ShippingPreset_owner_scope_key" ON "ShippingPreset"(id,"orgId","customerId");
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='ShippingPreset_location_owner_fkey') THEN
  ALTER TABLE "ShippingPreset" ADD CONSTRAINT "ShippingPreset_location_owner_fkey"
   FOREIGN KEY("ownerPresetId","orgId","customerId") REFERENCES "ShippingPreset"(id,"orgId","customerId") ON DELETE RESTRICT;
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS "ShippingPreset_location_owner_idx" ON "ShippingPreset"("orgId","customerId","ownerPresetId","partyId");
CREATE OR REPLACE FUNCTION baro_shipping_location_owner_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW."ownerPresetId" IS NOT NULL AND (NEW.kind<>'LOCATION' OR NEW."partyId" IS NOT NULL) THEN RAISE EXCEPTION 'SHIPPING_INVALID'; END IF;
 IF NEW."ownerPresetId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "ShippingPreset" p
  WHERE p.id=NEW."ownerPresetId" AND p."orgId"=NEW."orgId" AND p."customerId"=NEW."customerId" AND p.kind='PARTY' AND p."partyId" IS NULL AND p."deletedAt" IS NULL)
 THEN RAISE EXCEPTION 'SHIPPING_ACCESS_DENIED'; END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.kind='LOCATION' AND (OLD."ownerPresetId" IS NOT NULL OR OLD."partyId" IS NOT NULL)
   AND (NEW."ownerPresetId",NEW."partyId") IS DISTINCT FROM (OLD."ownerPresetId",OLD."partyId") THEN RAISE EXCEPTION 'SHIPPING_CHANGED'; END IF;
  IF NEW."deletedAt" IS NOT NULL AND EXISTS(SELECT 1 FROM "ShippingPreset" p WHERE p."ownerPresetId"=NEW.id AND p."deletedAt" IS NULL)
  THEN RAISE EXCEPTION 'SHIPPING_LOCATION_OWNER_IN_USE'; END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "ShippingPreset_location_owner_guard" ON "ShippingPreset";
CREATE TRIGGER "ShippingPreset_location_owner_guard" BEFORE INSERT OR UPDATE ON "ShippingPreset"
 FOR EACH ROW EXECUTE FUNCTION baro_shipping_location_owner_guard();
CREATE OR REPLACE FUNCTION baro_shipping_location_owners_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;

-- Directory references grant only a local facility owner, never partner edit access.
CREATE OR REPLACE FUNCTION baro_shipping_preset_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'SHIPPING_HISTORY_IMMUTABLE'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "Employee" e JOIN "Organization" o ON o.id=e."orgId" WHERE e.id=NEW."updatedByEmployeeId" AND e."orgId"=NEW."orgId" AND e.status::text='ACTIVE' AND e."orgRole"::text IN ('ADMIN','OPERATOR','ACCOUNTANT') AND o."isActive" AND o.type::text IN ('SERVICE','MANUFACTURER','BRAND')) THEN RAISE EXCEPTION 'SHIPPING_ACCESS_DENIED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "Organization" o WHERE o.id=NEW."orgId" AND ((o.type::text IN ('MANUFACTURER','BRAND') AND NEW."customerId"=o.id) OR (o.type::text='SERVICE' AND NEW."customerId"<>o.id AND EXISTS(SELECT 1 FROM "Organization" p WHERE p.id=NEW."customerId" AND p."isActive" AND (p."ownerOrgId"=o.id OR p."dataOwnerOrgId"=o.id OR EXISTS(SELECT 1 FROM "OrgRelationship" r WHERE r."manufacturerOrgId"=o.id AND r."brandOrgId"=p.id)))))) THEN RAISE EXCEPTION 'FREIGHT_PARTY_SCOPE'; END IF;
 IF NEW."partyId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "Organization" p WHERE p.id=NEW."partyId" AND p."isActive" AND (p.id=NEW."orgId" OR p."ownerOrgId"=NEW."orgId" OR p."dataOwnerOrgId"=NEW."orgId" OR EXISTS(SELECT 1 FROM "OrgRelationship" r WHERE r."manufacturerOrgId"=NEW."orgId" AND r."brandOrgId"=p.id) OR (NEW.kind='LOCATION' AND ((p."ownerOrgId" IS NULL AND p.type::text IN ('MANUFACTURER','BRAND','SERVICE') AND EXISTS(SELECT 1 FROM "Employee" e WHERE e."orgId"=p.id AND e.status::text='ACTIVE')) OR EXISTS(SELECT 1 FROM "CompanyIdentity" c WHERE c."anchorEntityId"=p.id))))) THEN RAISE EXCEPTION 'FREIGHT_PARTY_SCOPE'; END IF;
 IF TG_OP='UPDATE' AND ((NEW.id,NEW."orgId",NEW."customerId",NEW.kind,NEW."createdByEmployeeId",NEW."createdAt") IS DISTINCT FROM (OLD.id,OLD."orgId",OLD."customerId",OLD.kind,OLD."createdByEmployeeId",OLD."createdAt") OR NEW.version<>OLD.version+1 OR OLD."deletedAt" IS NOT NULL) THEN RAISE EXCEPTION 'SHIPPING_CHANGED'; END IF;
 RETURN NEW;
END $$;
