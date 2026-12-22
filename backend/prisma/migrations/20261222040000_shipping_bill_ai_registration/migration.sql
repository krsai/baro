ALTER TABLE "LocalAiBillImport" ADD COLUMN IF NOT EXISTS registration jsonb;
ALTER TABLE "LocalAiBillImport" ADD COLUMN IF NOT EXISTS "registeredBillId" text;
ALTER TABLE "LocalAiBillImport" ADD COLUMN IF NOT EXISTS "registrationError" text;
CREATE UNIQUE INDEX IF NOT EXISTS "FreightBill_registration_scope_key" ON "FreightBill"(id,"orgId");
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='LocalAiBillImport_registered_bill_scope') THEN
  ALTER TABLE "LocalAiBillImport" ADD CONSTRAINT "LocalAiBillImport_registered_bill_scope"
   FOREIGN KEY("registeredBillId","orgId") REFERENCES "FreightBill"(id,"orgId") ON DELETE RESTRICT;
 END IF;
END $$;
CREATE OR REPLACE FUNCTION baro_bill_import_registration_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND (NEW.registration IS DISTINCT FROM OLD.registration OR OLD."registeredBillId" IS NOT NULL AND NEW."registeredBillId" IS DISTINCT FROM OLD."registeredBillId") THEN
  RAISE EXCEPTION 'BL_IMPORT_HISTORY_REQUIRED';
 END IF;
 IF NEW."registeredBillId" IS NOT NULL AND (NEW.status<>'READY' OR NOT EXISTS(SELECT 1 FROM "FreightBill" b WHERE b.id=NEW."registeredBillId" AND b."orgId"=NEW."orgId" AND b."jobId"=NEW."jobId" AND b.kind=NEW.kind AND b.data->>'sourceImportId'=NEW.id)) THEN
  RAISE EXCEPTION 'BL_IMPORT_SCOPE';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "LocalAiBillImport_registration_guard" ON "LocalAiBillImport";
CREATE TRIGGER "LocalAiBillImport_registration_guard" BEFORE INSERT OR UPDATE ON "LocalAiBillImport"
 FOR EACH ROW EXECUTE FUNCTION baro_bill_import_registration_guard();
CREATE OR REPLACE FUNCTION baro_shipping_bill_ai_registration_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
