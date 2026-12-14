import {assertJobPurchasePartner} from './jobStagePartners';
import {createHttpError} from '../utils/http';
import {retryEditTransaction} from '../utils/editRevision';
import {shippingChargeSource} from './shippingChargeDocuments';
import {generalInvoiceSource} from './generalInvoice';
import {saveInvoiceDraft} from './invoiceDraftStore';
import {invoiceApprovalTransaction} from './invoiceApproval';
import {registerExpenseRequest} from './expenseRequest';
import {requiredCashScheduleDate} from './cashSchedule';
import {calculateRequestAmounts} from './transactionRequest';
import {financialCurrencySupported} from './financialCurrency';

// A transport entry is the document's draft. Finalization creates its native
// financial identity once; callers never re-enter the charge lines.
export async function submitShippingFinancialDocument(db:any,orgId:number,actorId:number,chargeId:string,direction:string,input:any){
 if(!input||!Number.isSafeInteger(input.version)||input.version<1||Object.keys(input).some(key=>!['version','scheduledDate','approvalSelection'].includes(key)))throw createHttpError(400,'SHIPPING_INVALID');
 return retryEditTransaction(db,async(tx:any)=>{
  await tx.$queryRawUnsafe('SELECT j.id FROM "FreightJob" j JOIN "ShippingChargeDraft" c ON c."jobId"=j.id AND c."orgId"=j."orgId" WHERE c.id=$1 AND c."orgId"=$2 FOR UPDATE OF j',chargeId,orgId);
  await tx.$queryRawUnsafe('SELECT id FROM "ShippingChargeDraft" WHERE id=$1 AND "orgId"=$2 FOR UPDATE',chargeId,orgId);
  const source=await shippingChargeSource(tx,orgId,actorId,chargeId);
  if(source.direction!==direction)throw createHttpError(409,'SHIPPING_CHARGE_DOCUMENT_SCOPE');
  if(source.version!==input.version)throw createHttpError(409,'SHIPPING_CHANGED');
  if(source.invoiceId)return {kind:'INVOICE',id:source.invoiceId,issued:true};
  if(source.invoiceDraftId){const draft=await tx.invoiceDraft.findFirst({where:{id:source.invoiceDraftId,sellerOrgId:orgId}});if(!draft)throw createHttpError(409,'SHIPPING_CHANGED');return {kind:'INVOICE',id:draft.id,revision:draft.revision,issued:false};}
  if(source.expenseRequestId)return {kind:'EXPENSE',id:source.expenseRequestId};
  const scheduledDate=requiredCashScheduleDate(input.scheduledDate);
  const [issued]=await tx.$queryRawUnsafe('SELECT snapshot FROM "ShippingSettlementIssue" WHERE "chargeId"=$1 AND "orgId"=$2',chargeId,orgId);
  const original=issued?.snapshot;
  if(direction==='PURCHASE'&&!original)await assertJobPurchasePartner(tx,orgId,source.jobId,source.partyId);
  const items=original?.items||source.items;
  if(!financialCurrencySupported(source.currencyCode)||items.some((row:any)=>!financialCurrencySupported(row.currencyCode||source.currencyCode)))throw createHttpError(400,'FINANCIAL_CURRENCY_UNSUPPORTED');
  if(!source.partyId||!items.length||items.some((row:any)=>!row.transactionCodeId))throw createHttpError(400,'LEDGER_ACCOUNTING_CODE_INVALID');
  const reference={shippingChargeId:source.id,shippingChargeVersion:source.version};
  const clientKey='shipping-'+source.id;
  if(direction==='SALES'){
   const parties=await generalInvoiceSource(tx,orgId,source.partyId);
   const draft=await saveInvoiceDraft(invoiceApprovalTransaction(tx),orgId,String(actorId),{...reference,clientKey,documentKind:'GENERAL',buyerOrgId:source.partyId,orders:[],basis:null,currency:source.currencyCode,
    fields:{number:'',date:original?.chargeDate||source.chargeDate,seller:original?.company||parties.seller,buyer:original?.party||parties.buyer,expectedCollectionDate:scheduledDate,notes:original?original.remark||'':source.remark,bankAccountId:null},percentages:{},settlements:{},
    lines:items.map((row:any)=>({key:row.id,transactionCodeId:row.transactionCodeId,description:row.description,unit:row.quantityUnit||'',quantity:row.quantity,unitPrice:row.unitPrice,vatRate:row.vatRate??'0',currencyCode:row.currencyCode||source.currencyCode,remark:''}))});
   return {kind:'INVOICE',id:draft.id,revision:draft.revision,issued:false};
  }
  const units=await tx.expenseUnit.findMany({where:{isActive:true}});
  const expense=await registerExpenseRequest(tx,orgId,actorId,{...reference,clientKey,requestDate:original?.chargeDate||source.chargeDate,partnerOrgId:source.partyId,scheduledPaymentDate:scheduledDate,remark:(original?original.remark||'':source.remark)||source.description,evidenceFiles:source.evidenceFiles,approvalSelection:input.approvalSelection,
   items:items.map((row:any)=>({transactionCodeId:row.transactionCodeId,currency:row.currencyCode||source.currencyCode,quantity:row.quantity,unitPrice:row.unitPrice,vatRate:row.vatRate??'0',unitId:units.find((unit:any)=>unit.code===row.quantityUnit)?.id,details:{reference:row.description,...(row.quantityUnit?{quantityUnit:row.quantityUnit}:{})}}))});
  return {kind:'EXPENSE',id:expense.id};
 });
}

