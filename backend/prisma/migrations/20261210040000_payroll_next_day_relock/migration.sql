-- An owner unlock lasts through the Vietnam business day when payment history exists.
CREATE OR REPLACE FUNCTION baro_payroll_relock_due(snapshot_id integer, at_time timestamptz DEFAULT CURRENT_TIMESTAMP)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(
 SELECT 1 FROM "PayrollSnapshot" s
 JOIN LATERAL (SELECT action,"createdAt" FROM "PayrollLockEvent" WHERE "snapshotId"=s.id AND "orgId"=s."orgId" ORDER BY revision DESC LIMIT 1) event ON true
 WHERE s.id=snapshot_id AND s."isProvisional" AND event.action='UNLOCK'
 AND (event."createdAt" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date < (at_time AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
 AND EXISTS(SELECT 1 FROM "PayrollPayableDocument" d JOIN "PayrollPayableItem" i ON i."documentId"=d.id AND i."orgId"=d."orgId"
 JOIN "PayrollPayableAllocation" a ON a."payrollItemId"=i.id AND a."orgId"=i."orgId"
 WHERE d."snapshotId"=s.id AND d."orgId"=s."orgId")
 )
$$;
CREATE OR REPLACE FUNCTION baro_payroll_snapshot_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE automatic boolean; BEGIN
 IF NEW.id<>OLD.id OR NEW."orgId"<>OLD."orgId" OR NEW.month<>OLD.month OR NEW."factoryId"<>OLD."factoryId" THEN RAISE EXCEPTION 'PAYROLL_HISTORY_IMMUTABLE'; END IF;
 IF NOT OLD."isProvisional" AND (NEW.data IS DISTINCT FROM OLD.data OR NOT NEW."isProvisional" AND NEW.revision<>OLD.revision) THEN RAISE EXCEPTION 'PAYROLL_HISTORY_IMMUTABLE'; END IF;
 IF NEW."isProvisional" IS DISTINCT FROM OLD."isProvisional" THEN
  IF NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'PAYROLL_PAYABLE_SOURCE_CHANGED'; END IF;
  IF NEW."isProvisional" THEN
   IF current_setting('baro.payroll_unlock_actor',true) IS DISTINCT FROM NEW."updatedByEmployeeId"::text OR NOT baro_payroll_unlock_owner(NEW."orgId",NEW."updatedByEmployeeId") THEN RAISE EXCEPTION 'PAYROLL_UNLOCK_OWNER_ONLY'; END IF;
   IF EXISTS(SELECT 1 FROM "PayrollPayableItem" i JOIN "PayrollPayableDocument" d ON d.id=i."documentId" JOIN "AccountingOpeningItem" a ON a."payrollItemId"=i.id WHERE d."snapshotId"=OLD.id AND i."voidedAt" IS NULL AND a."voidedAt" IS NULL) THEN RAISE EXCEPTION 'PAYROLL_MANAGEMENT_EXCLUDED'; END IF;
  ELSE
   automatic:=current_setting('baro.payroll_auto_lock',true)=NEW.id::text AND (baro_payroll_all_paid(NEW.id) OR baro_payroll_relock_due(NEW.id));
   IF NOT automatic AND (NOT baro_payroll_unlock_owner(NEW."orgId",NEW."updatedByEmployeeId") OR NOT baro_payroll_all_paid(NEW.id)) THEN RAISE EXCEPTION 'PAYROLL_PAYMENTS_INCOMPLETE'; END IF;
  END IF;
 END IF; RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION baro_payroll_relock_due_snapshots() RETURNS integer LANGUAGE plpgsql AS $$
DECLARE source "PayrollSnapshot"; changed integer:=0;
BEGIN
 FOR source IN SELECT * FROM "PayrollSnapshot" WHERE "isProvisional" AND baro_payroll_relock_due(id) ORDER BY "orgId",id FOR UPDATE LOOP
  IF NOT baro_payroll_relock_due(source.id) THEN CONTINUE; END IF;
  PERFORM set_config('baro.payroll_auto_lock',source.id::text,true);
  PERFORM set_config('baro.payroll_payment_entry','',true);
  UPDATE "PayrollSnapshot" SET "isProvisional"=false,"lockedAt"=CURRENT_TIMESTAMP,"lockedBy"='automatic:next-day',revision=revision+1,"updatedByEmployeeId"=NULL WHERE id=source.id;
  PERFORM set_config('baro.payroll_auto_lock','',true);
  changed:=changed+1;
 END LOOP;
 RETURN changed;
END $$;
