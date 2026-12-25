-- Retain the evidence even after an attendance correction or deletion.
-- Calendar and approved leave eligibility are resolved by the leave service.
CREATE TABLE IF NOT EXISTS "AttendanceHalfLeaveEvent" (
 id BIGSERIAL PRIMARY KEY, "orgId" INT NOT NULL, "employeeId" INT NOT NULL,
 "workDate" TEXT NOT NULL, "attendanceId" INT NOT NULL, "factoryId" INT NOT NULL,
 action TEXT NOT NULL CHECK (action IN ('WARNING','CORRECTION')),
 kind TEXT NOT NULL CHECK (kind IN ('ANNUAL_AM','ANNUAL_PM')),
 "clockIn" TEXT NOT NULL, "clockOut" TEXT NOT NULL, "workedSeconds" INT NOT NULL,
 "recordedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY ("employeeId","orgId") REFERENCES "Employee"(id,"orgId")
);
CREATE INDEX IF NOT EXISTS "AttendanceHalfLeaveEvent_employee" ON "AttendanceHalfLeaveEvent" ("orgId","employeeId","workDate");
DROP TRIGGER IF EXISTS "AttendanceHalfLeaveEvent_record_usage_track" ON "AttendanceHalfLeaveEvent";
CREATE TRIGGER "AttendanceHalfLeaveEvent_record_usage_track" AFTER INSERT OR UPDATE ON "AttendanceHalfLeaveEvent"
 FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();

