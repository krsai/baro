-- Canonical person names only; financial/issued/audit snapshots stay untouched.
LOCK TABLE "Organization", "Employee" IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE "PersonMasterNameAudit" (
 "sourceTable" TEXT NOT NULL CHECK ("sourceTable" IN ('Organization','Employee')),
 "sourceId" INTEGER NOT NULL,
 "orgId" INTEGER,
 "beforeRow" JSONB NOT NULL,
 "afterNames" JSONB NOT NULL,
 "appliedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY ("sourceTable","sourceId")
);
CREATE FUNCTION baro_person_master_name(value TEXT) RETURNS TEXT
 LANGUAGE SQL IMMUTABLE STRICT AS $$ SELECT initcap(value) $$;
INSERT INTO "PersonMasterNameAudit"("sourceTable","sourceId","orgId","beforeRow","afterNames")
 SELECT 'Organization',id,COALESCE("ownerOrgId",id),to_jsonb(o),jsonb_build_object('name',baro_person_master_name(name),'nameKo',baro_person_master_name("nameKo"),'nameVi',baro_person_master_name("nameVi"))
 FROM "Organization" o WHERE ("partyKind"='INDIVIDUAL' OR "businessLegalForm"='SOLE_PROPRIETOR')
 AND (name IS DISTINCT FROM baro_person_master_name(name) OR "nameKo" IS DISTINCT FROM baro_person_master_name("nameKo") OR "nameVi" IS DISTINCT FROM baro_person_master_name("nameVi"));
INSERT INTO "PersonMasterNameAudit"("sourceTable","sourceId","orgId","beforeRow","afterNames")
 SELECT 'Employee',id,"orgId",to_jsonb(e),jsonb_build_object('name',baro_person_master_name(name))
 FROM "Employee" e WHERE name IS DISTINCT FROM baro_person_master_name(name);

-- Retain the current ownership guard verbatim. The temporary exception accepts
-- only the exact audited name transformation, with every other field identical.
CREATE TEMP TABLE person_name_guard_restore ON COMMIT DROP AS
 SELECT pg_get_functiondef('baro_company_partner_data_owner()'::regprocedure) AS definition;
DO $migration$ DECLARE original TEXT; BEGIN
 SELECT definition INTO original FROM person_name_guard_restore;
 EXECUTE regexp_replace(original,'BEGIN', $guard$BEGIN
 IF TG_OP='UPDATE' AND to_jsonb(NEW)-ARRAY['name','nameKo','nameVi']=to_jsonb(OLD)-ARRAY['name','nameKo','nameVi']
 AND EXISTS(SELECT 1 FROM "PersonMasterNameAudit" a WHERE a."sourceTable"='Organization' AND a."sourceId"=OLD.id
 AND a."beforeRow"=to_jsonb(OLD) AND a."afterNames"=jsonb_build_object('name',NEW.name,'nameKo',NEW."nameKo",'nameVi',NEW."nameVi")) THEN RETURN NEW; END IF;
 $guard$);
END $migration$;
DROP TRIGGER "Organization_name_uppercase" ON "Organization";
ALTER TABLE "Organization" DROP CONSTRAINT IF EXISTS "Organization_name_uppercase_check";
CREATE FUNCTION baro_organization_master_name() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW."partyKind"='INDIVIDUAL' OR NEW."businessLegalForm"='SOLE_PROPRIETOR' THEN
  NEW.name=baro_person_master_name(NEW.name); NEW."nameKo"=baro_person_master_name(NEW."nameKo"); NEW."nameVi"=baro_person_master_name(NEW."nameVi");
 ELSE NEW.name=upper(NEW.name); NEW."nameKo"=upper(NEW."nameKo"); NEW."nameVi"=upper(NEW."nameVi"); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER "Organization_name_uppercase" BEFORE INSERT OR UPDATE OF name,"nameKo","nameVi","partyKind","businessLegalForm" ON "Organization" FOR EACH ROW EXECUTE FUNCTION baro_organization_master_name();
CREATE FUNCTION baro_employee_master_name() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.name=baro_person_master_name(NEW.name); RETURN NEW; END $$;
CREATE TRIGGER "Employee_person_name" BEFORE INSERT OR UPDATE OF name ON "Employee" FOR EACH ROW EXECUTE FUNCTION baro_employee_master_name();
UPDATE "Organization" o SET name=a."afterNames"->>'name',"nameKo"=a."afterNames"->>'nameKo',"nameVi"=a."afterNames"->>'nameVi'
 FROM "PersonMasterNameAudit" a WHERE a."sourceTable"='Organization' AND a."sourceId"=o.id;
UPDATE "Employee" e SET name=a."afterNames"->>'name' FROM "PersonMasterNameAudit" a WHERE a."sourceTable"='Employee' AND a."sourceId"=e.id;
DO $migration$ DECLARE original TEXT; BEGIN SELECT definition INTO original FROM person_name_guard_restore; EXECUTE original; END $migration$;
SET CONSTRAINTS ALL IMMEDIATE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM "PersonMasterNameAudit" a JOIN "Organization" o ON a."sourceTable"='Organization' AND a."sourceId"=o.id WHERE to_jsonb(o)-ARRAY['name','nameKo','nameVi'] IS DISTINCT FROM a."beforeRow"-ARRAY['name','nameKo','nameVi'])
 OR EXISTS(SELECT 1 FROM "PersonMasterNameAudit" a JOIN "Employee" e ON a."sourceTable"='Employee' AND a."sourceId"=e.id WHERE to_jsonb(e)-'name' IS DISTINCT FROM a."beforeRow"-'name')
 THEN RAISE EXCEPTION 'PERSON_NAME_UNRELATED_DATA_CHANGED'; END IF;
END $$;
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_name_uppercase_check" CHECK (
 CASE WHEN "partyKind"='INDIVIDUAL' OR "businessLegalForm"='SOLE_PROPRIETOR' THEN
 name=baro_person_master_name(name) AND "nameKo" IS NOT DISTINCT FROM baro_person_master_name("nameKo") AND "nameVi" IS NOT DISTINCT FROM baro_person_master_name("nameVi")
 ELSE name=upper(name) AND "nameKo" IS NOT DISTINCT FROM upper("nameKo") AND "nameVi" IS NOT DISTINCT FROM upper("nameVi") END);
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_person_name_check" CHECK(name=baro_person_master_name(name));
CREATE FUNCTION baro_person_name_audit_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'PERSON_NAME_AUDIT_IMMUTABLE'; END $$;
CREATE TRIGGER "PersonMasterNameAudit_immutable" BEFORE INSERT OR UPDATE OR DELETE ON "PersonMasterNameAudit" FOR EACH ROW EXECUTE FUNCTION baro_person_name_audit_guard();
