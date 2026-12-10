-- Financial source generations remain immutable while the calculation can be
-- reopened by its designated owner. No ledger amount or old item is rewritten.
CREATE TABLE IF NOT EXISTS "PayrollPaymentBasis" (
 "documentId" text NOT NULL,"orgId" integer NOT NULL,revision integer NOT NULL,
 data jsonb NOT NULL CHECK(jsonb_typeof(data)='array'),"legacyPartial" boolean NOT NULL DEFAULT false,
 "actorId" integer,"createdAt" timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY("documentId","orgId",revision),
 CONSTRAINT "PayrollPaymentBasis_document_fkey" FOREIGN KEY("documentId","orgId") REFERENCES "PayrollPayableDocument"(id,"orgId"),
 CONSTRAINT "PayrollPaymentBasis_actor_fkey" FOREIGN KEY("actorId","orgId") REFERENCES "Employee"(id,"orgId")
);
INSERT INTO "PayrollPaymentBasis"("documentId","orgId",revision,data,"legacyPartial","actorId","createdAt")
SELECT d.id,d."orgId",i."snapshotRevision",
 CASE WHEN i."snapshotRevision"=s.revision THEN s.data ELSE jsonb_agg(jsonb_build_object('workerId',i."employeeId",'currencyCode',i."currencyCode",'netSalary',i.amount) ORDER BY i."employeeId") END,
 i."snapshotRevision"<>s.revision,d."createdByEmployeeId",min(i."createdAt")
FROM "PayrollPayableItem" i JOIN "PayrollPayableDocument" d ON d.id=i."documentId" AND d."orgId"=i."orgId" JOIN "PayrollSnapshot" s ON s.id=d."snapshotId" AND s."orgId"=d."orgId"
GROUP BY d.id,d."orgId",i."snapshotRevision",s.revision,s.data,d."createdByEmployeeId"
HAVING NOT EXISTS(SELECT 1 FROM "PayrollPaymentBasis" b WHERE b."documentId"=d.id AND b."orgId"=d."orgId" AND b.revision=i."snapshotRevision") ON CONFLICT DO NOTHING;
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='PayrollPayableItem_basis_fkey') THEN
 ALTER TABLE "PayrollPayableItem" ADD CONSTRAINT "PayrollPayableItem_basis_fkey" FOREIGN KEY("documentId","orgId","snapshotRevision") REFERENCES "PayrollPaymentBasis"("documentId","orgId",revision);
END IF; END $$;

CREATE OR REPLACE FUNCTION baro_payroll_payment_snapshot(document_id text,source_revision integer)
RETURNS SETOF "PayrollSnapshot" LANGUAGE sql STABLE AS $$
 SELECT jsonb_populate_record(NULL::"PayrollSnapshot",to_jsonb(s)||jsonb_build_object('data',b.data,'revision',b.revision,'isProvisional',false,'lockedAt',b."createdAt"))
 FROM "PayrollPaymentBasis" b JOIN "PayrollPayableDocument" d ON d.id=b."documentId" AND d."orgId"=b."orgId" JOIN "PayrollSnapshot" s ON s.id=d."snapshotId" AND s."orgId"=d."orgId"
 WHERE b."documentId"=document_id AND b.revision=source_revision
$$;
CREATE OR REPLACE FUNCTION baro_payroll_basis_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'PAYROLL_HISTORY_IMMUTABLE'; END IF;
 IF NEW."legacyPartial" OR NOT baro_payroll_actor(NEW."orgId",NEW."actorId") OR NOT EXISTS(
 SELECT 1 FROM "PayrollPayableDocument" d JOIN "PayrollSnapshot" s ON s.id=d."snapshotId" AND s."orgId"=d."orgId" WHERE d.id=NEW."documentId" AND d."orgId"=NEW."orgId" AND s.revision=NEW.revision AND s.data=NEW.data)
 THEN RAISE EXCEPTION 'PAYROLL_PAYABLE_SOURCE_CHANGED'; END IF; RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "PayrollPaymentBasis_guard" ON "PayrollPaymentBasis";
CREATE TRIGGER "PayrollPaymentBasis_guard" BEFORE INSERT OR UPDATE OR DELETE ON "PayrollPaymentBasis" FOR EACH ROW EXECUTE FUNCTION baro_payroll_basis_guard();

