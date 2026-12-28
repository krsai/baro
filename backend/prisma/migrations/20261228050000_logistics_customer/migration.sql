ALTER TABLE "PartnerClassification" ADD COLUMN IF NOT EXISTS "logisticsIndustryNote" VARCHAR(120);
INSERT INTO "PartnerRole"(code,"nameKo","nameEn","nameVi","sortOrder")
SELECT 'LOGISTICS_CUSTOMER','물류 고객','Logistics customers','Khách hàng logistics',
 COALESCE((SELECT "sortOrder" FROM "PartnerRole" WHERE code='LOGISTICS_PROVIDER'),4)+1
ON CONFLICT(code) DO NOTHING;

INSERT INTO "SettingServiceDefault"(code,"nameKo","nameEn","nameVi","entryMode","requiredFields","orderInput","styleInput","processInput","partnerRoleId")
SELECT 'GENERAL_CORPORATE_CUSTOMER','일반 법인 고객','General corporate customer','Khách hàng doanh nghiệp thông thường',
 'GENERAL',ARRAY[]::text[],'HIDDEN','HIDDEN','HIDDEN',id FROM "PartnerRole" WHERE code='LOGISTICS_CUSTOMER'
ON CONFLICT(code) DO NOTHING;
