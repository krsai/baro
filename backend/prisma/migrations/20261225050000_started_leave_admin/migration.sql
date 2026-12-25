-- Use the actual business day and stored source, never a client-supplied timestamp.
CREATE OR REPLACE FUNCTION baro_started_leave_admin() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 today text:=to_char(clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD');
 source_id text:=coalesce(NEW."cancelsRequestId",NEW.policy->>'sourceRequestId');
 actor int:=nullif(current_setting('baro.work_time_actor',true),'')::int;
 started boolean:=NEW.kind IN ('ANNUAL','ANNUAL_AM','ANNUAL_PM','SICK','PAID','UNPAID') AND NEW."startDate"<=today;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.status=OLD.status OR NEW.status NOT IN ('APPROVED','WITHDRAWN') THEN RETURN NEW; END IF;
  IF NEW.status='WITHDRAWN' AND source_id IS NOT NULL THEN RETURN NEW; END IF;
 END IF;
 IF source_id IS NULL AND (TG_OP='INSERT' OR NEW.status<>'WITHDRAWN') THEN RETURN NEW; END IF;
 IF started OR EXISTS(SELECT 1 FROM "WorkTimeRequest" r WHERE r.id=source_id AND r."orgId"=NEW."orgId"
    AND r.kind IN ('ANNUAL','ANNUAL_AM','ANNUAL_PM','SICK','PAID','UNPAID') AND r."startDate"<=today) THEN
  IF NOT EXISTS(SELECT 1 FROM "Employee" e WHERE e."orgId"=NEW."orgId" AND e.status='ACTIVE' AND e."orgRole"='ADMIN'
    AND (e.id=actor OR (TG_OP='UPDATE' AND NEW.status='APPROVED' AND NEW.policy->>'drafterRole'='ADMIN' AND e.id=NEW."drafterId"))) THEN
   RAISE EXCEPTION 'WORK_TIME_LEAVE_ADMIN_ONLY';
  END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "WorkTimeRequest_started_leave_admin" ON "WorkTimeRequest";
CREATE TRIGGER "WorkTimeRequest_started_leave_admin" BEFORE INSERT OR UPDATE OF status ON "WorkTimeRequest"
 FOR EACH ROW EXECUTE FUNCTION baro_started_leave_admin();
