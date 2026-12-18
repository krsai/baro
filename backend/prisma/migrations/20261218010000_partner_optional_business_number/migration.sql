-- Preserve identities and corporate code guards; tax numbers are optional.
ALTER TABLE "Organization" DROP CONSTRAINT IF EXISTS "Organization_corporate_profile_check";
ALTER TABLE "Organization" DROP CONSTRAINT IF EXISTS "Organization_optional_business_number_check";
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_optional_business_number_check"
 CHECK ("businessNumber" IS NULL OR length("businessNumber") <= 100) NOT VALID;
