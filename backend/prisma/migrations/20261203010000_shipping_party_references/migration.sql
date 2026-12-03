-- Current contact references are separate from immutable document copies.
CREATE TABLE IF NOT EXISTS "FreightJobPartyReference" (
 "jobId" text NOT NULL, "orgId" integer NOT NULL,
 role text NOT NULL CHECK(role IN ('shipper','consignee','notify')),
 "entityId" integer NOT NULL,
 PRIMARY KEY("jobId",role),
 FOREIGN KEY("jobId","orgId") REFERENCES "FreightJob"(id,"orgId") ON DELETE CASCADE,
 CONSTRAINT "FreightJobPartyReference_entity_fkey" FOREIGN KEY("entityId") REFERENCES "Organization"(id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS "FreightJobPartyReference_entityId_idx" ON "FreightJobPartyReference"("entityId");
INSERT INTO "FreightJobPartyReference"("jobId","orgId",role,"entityId")
 SELECT j.id,j."orgId",r.role,o.id FROM "FreightJob" j
 CROSS JOIN (VALUES('shipper'),('consignee'),('notify')) r(role)
 JOIN "Organization" o ON o.id::text=j.data->>(r.role||'Id')
 ON CONFLICT("jobId",role) DO NOTHING;
DO $$ BEGIN
 IF to_regprocedure('baro_delete_owned_before_shipping_party_references(text,text)') IS NULL THEN
  ALTER FUNCTION baro_delete_owned(text,text) RENAME TO baro_delete_owned_before_shipping_party_references;
 END IF;
END $$;
CREATE OR REPLACE FUNCTION baro_delete_owned(parent text,child text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT (parent='FreightJob' AND child='FreightJobPartyReference')
 OR baro_delete_owned_before_shipping_party_references(parent,child);
$$;
INSERT INTO "RecordUsage"("tableName","recordKey","sourceTable")
 SELECT 'Organization',baro_delete_key('"Organization"'::regclass,to_jsonb(o)),'FreightJobPartyReference'
 FROM "FreightJobPartyReference" r JOIN "Organization" o ON o.id=r."entityId" ON CONFLICT DO NOTHING;
DROP TRIGGER IF EXISTS "FreightJobPartyReference_record_usage_track" ON "FreightJobPartyReference";
CREATE TRIGGER "FreightJobPartyReference_record_usage_track" AFTER INSERT OR UPDATE ON "FreightJobPartyReference"
 FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
CREATE OR REPLACE FUNCTION baro_shipping_party_references() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r text; party integer;
BEGIN
 FOR r IN SELECT unnest(ARRAY['shipper','consignee','notify']) LOOP
  SELECT id INTO party FROM "Organization" WHERE id::text=NEW.data->>(r||'Id');
  IF NEW.data->>(r||'Id') IS NOT NULL AND party IS NULL THEN
   RAISE EXCEPTION 'FREIGHT_PARTY_SCOPE' USING ERRCODE='23503';
  END IF;
  IF party IS NULL THEN DELETE FROM "FreightJobPartyReference" WHERE "jobId"=NEW.id AND role=r;
  ELSE INSERT INTO "FreightJobPartyReference"("jobId","orgId",role,"entityId") VALUES(NEW.id,NEW."orgId",r,party)
   ON CONFLICT("jobId",role) DO UPDATE SET "entityId"=EXCLUDED."entityId";
  END IF;
 END LOOP;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "FreightJob_party_references" ON "FreightJob";
CREATE TRIGGER "FreightJob_party_references" AFTER INSERT OR UPDATE OF data ON "FreightJob"
 FOR EACH ROW EXECUTE FUNCTION baro_shipping_party_references();
-- Rollback retains references, original text, issue/share snapshots and history.
