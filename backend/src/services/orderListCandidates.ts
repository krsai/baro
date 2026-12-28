import {loadInvoiceBillingCoverage} from './invoiceWorkflow';
import {loadOrderReceiptSettlement} from './orderReceiptSettlement';

// The list can only exclude closed orders after computing current production.
export async function loadOrderListCandidates(db:any,orgId:number,accessWhere:any[],include:any,orderKey=''){
 const candidates=await loadAccessibleOrders(db,accessWhere,include,orderKey);
 return {orders:candidates,...await loadOrderBilling(db,orgId,candidates)};
}

// Order registration dates are business days in Vietnam (UTC+7).
export function orderRegistrationRange(from:unknown,to:unknown){
 const range:{gte?:Date,lt?:Date}={};
 for(const [key,value] of [['gte',from],['lt',to]] as const){
  if(value===undefined)continue;
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
  const day=Date.parse(value+'T00:00:00Z');
  if(!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==value)return null;
  range[key]=new Date(day+((key==='lt'?24:0)-7)*3600000);
 }
 return range;
}

export function loadAccessibleOrders(db:any,accessWhere:any[],include:any,orderKey:string,range:{gte?:Date,lt?:Date}={}):Promise<any[]>{
 return db.workOrder.findMany({
  where:{...(!orderKey&&(range.gte||range.lt)?{createdAt:range}:{}),AND:[{OR:accessWhere},...(orderKey?[{orderId:orderKey}]:[])]},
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