CREATE OR REPLACE FUNCTION baro_store_half_leave(p "AttendanceEntry", phase text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE half text;
BEGIN
   IF p."managementExcluded" OR coalesce(p."workedSeconds",0)<=0 OR p."clockIn" IS NULL OR p."clockOut" IS NULL
     OR p."clockIn">=p."clockOut" OR coalesce(p.note,'') ~ '자동 생성|auto-filled|tự động bổ sung' THEN RETURN; END IF;
   half:=CASE WHEN p."clockIn">='12:00' AND p."clockOut">='13:00' THEN 'ANNUAL_AM'
              WHEN p."clockIn"<'12:00' AND p."clockOut"<'13:00' THEN 'ANNUAL_PM' END;
   IF half IS NULL THEN RETURN; END IF;
   IF phase='CORRECTION' AND NOT EXISTS (SELECT 1 FROM "AttendanceHalfLeaveEvent" e WHERE e."orgId"=p."orgId"
     AND e."employeeId"=p."workerId" AND e."workDate"=p."workDate" AND e."attendanceId"=p.id AND e.action='WARNING') THEN RETURN; END IF;
   IF phase='WARNING' AND (NOT EXISTS (
     SELECT 1 FROM "Employee" e LEFT JOIN "AttrRole" r ON r."orgId"=e."orgId" AND r.id=e."roleId"
     LEFT JOIN "EmployeePayTypePolicy" s ON s."orgId"=e."orgId" AND s."payType"=coalesce(e."payType",r."defaultPayType",'GENERAL')
     LEFT JOIN LATERAL (
       SELECT v."alwaysFullAttendance",v."payrollExcluded" FROM "EmployeePayrollManagementVersion" v
       WHERE v."orgId"=e."orgId" AND v."employeeId"=e.id AND v."effectiveMonth"<=left(p."workDate",7)
       ORDER BY v."effectiveMonth" DESC,v.id DESC LIMIT 1
     ) flags ON true
     WHERE e.id=p."workerId" AND e."orgId"=p."orgId"
     AND NOT coalesce(flags."alwaysFullAttendance",e."alwaysFullAttendance",false)
     AND NOT coalesce(flags."payrollExcluded",e."payrollExcluded",false)
     AND (e."joinedAt" IS NULL OR e."joinedAt"::date<=p."workDate"::date)
     AND (e."leftAt" IS NULL OR e."leftAt"::date>=p."workDate"::date)
     AND coalesce(s."standardClockIn",'08:00')<'12:00' AND coalesce(s."standardClockOut",'17:00')>='13:00'
     AND coalesce(s."workWeekdays", CASE WHEN coalesce(e."payType",r."defaultPayType",'GENERAL')='GENERAL'
       THEN '[1,2,3,4,5]'::jsonb ELSE '[1,2,3,4,5,6]'::jsonb END) @> jsonb_build_array(extract(isodow FROM p."workDate"::date)::int))
     OR EXISTS (SELECT 1 FROM "OrganizationHoliday" WHERE "orgId"=p."orgId" AND "holidayDate"=p."workDate")
     OR EXISTS (SELECT 1 FROM "WorkTimeDay" d JOIN "WorkTimeRequest" r ON r.id=d."requestId" AND r."orgId"=d."orgId"
       WHERE d."orgId"=p."orgId" AND d."workDate"=p."workDate" AND r."employeeId"=p."workerId" AND r.status='APPROVED'
       AND r."cancelsRequestId" IS NULL AND r.kind NOT IN ('OVERTIME','SPECIAL'))
     OR EXISTS (SELECT 1 FROM "EmployeeLeaveDay" WHERE "orgId"=p."orgId" AND "employeeId"=p."workerId" AND "leaveDate"=p."workDate" AND "cancelledAt" IS NULL))
     THEN RETURN; END IF;
   INSERT INTO "AttendanceHalfLeaveEvent" ("orgId","employeeId","workDate","attendanceId","factoryId",action,kind,"clockIn","clockOut","workedSeconds")
   VALUES (p."orgId",p."workerId",p."workDate",p.id,p."factoryId",phase,half,p."clockIn",p."clockOut",p."workedSeconds");
END $$;

CREATE OR REPLACE FUNCTION baro_half_leave_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p "AttendanceEntry"%ROWTYPE; phase text;
BEGIN
 IF TG_TABLE_NAME='AttendanceHalfLeaveEvent' THEN RAISE EXCEPTION 'HALF_LEAVE_HISTORY_IMMUTABLE'; END IF;
 IF TG_OP='UPDATE' AND (OLD."clockIn",OLD."clockOut",OLD."workedSeconds",OLD."managementExcluded",OLD."workerId",OLD."workDate",OLD."orgId",OLD."factoryId",coalesce(OLD.note,'') ~ '자동 생성|auto-filled|tự động bổ sung')
 IS NOT DISTINCT FROM (NEW."clockIn",NEW."clockOut",NEW."workedSeconds",NEW."managementExcluded",NEW."workerId",NEW."workDate",NEW."orgId",NEW."factoryId",coalesce(NEW.note,'') ~ '자동 생성|auto-filled|tự động bổ sung') THEN RETURN NULL; END IF;
 FOREACH phase IN ARRAY ARRAY['CORRECTION','WARNING'] LOOP
   IF phase='CORRECTION' THEN
     IF TG_OP='INSERT' THEN CONTINUE; END IF;
     p:=OLD;
   ELSE
     IF TG_OP='DELETE' THEN CONTINUE; END IF;
     p:=NEW;
   END IF;
   PERFORM baro_store_half_leave(p,phase);
 END LOOP;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "AttendanceHalfLeaveEvent_guard" ON "AttendanceHalfLeaveEvent";
CREATE TRIGGER "AttendanceHalfLeaveEvent_guard" BEFORE UPDATE OR DELETE ON "AttendanceHalfLeaveEvent" FOR EACH ROW EXECUTE FUNCTION baro_half_leave_event();
DROP TRIGGER IF EXISTS "AttendanceEntry_half_leave" ON "AttendanceEntry";
CREATE TRIGGER "AttendanceEntry_half_leave" AFTER INSERT OR UPDATE OR DELETE ON "AttendanceEntry" FOR EACH ROW EXECUTE FUNCTION baro_half_leave_event();

-- Preserve existing eligible attendance without touching attendance or payroll snapshots.
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='AttendanceEntry' AND column_name='clockIn') THEN
   PERFORM baro_store_half_leave(a,'WARNING') FROM "AttendanceEntry" a
    WHERE (a."clockIn">='12:00' OR a."clockOut"<'13:00')
      AND NOT EXISTS (SELECT 1 FROM "AttendanceHalfLeaveEvent" e WHERE e."attendanceId"=a.id AND e."orgId"=a."orgId");
 END IF;
END $$;
