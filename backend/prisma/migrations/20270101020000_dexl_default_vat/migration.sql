-- DEX's current subscriber code is DEXL. Never revisit BARO or a previously corrected DEX setting.
WITH changed AS (
  UPDATE "SystemSetting" s
  SET value = jsonb_set(s.value, '{defaultVatRate}', '"10"'::jsonb),
      "updatedAt" = CURRENT_TIMESTAMP AT TIME ZONE 'UTC', "updatedByEmployeeId" = NULL
  FROM "Organization" o
  WHERE o.id = 1845 AND upper(trim(o.code)) = 'DEXL' AND o.type::text = 'SERVICE'
    AND o."isActive" AND o."ownerOrgId" IS NULL AND s.key = 'APP_SETTINGS:' || o.id
    AND (s.value->>'defaultVatRate') ~ '^8([.]0+)?$'
    AND NOT EXISTS (
      SELECT 1 FROM "SystemSetting" r
      WHERE r.key IN ('VAT_CHANGE:20270101:BARO_DEX','VAT_CHANGE:20270101:DEXL')
        AND r.value->'orgIds' @> '[1845]'::jsonb
    )
  RETURNING o.id
)
INSERT INTO "SystemSetting" (key, value, "updatedAt")
SELECT 'VAT_CHANGE:20270101:DEXL', jsonb_build_object('orgIds',jsonb_build_array(id),'from','8','to','10'),
       CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
FROM changed;
