ALTER TABLE "SettingServiceDefault" ADD COLUMN IF NOT EXISTS "noEvidenceAllowed" boolean NOT NULL DEFAULT false;
ALTER TABLE "SettingServiceDefault" ADD COLUMN IF NOT EXISTS "noEvidenceRevision" integer NOT NULL DEFAULT 0;
ALTER TABLE "BankLedgerEntry" ADD COLUMN IF NOT EXISTS "noEvidencePolicy" jsonb;
DO $$ DECLARE before_value jsonb; after_value jsonb; BEGIN
 IF EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='LEDGER_NO_EVIDENCE:industries-v1') THEN RETURN; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY id),'[]'::jsonb) INTO before_value FROM "SettingServiceDefault" s WHERE "isActive" AND "nameKo" IN ('은행','자금','사회보험기관');
 UPDATE "SettingServiceDefault" SET "noEvidenceAllowed"=true,"noEvidenceRevision"="noEvidenceRevision"+1 WHERE "isActive" AND "nameKo" IN ('은행','자금','사회보험기관') AND NOT EXISTS(SELECT 1 FROM "IndustryRetirement" r WHERE r."systemIndustryId"="SettingServiceDefault".id);
 SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY id),'[]'::jsonb) INTO after_value FROM "SettingServiceDefault" s WHERE "isActive" AND "nameKo" IN ('은행','자금','사회보험기관');
 INSERT INTO "SystemSetting"(key,value,"updatedAt") VALUES('LEDGER_NO_EVIDENCE:industries-v1',jsonb_build_object('before',before_value,'after',after_value,'actor','migration:20261216020000_ledger_industry_no_evidence'),CURRENT_TIMESTAMP);
END $$;
