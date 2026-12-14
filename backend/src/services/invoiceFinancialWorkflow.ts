import {companyNameCodeSearch} from './companySearch';
import {calculateRequestAmounts} from './transactionRequest';
import {invoiceListItemSummary} from './invoiceListSummary';
import {createHttpError} from '../utils/http';
import {attachLedgerActorNames} from './ledgerActors';

export const INVOICE_WORKFLOW_STATUSES=['DRAFT','PENDING','REJECTED','ISSUED','CANCELLED','SUPERSEDED'];
export const INVOICE_ORIGINS=['ORDER','GENERAL','SHIPPING_DN'];
const array=(column:string)=>`CASE WHEN jsonb_typeof(${column})='array' THEN ${column} ELSE '[]'::jsonb END`;
const lineSearch=(column:string)=>`(SELECT string_agg(concat_ws(' ',v->>'description',v->>'label',v->>'code',v->>'codeDescription',v->>'styleCode'),' ') FROM jsonb_array_elements(${array(column)}) v)`;

// This is a read projection, not a new financial register. Each source is replaced
// by its native draft, then by its issued identity before filtering and paging.
export async function invoiceWorkflowIndex(db:any,orgId:number,input:any){
 const buyerIds=input.search?(await db.organization.findMany({where:companyNameCodeSearch(orgId,input.search),select:{id:true}})).map((row:any)=>row.id):[];
 return db.$queryRawUnsafe(`WITH candidates AS (
 SELECT i.id,'ISSUED'::text AS kind,i.status::text AS status,i."issuedAt" AS "sortAt",to_char(i."issuedAt" AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD') AS "dateKey",i."buyerOrgId" AS "buyerId",
 CASE WHEN l."chargeId" IS NOT NULL THEN 'SHIPPING_DN' WHEN i."documentKind"='GENERAL' THEN 'GENERAL' ELSE 'ORDER' END AS origin,
 l."chargeId",l."jobId",j.number AS "jobNumber",b.number AS "billNumber",NULL::text AS "approvalId",
 concat_ws(' ',i."invoiceNumber",i.snapshot->'fields'->'buyer'->>'name',i.snapshot->'fields'->'buyer'->>'code',p.name,p.code,j.number,b.number,${lineSearch('i.snapshot->\'lines\'')},(SELECT string_agg(o."sourceOrderNumber",' ') FROM "InvoiceOrder" o WHERE o."invoiceId"=i.id)) AS search
 FROM "Invoice" i JOIN "Organization" p ON p.id=i."buyerOrgId"
 LEFT JOIN LATERAL (SELECT x.* FROM "ShippingChargeFinancialLink" x WHERE x."orgId"=i."sellerOrgId" AND (x."invoiceId"=i.id OR x."invoiceId"=i."rootInvoiceId") ORDER BY x."chargeId" LIMIT 1) l ON true
 LEFT JOIN "FreightJob" j ON baro_shipping_active(j.id) AND j.id=l."jobId" AND j."orgId"=i."sellerOrgId"
 LEFT JOIN "ShippingChargeSettlement" s ON s."chargeId"=l."chargeId" AND s."orgId"=i."sellerOrgId"
 LEFT JOIN "FreightBill" b ON b.id=s."targetBillId" AND b."orgId"=i."sellerOrgId"
 WHERE i."sellerOrgId"=$1 AND i.status<>'DELETED' AND ($6::integer IS NULL OR EXISTS(SELECT 1 FROM "InvoiceOrder" o WHERE o."invoiceId"=i.id AND o."workOrderId"=$6))
 UNION ALL
 SELECT d.id,'DRAFT',CASE WHEN r.status='PENDING' THEN 'PENDING' WHEN r.status='REJECTED' THEN 'REJECTED' ELSE 'DRAFT' END,d."updatedAt",coalesce(nullif(d.content->'fields'->>'date',''),to_char(d."updatedAt" AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD')),d."buyerOrgId",
 CASE WHEN l."chargeId" IS NOT NULL THEN 'SHIPPING_DN' WHEN d.content->>'documentKind'='GENERAL' THEN 'GENERAL' ELSE 'ORDER' END,l."chargeId",l."jobId",j.number,b.number,r.id,
 concat_ws(' ',d.content->'fields'->>'number',d.content->'fields'->'buyer'->>'name',d.content->'fields'->'buyer'->>'code',p.name,p.code,j.number,b.number,${lineSearch('d.content->\'lines\'')},(SELECT string_agg(w."orderNumber",' ') FROM "InvoiceDraftOrder" o JOIN "WorkOrder" w ON w.id=o."workOrderId" AND w."sellerOrgId"=d."sellerOrgId" WHERE o."draftId"=d.id))
 FROM "InvoiceDraft" d JOIN "Organization" p ON p.id=d."buyerOrgId"
 LEFT JOIN "ShippingChargeFinancialLink" l ON l."invoiceDraftId"=d.id AND l."orgId"=d."sellerOrgId"
 LEFT JOIN "FreightJob" j ON baro_shipping_active(j.id) AND j.id=l."jobId" AND j."orgId"=d."sellerOrgId"
 LEFT JOIN "ShippingChargeSettlement" s ON s."chargeId"=l."chargeId" AND s."orgId"=d."sellerOrgId"
 LEFT JOIN "FreightBill" b ON b.id=s."targetBillId" AND b."orgId"=d."sellerOrgId"
 LEFT JOIN LATERAL (SELECT a.id,a.status FROM "ChangeApprovalRequest" a WHERE a."orgId"=d."sellerOrgId" AND a.menu='INVOICE' AND a.operation='CREATE' AND a."sourceKind"='invoiceDraft' AND a."sourceId"=d.id ORDER BY a."createdAt" DESC,a.id DESC LIMIT 1) r ON true
 WHERE d."sellerOrgId"=$1 AND d."revisionOfInvoiceId" IS NULL
 AND NOT EXISTS(SELECT 1 FROM "Invoice" i WHERE i."sellerOrgId"=d."sellerOrgId" AND starts_with(i."clientKey",d.id||':'))
 AND ($6::integer IS NULL OR EXISTS(SELECT 1 FROM "InvoiceDraftOrder" o WHERE o."draftId"=d.id AND o."workOrderId"=$6))
 UNION ALL
 SELECT c.id,'CHARGE','DRAFT',c."createdAt",coalesce(c."chargeDate",to_char(c."createdAt" AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD')),coalesce(c."partyId",j."customerId"),'SHIPPING_DN',c.id,c."jobId",j.number,b.number,NULL::text,
 concat_ws(' ',c.description,c.remark,p.name,p.code,j.number,b.number,${lineSearch('c."entryLines"')})
 FROM "ShippingChargeDraft" c JOIN "FreightJob" j ON baro_shipping_active(j.id) AND j.id=c."jobId" AND j."orgId"=c."orgId"
 JOIN "Organization" owner ON owner.id=c."orgId" AND owner.type='SERVICE'
 LEFT JOIN "Organization" p ON p.id=coalesce(c."partyId",j."customerId")
 LEFT JOIN "ShippingChargeSettlement" s ON s."chargeId"=c.id AND s."orgId"=c."orgId"
 LEFT JOIN "FreightBill" b ON b.id=s."targetBillId" AND b."orgId"=c."orgId"
 WHERE c."orgId"=$1 AND c.direction='SALES' AND c."billId" IS NULL AND j."receiptStatus"='ACCEPTED' AND j.status<>'CANCELLED' AND $6::integer IS NULL
 AND NOT EXISTS(SELECT 1 FROM "ShippingChargeFinancialLink" l WHERE l."orgId"=c."orgId" AND l."chargeId"=c.id AND (l."invoiceDraftId" IS NOT NULL OR l."invoiceId" IS NOT NULL OR l."expenseRequestId" IS NOT NULL))
 ) SELECT id,kind,status,"sortAt","dateKey",origin,"chargeId","jobId","jobNumber","billNumber","approvalId" FROM candidates
 WHERE ($2='' OR status=$2) AND ($3='' OR strpos(lower(search),lower($3))>0 OR "buyerId"=ANY($7::integer[])) AND ($4='' OR "dateKey">=$4) AND ($5='' OR "dateKey"<=$5) AND ($8='' OR origin=$8)
 ORDER BY "sortAt" DESC,kind,id DESC LIMIT 31 OFFSET $9`,orgId,input.status||'',input.search||'',input.start||'',input.end||'',input.orderScope?.id??null,buyerIds,input.origin||'',input.page*30);
}

