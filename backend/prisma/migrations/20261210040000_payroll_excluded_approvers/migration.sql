-- The combined attendance/payroll exclusion also excludes approval authority.
-- The version effective in the current Vietnam business month wins over baseline.
CREATE OR REPLACE FUNCTION baro_approval_payroll_excluded(company integer,employee integer) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT coalesce((SELECT coalesce((SELECT v."payrollExcluded" FROM "EmployeePayrollManagementVersion" v WHERE v."orgId"=e."orgId" AND v."employeeId"=e.id AND v."effectiveMonth"<=to_char(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM') ORDER BY v."effectiveMonth" DESC,v.id DESC LIMIT 1),e."payrollExcluded") FROM "Employee" e WHERE e.id=employee AND e."orgId"=company),false)
$$;
DO $guards$ DECLARE item record; definition text; BEGIN
 FOR item IN SELECT oid FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('baro_approval_resolve','baro_inventory_stage_eligible','baro_final_drafter_allowed','baro_admin_drafter_exempt','baro_highest_company_approver','baro_approval_delegate_allowed','baro_approval_participation_guard') LOOP
  definition:=pg_get_functiondef(item.oid);
  IF position('baro_approval_payroll_excluded' in definition)>0 THEN CONTINUE; END IF;
  definition:=regexp_replace(definition,'([a-z_][a-z0-9_]*[.])?"approvalExcluded"','(\1"approvalExcluded" OR baro_approval_payroll_excluded(\1"orgId",\1id))','g');
  EXECUTE definition;
 END LOOP;
END $guards$;

-- ADMIN already inherits company roles in ordinary approver selection. Permit an
-- eligible administrator to cover an excluded support employee's saved slot,
-- keeping the original slot and recording the actual signer via delegation.
DO $delegate$ DECLARE definition text; BEGIN
 definition:=pg_get_functiondef('baro_approval_delegate_allowed(integer,integer,integer,integer)'::regprocedure);
 IF position('PAYROLL_SUPPORT_ADMIN_DELEGATE' in definition)=0 THEN
  definition:=replace(definition,'candidate."orgRole"=old."orgRole"','(candidate."orgRole"=old."orgRole" OR candidate."orgRole"=''ADMIN'' AND baro_approval_payroll_excluded(company,original)) /* PAYROLL_SUPPORT_ADMIN_DELEGATE */');
  EXECUTE definition;
 END IF;
END $delegate$;
