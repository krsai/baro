export const approvalTranslationFixture=`
ALTER TABLE "ExpenseRequest" ADD COLUMN version integer NOT NULL DEFAULT 1;
CREATE TABLE "ExpenseApprovalDecision"(id text PRIMARY KEY,"orgId" integer,"requestId" integer,version integer DEFAULT 1,reason text);
CREATE TABLE "ChangeApprovalDecision"(id text PRIMARY KEY,"orgId" integer,"requestId" text,reason text);
CREATE TABLE "ExpenseDeletionRequest"(id text PRIMARY KEY,"orgId" integer,reason text,"decisionReason" text,"documentSnapshot" jsonb);
CREATE TABLE "WorkTimeRequest"(id text PRIMARY KEY,"orgId" integer,reason text,UNIQUE(id,"orgId"));
CREATE TABLE "WorkTimeDecision"(id text PRIMARY KEY,"orgId" integer,"requestId" text,reason text);
CREATE TABLE "InventoryMovement"(id text PRIMARY KEY,"orgId" integer,remark text);
CREATE TABLE "InventoryApprovalRequest"(id text PRIMARY KEY,"orgId" integer,"movementId" text,UNIQUE(id,"orgId"));
CREATE TABLE "MaterialRegistrationRequest"(id text PRIMARY KEY,"orgId" integer,payload jsonb,UNIQUE(id,"orgId"));
CREATE TABLE "MaterialRegistrationStep"("requestId" text,"orgId" integer,position integer,decision jsonb,PRIMARY KEY("requestId",position));
`;
