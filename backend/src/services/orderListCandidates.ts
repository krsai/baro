import {loadInvoiceBillingCoverage} from './invoiceWorkflow';
import {loadOrderReceiptSettlement} from './orderReceiptSettlement';

// The list can only exclude closed orders after computing current production.
export async function loadOrderListCandidates(db:any,orgId:number,accessWhere:any[],include:any,orderKey=''){
 const candidates=await loadAccessibleOrders(db,accessWhere,include,orderKey);
 return {orders:candidates,...await loadOrderBilling(db,orgId,candidates)};
}

// Only finished orders have a completion date. Keep undated legacy rows visible.
export function lastProductionCompletion(assignments: {id:string}[], rows: Map<string,any>) {
 let latest:Date|null=null;
 for(const {id} of assignments){
  const row=rows.get(id);
  const date=row?.productionCompletedAt || row?.actualProducedCompletedAt || row?.lastWorkDate;
  if(!date)return null;
  const instant=new Date(date);
  if(!Number.isFinite(instant.getTime()))return null;
  if(!latest || instant>latest)latest=instant;
 }
 return latest;
}

// Both endpoints are inclusive business days in Vietnam (UTC+7).
export function productionCompletionRange(from:unknown,to:unknown){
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
