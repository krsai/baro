import {createHash} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {issueInvoiceDraft} from './invoiceIssueStore';
import {updateIssuedInvoice} from './invoiceEdit';
import {invoiceCurrencyTotals} from './invoiceCurrencies';

// Run the existing calculators on the caller's transaction. Prepare-only modes
// validate every source/FK but never allocate a number or write a snapshot.
export const invoiceApprovalTransaction=(tx:any)=>new Proxy(tx,{get(target,key){return key==='$transaction'?async(run:any)=>run(tx):target[key];}});
export async function invoiceApprovalSource(db:any,orgId:number,actorId:number,input:any,lock:boolean){
 const id=String(input.sourceId),create=input.operation==='CREATE',tx=invoiceApprovalTransaction(db);
 if(lock){await db.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR UPDATE',orgId);await db.$queryRawUnsafe(create?'SELECT id FROM "InvoiceDraft" WHERE id=$1 AND "sellerOrgId"=$2 FOR UPDATE':'SELECT id FROM "Invoice" WHERE id=$1 AND "sellerOrgId"=$2 FOR UPDATE',id,orgId);}
 const original=create?await db.invoiceDraft.findFirst({where:{id,sellerOrgId:orgId}}):await db.invoice.findFirst({where:{id,sellerOrgId:orgId},include:{cashScheduleEvents:{orderBy:{revision:'desc'},take:1}}});
 if(!original)throw createHttpError(404,create?'INVOICE_DRAFT_NOT_FOUND':'INVOICE_NOT_FOUND');
 if(create&&await db.invoice.findFirst({where:{sellerOrgId:orgId,clientKey:`${id}:${original.revision}`}}))throw createHttpError(409,'CHANGE_SOURCE_CHANGED');
 const proposed=create?await issueInvoiceDraft(tx,orgId,String(actorId),id,input.payload?.draftRevision,true):await updateIssuedInvoice(tx,orgId,actorId,String(actorId),id,input.payload,{preview:true,approvalId:input.id});
 const invoice={...proposed,snapshot:proposed.snapshot};
 const items=(row:any)=>invoiceCurrencyTotals(row).map((total:any)=>({currency:total.currencyCode,unitPrice:String(Number(total.total)===0&&row.snapshot?.fields?.billingMode==='FINAL_SHIPMENT'?row.snapshot.orders[0].billedAmount:total.total).replace(/^-/,''),quantity:'1',vatRate:'0'}));
 return {menu:'INVOICE',operation:input.operation,kind:create?'invoiceDraft':'invoice',id,revision:create?createHash('sha256').update(JSON.stringify([id,original.revision,original.content])).digest('hex'):createHash('sha256').update(JSON.stringify([original.id,original.snapshot,original.status,original.cashScheduleEvents])).digest('hex'),version:null,snapshot:{...(create?{}:{invoice:original}),proposedInvoice:invoice},items:create?items(invoice):items(original),proposedItems:items(invoice)};
}
