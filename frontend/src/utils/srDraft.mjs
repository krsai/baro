import {incotermsForMode,usesIncoterms} from './shippingIncoterms.mjs';
import {routeLocations,routePatch} from './shippingRoute.mjs';

const roles=['shipper','consignee'];
export function srCandidates(files){
 const rows={},bills=files.filter(f=>['BL','HOUSE'].includes(f.kind)&&['HOUSE','DIRECT'].includes(f.role));
 const blocked=bills.length>1||files.some(f=>['MIXED','UNKNOWN'].includes(f.kind)||
  (['BL','HOUSE'].includes(f.kind)&&!f.role))||
  (bills[0]?.role==='DIRECT'&&files.some(f=>f.kind==='MASTER'||f.role==='MASTER'||f.kind==='HOUSE'));
 if(blocked)return null;
 for(const file of files){
  if(file.kind==='MASTER'||file.role==='MASTER')continue;
  if(!bills.includes(file)&&!['INVOICE','PACKING'].includes(file.kind))continue;
  for(const key of [...roles,'origin','destination','cargo','quantity','unit','weightKg','cbm','incoterms']){
   const value=file.data[key];
   if(!value||roles.includes(key)&&!bills.includes(file))continue;
   const list=rows[key]??=[];
   const existing=list.find(x=>x.value===value);
   if(existing)existing.sources.push(file.name);
   else list.push({value,sources:[file.name]});
  }
 }
 return rows;
}

// Only populate blanks. Never infer a customer, address-book FK or service scope.
export function fillSr(job,fields,ports,units){
 const d={...job.data};
 for(const key of ['cargo','weightKg','quantity','cbm']){
  if(fields[key]&&(!d[key]||d[key]==='0')&&!(key==='cbm'&&d.cbmFormula))d[key]=fields[key];
 }
 if(fields.unit&&(!d.unit||d.unit==='PKG'&&!Number(job.data.quantity)))d.unit=units.find(u=>u.toUpperCase()===fields.unit.toUpperCase())||d.unit;
 if(fields.incoterms&&!d.incoterms&&usesIncoterms(job.mode,job.service)&&incotermsForMode(job.mode).includes(fields.incoterms.toUpperCase()))d.incoterms=fields.incoterms.toUpperCase();
 for(const role of roles){
  if(!fields[role]||d[role]||d[role+'Id']||d[role+'Party']||d.actualRequesterRole===role)continue;
  d[role+'Party']={name:fields[role]};
 }
 if(job.mode==='SEA'){
  const points={...routeLocations(d,job.mode)};
  for(const key of ['origin','destination']){
   const node=key==='origin'?'ORIGIN_TERMINAL':'DESTINATION_TERMINAL';
   const port=ports[fields[key]];
   if(!port?.code||points[node]||d[key+'PortCode'])continue;
   points[node]=port.name.toUpperCase()+' ('+port.code+')';
   d[key+'PortCode']=port.code;
   Object.assign(d,routePatch(d,job.mode,d.workScope,points));
  }
 }
 return {...job,data:d};
}
