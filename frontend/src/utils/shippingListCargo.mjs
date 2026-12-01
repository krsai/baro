import {shippingWorkData} from './shippingWorkData.mjs';

const amount=value=>value!==null&&value!==undefined&&String(value).trim()!==''&&Number.isFinite(Number(value))&&Number(value)>=0?Number(value).toLocaleString('en-US',{maximumFractionDigits:6}):null;
export const shippingListCargoText={ko:{cargo:'화물',other:n=>`외 ${n}대`},en:{cargo:'Cargo',other:n=>`+ ${n} others`},vi:{cargo:'Hàng hóa',other:n=>`và ${n} xe khác`}};
export function equipmentSummary(rows,label,language='ko'){
 const groups=new Map();
 for(const row of rows||[]){const key=label(row),count=Number(row.count);if(key&&Number.isSafeInteger(count)&&count>0)groups.set(key,(groups.get(key)||0)+count);}
 const sorted=[...groups].sort((a,b)=>b[1]-a[1]);if(!sorted.length)return '—';
 const [[type,count]]=sorted,others=sorted.slice(1).reduce((sum,row)=>sum+row[1],0);
 return `${count}x${type}${others?' '+(shippingListCargoText[language]||shippingListCargoText.en).other(others):''}`;
}
export function shippingListCargo(job,language='ko'){
 const data=shippingWorkData(job.data||{}),value=(n,unit)=>amount(n)===null?'—':`${amount(n)} ${unit}`;
 if(job.service==='EXPRESS'||data.transportService==='EXPRESS'||job.mode==='AIR')return value(data.chargeableWeightKg,'CWT');
 if(job.mode==='ROAD')return equipmentSummary(data.trucks,row=>Number(row.tonnage)>0?`${Number(row.tonnage)}ton`:null,language);
 if(data.shipmentType==='LCL')return value(data.cbm,'CBM');
 if(job.mode==='SEA'&&data.shipmentType==='FCL'){
  if(data.containers?.length)return equipmentSummary(data.containers,row=>row.size&&row.type?`${String(row.size).replace(/['′]/g,'')}'${row.type}`:null,language);
  return /^(20|40|45)['′]?[A-Z]{2}$/.test(data.containerType||'')&&data.containerCount?equipmentSummary([{count:data.containerCount,type:data.containerType}],row=>String(row.type).replace(/^(20|40|45)['′]?/,"$1'"),language):'—';
 }
 return '—';
}
