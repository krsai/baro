ALTER TABLE "Employee" ADD COLUMN IF NOT EXISTS "departureScheduled" boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS "Employee_due_departure_idx" ON "Employee" ("leftAt") WHERE "departureScheduled";
