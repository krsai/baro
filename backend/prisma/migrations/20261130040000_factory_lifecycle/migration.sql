ALTER TABLE "Factory" ADD COLUMN IF NOT EXISTS "isActive" boolean NOT NULL DEFAULT true;
ALTER TABLE "Factory" ADD COLUMN IF NOT EXISTS "hasBeenUsed" boolean NOT NULL DEFAULT false;

-- Audit keeps source identity after an unused factory is removed; never cascades.
CREATE TABLE IF NOT EXISTS "FactoryLifecycleEvent" (
 id bigserial PRIMARY KEY, "orgId" integer NOT NULL REFERENCES "Organization"(id) ON DELETE RESTRICT,
 "factoryId" integer NOT NULL, "actorId" integer NOT NULL,
 action text NOT NULL CHECK(action IN ('DELETE','DEACTIVATE','ACTIVATE')),
 "before" jsonb NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY("actorId","orgId") REFERENCES "Employee"(id,"orgId") ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS "FactoryLifecycleEvent_source_idx" ON "FactoryLifecycleEvent"("orgId","factoryId");

-- Check actual FK sources, including Cascade and SetNull, before removing anything.
-- Empty warehouses and allowance configuration belong to the factory itself.
CREATE OR REPLACE FUNCTION baro_factory_usage(target integer, company integer) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE fk record; found_count bigint; result jsonb := '{}'::jsonb;
BEGIN
 FOR fk IN
  SELECT n.nspname AS schema_name,c.relname AS table_name,
   string_agg(format('linked.%I = parent.%I',s.attname,d.attname),' AND ' ORDER BY k.ordinality) AS predicate
  FROM pg_constraint f JOIN pg_class c ON c.oid=f.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  CROSS JOIN LATERAL unnest(f.conkey,f.confkey) WITH ORDINALITY k(src,dst,ordinality)
  JOIN pg_attribute s ON s.attrelid=f.conrelid AND s.attnum=k.src
  JOIN pg_attribute d ON d.attrelid=f.confrelid AND d.attnum=k.dst
  WHERE f.contype='f' AND f.confrelid='"Factory"'::regclass AND c.relname NOT IN ('Warehouse','FactoryProductionAllowanceRate')
  GROUP BY f.oid,n.nspname,c.relname
 LOOP
  EXECUTE format('SELECT count(*) FROM %I.%I linked JOIN "Factory" parent ON %s WHERE parent.id=$1 AND parent."orgId"=$2',fk.schema_name,fk.table_name,fk.predicate) INTO found_count USING target,company;
  IF found_count>0 THEN result:=result||jsonb_build_object(fk.table_name,found_count); END IF;
 END LOOP;
 FOR fk IN
  SELECT n.nspname AS schema_name,c.relname AS table_name,
   string_agg(format('linked.%I = parent.%I',s.attname,d.attname),' AND ' ORDER BY k.ordinality) AS predicate
  FROM pg_constraint f JOIN pg_class c ON c.oid=f.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  CROSS JOIN LATERAL unnest(f.conkey,f.confkey) WITH ORDINALITY k(src,dst,ordinality)
  JOIN pg_attribute s ON s.attrelid=f.conrelid AND s.attnum=k.src
  JOIN pg_attribute d ON d.attrelid=f.confrelid AND d.attnum=k.dst
  WHERE f.contype='f' AND f.confrelid='"Warehouse"'::regclass
  GROUP BY f.oid,n.nspname,c.relname
 LOOP
  EXECUTE format('SELECT count(*) FROM %I.%I linked JOIN "Warehouse" parent ON %s WHERE parent."factoryId"=$1 AND parent."orgId"=$2',fk.schema_name,fk.table_name,fk.predicate) INTO found_count USING target,company;
  IF found_count>0 THEN result:=result||jsonb_build_object(fk.table_name,found_count); END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM "FactoryLifecycleEvent" WHERE "factoryId"=target AND "orgId"=company) THEN result:=result||jsonb_build_object('FactoryLifecycleEvent',1); END IF;
 IF EXISTS(SELECT 1 FROM "Factory" WHERE id=target AND "orgId"=company AND "hasBeenUsed") THEN result:=result||jsonb_build_object('FactoryUsageHistory',1); END IF;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION baro_factory_lifecycle_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor integer; usage jsonb;
