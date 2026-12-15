import {createHash} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {buildInvoiceSource} from './invoiceSource';

export async function orderShipmentBasis(db:any,orgId:number,order:any){
 const rows=await db.$queryRawUnsafe('SELECT id,version,lines,"isFinal","shipmentDate" FROM "OrderShipment" WHERE "orgId"=$1 AND "workOrderId"=$2 AND "cancelledAt" IS NULL ORDER BY id',orgId,order.id);
 const quantities=new Map<string,number>();
 for(const row of rows)for(const line of row.lines){const key=JSON.stringify([line.itemId,line.gender||order.workOrderItems.find((item:any)=>item.id===line.itemId)?.gender||'U',line.size]);quantities.set(key,(quantities.get(key)||0)+line.quantity);}
 return {final:rows.some((row:any)=>row.isFinal),revision:createHash('sha256').update(JSON.stringify(rows)).digest('hex'),shipmentIds:rows.map((row:any)=>row.id),quantities:Object.fromEntries(quantities)};
}

// Add genuinely shipped zero-order dimensions without changing stored order items.
export function invoiceSourceWithShipments(order:any,plans:any[],progress:any[],relationship:any,shipping:any){
 const source=buildInvoiceSource(order,plans,progress,relationship);
 for(const [key,quantity] of Object.entries(shipping.quantities)){
  const [itemId,gender,size]=JSON.parse(key),item=order.workOrderItems.find((row:any)=>row.id===itemId);
  if(!item)throw createHttpError(409,'INVOICE_SOURCE_CHANGED');
  if(!source.lines.some((line:any)=>line.itemId===itemId&&line.gender===gender&&line.size===size))source.lines.push({key:`${itemId}:${gender}:${size}`,itemId,styleId:item.styleId,styleCode:item.style?.code||'',description:item.style?.name||'',color:item.color?.name||item.color?.code||'',gender,size,orderedQuantity:0,quantity:'0',adjustmentReason:'',hsCode:'',origin:''});
 }
 return {...source,shipping,lines:source.lines.map((line:any)=>({...line,shippedQuantity:shipping.quantities[JSON.stringify([line.itemId,line.gender||'U',line.size])]||0}))};
}

export function assertFinalShipmentContent(content:any,sources:any[]){
 if(content.fields?.billingMode!=='FINAL_SHIPMENT')return;
 if(sources.length!==1)throw createHttpError(409,'INVOICE_FINAL_SINGLE_ORDER_REQUIRED');
 for(const source of sources){
  const requested=content.orders.find((row:any)=>row.orderId===source.orderId);
  if(!source.shipping?.final||requested?.shippingRevision!==source.shipping.revision)throw createHttpError(409,'INVOICE_SHIPPING_CHANGED');
  if(!String(content.fields.notes||'').trim())throw createHttpError(409,'INVOICE_ISSUE_ADJUSTMENT_REASON_REQUIRED');
  if(String(content.percentages?.[source.orderId]||'100')!=='100'||!requested.billingComplete)throw createHttpError(409,'INVOICE_DRAFT_INVALID');
  for(const line of source.lines){const input=content.lines.find((row:any)=>row.key===JSON.stringify([source.orderId,line.key]));if(Number(input?.quantity)!==line.shippedQuantity)throw createHttpError(409,'INVOICE_SHIPPING_CHANGED');}
 }
}
