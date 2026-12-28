import {shippingWorkData,workFieldLimits} from './shippingWorkData';
import {canonicalBillNumber,equivalentBillCheck} from './shippingBillComparison';
import {billPortLabel} from '../utils/billPortLabel';
import {createHttpError} from '../utils/http';

const schedules:Record<string,string>={etd:'routeDateORIGIN_TERMINAL',eta:'routeDateDESTINATION_TERMINAL',deliveryDate:'routeDateDESTINATION_DOOR'};
const numeric=['quantity','weightKg','cbm'];
const allowed=['shipper','consignee','notify','vessel','voyage','marks','cargo','unit',...numeric,...Object.keys(schedules),'origin','destination'];
const invalid=():never=>{throw createHttpError(409,'BL_REVIEW_STALE');};

async function portChoice(db:any,job:any,field:string,value:string){
 const node=field==='origin'?'ORIGIN_TERMINAL':'DESTINATION_TERMINAL';
 const details=job.data.routeLocationDetails?.[node];
 if(job.mode!=='SEA'||!job.data.routeLocations||Object.values(details||{}).some(Boolean))return null;
 const code=value.match(/(?:^|\()([A-Z]{2}[A-Z0-9]{3})\)?$/i)?.[1]?.toUpperCase();
 const name=value.split(',')[0]!.trim().toUpperCase();
 const rows=await db.$queryRawUnsafe(
  'SELECT code,name,"asciiName" FROM "ShippingPort" WHERE "isActive" AND "deletedAt" IS NULL AND (code=$1 OR upper(name)=$2 OR upper("asciiName")=$2) LIMIT 25',code||'',name);
 const matches=rows.filter((p:any)=>[p.code,...[p.name,p.asciiName].filter(Boolean).flatMap(n=>[n,n+' ('+p.code+')',billPortLabel(n,p.code)])]
  .some(expected=>equivalentBillCheck({field,expected,actual:value})));
 const port=matches.length===1?matches[0]:null;
 if(!port||port.code===job.data[field+'PortCode'])return null;
 const label=port.name.toUpperCase()+' ('+port.code+')';
 return label.length<=160?{node,code:port.code,label}:null;
}

export async function reviewChoices(db:any,job:any,findings:any[],snapshot:any){
 const work=shippingWorkData(job.data);
 return Promise.all(findings.map(async f=>{
  const field=f.field,schedule=schedules[field];
  const current=String(job.billPorts?.[field]??(schedule?work[schedule]:undefined)??work[field]??'');
  const choices:any={current};
  // Totals across several houses and line-level readings cannot identify a job field.
  if(snapshot.partyBasis&&snapshot.partyBasis!=='TRANSPORT'&&['shipper','consignee','notify'].includes(field))return choices;
  if(!allowed.includes(field)||['HOUSES','DOCUMENT'].includes(f.source)||f.relation)return choices;
  for(const side of ['expected','actual']){
   if(side==='expected'&&f.source==='TRANSPORT')continue;
   let value=String(f[side]??'').trim();
   if(field==='voyage'&&value&&value.toUpperCase()===String(snapshot.number||'').trim().toUpperCase())continue;
   if(!value||equivalentBillCheck({field,expected:current,actual:value}))continue;
   if(field==='origin'||field==='destination'){
    const port=await portChoice(db,job,field,value);
    if(port)choices[side]=port;
    continue;
   }
   if(schedule&&(!/^\d{4}-\d\d-\d\d$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value))continue;
   if(numeric.includes(field)){
    value=canonicalBillNumber(value)||'';
    if(!/^\d{1,16}(?:\.\d{1,6})?$/.test(value)||field!=='cbm'&&(value.split('.')[1]?.length||0)>4)continue;
   }
   if(value.length>(workFieldLimits[field]??(field==='vessel'?160:100)))continue;
   choices[side]=value;
  }
  return choices;
 }));
}

export function reviewPatch(job:any,row:any,selections:any){
 if(!Array.isArray(selections)||selections.length!==row.options.length)invalid();
 const fields:any={},locations={...job.data.routeLocations},chosen=new Map();
 selections.forEach((side:any,i:number)=>{
  if(side==='keep')return;
  if(!['expected','actual'].includes(side))invalid();
  const value=row.options[i][side],field=row.result.findings[i].field;
  if(!value)invalid();
  if(chosen.has(field)&&chosen.get(field)!==JSON.stringify(value))invalid();
  chosen.set(field,JSON.stringify(value));
  if(value.node){
   fields[field+'PortCode']=value.code;
   locations[value.node]=value.label;
   fields.routeLocations=locations;
  }else{
   if(schedules[field])fields[schedules[field]!]=value;
   if(field!=='deliveryDate')fields[field]=value;
  }
 });
 return fields;
}
