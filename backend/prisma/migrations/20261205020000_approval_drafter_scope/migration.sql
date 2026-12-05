-- Additive enforcement only. Existing settings, waiting requests, decisions,
-- employee assignments and approval snapshots are not rewritten.
CREATE OR REPLACE FUNCTION baro_policy_drafter_matches(company integer,person integer,policy jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE AS $$
DECLARE scope jsonb := policy->'drafterScope'; employee_row record; required_grade record; own_grade record; grade_id integer;
BEGIN
 IF scope IS NULL THEN RETURN true; END IF;
 IF jsonb_typeof(scope)<>'object' OR coalesce(scope->>'role','') NOT IN('ALL','ADMIN','OPERATOR','ACCOUNTANT','WORKER') THEN RETURN false; END IF;
 SELECT * INTO employee_row FROM "Employee" WHERE id=person AND "orgId"=company AND status='ACTIVE';
 IF NOT FOUND OR employee_row."orgRole"::text NOT IN('ADMIN','OPERATOR','ACCOUNTANT','WORKER') THEN RETURN false; END IF;
 IF employee_row."orgRole"::text<>'ADMIN' AND NOT coalesce(policy->'drafterRoles' ? employee_row."orgRole"::text,false) THEN RETURN false; END IF;
 IF scope->>'role'<>'ALL' AND NOT baro_company_role_matches(employee_row."orgRole"::text,scope->>'role') THEN RETURN false; END IF;
 IF scope->'gradeId' IS NULL OR scope->'gradeId'='null'::jsonb THEN RETURN NOT(scope ? 'gradeMatch'); END IF;
 IF jsonb_typeof(scope->'gradeId')<>'number' OR scope->>'gradeId' !~ '^[1-9][0-9]{0,9}$' OR coalesce(scope->>'gradeMatch','EXACT') NOT IN('EXACT','MINIMUM') THEN RETURN false; END IF;
 IF (scope->>'gradeId')::numeric>2147483647 THEN RETURN false; END IF;
 grade_id=(scope->>'gradeId')::integer;
 SELECT g.* INTO required_grade FROM "EmployeeGrade" g JOIN "EmployeeGradeSet" s ON s.id=g."setId" AND s."orgId"=g."orgId" WHERE g.id=grade_id AND g."orgId"=company AND g."isActive" AND s."isActive";
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT g.* INTO own_grade FROM "EmployeeGrade" g JOIN "EmployeeGradeSet" s ON s.id=g."setId" AND s."orgId"=g."orgId" WHERE g.id=employee_row."gradeId" AND g."orgId"=company AND g."isActive" AND s."isActive";
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN CASE WHEN scope->>'gradeMatch'='MINIMUM' THEN own_grade."setId"=required_grade."setId" AND own_grade."sortOrder">=required_grade."sortOrder" ELSE own_grade.id=required_grade.id END;
END $$;
CREATE OR REPLACE FUNCTION baro_request_drafter_scope_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE menu text; action text; config jsonb;
BEGIN
 menu=CASE TG_TABLE_NAME WHEN 'InventoryApprovalRequest' THEN 'INVENTORY' WHEN 'MaterialRegistrationRequest' THEN 'MATERIAL' ELSE 'WORK_TIME' END;
 action=CASE WHEN TG_TABLE_NAME='InventoryApprovalRequest' THEN to_jsonb(NEW)->>'operation' ELSE 'CREATE' END;
 config=baro_approval_effective(NEW."orgId",menu,action);
 IF NOT baro_policy_drafter_matches(NEW."orgId",NEW."drafterId",config) THEN
  IF menu='WORK_TIME' THEN RAISE EXCEPTION 'WORK_TIME_ACCESS_DENIED'; ELSE RAISE EXCEPTION 'INVENTORY_DRAFTER_NOT_ALLOWED'; END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "InventoryApprovalRequest_drafter_scope_guard" ON "InventoryApprovalRequest";
CREATE TRIGGER "InventoryApprovalRequest_drafter_scope_guard" BEFORE INSERT ON "InventoryApprovalRequest" FOR EACH ROW EXECUTE FUNCTION baro_request_drafter_scope_guard();
DROP TRIGGER IF EXISTS "MaterialRegistrationRequest_drafter_scope_guard" ON "MaterialRegistrationRequest";
CREATE TRIGGER "MaterialRegistrationRequest_drafter_scope_guard" BEFORE INSERT ON "MaterialRegistrationRequest" FOR EACH ROW EXECUTE FUNCTION baro_request_drafter_scope_guard();
DROP TRIGGER IF EXISTS "WorkTimeRequest_drafter_scope_guard" ON "WorkTimeRequest";
CREATE TRIGGER "WorkTimeRequest_drafter_scope_guard" BEFORE INSERT ON "WorkTimeRequest" FOR EACH ROW EXECUTE FUNCTION baro_request_drafter_scope_guard();
-- Rollback requires a compatible role/grade-aware app. Keep this guard and all
-- stored scopes; dropping grade enforcement would widen drafting permissions.
