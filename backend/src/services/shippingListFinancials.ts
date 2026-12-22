import {presentShippingFinancialDrafts} from './shippingFinancialDocuments';

const units=(value:any)=>{
 const match=/^(\d+)(?:\.(\d{1,4}))?$/.exec(String(value??''));
 return match?BigInt(match[1]!)*10000n+BigInt((match[2]||'').padEnd(4,'0')):null;
};
const decimal=(value:bigint)=>{const abs=value<0n?-value:value;return `${value<0n?'-':''}${abs/10000n}.${String(abs%10000n).padStart(4,'0')}`;};
export function shippingListFinancialSummary(rows:any[]){
 const currencies=new Map<string,{sales:bigint,purchase:bigint}>();
 for(const row of rows){
  if(!['SALES','PURCHASE'].includes(row.direction))return {incomplete:true,totals:[]};
  const lines=Array.isArray(row.entryLines)?row.entryLines:[row];
  if(!lines.length)return {incomplete:true,totals:[]};
  for(const line of lines){
   const code=line.currencyCode||row.currencyCode,amount=units(line.amount);
   if(!code||amount===null)return {incomplete:true,totals:[]};
   const totals=currencies.get(code)||{sales:0n,purchase:0n};
   totals[row.direction==='SALES'?'sales':'purchase']+=amount;currencies.set(code,totals);
  }
 }
 return {incomplete:false,totals:[...currencies].sort(([a],[b])=>a.localeCompare(b)).map(([currencyCode,total])=>{
  const profit=total.sales-total.purchase,abs=profit<0n?-profit:profit;
  const margin=total.sales>0n?(abs*10000n+total.sales/2n)/total.sales:null;
  return {currencyCode,sales:decimal(total.sales),purchase:decimal(total.purchase),profit:decimal(profit),marginPercent:margin===null?null:`${profit<0n&&margin!==0n?'-':''}${margin/100n}.${String(margin%100n).padStart(2,'0')}`};
 })};
}
export async function shippingListFinancials(db:any,orgId:number,jobIds:string[]){
 if(!jobIds.length)return new Map();
 const rows=await db.$queryRawUnsafe(`SELECT c."jobId",c.direction,c."currencyCode",c.amount::text,c."entryLines",d.content AS "nativeDraftContent" FROM "ShippingChargeDraft" c LEFT JOIN "ShippingChargeFinancialLink" l ON l."chargeId"=c.id AND l."orgId"=c."orgId" LEFT JOIN "InvoiceDraft" d ON d.id=l."invoiceDraftId" AND d."sellerOrgId"=c."orgId" WHERE c."orgId"=$1 AND c."jobId"=ANY($2::text[])`,orgId,jobIds);
 const current=await presentShippingFinancialDrafts(db,orgId,rows);
 return new Map(jobIds.map(id=>[id,shippingListFinancialSummary(current.filter((row:any)=>row.jobId===id))]));
}