BEGIN
 IF TG_OP='UPDATE' AND OLD."hasBeenUsed" AND NOT NEW."hasBeenUsed" THEN RAISE EXCEPTION 'FACTORY_USAGE_IMMUTABLE'; END IF;
 IF TG_OP='UPDATE' AND NEW."isActive"=OLD."isActive" THEN RETURN NEW; END IF;
 actor:=nullif(current_setting('baro.factory_actor',true),'')::integer;
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM "Employee" WHERE id=actor AND "orgId"=OLD."orgId" AND status='ACTIVE' AND "orgRole" IN ('ADMIN','OPERATOR','ACCOUNTANT')) THEN RAISE EXCEPTION 'FACTORY_ACTOR_REQUIRED'; END IF;
 IF TG_OP='DELETE' THEN
  PERFORM id FROM "Warehouse" WHERE "factoryId"=OLD.id AND "orgId"=OLD."orgId" ORDER BY id FOR UPDATE;
  usage:=baro_factory_usage(OLD.id,OLD."orgId");
  IF usage<>'{}'::jsonb THEN RAISE EXCEPTION 'FACTORY_IN_USE'; END IF;
 END IF;
 INSERT INTO "FactoryLifecycleEvent"("orgId","factoryId","actorId",action,"before") VALUES(OLD."orgId",OLD.id,actor,CASE WHEN TG_OP='DELETE' THEN 'DELETE' WHEN NEW."isActive" THEN 'ACTIVATE' ELSE 'DEACTIVATE' END,to_jsonb(OLD));
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "Factory_lifecycle_guard" ON "Factory";
CREATE TRIGGER "Factory_lifecycle_guard" BEFORE UPDATE OR DELETE ON "Factory" FOR EACH ROW EXECUTE FUNCTION baro_factory_lifecycle_guard();

-- Preserve existing links and historical edits; reject newly assigned inactive factories.
CREATE OR REPLACE FUNCTION baro_active_factory_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE active boolean;
BEGIN
 IF NEW."factoryId" IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND NEW."factoryId" IS NOT DISTINCT FROM OLD."factoryId" AND NEW."orgId" IS NOT DISTINCT FROM OLD."orgId" THEN RETURN NEW; END IF;
 SELECT "isActive" INTO active FROM "Factory" WHERE id=NEW."factoryId" AND "orgId"=NEW."orgId" FOR SHARE;
 IF active IS DISTINCT FROM true THEN RAISE EXCEPTION 'FACTORY_INACTIVE'; END IF;
 IF TG_TABLE_NAME IN ('Employee','AssignmentPlan') THEN
  UPDATE "Factory" SET "hasBeenUsed"=true WHERE id=NEW."factoryId" AND "orgId"=NEW."orgId" AND NOT "hasBeenUsed";
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "Employee_active_factory_guard" ON "Employee";
CREATE TRIGGER "Employee_active_factory_guard" BEFORE INSERT OR UPDATE ON "Employee" FOR EACH ROW EXECUTE FUNCTION baro_active_factory_guard();
DROP TRIGGER IF EXISTS "AssignmentPlan_active_factory_guard" ON "AssignmentPlan";
CREATE TRIGGER "AssignmentPlan_active_factory_guard" BEFORE INSERT OR UPDATE ON "AssignmentPlan" FOR EACH ROW EXECUTE FUNCTION baro_active_factory_guard();
DROP TRIGGER IF EXISTS "Warehouse_active_factory_guard" ON "Warehouse";
CREATE TRIGGER "Warehouse_active_factory_guard" BEFORE INSERT OR UPDATE ON "Warehouse" FOR EACH ROW EXECUTE FUNCTION baro_active_factory_guard();

CREATE OR REPLACE FUNCTION baro_factory_event_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'FACTORY_EVENT_IMMUTABLE'; END $$;
DROP TRIGGER IF EXISTS "FactoryLifecycleEvent_immutable" ON "FactoryLifecycleEvent";
CREATE TRIGGER "FactoryLifecycleEvent_immutable" BEFORE UPDATE OR DELETE ON "FactoryLifecycleEvent" FOR EACH ROW EXECUTE FUNCTION baro_factory_event_immutable();

-- Initialize only the new preservation flag from actual surviving FK references.
-- Historical rows, timestamps, snapshots and amounts are unchanged.
UPDATE "Factory" SET "hasBeenUsed"=true WHERE NOT "hasBeenUsed" AND baro_factory_usage(id,"orgId")<>'{}'::jsonb;
