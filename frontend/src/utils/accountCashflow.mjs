import {convertAccountBalances} from './accountBalanceConversion.mjs';
const scaled=value=>{const [whole,fraction='']=String(value).split('.');return BigInt(whole)*10000n+BigInt(fraction.padEnd(4,'0'))*(String(value).startsWith('-')?-1n:1n);};
const money=(value,code)=>{const negative=value<0n,raw=String(negative?-value:value).padStart(5,'0');return (negative?'-':'')+raw.slice(0,-4)+(code==='USD'?'.'+raw.slice(-4,-2):'');};
export function accountCashflowItems(groups,accountId,target,rates){
 const items=new Map();
 for(const group of groups||[]){
  const entries=group.entries.filter(row=>!accountId||row.accountId===accountId);if(!entries.length)continue;
  const item=items.get(group.itemKey)||{itemKey:group.itemKey,code:group.code,nameKo:group.nameKo,nameEn:group.nameEn,nameVi:group.nameVi,entries:[],native:[]};
  item.entries.push(...entries);const total=entries.reduce((sum,row)=>sum+scaled(row.amount),0n),previous=item.native.find(row=>row.direction===group.direction&&row.currencyCode===group.currencyCode);
  if(previous)previous.balance=money(scaled(previous.balance)+total,group.currencyCode);else item.native.push({direction:group.direction,currencyCode:group.currencyCode,balance:money(total,group.currencyCode)});items.set(group.itemKey,item);
 }
 return [...items.values()].map(item=>({...item,in:convertAccountBalances(item.native.filter(row=>row.direction==='IN'),target,rates),out:convertAccountBalances(item.native.filter(row=>row.direction==='OUT'),target,rates),net:convertAccountBalances(item.native.map(row=>({...row,balance:row.direction==='OUT'?'-'+row.balance:row.balance})),target,rates)})).sort((a,b)=>a.code.localeCompare(b.code)||a.itemKey.localeCompare(b.itemKey));
}
export function accountCashflowTotal(items,direction,target,rates){return convertAccountBalances(items.flatMap(item=>item.native.filter(row=>row.direction===direction)),target,rates);}
export function accountCashflowNet(items,target,rates){
 const incoming=accountCashflowTotal(items,'IN',target,rates),outgoing=accountCashflowTotal(items,'OUT',target,rates);
 return incoming===null||outgoing===null?null:money(scaled(incoming)-scaled(outgoing),target);
}
export function categorizeCashflow(groups,labels){
 const classification=(values,prefix)=>{
  const unique=[...new Map(values.filter(value=>value?.id!=null).map(value=>[value.id,value])).values()].sort((a,b)=>String(a.id).localeCompare(String(b.id),'en',{numeric:true}));
  if(!unique.length)return null;
  if(unique.length===1)return unique[0];
  return {itemKey:prefix+unique.map(value=>value.id).join(':'),...Object.fromEntries(['nameKo','nameEn','nameVi'].map(field=>[field,unique.map(value=>value[field]||value.nameEn||value.code||'—').join(' · ')]))};
 };
 return (groups||[]).map(group=>{
  if(!Array.isArray(group.industries)||group.itemKey==='UNCODED')return group;
  const role=group.industries.every(industry=>industry.partnerRole?.id!=null)?classification(group.industries.map(industry=>industry.partnerRole),'ROLES:'):null;
  const category=role||labels.unclassified;
  return {...group,...category,code:'',itemKey:role?(role.itemKey||`ROLE:${role.id}`):'UNCLASSIFIED',sourceIndustry:classification(group.industries,'INDUSTRIES:')||labels.unclassified};
 });
}
export function cashflowSegments(items,direction){
 const rows=items.filter(row=>row[direction]!=null&&scaled(row[direction])>0n),total=rows.reduce((sum,row)=>sum+scaled(row[direction]),0n);let angle=-Math.PI/2;
 return rows.map((row,index)=>{const start=angle,ratio=Number(scaled(row[direction])*1000000000n/total)/1000000000;angle=index===rows.length-1?Math.PI*1.5:angle+ratio*Math.PI*2;return {...row,start,end:angle,ratio};});
}
// Muted pastel categories shared by chart segments and item markers.
const colors=['#96aecb','#95bdb0','#b1a1c7','#d2ae98','#c6a1b5','#9db9ca','#adbf9d','#cebd91','#bca8c7','#96bbb9'];
export function cashflowColor(key){let hash=0;for(const char of key)hash=(hash*31+char.charCodeAt(0))>>>0;return colors[hash%colors.length];}
