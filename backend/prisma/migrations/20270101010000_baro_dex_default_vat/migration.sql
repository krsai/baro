-- One-time change to local defaults. Keep the system fallback and saved documents intact.
DO $vat$
DECLARE
  receipt_key constant text := 'VAT_CHANGE:20270101:BARO_DEX';
  changed_ids jsonb;
BEGIN
  IF EXISTS (SELECT 1 FROM "SystemSetting" WHERE key = receipt_key) THEN RETURN; END IF;
  IF (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date < DATE '2027-01-01' THEN
    RAISE EXCEPTION 'VAT_CHANGE_BEFORE_EFFECTIVE_DATE';
  END IF;

  WITH changed AS (
    UPDATE "SystemSetting" s
    SET value = jsonb_set(s.value, '{defaultVatRate}', '"10"'::jsonb),
        "updatedAt" = CURRENT_TIMESTAMP AT TIME ZONE 'UTC',
        "updatedByEmployeeId" = NULL
    FROM "Organization" o
    WHERE s.key = 'APP_SETTINGS:' || o.id
      AND (o.id, upper(trim(o.code)), o.type::text) IN
          ((1, 'BARO', 'MANUFACTURER'), (1845, 'DEXLOG', 'SERVICE'))
      AND o."isActive" AND o."ownerOrgId" IS NULL
      AND (s.value->>'defaultVatRate') ~ '^8([.]0+)?$'
    RETURNING o.id
  )
  SELECT jsonb_agg(id ORDER BY id) INTO changed_ids FROM changed;

  IF changed_ids IS NOT NULL THEN
    INSERT INTO "SystemSetting" (key, value, "updatedAt")
    VALUES (receipt_key, jsonb_build_object('orgIds', changed_ids, 'from', '8', 'to', '10'),
            CURRENT_TIMESTAMP AT TIME ZONE 'UTC');
  END IF;
END $vat$;
