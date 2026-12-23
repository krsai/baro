CREATE TABLE IF NOT EXISTS "ShippingDocumentRemoval" (
 "orgId" integer NOT NULL REFERENCES "Organization"(id) ON DELETE RESTRICT,
 "jobId" text NOT NULL,
 "sourceKind" text NOT NULL CHECK("sourceKind" IN ('IMPORT','DOCUMENT')),
 "sourceId" text NOT NULL,
 "createdByEmployeeId" integer NOT NULL,
 "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY("orgId","sourceKind","sourceId"),
 FOREIGN KEY("jobId","orgId") REFERENCES "FreightJob"(id,"orgId") ON DELETE RESTRICT,
 FOREIGN KEY("createdByEmployeeId","orgId") REFERENCES "Employee"(id,"orgId") ON DELETE RESTRICT
);
CREATE OR REPLACE FUNCTION baro_shipping_document_removal_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'SHIPPING_DOCUMENT_REMOVAL_IMMUTABLE'; END IF;
 IF NOT baro_shipping_active(NEW."jobId") OR NOT EXISTS(SELECT 1 FROM "FreightJob" WHERE id=NEW."jobId" AND "orgId"=NEW."orgId" AND "receiptStatus"='ACCEPTED' AND status<>'CANCELLED')
 OR NOT EXISTS(SELECT 1 FROM "Employee" WHERE id=NEW."createdByEmployeeId" AND "orgId"=NEW."orgId" AND status='ACTIVE')
 OR NEW."sourceKind"='IMPORT' AND NOT EXISTS(SELECT 1 FROM "LocalAiBillImport" WHERE id=NEW."sourceId" AND "orgId"=NEW."orgId" AND "jobId"=NEW."jobId")
 OR NEW."sourceKind"='DOCUMENT' AND NOT EXISTS(SELECT 1 FROM "FreightDocument" WHERE id=NEW."sourceId" AND "orgId"=NEW."orgId" AND "jobId"=NEW."jobId") THEN RAISE EXCEPTION 'SHIPPING_DOCUMENT_REMOVAL_SCOPE'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "ShippingDocumentRemoval_guard" ON "ShippingDocumentRemoval";
CREATE TRIGGER "ShippingDocumentRemoval_guard" BEFORE INSERT OR UPDATE OR DELETE ON "ShippingDocumentRemoval" FOR EACH ROW EXECUTE FUNCTION baro_shipping_document_removal_guard();
DROP TRIGGER IF EXISTS "ShippingDocumentRemoval_record_usage_track" ON "ShippingDocumentRemoval";
CREATE TRIGGER "ShippingDocumentRemoval_record_usage_track" AFTER INSERT ON "ShippingDocumentRemoval" FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
CREATE OR REPLACE FUNCTION baro_removed_import_bill_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.data->>'sourceImportId' IS NOT NULL AND (TG_OP='INSERT' OR NEW.data->>'sourceImportId' IS DISTINCT FROM OLD.data->>'sourceImportId') AND EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" WHERE "orgId"=NEW."orgId" AND "sourceKind"='IMPORT' AND "sourceId"=NEW.data->>'sourceImportId') THEN RAISE EXCEPTION 'BL_IMPORT_REMOVED'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "FreightBill_removed_import_guard" ON "FreightBill";
CREATE TRIGGER "FreightBill_removed_import_guard" BEFORE INSERT OR UPDATE ON "FreightBill" FOR EACH ROW EXECUTE FUNCTION baro_removed_import_bill_guard();
CREATE OR REPLACE FUNCTION baro_shipping_document_removal_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