export async function shippingFinancialDrafts(db:any,orgId:number,direction:string){
 const org=await db.organization.findUnique({where:{id:orgId},select:{type:true}});
 if(org?.type!=='SERVICE')return [];
 const rows=await db.$queryRawUnsafe(`SELECT c.id,c.version,c."jobId",j.number AS "jobNumber",b.number AS "billNumber",c.description,c."partyId",c."chargeDate",c."currencyCode",c.amount::text,c."entryLines",c.remark,p.name AS "partyName",p.code AS "partyCode",l."invoiceDraftId",d.content AS "nativeDraftContent",s.number::text AS "settlementNumber"
 FROM "ShippingChargeDraft" c JOIN "FreightJob" j ON baro_shipping_active(j.id) AND j.id=c."jobId" AND j."orgId"=c."orgId"
 LEFT JOIN "Organization" p ON p.id=c."partyId" LEFT JOIN "ShippingChargeFinancialLink" l ON l."chargeId"=c.id AND l."orgId"=c."orgId"
 LEFT JOIN "ShippingChargeSettlement" s ON s."chargeId"=c.id AND s."orgId"=c."orgId"
 LEFT JOIN "FreightBill" b ON b.id=s."targetBillId" AND b."orgId"=c."orgId"
 LEFT JOIN "InvoiceDraft" d ON d.id=l."invoiceDraftId" AND d."sellerOrgId"=c."orgId"
 WHERE c."orgId"=$1 AND c.direction=$2 AND c."billId" IS NULL AND j."receiptStatus"='ACCEPTED' AND j.status<>'CANCELLED'
 AND l."invoiceId" IS NULL AND l."expenseRequestId" IS NULL ORDER BY c."createdAt" DESC,c.id`,orgId,direction);
 return presentShippingFinancialDrafts(db,orgId,rows);
}

// Read the current native draft once linked, while leaving its source untouched.
export async function presentShippingFinancialDrafts(db:any,orgId:number,rows:any[]){
 const ids=[...new Set<number>(rows.flatMap((row:any)=>(row.nativeDraftContent?.lines||[]).map((line:any)=>line.transactionCodeId)))];
 const codes=ids.length?await db.transactionCode.findMany({where:{ownerOrgId:orgId,id:{in:ids}},select:{id:true,code:true}}):[];
 return rows.map(({nativeDraftContent:native,...row}:any)=>!native?row:{...row,
  chargeDate:native.fields.date,partyName:native.fields.buyer.name||row.partyName,remark:native.fields.notes,currencyCode:native.currency,
  description:native.lines.map((line:any)=>line.description).join(', '),
  entryLines:native.lines.map((line:any)=>{const currencyCode=line.currencyCode||native.currency;let amount=null;try{amount=calculateRequestAmounts(line.unitPrice,line.quantity,currencyCode,line.vatRate).subtotal.toString();}catch{}return {...line,id:line.key,amount,quantityUnit:line.unit,code:codes.find((code:any)=>code.id===line.transactionCodeId)?.code||'',currencyCode};})});
}
