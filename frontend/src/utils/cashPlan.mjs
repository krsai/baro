import {convertAccountBalances} from './accountBalanceConversion.mjs';
export function buildCashPlan(data,code,rates){
 if(!Array.isArray(data.cashPlan))return null;
 const start=data.asOf,d=new Date(start+'T00:00:00Z'),day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+2);d.setUTCDate(0);const last=d.getUTCDate();d.setUTCDate(Math.min(day,last));const end=d.toISOString().slice(0,10);
 const rows=data.cashPlan,opening=convertAccountBalances(data.currencyTotals,code,rates);
 const sum=values=>convertAccountBalances(values.map(row=>({currencyCode:row.currencyCode,balance:row.amount})),code,rates);
 const dated=rows.filter(row=>row.date&&row.date>=start&&row.date<=end),dates=[];
 for(let day=new Date(start+'T00:00:00Z');day.toISOString().slice(0,10)<=end;day.setUTCDate(day.getUTCDate()+1))dates.push(day.toISOString().slice(0,10));
 const points=dates.map(date=>{const daily=dated.filter(row=>row.date===date);return {date,scheduled:daily.length>0,incoming:sum(daily.filter(row=>row.direction==='IN')),outgoing:sum(daily.filter(row=>row.direction==='OUT')),references:[...new Set(daily.map(row=>row.reference).filter(Boolean))],balance:convertAccountBalances([...data.currencyTotals,...dated.filter(row=>row.date<=date).map(row=>({currencyCode:row.currencyCode,balance:(row.direction==='OUT'?'-':'')+row.amount}))],code,rates)};});
 const ready=opening!==null&&points.every(row=>row.balance!==null);const minimum=ready?points.reduce((a,b)=>BigInt(a.balance.replace('.',''))<=BigInt(b.balance.replace('.',''))?a:b,{date:start,balance:opening}):null;
 const firstShortfall=ready?(opening.startsWith('-')?{date:start,balance:opening}:points.find(row=>row.balance.startsWith('-'))||null):null;
 return {start,end,opening,points,schedule:points.filter(row=>row.scheduled),minimum,firstShortfall,closing:points.at(-1).balance, incoming:sum(dated.filter(row=>row.direction==='IN')),outgoing:sum(dated.filter(row=>row.direction==='OUT')),funding:minimum?(minimum.balance.startsWith('-')?minimum.balance.slice(1):'0'):null,exceptions:['overdue','undated'].map(kind=>({kind,incoming:sum(rows.filter(row=>row.direction==='IN'&&(kind==='undated'?!row.date:row.date&&row.date<start))),outgoing:sum(rows.filter(row=>row.direction==='OUT'&&(kind==='undated'?!row.date:row.date&&row.date<start)))}))};
}
