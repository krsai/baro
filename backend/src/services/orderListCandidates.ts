import {loadInvoiceBillingCoverage} from './invoiceWorkflow';
import {loadOrderReceiptSettlement} from './orderReceiptSettlement';

// The list can only exclude closed orders after computing current production.
export async function loadOrderListCandidates(db:any,orgId:number,accessWhere:any[],include:any,orderKey=''){
 const candidates:any[]=await db.workOrder.findMany({
  where:{AND:[{OR:accessWhere},...(orderKey?[{orderId:orderKey}]:[])]},
  orderBy:[{createdAt:'desc'},{id:'desc'}],include,
 });
 const invoiceCoverage=await loadInvoiceBillingCoverage(db,candidates);
 const receiptSettlement=await loadOrderReceiptSettlement(db,candidates,invoiceCoverage,orgId);
 return {orders:candidates,invoiceCoverage,receiptSettlement};
}
