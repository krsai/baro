import {createHttpError} from '../utils/http';
const units=(value:string)=>{const [whole='0',fraction='']=value.split('.');return BigInt(whole)*10000n+BigInt(fraction.padEnd(4,'0'));};
const decimal=(value:bigint)=>`${value/10000n}.${String(value%10000n).padStart(4,'0')}`;
export function shippingChargeLines(value:any,amount:string,currencyCode?:string){
 if(value===null)return null;
 const invalid=():never=>{throw createHttpError(400,'SHIPPING_INVALID');};
 if(!Array.isArray(value)||!value.length||value.length>50)invalid();
 if(value[0]?.currencyCode&&value[0].currencyCode!==currencyCode)invalid();
 // The legacy scalar is only the primary-currency subtotal. Never add unlike
 // currencies; each line remains authoritative for document creation and totals.
 const ids=new Set();let total=0n;
 const rows=value.map((row:any)=>{
  if(!row||Object.keys(row).some(key=>!['id','description','quantity','unitPrice','quantityUnit','amount','currencyCode','transactionCodeId','code','codeDescription','vatRate'].includes(key))||typeof row.id!=='string'||!/^[-\w]{8,80}$/.test(row.id)||ids.has(row.id)||typeof row.description!=='string'||!row.description.trim()||row.description.length>500||typeof row.quantity!=='string'||!/^\d{1,16}(\.\d{1,4})?$/.test(row.quantity)||units(row.quantity)<=0n||typeof row.unitPrice!=='string'||!/^\d{1,20}(\.\d{1,4})?$/.test(row.unitPrice)||typeof (row.quantityUnit??'')!=='string'||(row.quantityUnit||'').length>80||row.currencyCode!==undefined&&(typeof row.currencyCode!=='string'||!row.currencyCode))invalid();
  if(row.transactionCodeId!==undefined&&(!Number.isSafeInteger(row.transactionCodeId)||row.transactionCodeId<=0))invalid();
  if(row.vatRate!==undefined&&(!/^\d{1,3}(\.\d{1,2})?$/.test(String(row.vatRate))||Number(row.vatRate)>100))invalid();
  ids.add(row.id);const lineAmount=(units(row.quantity)*units(row.unitPrice)+5000n)/10000n;if(!row.currencyCode||row.currencyCode===currencyCode)total+=lineAmount;
  return {...(row.vatRate!==undefined?{vatRate:String(row.vatRate)}:{}),...(row.transactionCodeId?{transactionCodeId:row.transactionCodeId,code:row.code||'',codeDescription:row.codeDescription||''}:{}),id:row.id,description:row.description.trim(),quantity:row.quantity,unitPrice:row.unitPrice,quantityUnit:row.quantityUnit||'',amount:decimal(lineAmount),...(row.currencyCode?{currencyCode:row.currencyCode}:{})};
 });
 if(total!==units(amount))invalid();return rows;
}
