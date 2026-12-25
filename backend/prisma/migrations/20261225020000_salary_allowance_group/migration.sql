ALTER TABLE "SalaryItem" ADD COLUMN IF NOT EXISTS "allowanceGroup" TEXT;
ALTER TABLE "SalaryItem" DROP CONSTRAINT IF EXISTS "SalaryItem_allowance_group_check";
ALTER TABLE "SalaryItem" ADD CONSTRAINT "SalaryItem_allowance_group_check"
  CHECK ("allowanceGroup" IS NULL OR (category = 'ALLOWANCE' AND "allowanceGroup" IN ('REGULAR','ADDITIONAL')));
