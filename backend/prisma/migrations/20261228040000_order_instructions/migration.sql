CREATE TABLE IF NOT EXISTS "OrderInstruction" (
 id text PRIMARY KEY, "orgId" integer NOT NULL REFERENCES "Organization"(id),
 "employeeId" integer NOT NULL, FOREIGN KEY ("employeeId","orgId") REFERENCES "Employee"(id,"orgId"),
 "workOrderId" integer REFERENCES "WorkOrder"(id) ON DELETE CASCADE,
 "fileName" text NOT NULL, mime text NOT NULL, content bytea NOT NULL,
 status text NOT NULL CHECK(status IN ('ATTACHED','PENDING','PROCESSING','READY','FAILED')),
 result jsonb, "errorCode" text, attempts integer NOT NULL DEFAULT 0,
 "leaseToken" text, "leaseUntil" timestamptz, "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "OrderInstruction_orders" ON "OrderInstruction" ("orgId","workOrderId");
CREATE INDEX IF NOT EXISTS "OrderInstruction_queue" ON "OrderInstruction" (status,"createdAt") WHERE "workOrderId" IS NULL;

DO $setup$
BEGIN
 IF to_regprocedure('baro_delete_owned(text,text)') IS NOT NULL AND to_regprocedure('baro_delete_owned_before_instructions(text,text)') IS NULL THEN
  ALTER FUNCTION baro_delete_owned(text,text) RENAME TO baro_delete_owned_before_instructions;
  EXECUTE $function$CREATE FUNCTION baro_delete_owned(parent text,child text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $body$
   SELECT (parent='WorkOrder' AND child='OrderInstruction') OR baro_delete_owned_before_instructions(parent,child)
  $body$$function$;
 END IF;
 IF to_regprocedure('baro_record_usage_track()') IS NOT NULL THEN
  DROP TRIGGER IF EXISTS "OrderInstruction_record_usage_track" ON "OrderInstruction";
  CREATE TRIGGER "OrderInstruction_record_usage_track" AFTER INSERT OR UPDATE ON "OrderInstruction"
   FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track();
 END IF;
END $setup$;
