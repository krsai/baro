ALTER TABLE "ExpenseUnit" ADD COLUMN IF NOT EXISTS categories text[] NOT NULL DEFAULT '{}';
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='UNIT_CATEGORIES_V1') THEN RETURN; END IF;
 UPDATE "ExpenseUnit" SET categories=CASE
 WHEN upper(code) IN ('PKG','PCS','CTN','PLT','BAG','BOX','CRATE','DRUM','ROLL','CONE') THEN ARRAY['PACKAGING']
 WHEN upper(code) IN ('M','CM','MM','KM') THEN ARRAY['LENGTH']
 WHEN upper(code) IN ('M2','CM2') THEN ARRAY['AREA']
 WHEN upper(code) IN ('KG','G','TON','CWT') THEN ARRAY['WEIGHT']
 WHEN upper(code) IN ('CBM','M3','L','ML') THEN ARRAY['VOLUME']
 WHEN upper(code) IN ('HOUR','DAY','MIN') THEN ARRAY['TIME']
 ELSE '{}'::text[] END;
 INSERT INTO "ExpenseUnit"(code,"nameKo","nameEn","nameVi","sortOrder",categories)
 SELECT code,en,en,en,1000+ord,ARRAY['PACKAGING'] FROM (VALUES
 ('CTN','Carton',1),('PLT','Pallet',2),('bag','Bag',3),('box','Box',4),('crate','Crate',5),('drum','Drum',6),('roll','Roll',7)) v(code,en,ord)
 WHERE NOT EXISTS(SELECT 1 FROM "ExpenseUnit" u WHERE lower(u.code)=lower(v.code));
 UPDATE "ExpenseUnit" SET code=lower(code) WHERE upper(code) IN ('BAG','BOX','CRATE','DRUM','ROLL','CONE','M','CM','MM','KM','M2','CM2','KG','G','TON','HOUR','DAY','MIN','ML') AND NOT EXISTS(SELECT 1 FROM "ExpenseUnit" other WHERE other.code=lower("ExpenseUnit".code) AND other.id<>"ExpenseUnit".id);
 INSERT INTO "SystemSetting"(key,value,"updatedAt") VALUES('UNIT_CATEGORIES_V1','{"migration":"20261209010000_unit_categories"}',CURRENT_TIMESTAMP);
END $$;
CREATE OR REPLACE FUNCTION baro_unit_categories_ready() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM "SystemSetting" WHERE key='UNIT_CATEGORIES_V1') $$;
