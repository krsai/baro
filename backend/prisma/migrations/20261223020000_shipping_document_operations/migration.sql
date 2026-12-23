ALTER TABLE "LocalAiBillImport" DROP CONSTRAINT IF EXISTS "LocalAiBillImport_kind_check";
ALTER TABLE "LocalAiBillImport" ADD CONSTRAINT "LocalAiBillImport_kind_check" CHECK(kind IN ('MASTER','HOUSE','REFERENCE'));
CREATE OR REPLACE FUNCTION baro_document_analysis_source_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.kind='REFERENCE' AND (NEW.registration IS NOT NULL OR NEW."registeredBillId" IS NOT NULL OR NOT EXISTS(
  SELECT 1 FROM "FreightDocument" d WHERE d.id=NEW.id AND d."orgId"=NEW."orgId" AND d."jobId"=NEW."jobId"
  AND d."createdByEmployeeId"=NEW."createdByEmployeeId" AND d.kind IN ('COMMERCIAL_INVOICE','PACKING_LIST')
  AND d.snapshot->'tradeDocument'->>'sourceMode'='FILE'
  AND d.snapshot->'tradeDocument'->'file'->>'base64'=NEW.base64
  AND d.snapshot->'tradeDocument'->'file'->>'mimeType'=NEW.mime
 )) THEN RAISE EXCEPTION 'BL_IMPORT_SCOPE'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "LocalAiBillImport_reference_scope" ON "LocalAiBillImport";
CREATE TRIGGER "LocalAiBillImport_reference_scope" BEFORE INSERT OR UPDATE ON "LocalAiBillImport" FOR EACH ROW EXECUTE FUNCTION baro_document_analysis_source_guard();
CREATE OR REPLACE FUNCTION baro_shipping_document_operations_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
