CREATE TABLE IF NOT EXISTS "SrAnalysis" (
 id text PRIMARY KEY, "orgId" integer NOT NULL REFERENCES "Organization"(id),
 "employeeId" integer NOT NULL, mime text NOT NULL, base64 text,
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','PROCESSING','READY','FAILED')),
 attempts integer NOT NULL DEFAULT 0, "leaseToken" text, "leaseUntil" timestamptz,
 "errorCode" text, result jsonb, "createdAt" timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY ("employeeId","orgId") REFERENCES "Employee"(id,"orgId") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS sr_analysis_queue ON "SrAnalysis"("createdAt",status);
DO $$
BEGIN
 IF to_regprocedure('baro_record_usage_track()') IS NOT NULL THEN
  DROP TRIGGER IF EXISTS "SrAnalysis_record_usage_track" ON "SrAnalysis";
  CREATE TRIGGER "SrAnalysis_record_usage_track" AFTER INSERT OR UPDATE ON "SrAnalysis"
   FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
 END IF;
END $$;
