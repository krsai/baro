import {createHttpError} from '../utils/http';
const units=(value:string)=>{const [whole='0',fraction='']=value.split('.');return BigInt(whole)*10000n+BigInt(fraction.padEnd(4,'0'));};
const decimal=(value:bigint)=>`${value/10000n}.${String(value%10000n).padStart(4,'0')}`;
export function shippingChargeLines(value:any,amount:string){
 if(value===null)return null;
 const invalid=():never=>{throw createHttpError(400,'SHIPPING_INVALID');};
 if(!Array.isArray(value)||!value.length||value.length>50)invalid();
 const ids=new Set();let total=0n;
 const rows=value.map((row:any)=>{
  if(!row||Object.keys(row).some(key=>!['id','description','quantity','unitPrice','quantityUnit','amount'].includes(key))||typeof row.id!=='string'||!/^[-\w]{8,80}$/.test(row.id)||ids.has(row.id)||typeof row.description!=='string'||!row.description.trim()||row.description.length>500||typeof row.quantity!=='string'||!/^\d{1,16}(\.\d{1,4})?$/.test(row.quantity)||units(row.quantity)<=0n||typeof row.unitPrice!=='string'||!/^\d{1,20}(\.\d{1,4})?$/.test(row.unitPrice)||typeof (row.quantityUnit??'')!=='string'||(row.quantityUnit||'').length>80)invalid();
  ids.add(row.id);const lineAmount=(units(row.quantity)*units(row.unitPrice)+5000n)/10000n;total+=lineAmount;
  return {id:row.id,description:row.description.trim(),quantity:row.quantity,unitPrice:row.unitPrice,quantityUnit:row.quantityUnit||'',amount:decimal(lineAmount)};
 });
 if(total!==units(amount))invalid();return rows;
}
