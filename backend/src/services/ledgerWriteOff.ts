import {Prisma} from '@prisma/client';
import {createHttpError} from '../utils/http';
import {invoiceFamilyBalance,attachInvoiceBankReceipts} from './invoiceSettlement';

// A zero-cash entry is permitted only with positive, explicitly reasoned loss
// lines. The normal allocation and deferred settlement checks still apply.
export function isInvoiceWriteOffOnly(row:any,rows:any[]){
 if(!/^0+(\.0+)?$/.test(String(row.amount)))return false;
 const children=rows.filter(child=>child.parentClientKey===row.clientKey);
 return row.entryKind==='BANK'&&row.direction==='IN'&&row.evidenceType==='INVOICE'
  &&!row.feeForClientKey&&!row.transferAmount&&!row.expenseItems?.length
  &&children.length>0&&children.every(child=>child.entryKind==='WRITEOFF'&&(child.accountingCodeId==null||(Number.isSafeInteger(child.accountingCodeId)&&child.accountingCodeId>0))&&/^\d+(\.\d{1,4})?$/.test(String(child.amount))&&new Prisma.Decimal(child.amount).gt(0)&&typeof child.purpose==='string'&&child.purpose.trim());
}
export function ledgerApprovalExposure(row:any,rows:any[]){
 const cash=/^\d+(\.\d{1,4})?$/.test(String(row.amount))?new Prisma.Decimal(row.amount):new Prisma.Decimal(0);
 return rows.filter(child=>child.parentClientKey===row.clientKey&&child.entryKind==='WRITEOFF').reduce((sum,child)=>{
  if(!/^\d+(\.\d{1,4})?$/.test(String(child.amount)))throw createHttpError(400,'LEDGER_INVALID_SETTLEMENT');
  return sum.add(child.amount);
 },cash).toString();
}
export async function invoiceWriteOffRemaining(db:any,orgId:number,invoice:any,currencyCode:string,excluded:string[]=[],validateSource=false){
 const root=invoice.rootInvoiceId||invoice.id;
 const family=await db.invoice.findMany({where:{sellerOrgId:orgId,OR:[{id:root},{rootInvoiceId:root}]},include:{credits:{where:{voidedAt:null}},payments:{where:{voidedAt:null}},openingAdjustments:{where:{voidedAt:null}}}});
 await attachInvoiceBankReceipts(excluded.length?{bankLedgerEvidenceAllocation:{findMany:(query:any)=>db.bankLedgerEvidenceAllocation.findMany({...query,where:{...query.where,entryId:{notIn:excluded}}})}}:db,orgId,family);
 // Separate legacy receipts can duplicate bank receipts. Reconcile before the
 // first bank-linked settlement rather than silently replacing those records.
 if(validateSource&&!family.some((row:any)=>row.bankReceipts?.some((receipt:any)=>receipt.currencyCode===currencyCode))&&family.some((row:any)=>row.payments.some((payment:any)=>payment.currencyCode===currencyCode)))throw createHttpError(409,'LEDGER_SEPARATE_RECEIPTS_REVIEW');
 const result=invoiceFamilyBalance(family,root),balance=result.currencyBalances?.find((row:any)=>row.currencyCode===currencyCode)||result;
 return balance.balanceKind==='DUE'?String(balance.balanceAmount):'0';
}
