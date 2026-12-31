import {routeLocations} from './shippingRoute.mjs';
export const workFields=['billTo','shipper','consignee','notify','origin','destination','placeOfReceipt','placeOfDelivery','cargo','marks','quantity','unit','weightKg','cbm','cbmFormula','chargeableWeightKg','freightTerms','incoterms','remark','plannedDate','routeDateORIGIN_DOOR','routeDateORIGIN_TERMINAL','routeDateDESTINATION_TERMINAL','routeDateDESTINATION_DOOR'];
export function shippingWorkData(data){return {...data,...data.workDetails};}
// Dimensions are metres. Apply only on explicit action; never replace saved totals on read.
export function shippingPackageTotals(rows){
 if(!rows.length)return null;
 let quantity=0n,volume=0n;
 for(const row of rows){
  if(!row||!/^\d{1,8}$/.test(row.quantity)||BigInt(row.quantity)<1n)return null;
  const dimensions=['lengthM','widthM','heightM'].map(key=>row[key]);
  if(dimensions.some(value=>typeof value!=='string'||!/^\d{1,10}(?:\.\d{1,6})?$/.test(value)||!Number(value)))return null;
  const fixed=value=>{const [whole,fraction='']=value.split('.');return BigInt(whole)*1000000n+BigInt(fraction.padEnd(6,'0'));};
  quantity+=BigInt(row.quantity);volume+=BigInt(row.quantity)*dimensions.map(fixed).reduce((a,b)=>a*b,1n);
 }
 if(volume>=1000000000000n*10n**18n)return null;
 const rounded=(volume+5n*10n**13n)/10n**14n;
 return {quantity:String(quantity),cbm:`${rounded/10000n}.${String(rounded%10000n).padStart(4,'0')}`};
}
export function shippingWorkValues(job){
 const d=shippingWorkData(job.data||{}),result={};
 for(const key of ['assigneeId','vessel','voyage','etd','eta',...workFields])result[key]=d[key]??(key==='assigneeId'?null:['quantity','weightKg','cbm'].includes(key)?'0':key==='unit'?'PKG':'');
 // Read-only fallback for older bills. Do not submit it as an edit on unrelated saves.
 if(job.mode==='SEA')for(const key of ['vessel','voyage']){
  if(!String(result[key]).trim()&&job.seaVoyage?.[key])result[key]=job.seaVoyage[key];
 }
 for(const role of ['shipper','consignee','notify'])if(!Object.hasOwn(job.data?.workDetails||{},role)){
  const actual=role==='notify'&&d.notifySameAsConsignee?'consignee':role,p=d[actual+'Party'];
  if(actual!==role&&Object.hasOwn(job.data?.workDetails||{},actual)){result[role]=d[actual]||'';continue;}
  result[role]=p?[p.name,p.address,[p.contactName,p.phone,p.email].filter(Boolean).join(' / ')].filter(Boolean).join('\n'):d[actual]||'';
 }
 result.workScope={...job.data?.workScope,stops:job.data?.workDetails?.routeStops??job.data?.workScope?.stops??[]};
 result.routeStops=result.workScope.stops;result.routeLocations=routeLocations(job.data||{},job.mode);result.routeLocationDetails=job.data?.routeLocationDetails||{};for(const key of ['originPortCode','destinationPortCode'])result[key]=d[key]??job[key]??null;
 result.confirmedHandover=job.data?.workDetails?.confirmedHandover||{};result.stagePartnerIds=job.stagePartnerIds||Object.fromEntries(Object.entries(job.stagePartners||{}).map(([stage,id])=>[stage,[id]]));result.customerId=job.customerId??job.data?.customer?.id??null;if(job.service==='EXPRESS')result.courierRefs=d.courierRefs||[];if(job.mode==='ROAD')result.dispatchRows=d.dispatchRows||[];result.trucks=d.trucks||[];result.containers=d.containers||[];result.packages=d.packages||[];return result;
}

// The first reading is stored in FILE checks. Rechecks only store differences.
// Keep each pair with its source BL, including when only one field changed.
export function reviewedSailings(job,reviews=[]){
 if(job.mode!=='SEA')return [];
 const choices=[];
 for(const bill of job.bills||[]){
  const review=reviews.find(row=>row.billId===bill.id&&!row.stale&&row.status==='READY'&&row.snapshot?.fileId&&!row.snapshot.targetType);
  const fields={};
  for(const key of ['vessel','voyage']){
   const reread=review?.result?.findings?.find(f=>f.source==='REREAD'&&f.field===key);
   const initial=review?.snapshot.checks?.find(c=>c.source==='FILE'&&c.field===key);
   const text=String(reread?.expected??initial?.expected??bill.data?.[key]??'').trim();
   if(!text||key==='voyage'&&text.toUpperCase()===bill.number?.trim().toUpperCase())continue;
   fields[key]=text;
  }
  if(review||bill.data?.sourceImportId){
   const pair=fields.vessel?.match(/^(.+?)(?:\s*\/\s*|\s+)(?:V(?:OY)?\.\s*)?([A-Z0-9-]*\d[A-Z0-9-]*)$/i);
   const voyage=fields.voyage?.replace(/^V(?:OY(?:AGE)?)?\.\s*/i,'').toUpperCase();
   if(pair&&/[A-Z]/i.test(pair[1])&&pair[2].toUpperCase()!==bill.number?.toUpperCase()&&
      (voyage===pair[2].toUpperCase()||(!voyage&&/^\d{3,6}[NSEW]$/i.test(pair[2])))){
    fields.vessel=pair[1];fields.voyage=voyage||pair[2];
   }
  }
  if(Object.keys(fields).length)choices.push({id:bill.id,number:bill.number,fields});
 }
 return choices;
}