export const workflowOrigin=(entry:any)=>({type:entry.origin,chargeId:entry.chargeId||null,jobId:entry.jobId||null,jobNumber:entry.jobNumber||null,billNumber:entry.billNumber||null});
function draftTotals(lines:any[],fallback:string){
 const totals=new Map<string,string|null>();
 for(const line of lines){const code=line.currencyCode||fallback;try{const n=calculateRequestAmounts(line.unitPrice,line.quantity,code,line.vatRate||'0').amount;const old=totals.get(code);totals.set(code,old===null?null:n.add(old||0).toString());}catch{totals.set(code,null);}}
 return [...totals].map(([currencyCode,total])=>({currencyCode,total}));
}
export async function invoiceWorkflowPendingRows(db:any,orgId:number,entries:any[]){
 const drafts=entries.filter(row=>row.kind==='DRAFT'),charges=entries.filter(row=>row.kind==='CHARGE');
 const stored=drafts.length?await db.invoiceDraft.findMany({where:{sellerOrgId:orgId,id:{in:drafts.map(row=>row.id)}},include:{buyer:{select:{name:true}},orders:{include:{workOrder:{select:{orderNumber:true}}}}}}):[];
 const authors=await attachLedgerActorNames(db,orgId,stored);
 const employeeIds=stored.map((row:any)=>String(row.createdBy||'')).filter((value:string)=>/^[1-9]\d{0,8}$/.test(value)).map(Number);
 const employeeAuthors=employeeIds.length?await db.employee.findMany({where:{orgId,id:{in:employeeIds}},select:{id:true,name:true}}):[];
 const approvals=drafts.some(row=>row.approvalId)?await db.$queryRawUnsafe(`SELECT id,"beforeSnapshot"->'proposedInvoice'->'snapshot'->'currencyTotals' AS totals,"beforeSnapshot"->'proposedInvoice'->>'total' AS total,"beforeSnapshot"->'proposedInvoice'->>'currencyCode' AS currency FROM "ChangeApprovalRequest" WHERE "orgId"=$1 AND id=ANY($2::text[])`,orgId,drafts.map(row=>row.approvalId).filter(Boolean)):[];
 const source=charges.length?await db.$queryRawUnsafe(`SELECT c.*,c.amount::text,p.name AS "partyName",e.name AS author FROM "ShippingChargeDraft" c JOIN "FreightJob" j ON baro_shipping_active(j.id) AND j.id=c."jobId" AND j."orgId"=c."orgId" LEFT JOIN "Organization" p ON p.id=coalesce(c."partyId",j."customerId") LEFT JOIN "Employee" e ON e.id=c."createdByEmployeeId" AND e."orgId"=c."orgId" WHERE c."orgId"=$1 AND c.id=ANY($2::text[])`,orgId,charges.map(row=>row.id)):[];
 return entries.filter(entry=>entry.kind!=='ISSUED').map(entry=>{
  const draft=stored.find((row:any)=>row.id===entry.id),charge=source.find((row:any)=>row.id===entry.id);
  if(!draft&&!charge)return null;
  const content=draft?.content,lines=content?.lines||charge?.entryLines||[],currency=content?.currency||charge?.currencyCode||'',approval=approvals.find((row:any)=>row.id===entry.approvalId);
  const currencyTotals=entry.status==='PENDING'&&approval?(approval.totals||[{currencyCode:approval.currency||currency,total:approval.total}]):content?.documentKind==='GENERAL'||charge?draftTotals(lines,currency):[{currencyCode:currency,total:null}];
  return {id:entry.id,rowKind:entry.kind,status:entry.status,origin:workflowOrigin(entry),approvalId:entry.approvalId,revision:draft?.revision,version:charge?.version,documentKind:content?.documentKind|| (charge?'GENERAL':'ORDER'),
   issuedAt:entry.dateKey,documentDate:entry.dateKey,buyerName:content?.fields?.buyer?.name||draft?.buyer.name||charge?.partyName||'',currencyCode:currency,currencyTotals,
   invoiceNumber:content?.fields?.number||'',descriptions:lines.map((line:any)=>line.description||line.label||''),accountingCodes:lines.map((line:any)=>line.code).filter(Boolean),
   orders:(draft?.orders||[]).map((row:any)=>({sourceOrderId:row.sourceOrderId,sourceOrderNumber:row.workOrder?.orderNumber})),
   itemSummary:invoiceListItemSummary({lines},content?(content.documentKind||'ORDER'):'GENERAL'),entryLines:charge?.entryLines||[],direction:charge?.direction,partyId:charge?.partyId,chargeDate:charge?.chargeDate,remark:charge?.remark,
   total:null,receivedAmount:null,familyBalanceAmount:null,issuedByName:charge?.author||authors.find((row:any)=>row.id===draft?.id)?.createdByName||employeeAuthors.find((row:any)=>String(row.id)===draft?.createdBy)?.name||''};
 }).filter(Boolean);
}

export async function invoiceDraftReview(db:any,orgId:number,id:string){
 const draft=await db.invoiceDraft.findFirst({where:{id,sellerOrgId:orgId},select:{id:true}});if(!draft)throw createHttpError(404,'INVOICE_DRAFT_NOT_FOUND');
 const request=await db.changeApprovalRequest.findFirst({where:{orgId,menu:'INVOICE',operation:'CREATE',sourceKind:'invoiceDraft',sourceId:id},orderBy:[{createdAt:'desc'},{id:'desc'}]});
 const invoice=request?.beforeSnapshot?.proposedInvoice;if(!['PENDING','REJECTED'].includes(request?.status)||!invoice?.snapshot)throw createHttpError(404,'INVOICE_DRAFT_NOT_FOUND');
 return {status:request.status,invoice:{...invoice,status:request.status}};
}
