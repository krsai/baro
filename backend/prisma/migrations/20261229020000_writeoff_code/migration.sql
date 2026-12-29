-- Use the finance catalogue bridge. Never repurpose an existing base or tenant code.
DO $$
DECLARE service_id int; tax_id int; base_id int; variant_id int;
BEGIN
 SELECT id INTO tax_id FROM "TaxTreatment" WHERE suffix='E';
 SELECT s.id INTO service_id FROM "SettingServiceDefault" s
 LEFT JOIN "PartnerRole" r ON r.id=s."partnerRoleId"
 WHERE s.code='FUNDS' OR r.code IN ('FINANCE','FUNDS')
 OR EXISTS (SELECT 1 FROM "TransactionCodeBase" b WHERE b.code='BNF' AND b."serviceTypeId"=s.id)
 ORDER BY s."isActive" DESC,(s.code='FUNDS') DESC,s.id LIMIT 1;
 IF service_id IS NULL OR tax_id IS NULL THEN RETURN; END IF;
 IF EXISTS (SELECT 1 FROM "SettingTransactionCodeDefault" WHERE code='BDEE') THEN RETURN; END IF;
 INSERT INTO "TransactionCodeBase" (code,"nameKo","nameEn","nameVi","entryMode","serviceTypeId","cashDirection","expenseTypeId")
 VALUES ('BDE','대손상각비','Bad Debt Expense','Chi phí nợ khó đòi','GENERAL',service_id,'OUT',
 (SELECT id FROM "ExpenseType" WHERE code='GENERAL'))
 ON CONFLICT DO NOTHING RETURNING id INTO base_id;
 IF base_id IS NULL THEN RETURN; END IF;
 INSERT INTO "AccountingCodeIndustry" ("baseId","systemIndustryId") VALUES (base_id,service_id);
 INSERT INTO "SettingTransactionCodeDefault" (code,"nameKo","nameEn","nameVi","serviceTypeId","baseId","taxTreatmentId","vatEnabled","isEnabled","isActive")
 SELECT 'BDEE',"nameKo","nameEn","nameVi",service_id,id,tax_id,false,true,true FROM "TransactionCodeBase" WHERE id=base_id
 RETURNING id INTO variant_id;
 INSERT INTO "TransactionCode" ("ownerOrgId","serviceTypeId",code,"nameKo","nameEn","nameVi","systemDefaultId","isOverridden","baseId","taxTreatmentId","vatEnabled","isActive")
 SELECT l."ownerOrgId",l.id,v.code,v."nameKo",v."nameEn",v."nameVi",v.id,false,base_id,tax_id,false,true
 FROM "OutsourcingServiceType" l JOIN "SettingTransactionCodeDefault" v ON v.id=variant_id
 WHERE l."systemDefaultId"=service_id ON CONFLICT DO NOTHING;
END $$;
