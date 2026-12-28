import {billPortLabel} from '../utils/billPortLabel';
import {isDeepStrictEqual} from 'node:util';
import {billPortLabels} from './billPortLabels';
import {randomUUID} from 'node:crypto';
import {shippingWorkData} from './shippingWorkData';

// Explicit business fields only. Document identity, release, money and snapshots
// never participate in field propagation. Different values remain document edits.
export const sharedFields=['shipper','consignee','notify','vessel','voyage','etd','eta','origin','destination','placeOfReceipt','placeOfDelivery','cargo','marks','quantity','unit','weightKg','cbm','cbmFormula','freightTerms','incoterms','billTo','containers'];
const totals=new Set(['quantity','unit','weightKg','cbm','cbmFormula']);
const publicFields=[...sharedFields,'containerCount','containerType','plannedDate','routeLocations','routeLocationDetails','originPortCode','destinationPortCode','workScope','shipperParty','consigneeParty','notifyParty','notifySameAsConsignee'];
const equal=(a:any,b:any)=>isDeepStrictEqual(a??'',b??'');
const sameShared=(key:string,a:any,b:any)=>['origin','destination'].includes(key)&&typeof a==='string'&&typeof b==='string'?billPortLabel(a)===billPortLabel(b):equal(a,b);
const copy=(v:any)=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
export const partyBlock=(p:any)=>p?[p.name,p.address,[p.contactName,p.phone,p.email].filter(Boolean).join(' / ')].filter(Boolean).join('\n'):'';

function updatePartyAddress(data:any,role:string){
 const p=data[role+'Party'],block=data[role];if(!p?.name||typeof block!=='string')return;
 const prefix=p.name+'\n',contact=[p.contactName,p.phone,p.email].filter(Boolean).join(' / '),suffix=contact?'\n'+contact:'';
 if(block.startsWith(prefix)&&(!suffix||block.endsWith(suffix))){const address=block.slice(prefix.length,suffix?-suffix.length:undefined);data[role+'Party']={...p,address};}
}

// SR and work forms share current business values; the request revision history
// and saved output copies remain append-only. Foreign-owned SRs are untouched.
export function prepareSharedJob(before:any,next:any,source:'WORK'|'SR'='WORK'){
 const data=copy(next),old=source==='WORK'?shippingWorkData(before.data||{}):before.data||{},now=source==='WORK'?shippingWorkData(data):data;
 if(source==='SR'){
  if(before.data?.ownStagePartners!==undefined)data.ownStagePartners=copy(before.data.ownStagePartners);
  else delete data.ownStagePartners;
 }
 for(const key of sharedFields)if(!Object.hasOwn(data,key)&&old[key]!==undefined)data[key]=copy(old[key]);
 if(source==='SR'&&!equal(old.cbm,data.cbm)&&!Object.hasOwn(next,'cbmFormula'))data.cbmFormula='';
 const working={...(before.data?.workDetails||{}),...(data.workDetails||{})};
 for(const key of sharedFields){
  if(!equal(old[key],now[key])){if(now[key]!==undefined)data[key]=copy(now[key]);if(Object.hasOwn(working,key)&&(source==='WORK'||equal(working[key],old[key])))working[key]=copy(now[key]);}
 }
 for(const role of ['shipper','consignee','notify']){
  if(source==='SR'&&!equal(before.data?.[role+'Party'],data[role+'Party'])){
   const actual=role==='notify'&&data.notifySameAsConsignee?'consignee':role;
   if(data[actual+'Party'])data[role]=partyBlock(data[actual+'Party']);
   if(Object.hasOwn(working,role)&&equal(working[role],partyBlock(before.data?.[role+'Party'])||before.data?.[role]))working[role]=data[role];
  }
  if(source==='WORK'&&!equal(old[role],now[role]))updatePartyAddress(data,role);
 }
 if(source==='SR'&&Object.hasOwn(working,'routeStops')&&!equal(before.data?.workScope,data.workScope)&&data.workScope)working.routeStops=copy(data.workScope.stops??[]);
 if(Object.keys(working).length)data.workDetails=working;
 if(!equal(old.containers,now.containers)&&Array.isArray(data.containers)){
  data.containerCount=String(data.containers.reduce((n:number,c:any)=>n+Number(c.count),0));
  data.containerType=data.containers.map((c:any)=>c.size+c.type).join(', ');
 }
 const request=copy(before.requestSnapshot);
 if(request&&(before.requestCreatedByOrgId??before.orgId)===before.orgId){
  for(const key of publicFields)if(!equal(before.data?.[key],data[key])&&data[key]!==undefined)request.data[key]=key.endsWith('Party')&&data[key]?Object.fromEntries(['name','address','contactName','phone','email'].filter(k=>data[key][k]!==undefined).map(k=>[k,data[key][k]])):copy(data[key]);
 }
 return {data,requestSnapshot:request};
}

