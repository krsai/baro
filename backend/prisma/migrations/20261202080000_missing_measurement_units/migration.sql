-- Add only missing units; preserve existing codes, names, activation and order.
INSERT INTO "ExpenseUnit" (code,"nameKo","nameEn","nameVi","sortOrder")
SELECT unit.code,unit.ko,unit.en,unit.vi,
       (SELECT coalesce(max("sortOrder"),0) FROM "ExpenseUnit") + unit.position
FROM (VALUES
 ('CM','센티미터','Centimeter','Xentimét',10),
 ('MM','밀리미터','Millimeter','Milimét',20),
 ('G','그램','Gram','Gam',30)
) AS unit(code,ko,en,vi,position)
WHERE NOT EXISTS (SELECT 1 FROM "ExpenseUnit" existing WHERE upper(existing.code)=unit.code)
ORDER BY unit.position
ON CONFLICT (code) DO NOTHING;
