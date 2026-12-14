-- Empty saved material policies approve on submission; retain the request receipt.
CREATE OR REPLACE FUNCTION baro_material_registration_complete_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "MaterialRegistrationRequest"%ROWTYPE;
BEGIN
 SELECT * INTO r FROM "MaterialRegistrationRequest" WHERE id=NEW.id;
 IF (NOT EXISTS(SELECT 1 FROM "MaterialRegistrationStep" s WHERE s."requestId"=r.id) AND
     (r.status<>'APPROVED' OR r.policy->'stages' IS DISTINCT FROM '[]'::jsonb)) OR
  (r.status='APPROVED' AND (r."resultVariantId" IS NULL OR EXISTS(SELECT 1 FROM "MaterialRegistrationStep" s WHERE s."requestId"=r.id AND (s.decision IS NULL OR s.decision->>'action' NOT IN ('APPROVE','EXISTING'))) OR
   NOT EXISTS(SELECT 1 FROM "InventoryVariant" v WHERE v.id=r."resultVariantId" AND v."orgId"=r."orgId" AND v."baseId"=r."baseId"))) OR
  (r.status='REJECTED' AND NOT EXISTS(SELECT 1 FROM "MaterialRegistrationStep" s WHERE s."requestId"=r.id AND s.decision->>'action'='REJECT')) OR
  (r.status<>'APPROVED' AND r."resultVariantId" IS NOT NULL)
 THEN RAISE EXCEPTION 'MATERIAL_REGISTRATION_APPROVAL_MISMATCH'; END IF;
 RETURN NULL;
END $$;
