export const financialRemarkFixture=`
CREATE TABLE "InvoiceDraft"(id text PRIMARY KEY,"sellerOrgId" integer,content jsonb);
CREATE TABLE "ShippingChargeDraft"(id text PRIMARY KEY,"orgId" integer,remark text);
CREATE TABLE "BankLedgerEntry"(id text PRIMARY KEY,"orgId" integer,purpose text,"documentId" text,UNIQUE(id,"orgId"));
CREATE TABLE "ShippingSettlementIssue"("chargeId" text PRIMARY KEY,"orgId" integer,snapshot jsonb);
CREATE FUNCTION baro_delete_owned(parent text,child text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT parent='InvoiceDraft' AND child='InvoiceDraftOrder';
$$;
`;
