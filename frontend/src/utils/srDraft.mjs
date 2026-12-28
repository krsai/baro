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

export const srLimit=5;
export async function screenSrFile(file,files){
 const signatures={'application/vnd.ms-excel':'d0cf11e0a1b11ae1','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'504b0304','application/pdf':'255044462d','image/jpeg':'ffd8ff','image/png':'89504e470d0a1a0a'};
 const mime=/\.xlsx$/i.test(file.name)?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':/\.xls$/i.test(file.name)?'application/vnd.ms-excel':file.type;
 if(mime.startsWith('application/vnd.')&&!/\.xlsx?$/i.test(file.name))return {error:'invalid'};
 const signature=signatures[mime];
 if(!signature||!file.size||file.size>6291456)return {error:'invalid'};
 const bytes=new Uint8Array(await file.arrayBuffer());
 const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
 if(!hex(bytes.slice(0,8)).startsWith(signature))return {error:'invalid'};
 const key=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
 if(files.some(f=>f.key===key))return {error:'duplicate'};
 if(files.length>=srLimit)return {error:'limit'};
 return {key,file,mime,name:file.name};
}

export function usableSrResult({kind,data}){
 if(kind==='MASTER'||['BL','HOUSE'].includes(kind)&&(data.number||data.containers?.length))return true;
 if(!['HOUSE','BL','PACKING','INVOICE'].includes(kind))return false;
 return Object.keys(srCandidates([{kind,data,role:'HOUSE'}])).length>0;
}