-- Retain all original actor, company, code, currency, amount and immutable-item
-- guards; replace only their live-calculation reference with the frozen source.
DO $$ DECLARE definition text; fn text; BEGIN
 definition:=pg_get_functiondef('baro_payroll_document_guard()'::regprocedure);
 definition:=replace(definition,'AND NOT s."isProvisional" AND s.month','AND s.month');EXECUTE definition;
 definition:=pg_get_functiondef('baro_payroll_item_guard()'::regprocedure);
 definition:=replace(definition,'SELECT s.* INTO source FROM "PayrollSnapshot" s JOIN "PayrollPayableDocument" d ON d."snapshotId"=s.id AND d."orgId"=s."orgId" WHERE d.id=NEW."documentId" AND d."orgId"=NEW."orgId" FOR UPDATE OF s;',
 'SELECT s.* INTO source FROM baro_payroll_payment_snapshot(NEW."documentId",NEW."snapshotRevision") s WHERE s."orgId"=NEW."orgId";');EXECUTE definition;
 FOREACH fn IN ARRAY ARRAY['baro_payroll_allocation_guard','baro_payroll_opening_guard'] LOOP
  definition:=pg_get_functiondef(to_regprocedure(fn||'()'));
  definition:=replace(definition,'FROM "PayrollSnapshot" WHERE id=doc."snapshotId"','FROM baro_payroll_payment_snapshot(doc.id,item."snapshotRevision") WHERE id=doc."snapshotId"');EXECUTE definition;
 END LOOP;
END $$;

CREATE TABLE IF NOT EXISTS "PayrollLockEvent" (
 id bigserial PRIMARY KEY,"orgId" integer NOT NULL,"snapshotId" integer NOT NULL,revision integer NOT NULL,
 action text NOT NULL CHECK(action IN ('AUTO_LOCK','UNLOCK','LOCK')),"actorId" integer,"entryId" text,
 data jsonb NOT NULL,"createdAt" timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT "PayrollLockEvent_snapshot_fkey" FOREIGN KEY("snapshotId","orgId") REFERENCES "PayrollSnapshot"(id,"orgId"),
 CONSTRAINT "PayrollLockEvent_actor_fkey" FOREIGN KEY("actorId","orgId") REFERENCES "Employee"(id,"orgId"),
 CONSTRAINT "PayrollLockEvent_entry_fkey" FOREIGN KEY("entryId","orgId") REFERENCES "BankLedgerEntry"(id,"orgId"),
 UNIQUE("snapshotId",revision)
);
CREATE OR REPLACE FUNCTION baro_payroll_all_paid(snapshot_id integer) RETURNS boolean LANGUAGE sql STABLE AS $$
 WITH targets AS (
 SELECT DISTINCT (e->>'workerId')::integer AS employee_id FROM "PayrollSnapshot" s CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.data)='array' THEN s.data ELSE '[]'::jsonb END) e
 WHERE s.id=snapshot_id AND coalesce((e->>'payrollExcluded')::boolean,false)=false
 AND round(coalesce(e->>'netSalary',e->>'grossSalary',e->>'totalSalary',e->>'totalEarnings',e->>'productionEarnings',e->>'productionAllowance','0')::numeric,CASE WHEN coalesce(e->>'currencyCode','VND')='USD' THEN 2 ELSE 0 END)>0
 ), paid AS (
 SELECT DISTINCT i."employeeId" AS employee_id FROM "PayrollPayableDocument" d JOIN "PayrollPayableItem" i ON i."documentId"=d.id AND i."orgId"=d."orgId"
 JOIN "PayrollPayableAllocation" a ON a."payrollItemId"=i.id AND a."orgId"=i."orgId" JOIN "BankLedgerEntry" e ON e.id=a."entryId" AND e."orgId"=a."orgId"
 WHERE d."snapshotId"=snapshot_id AND i."voidedAt" IS NULL AND e."voidedAt" IS NULL AND a.amount>0 AND e.direction='OUT' AND e."counterpartyEmployeeId"=i."employeeId"
 ) SELECT EXISTS(SELECT 1 FROM targets) AND NOT EXISTS(SELECT employee_id FROM targets EXCEPT SELECT employee_id FROM paid)
$$;
CREATE OR REPLACE FUNCTION baro_payroll_unlock_owner(company integer,actor integer) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM "Employee" e JOIN "SystemUser" u ON lower(u.email)=lower(e.email)
 WHERE e.id=actor AND e."orgId"=company AND e.status='ACTIVE' AND e."orgRole" IN ('ADMIN','ACCOUNTANT','OPERATOR') AND lower(e.email)='krsailer82@gmail.com' AND u."systemRole"='SYSTEM_ADMIN')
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
   automatic:=current_setting('baro.payroll_auto_lock',true)=NEW.id::text AND baro_payroll_all_paid(NEW.id);
   IF NOT automatic AND (NOT baro_payroll_unlock_owner(NEW."orgId",NEW."updatedByEmployeeId") OR NOT baro_payroll_all_paid(NEW.id)) THEN RAISE EXCEPTION 'PAYROLL_PAYMENTS_INCOMPLETE'; END IF;
  END IF;
 END IF; RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION baro_payroll_lock_history_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP<>'INSERT' OR pg_trigger_depth()<2 THEN RAISE EXCEPTION 'PAYROLL_HISTORY_IMMUTABLE'; END IF;RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "PayrollLockEvent_guard" ON "PayrollLockEvent";
