CREATE TABLE IF NOT EXISTS "OpeningCashScheduleEvent" (
 id TEXT PRIMARY KEY, "orgId" INTEGER NOT NULL, "openingItemId" TEXT NOT NULL,
 revision INTEGER NOT NULL, "scheduledDate" TEXT NOT NULL, "actorId" INTEGER,
 origin TEXT NOT NULL, "clientKey" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "OpeningCashScheduleEvent_opening_fkey" FOREIGN KEY ("openingItemId","orgId") REFERENCES "AccountingOpeningItem"(id,"orgId") ON DELETE RESTRICT,
 CONSTRAINT "OpeningCashScheduleEvent_actor_fkey" FOREIGN KEY ("actorId","orgId") REFERENCES "Employee"(id,"orgId") ON DELETE RESTRICT,
 CONSTRAINT "OpeningCashScheduleEvent_values_check" CHECK (revision>0 AND origin IN ('USER','BACKFILL') AND "scheduledDate" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND "scheduledDate">='0001-01-01' AND to_char(to_date("scheduledDate",'YYYY-MM-DD'),'YYYY-MM-DD')="scheduledDate" AND (origin='BACKFILL' OR "actorId" IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS "OpeningCashScheduleEvent_openingItemId_revision_key" ON "OpeningCashScheduleEvent"("openingItemId",revision);
CREATE UNIQUE INDEX IF NOT EXISTS "OpeningCashScheduleEvent_orgId_clientKey_key" ON "OpeningCashScheduleEvent"("orgId","clientKey");
-- Explicit user-authorized initial date; never rewrite an existing schedule on replay.
INSERT INTO "OpeningCashScheduleEvent" (id,"orgId","openingItemId",revision,"scheduledDate",origin,"clientKey")
 SELECT 'opening-schedule-backfill:'||a.id,a."orgId",a.id,1,'2026-12-15','BACKFILL','opening-schedule-backfill:'||a.id
 FROM "AccountingOpeningItem" a WHERE a.kind='OPENING'
 AND NOT EXISTS (SELECT 1 FROM "OpeningCashScheduleEvent" e WHERE e."openingItemId"=a.id);
CREATE OR REPLACE FUNCTION baro_opening_cash_schedule_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE item "AccountingOpeningItem"; previous_revision INTEGER;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'OPENING_SCHEDULE_IMMUTABLE'; END IF;
 SELECT * INTO item FROM "AccountingOpeningItem" WHERE id=NEW."openingItemId" AND "orgId"=NEW."orgId" FOR UPDATE;
 IF NOT FOUND OR item.kind<>'OPENING' OR item."voidedAt" IS NOT NULL OR NEW.origin<>'USER' THEN RAISE EXCEPTION 'OPENING_SCHEDULE_INVALID'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "Employee" WHERE id=NEW."actorId" AND "orgId"=NEW."orgId" AND status='ACTIVE' AND "orgRole"='ADMIN') THEN RAISE EXCEPTION 'LEDGER_ADJUSTMENT_ADMIN_REQUIRED'; END IF;
 SELECT coalesce(max(revision),0) INTO previous_revision FROM "OpeningCashScheduleEvent" WHERE "openingItemId"=NEW."openingItemId";
 IF NEW.revision<>previous_revision+1 THEN RAISE EXCEPTION 'OPENING_SOURCE_CHANGED'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "OpeningCashScheduleEvent_guard" ON "OpeningCashScheduleEvent";
CREATE TRIGGER "OpeningCashScheduleEvent_guard" BEFORE INSERT OR UPDATE OR DELETE ON "OpeningCashScheduleEvent" FOR EACH ROW EXECUTE FUNCTION baro_opening_cash_schedule_guard();

DROP TRIGGER IF EXISTS "OpeningCashScheduleEvent_record_usage_track" ON "OpeningCashScheduleEvent";
CREATE TRIGGER "OpeningCashScheduleEvent_record_usage_track" AFTER INSERT OR UPDATE ON "OpeningCashScheduleEvent" FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
