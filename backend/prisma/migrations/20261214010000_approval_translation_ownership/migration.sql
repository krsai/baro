-- Approval translations belong to their original document. They are retained
-- history, not an independent business use of the document. Existing usage
-- receipts remain untouched: this correction only prevents new false receipts.
DO $$ BEGIN
 IF to_regprocedure('baro_delete_owned_before_approval_translation(text,text)') IS NULL THEN
  ALTER FUNCTION baro_delete_owned(text,text) RENAME TO baro_delete_owned_before_approval_translation;
 END IF;
END $$;
CREATE OR REPLACE FUNCTION baro_delete_owned(parent text,child text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT baro_delete_owned_before_approval_translation(parent,child) OR
 (child='LocalAiRemark' AND parent IN ('ExpenseRequest','Invoice','BankLedgerDocument','ChangeApprovalRequest',
  'WorkTimeRequest','ExpenseDeletionRequest','InventoryApprovalRequest','MaterialRegistrationRequest'));
$$;