CREATE TRIGGER "PayrollLockEvent_guard" BEFORE INSERT OR UPDATE OR DELETE ON "PayrollLockEvent" FOR EACH ROW EXECUTE FUNCTION baro_payroll_lock_history_guard();
CREATE OR REPLACE FUNCTION baro_payroll_lock_history() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW."isProvisional" IS DISTINCT FROM OLD."isProvisional" THEN
 INSERT INTO "PayrollLockEvent"("orgId","snapshotId",revision,action,"actorId","entryId",data)
 VALUES(NEW."orgId",NEW.id,NEW.revision,CASE WHEN NEW."isProvisional" THEN 'UNLOCK' WHEN current_setting('baro.payroll_auto_lock',true)=NEW.id::text THEN 'AUTO_LOCK' ELSE 'LOCK' END,NEW."updatedByEmployeeId",nullif(current_setting('baro.payroll_payment_entry',true),''),NEW.data);
 END IF;RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "PayrollSnapshot_lock_history" ON "PayrollSnapshot";
CREATE TRIGGER "PayrollSnapshot_lock_history" AFTER UPDATE ON "PayrollSnapshot" FOR EACH ROW EXECUTE FUNCTION baro_payroll_lock_history();
CREATE OR REPLACE FUNCTION baro_payroll_payment_auto_lock() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source "PayrollSnapshot"; payment_entry "BankLedgerEntry"; payment_actor integer; BEGIN
 SELECT s.* INTO source FROM "PayrollSnapshot" s JOIN "PayrollPayableDocument" d ON d."snapshotId"=s.id AND d."orgId"=s."orgId" JOIN "PayrollPayableItem" i ON i."documentId"=d.id AND i."orgId"=d."orgId" WHERE i.id=NEW."payrollItemId" AND i."orgId"=NEW."orgId" FOR UPDATE OF s;
 IF source."isProvisional" AND baro_payroll_all_paid(source.id) THEN
  SELECT * INTO payment_entry FROM "BankLedgerEntry" WHERE id=NEW."entryId" AND "orgId"=NEW."orgId";
  SELECT id INTO payment_actor FROM "Employee" WHERE "orgId"=source."orgId" AND lower(email)=lower(payment_entry."createdBy");
  PERFORM set_config('baro.payroll_auto_lock',source.id::text,true);PERFORM set_config('baro.payroll_payment_entry',payment_entry.id,true);
  UPDATE "PayrollSnapshot" SET "isProvisional"=false,"lockedAt"=CURRENT_TIMESTAMP,"lockedBy"='payment:'||payment_entry.id,revision=revision+1,"updatedByEmployeeId"=payment_actor WHERE id=source.id AND "orgId"=source."orgId" AND "isProvisional";
  PERFORM set_config('baro.payroll_auto_lock','',true);PERFORM set_config('baro.payroll_payment_entry','',true);
 END IF;RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "PayrollPayableAllocation_auto_lock" ON "PayrollPayableAllocation";
CREATE TRIGGER "PayrollPayableAllocation_auto_lock" AFTER INSERT ON "PayrollPayableAllocation" FOR EACH ROW EXECUTE FUNCTION baro_payroll_payment_auto_lock();
CREATE OR REPLACE FUNCTION baro_payroll_consistency_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE snapshot_id integer; active_count integer; expected_count integer; doc_id text; source_revision integer; source_data jsonb; BEGIN
 IF TG_TABLE_NAME='PayrollSnapshot' THEN snapshot_id:=NEW.id; ELSE SELECT "snapshotId" INTO snapshot_id FROM "PayrollPayableDocument" WHERE id=NEW."documentId"; END IF;
 SELECT count(*),min(i."documentId"),min(i."snapshotRevision") INTO active_count,doc_id,source_revision FROM "PayrollPayableItem" i JOIN "PayrollPayableDocument" d ON d.id=i."documentId" AND d."orgId"=i."orgId" WHERE d."snapshotId"=snapshot_id AND i."voidedAt" IS NULL;
 IF active_count=0 THEN RETURN NEW; END IF;
 SELECT data INTO source_data FROM "PayrollPaymentBasis" WHERE "documentId"=doc_id AND revision=source_revision;
 SELECT count(*) INTO expected_count FROM jsonb_array_elements(source_data) e WHERE round(coalesce(e->>'netSalary',e->>'grossSalary',e->>'totalSalary',e->>'totalEarnings',e->>'productionEarnings',e->>'productionAllowance','0')::numeric,CASE WHEN coalesce(e->>'currencyCode','VND')='USD' THEN 2 ELSE 0 END)>0;
 IF source_data IS NULL OR active_count<>expected_count OR EXISTS(SELECT 1 FROM "PayrollPayableItem" WHERE "documentId"=doc_id AND "voidedAt" IS NULL AND "snapshotRevision"<>source_revision) THEN RAISE EXCEPTION 'PAYROLL_PAYABLE_SOURCE_CHANGED'; END IF;RETURN NEW;
END $$;
