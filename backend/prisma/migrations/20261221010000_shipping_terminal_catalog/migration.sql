CREATE TABLE IF NOT EXISTS "ShippingPortTerminal" (
 id TEXT PRIMARY KEY,
 "orgId" INTEGER NOT NULL REFERENCES "Organization"(id) ON DELETE RESTRICT,
 "portCode" TEXT NOT NULL REFERENCES "ShippingPort"(code) ON DELETE RESTRICT,
 name TEXT NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 200),
 data JSONB NOT NULL CHECK(jsonb_typeof(data)='object'),
 "createdByEmployeeId" INTEGER NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY("createdByEmployeeId","orgId") REFERENCES "Employee"(id,"orgId") ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS "ShippingPortTerminal_company_port" ON "ShippingPortTerminal"("orgId","portCode");
CREATE OR REPLACE FUNCTION baro_shipping_terminal_catalog_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'SHIPPING_HISTORY_IMMUTABLE'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "Employee" e JOIN "Organization" o ON o.id=e."orgId"
  WHERE e.id=NEW."createdByEmployeeId" AND e."orgId"=NEW."orgId" AND e.status='ACTIVE'
  AND e."orgRole" IN ('ADMIN','OPERATOR','ACCOUNTANT') AND o."isActive")
 THEN RAISE EXCEPTION 'SHIPPING_ACCESS_DENIED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "ShippingPort" p WHERE p.code=NEW."portCode" AND p."isActive" AND p."deletedAt" IS NULL)
 THEN RAISE EXCEPTION 'SHIPPING_PORT_UNAVAILABLE'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "ShippingPortTerminal_guard" ON "ShippingPortTerminal";
CREATE TRIGGER "ShippingPortTerminal_guard" BEFORE INSERT OR UPDATE OR DELETE ON "ShippingPortTerminal"
 FOR EACH ROW EXECUTE FUNCTION baro_shipping_terminal_catalog_guard();
DROP TRIGGER IF EXISTS "ShippingPortTerminal_record_usage_track" ON "ShippingPortTerminal";
CREATE TRIGGER "ShippingPortTerminal_record_usage_track" AFTER INSERT OR UPDATE ON "ShippingPortTerminal"
 FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
CREATE OR REPLACE FUNCTION baro_shipping_terminal_catalog_ready() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