export function sharedBillSource(job:any){
 const d=shippingWorkData(job.data||{}),result:any={};
 for(const key of sharedFields)if(d[key]!==undefined)result[key]=copy(d[key]);
 result.billTo=d.billTo||d.customer?.name||'';
 for(const role of ['shipper','consignee','notify']){
  const actual=role==='notify'&&d.notifySameAsConsignee?'consignee':role;
  if(!Object.hasOwn(job.data?.workDetails||{},role)){
   if(actual!==role&&Object.hasOwn(job.data?.workDetails||{},actual))result[role]=copy(d[actual]||'');
   else if(d[actual+'Party'])result[role]=partyBlock(d[actual+'Party']);
  }
 }
 if(job.service!=='EXPRESS'&&['SEA','AIR'].includes(job.mode)){
  result.origin=job.billPorts?.origin||billPortLabel(d.routeLocations?.ORIGIN_TERMINAL||d.originPortCode||d.origin||'',d.originPortCode);
  result.destination=job.billPorts?.destination||billPortLabel(d.routeLocations?.DESTINATION_TERMINAL||d.destinationPortCode||d.destination||'',d.destinationPortCode);
  result.placeOfReceipt=d.placeOfReceipt||d.origin||'';result.placeOfDelivery=d.placeOfDelivery||d.destination||'';
 }
 return result;
}

async function audit(tx:any,orgId:number,actorId:number,entity:string,before:any,after:any){
 await tx.$executeRawUnsafe('INSERT INTO "FreightAudit"(id,"orgId",entity,"sourceId",version,"actorId","before","after") VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb)',randomUUID(),orgId,entity,after.id,after.version,actorId,JSON.stringify(before),JSON.stringify(after));
}
async function ownBills(tx:any,job:any){
 return tx.$queryRawUnsafe(`SELECT b.*, (SELECT count(*)::int FROM "FreightJobMaster" l WHERE l."masterBillId"=b.id AND l."orgId"=b."orgId" AND l."deletedAt" IS NULL) AS "linkedJobs" FROM "FreightBill" b WHERE b."orgId"=$1 AND b."jobId"=$2 AND b."deletedAt" IS NULL AND b.data->>'excludedFromJobAt' IS NULL AND NOT EXISTS(SELECT 1 FROM "FreightJobMaster" detached WHERE detached."orgId"=$1 AND detached."jobId"=$2 AND detached."masterBillId"=b.id AND detached."deletedAt" IS NOT NULL) ORDER BY b.id FOR UPDATE OF b`,job.orgId,job.id);
}
function allowed(bill:any,bills:any[],key:string){
 // With a House, shipment parties belong to the House; Master parties are
 // forwarders even when their text happens to match the shipment party.
 if(['shipper','consignee','notify'].includes(key)&&bill.kind==='MASTER'&&bills.some(b=>b.kind==='HOUSE'))return false;
 // A consolidated Master or a House allocation is not the shipment total.
 if(bill.kind==='MASTER'&&bill.linkedJobs>1)return false;
 if(key==='containers'&&bills.filter(b=>b.kind===bill.kind).length>1)return false;
 if(totals.has(key)&&(bills.filter(b=>b.kind==='HOUSE').length>1||bills.filter(b=>b.kind==='MASTER').length>1))return false;
 return true;
}
export async function syncBillsFromJob(tx:any,actorId:number,before:any,after:any,exclude?:string){
 const old=sharedBillSource({...before,billPorts:await billPortLabels(tx,before)}),next=sharedBillSource({...after,billPorts:await billPortLabels(tx,after)}),bills=await ownBills(tx,after);
 for(const bill of bills){
  if(bill.data?.sourceImportId)continue;
  if(bill.id===exclude)continue;const data={...bill.data};let changed=false;
  for(const key of sharedFields){
   if(!allowed(bill,bills,key)||equal(old[key],next[key])||next[key]===undefined)continue;
   if(data[key]===undefined||sameShared(key,data[key],old[key])){data[key]=copy(next[key]);changed=true;}
  }
  if(!changed)continue;
  const updated=(await tx.$queryRawUnsafe('UPDATE "FreightBill" SET data=$1::jsonb,version=version+1,"updatedByEmployeeId"=$2,"updatedAt"=CURRENT_TIMESTAMP WHERE id=$3 AND "orgId"=$4 RETURNING *',JSON.stringify(data),actorId,bill.id,after.orgId))[0];
  const {linkedJobs,...original}=bill;await audit(tx,after.orgId,actorId,'bill-shared-sync',original,updated);
 }
}


// A House allocation and its Master describe the same load. Never add both.
function loadRows(bills:any[]){
 const houses=bills.filter(b=>b.kind==='HOUSE');
 const selected=houses.length?houses:bills.filter(b=>b.kind==='MASTER'&&(b.linkedJobs??b.linkedJobCount??1)<=1);
 if(!selected.length||selected.some(b=>!b.data?.containers?.length))return [];
 return groupContainers(selected.flatMap(b=>b.data.containers));
}
function groupContainers(rows:any[]=[]){
 const groups=new Map<string,any>();
 for(const {size,type,count} of rows){
  if(!size||!type||!/^\d{1,8}$/.test(count)||!Number(count))return [];
  const key=size+type,sum=Number(groups.get(key)?.count||0)+Number(count);
  if(sum>999999)return [];
  groups.set(key,{size,type,count:String(sum)});
 }
 return [...groups.values()].sort((a,b)=>(a.size+a.type).localeCompare(b.size+b.type));
}
export function bookingDifference(job:any,bills:any[]){
 if(job.mode!=='SEA'||job.data.shipmentType==='LCL')return;
 const next=loadRows(bills),current=groupContainers(shippingWorkData(job.data).containers);
 if(!next.length||equal(next,current))return;
 return next;
}

