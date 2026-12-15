import {createHttpError} from '../utils/http';
// Call after resolving the invoice under the active company. Voided history also locks the document.
export async function assertInvoicePaymentUnlinked(db:any,id:string){
 if(await db.invoicePayment.findFirst({where:{invoiceId:id},select:{id:true}})||await db.bankLedgerEvidenceAllocation.findFirst({where:{invoiceId:id},select:{id:true}}))throw createHttpError(409,'INVOICE_DELETE_PAYMENT_LINKED');
}
// Only reversed, unallocated AR document-balancing rows may be purged with an approved invoice deletion.
// Retained translation history prevents physical deletion, but does not lock ordinary edits.
export async function assertInvoiceDeletable(db:any,orgId:number,id:string,{forEdit=false}:{forEdit?:boolean}={}){
 const rows=await db.$queryRawUnsafe(`SELECT
  (EXISTS(SELECT 1 FROM "InvoicePayment" WHERE "invoiceId"=$1) OR
   EXISTS(SELECT 1 FROM "BankLedgerEvidenceAllocation" WHERE "invoiceId"=$1)) AS "paymentLinked",
  EXISTS(SELECT 1 FROM "InvoicePayment" WHERE "invoiceId"=$1) OR
  EXISTS(SELECT 1 FROM "BankLedgerEvidenceAllocation" WHERE "invoiceId"=$1) OR
  EXISTS(SELECT 1 FROM "InvoiceCredit" WHERE "invoiceId"=$1) OR
  EXISTS(SELECT 1 FROM "InvoiceSettlementCredit" WHERE "invoiceId"=$1 AND "orgId"=$2) OR
  EXISTS(SELECT 1 FROM "Invoice" WHERE id=$1 AND "sellerOrgId"=$2 AND snapshot->'fields'->>'billingMode'='FINAL_SHIPMENT') OR
  EXISTS(SELECT 1 FROM "LocalAiRemark" WHERE "invoiceId"=$1 AND "orgId"=$2 AND NOT $3::boolean) OR
  NOT baro_invoice_opening_purgeable($1::text,$2::integer) OR
  EXISTS(SELECT 1 FROM "InvoiceFinalLockEvent" WHERE "invoiceId"=$1) OR
  EXISTS(SELECT 1 FROM "WorkOrder" WHERE "invoiceFinalLockInvoiceId"=$1) OR
  EXISTS(SELECT 1 FROM "InvoiceDraft" WHERE "revisionOfInvoiceId"=$1) OR
  EXISTS(SELECT 1 FROM "Invoice" WHERE "sellerOrgId"=$2 AND ("revisionOfInvoiceId"=$1 OR "rootInvoiceId"=$1 OR id=$1 AND ("revisionOfInvoiceId" IS NOT NULL OR "rootInvoiceId" IS NOT NULL))) AS linked`,id,orgId,forEdit);
 if(rows[0]?.paymentLinked)throw createHttpError(409,'INVOICE_DELETE_PAYMENT_LINKED');
 if(rows[0]?.linked)throw createHttpError(409,'INVOICE_DELETE_LINKED_DATA');
}
