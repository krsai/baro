// Financial documents retain their own identity. Operational references are
// resolved through real company-scoped links, never numbers or labels.
export async function attachExpenseOrigins(db:any,orgId:number,documents:any[]){
 if(!documents.length)return documents;
 const links=await db.$queryRawUnsafe(`SELECT l."expenseRequestId",l."chargeId",l."jobId",j.number AS "jobNumber",b.number AS "billNumber" FROM "ShippingChargeFinancialLink" l JOIN "ShippingChargeDraft" c ON c.id=l."chargeId" AND c."orgId"=l."orgId" AND c.direction='PURCHASE' JOIN "FreightJob" j ON j.id=l."jobId" AND j."orgId"=l."orgId" LEFT JOIN "ShippingChargeSettlement" s ON s."chargeId"=l."chargeId" AND s."orgId"=l."orgId" LEFT JOIN "FreightBill" b ON b.id=s."targetBillId" AND b."orgId"=l."orgId" WHERE l."orgId"=$1 AND l."expenseRequestId"=ANY($2::integer[])`,orgId,documents.map(row=>row.id));
 return documents.map(row=>{const link=links.find((item:any)=>item.expenseRequestId===row.id);return {...row,origin:link?{type:'SHIPPING_CN',chargeId:link.chargeId,jobId:link.jobId,jobNumber:link.jobNumber,billNumber:link.billNumber}:{type:'EXPENSE'}};});
}
