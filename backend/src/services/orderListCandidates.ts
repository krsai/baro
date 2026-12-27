import {loadInvoiceBillingCoverage} from './invoiceWorkflow';
import {loadOrderReceiptSettlement} from './orderReceiptSettlement';

// The list can only exclude closed orders after computing current production.
export async function loadOrderListCandidates(db:any,orgId:number,accessWhere:any[],include:any,orderKey=''){
 const candidates=await loadAccessibleOrders(db,accessWhere,include,orderKey);
 return {orders:candidates,...await loadOrderBilling(db,orgId,candidates)};
}

export function loadAccessibleOrders(db:any,accessWhere:any[],include:any,orderKey:string):Promise<any[]>{
 return db.workOrder.findMany({
  where:{AND:[{OR:accessWhere},...(orderKey?[{orderId:orderKey}]:[])]},
  orderBy:[{createdAt:'desc'},{id:'desc'}],include,
 });
}

export function loadOrderNumberKeys(db:any,accessWhere:any[]){
 return db.workOrder.findMany({
  where:{OR:accessWhere},
  select:{orderNumber:true,buyerOrgId:true,sellerOrgId:true,customerId:true},
 });
}

export async function loadOrderBilling(db:any,orgId:number,candidates:any[]){
 const invoiceCoverage=await loadInvoiceBillingCoverage(db,candidates);
 const receiptSettlement=await loadOrderReceiptSettlement(db,candidates,invoiceCoverage,orgId);
 return {invoiceCoverage,receiptSettlement};
}
