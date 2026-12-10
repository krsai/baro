-- Additive repair for installations where payroll payment lock already ran.
-- Keep the common deletion readiness check and immutable receipts intact.
DO $$ DECLARE source text; fk record; BEGIN
 FOREACH source IN ARRAY ARRAY['PayrollPaymentBasis','PayrollLockEvent'] LOOP
  EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I',source||'_record_usage_track',source);
  EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION baro_record_usage_track()',source||'_record_usage_track',source);
 END LOOP;
 FOR fk IN
  SELECT f.conrelid,f.confrelid,p.relname AS parent_name,c.relname AS child_name,
   string_agg(format('c.%I=p.%I',a.attname,b.attname),' AND ' ORDER BY k.ordinality) AS predicate
  FROM pg_constraint f JOIN pg_class p ON p.oid=f.confrelid JOIN pg_class c ON c.oid=f.conrelid
  CROSS JOIN LATERAL unnest(f.conkey,f.confkey) WITH ORDINALITY k(src,dst,ordinality)
  JOIN pg_attribute a ON a.attrelid=f.conrelid AND a.attnum=k.src
  JOIN pg_attribute b ON b.attrelid=f.confrelid AND b.attnum=k.dst
  WHERE f.contype='f' AND c.relname IN ('PayrollPaymentBasis','PayrollLockEvent') AND p.relname=ANY(baro_delete_tables()) GROUP BY f.oid,f.conrelid,f.confrelid,p.relname,c.relname
 LOOP
  IF baro_delete_owned(fk.parent_name,fk.child_name) THEN CONTINUE;END IF;
  EXECUTE format('INSERT INTO "RecordUsage"("tableName","recordKey","sourceTable") SELECT DISTINCT $1,baro_delete_key($2,to_jsonb(p)),$3 FROM %s p JOIN %s c ON %s ON CONFLICT DO NOTHING',fk.confrelid::regclass,fk.conrelid::regclass,fk.predicate) USING fk.parent_name,fk.confrelid,fk.child_name;
 END LOOP;
END $$;
