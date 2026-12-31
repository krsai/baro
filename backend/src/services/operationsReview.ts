import {getDashboardWidgetPolicy} from './dashboardWidgetPolicy';
import {companyIndustryMenuFeatures} from './industryMenuPolicy';
import {createHttpError} from '../utils/http';

// Static queries only. Each branch returns a source key and a reason, never document contents.
const checks = {
 production: `WITH plans AS (
 SELECT p.*,coalesce(p."workOrderId",c."workOrderId") AS oid FROM "AssignmentPlan" p
 LEFT JOIN "AssignmentCard" c ON c.id=p."assignmentCardId" AND c."orgId"=$1 WHERE p."orgId"=$1
 ), actual AS (
 SELECT "assignmentPlanId","styleId","styleProcessId",true internal FROM "WorkRecord" WHERE "orgId"=$1
 UNION ALL SELECT "assignmentPlanId","styleId","styleProcessId",false FROM "OutsourcedWorkRecord" WHERE "orgId"=$1
 )
 SELECT 'OVER' reason,w."orderId"::text source FROM plans p JOIN "WorkOrder" w ON w.id=p.oid AND w."sellerOrgId"=$1
 JOIN (SELECT "workOrderId","styleId",sum("totalQuantity") qty FROM "WorkOrderItem" GROUP BY 1,2) i
 ON i."workOrderId"=p.oid AND i."styleId"=p."styleId" GROUP BY w."orderId",p."styleId",i.qty HAVING sum(p."assignmentQuantity")>i.qty
 UNION ALL SELECT 'EMPTY',"externalId" FROM plans p WHERE p."isCompleted" AND NOT EXISTS(SELECT FROM actual a WHERE a."assignmentPlanId"=p.id)
 UNION ALL SELECT 'ST',"externalId" FROM plans WHERE "assignmentQuantity">0 AND coalesce("assignmentStTotalSeconds",0)<=0
 UNION ALL SELECT DISTINCT 'STYLE',p."externalId" FROM plans p JOIN actual a ON a."assignmentPlanId"=p.id WHERE a."styleId"<>p."styleId"
 UNION ALL SELECT DISTINCT 'AT',p."externalId" FROM plans p JOIN "StyleProcessAtObservation" o ON o."assignmentPlanId"=p.id AND o."orgId"=$1
 WHERE o.quantity<=0 OR o."allocatedLaborInputSeconds"<=0 OR p."atTrainingExcluded" OR NOT EXISTS(
 SELECT FROM actual a WHERE a.internal AND a."assignmentPlanId"=p.id AND a."styleProcessId"=o."styleProcessId")`,
 attendance: `SELECT DISTINCT 'TIME' reason,l.id::text source FROM "WorkRecord" r JOIN "WorkLog" l ON l.id=r."workLogId" AND l."orgId"=$1
 WHERE r."orgId"=$1 AND r."workerId" IS NOT NULL AND r.quantity>0 AND NOT EXISTS(
 SELECT FROM "AttendanceEntry" a WHERE a."orgId"=$1 AND a."workerId"=r."workerId"
 AND a."workDate" BETWEEN coalesce(r."effectiveCoverageStartDate",l."coverageStartDate",l."workDate")
 AND coalesce(r."effectiveCoverageEndDate",l."coverageEndDate",l."workDate") AND (a."workedSeconds">0 OR a."managementExcluded"))`,
 finance: `WITH used AS (
 SELECT a.*,b."currencyCode" FROM "BankLedgerEvidenceAllocation" a
 JOIN "BankLedgerEntry" e ON e.id=a."entryId" AND e."orgId"=$1 AND e."voidedAt" IS NULL
 JOIN "BankLedgerAccount" b ON b.id=e."accountId" AND b."orgId"=$1 WHERE a."orgId"=$1
 )
 SELECT 'INVOICE' reason,i.id::text source FROM used u JOIN "Invoice" i ON i.id=u."invoiceId" AND i."sellerOrgId"=$1
 GROUP BY i.id HAVING i.status::text IN ('CANCELLED','DELETED') OR i."deletedAt" IS NOT NULL OR
 sum(u.amount) FILTER(WHERE u."currencyCode"=i."currencyCode")>i.total
 UNION ALL SELECT 'COST',min(u."entryId"::text) FROM used u JOIN "PartnerTransactionCost" c ON c.id=u."expenseItemId" AND c."orgId"=$1
 JOIN "ExpenseRequest" r ON r.id=c."expenseRequestId" AND r."orgId"=$1
 GROUP BY c.id,r.id HAVING r."deletedAt" IS NOT NULL OR sum(u.amount) FILTER(WHERE u."currencyCode"=c.currency)>c.amount`,
 shipping: `SELECT DISTINCT 'LINK' reason,d."jobId"::text source FROM "ShippingChargeDraft" d
 JOIN "ShippingChargeFinancialLink" l ON l."chargeId"=d.id AND l."orgId"=$1
 WHERE d."orgId"=$1 AND (l."jobId"<>d."jobId" OR l."chargeVersion">d.version OR
 (d.direction::text='PURCHASE' AND (l."expenseRequestId" IS NULL OR l."invoiceId" IS NOT NULL OR l."invoiceDraftId" IS NOT NULL))
 OR (d.direction::text='SALES' AND (l."expenseRequestId" IS NOT NULL OR (l."invoiceId" IS NULL AND l."invoiceDraftId" IS NULL))))
 UNION ALL SELECT DISTINCT 'AMOUNT',d."jobId"::text FROM "ShippingChargeDraft" d
 CROSS JOIN LATERAL (
   SELECT sum(CASE WHEN line->>'amount' ~ '^[0-9]{1,30}([.][0-9]{1,4})?$'
     THEN (line->>'amount')::numeric END) FILTER (WHERE line->>'currencyCode'=d."currencyCode") subtotal,
     bool_and(coalesce(line->>'amount' ~ '^[0-9]{1,30}([.][0-9]{1,4})?$',false)) valid
   FROM jsonb_array_elements(CASE WHEN jsonb_typeof(d."entryLines")='array' THEN d."entryLines" ELSE '[]'::jsonb END) line
 ) totals
 WHERE d."orgId"=$1 AND d."entryLines"->0->>'currencyCode' IS NOT NULL AND
 (d."entryLines"->0->>'currencyCode'<>d."currencyCode" OR NOT totals.valid OR totals.subtotal IS DISTINCT FROM d.amount)`,
 approvals: `SELECT 'WAIT' reason,r.id::text source FROM "ChangeApprovalRequest" r
 JOIN "Employee" e ON e.id=r."requestedByEmployeeId" AND e."orgId"=$1
 WHERE r."orgId"=$1 AND r.status::text='PENDING' AND r.menu::text IN ('INVOICE','BANK_LEDGER','EXPENSE_REQUEST')
 AND (e.status::text<>'ACTIVE' OR r."createdAt"<current_timestamp-interval '30 days')`
};
export async function readOperationsReview(db:any,orgId:number,areas:(keyof typeof checks)[]){
 const rows=[];
 for(const area of areas){
  const findings=await db.$queryRawUnsafe(`SELECT reason,source,total FROM (
    SELECT reason,source,row_number() OVER(PARTITION BY reason ORDER BY source) rn,
      count(*) OVER(PARTITION BY reason)::int total FROM (
       SELECT DISTINCT reason,source FROM (${checks[area]}) issues
      ) unique_issues
   ) ranked WHERE rn<=25 ORDER BY reason,source`,orgId);
  rows.push(...findings);
 }
 return {areas,rows};
}
export function registerOperationsReview(app:any,db:any,gates:any){
 app.get('/dashboard/operations-review',async(req:any,res:any)=>{
  const ctx=await gates.requireOrgRole(req,res,{allowedRoles:['ADMIN'],allowSystemAdmin:false});
  if(!ctx)return;
  const {id:orgId,type:orgType}=ctx.organization;
  const policy=await getDashboardWidgetPolicy(db,orgId,gates.actorId());
  const features=await companyIndustryMenuFeatures(db,orgId,orgType);
  const allowed=async(...keys:string[])=>{
   for(const feature of keys)if(!features.includes(feature)||!await gates.canAccess({orgRole:'ADMIN',orgType,feature}))return false;
   return true;
  };
  if(!policy.allowed.includes('suspected-errors')||!await allowed('DASHBOARD'))throw createHttpError(403,'REVIEW_DENIED');
  const areas:(keyof typeof checks)[]=[];
  if(orgType==='MANUFACTURER'&&await allowed('ORDER','ASSIGNMENT','STYLE','WORK_HISTORY')){
   areas.push('production');
   if(await allowed('ATTENDANCE'))areas.push('attendance');
  }
  if(await allowed('BANK_LEDGER','INVOICE','OUTSOURCING_RECORD'))areas.push('finance','approvals');
  if(orgType==='SERVICE'&&await allowed('FREIGHT','INVOICE','OUTSOURCING_RECORD'))areas.push('shipping');
  res.set('Cache-Control','private, no-store');
  res.json(await db.$transaction((tx:any)=>readOperationsReview(tx,orgId,areas),{isolationLevel:'RepeatableRead',timeout:30000}));
 });
}