async function syncBooking(tx:any,actorId:number,job:any,before:any,after:any,bills:any[]){
 const next=bookingDifference(job,bills);
 if(!next||job.data.outOfGauge||after.kind==='MASTER'&&bills.some(b=>b.kind==='HOUSE'))return job;
 const current=groupContainers(shippingWorkData(job.data).containers);
 const previous=bills.filter(b=>b.id!==after.id);
 if(before)previous.push({...before,linkedJobs:after.linkedJobs});
 // A separately booked total may already cover documents still to arrive.
 if(current.length&&!equal(current,loadRows(previous)))return job;
 // A manual form may have copied the entire booking as its default.
 if(!before&&!after.data.sourceImportId&&current.length&&equal(groupContainers(after.data.containers),current))return job;
 if(before&&(after.deletedAt||after.data?.excludedFromJobAt)&&!previous.some(b=>b.kind===after.kind))return job;
 const data={...job.data,containers:next,workDetails:{...job.data.workDetails,containers:next}};
 const prepared=prepareSharedJob(job,data);
 const [saved]=await tx.$queryRawUnsafe('UPDATE "FreightJob" SET data=$1::jsonb,"requestSnapshot"=$2::jsonb,version=version+1,"updatedByEmployeeId"=$3,"updatedAt"=CURRENT_TIMESTAMP WHERE id=$4 AND "orgId"=$5 RETURNING *',JSON.stringify(prepared.data),JSON.stringify(prepared.requestSnapshot),actorId,job.id,job.orgId);
 await audit(tx,job.orgId,actorId,'bill-job-shared-sync',job,saved);
 return saved;
}

export async function syncJobFromBill(tx:any,actorId:number,job:any,before:any,after:any){
 const bills=await ownBills(tx,job),bill=bills.find((b:any)=>b.id===after.id);
 if(after.jobId!==job.id||bill?.kind==='MASTER'&&bill.linkedJobs>1)return job;
 const excluded=after.deletedAt||after.data?.excludedFromJobAt;
 if(excluded||!before||after.data?.sourceImportId||bills.filter((b:any)=>b.kind===after.kind).length>1){
  if(excluded||!equal(before?.data?.containers,after.data?.containers))job=await syncBooking(tx,actorId,job,before,bill||after,bills);
  if(!bill||!before)return job;
 }
 const source=sharedBillSource({...job,billPorts:await billPortLabels(tx,job)}),data=copy(job.data),working={...data.workDetails};let changed=false;
 for(const key of sharedFields){
  if(key==='containers'&&(after.data?.sourceImportId||bill.kind==='MASTER'&&bills.some((b:any)=>b.kind==='HOUSE')))continue;
  if(!allowed(bill,bills,key)||equal(before.data?.[key],after.data?.[key])||after.data?.[key]===undefined)continue;
  // Never infer a party FK from a free-text company name or replace a forwarder
  // Master party with the customer's House party.
  if(before.data?.[key]!==undefined&&!sameShared(key,before.data[key],source[key]))continue;
  const value=copy(after.data[key]);
  if(['shipper','consignee','notify'].includes(key)&&String(value).split('\n')[0]!==String(source[key]).split('\n')[0])continue;
  if(['origin','destination'].includes(key)&&job.service!=='EXPRESS'&&['SEA','AIR'].includes(job.mode)){
   const codeKey=key==='origin'?'originPortCode':'destinationPortCode';
   // A free-text BL port edit cannot silently relabel a different saved port FK.
   // Actual port selection on the SR carries the verified code and propagates down.
   if(job.mode==='SEA'&&data[codeKey]&&!String(value).includes(data[codeKey]))continue;
   const node=key==='origin'?'ORIGIN_TERMINAL':'DESTINATION_TERMINAL';data.routeLocations={...data.routeLocations,[node]:value};
   if(data.workScope?.[key==='origin'?'start':'end']===node){data[key]=value;working[key]=value;}
  }else{data[key]=value;working[key]=value;}
  changed=true;
 }
 if(!changed)return job;
 data.workDetails=working;const prepared=prepareSharedJob(job,data);
 const saved=(await tx.$queryRawUnsafe('UPDATE "FreightJob" SET data=$1::jsonb,"requestSnapshot"=$2::jsonb,version=version+1,"updatedByEmployeeId"=$3,"updatedAt"=CURRENT_TIMESTAMP WHERE id=$4 AND "orgId"=$5 RETURNING *',JSON.stringify(prepared.data),JSON.stringify(prepared.requestSnapshot),actorId,job.id,job.orgId))[0];
 await audit(tx,job.orgId,actorId,'bill-job-shared-sync',job,saved);await syncBillsFromJob(tx,actorId,job,saved,after.id);return saved;
}
