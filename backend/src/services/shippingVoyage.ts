import {billPortLabels} from './billPortLabels';
import {createHttpError} from '../utils/http';
import {canonicalBillUnit} from './shippingBillComparison';
import {sumBillAmounts} from './shippingBillReviewTotals';
import {shippingWorkData} from './shippingWorkData';

const fields=['vessel','voyage'];
const clean=(value:any)=>String(value??'').trim().replace(/\s+/g,' ');
const identity=(key:string,value:any)=>clean(value).toUpperCase().replace(key==='voyage'?/^V(?:OY(?:AGE)?)?\.\s*/:/^M\/V\s+/,'');
// Legacy imports sometimes copied the BL number into the voyage field.
// Keep the source intact but do not use that placeholder as sailing evidence.
export function billSailing(bill:any){
 const data=bill.data;
 if(!data?.sourceImportId)return data;
 const wrongNumber=clean(bill.number)&&identity('voyage',data.voyage)===clean(bill.number).toUpperCase();
 const voyage=wrongNumber?'':identity('voyage',data.voyage);
 const pair=clean(data.vessel).match(/^(.+?)(?:\s*\/\s*|\s+)(?:V(?:OY)?\.\s*)?([A-Z0-9-]*\d[A-Z0-9-]*)$/i);
 // Preserve numeric vessel names and never replace a conflicting explicit voyage.
 if(pair&&/[A-Z]/i.test(pair[1]!)&&pair[2]!.toUpperCase()!==clean(bill.number).toUpperCase()&&
    (voyage===pair[2]!.toUpperCase()||(!voyage&&/^\d{3,6}[NSEW]$/i.test(pair[2]!)))){
  return {...data,vessel:pair[1],voyage:voyage||pair[2]};
 }
 return wrongNumber?{...data,voyage:''}:data;
}
const sides=['origin','destination'] as const;
const countryName=(value:string)=>value.replace(/^(?:KR|SOUTH KOREA|REPUBLIC OF KOREA|KOREA, REPUBLIC OF)$/,'KOREA').replace(/^(?:VN|VIET NAM)$/,'VIETNAM');
function port(value:any,selected?:string){
 const text=clean(value).normalize('NFKC').toUpperCase();
 const suffix=/\(([A-Z]{2}[A-Z0-9]{3})\)(?:\s+-.*)?$/.exec(text);
 const code=clean(selected||suffix?.[1]).toUpperCase();
 const label=(suffix?text.slice(0,suffix.index):text).trim();
 const [name='',...country]=label.split(/\s*,\s*/);
 return {code,name:name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/Đ/g,'D').replace(/\s/g,''),country:countryName(country.join(', '))};
}
type Port=ReturnType<typeof port>;
function differentPort(a:Port,b:Port){
 if(a.code&&b.code)return a.code!==b.code;
 if((a.code&&a.code===b.name)||(b.code&&b.code===a.name))return false;
 if(!a.name||!b.name)return false;
 if(a.country&&b.country&&a.country!==b.country)return true;
 if(a.name===b.name)return false;
 const alias=(name:string)=>name==='KWANGYANG'?'GWANGYANG':name;
 return !((a.code==='KRKAN'||b.code==='KRKAN'||a.country==='KOREA'&&b.country==='KOREA')&&
  ![a.code,b.code].includes('KRKWA')&&alias(a.name)===alias(b.name));
}

// A job's origin/destination may be door addresses. Only terminal locations are ports.
function jobSailing(job:any){
 const work=shippingWorkData(job.data||{});
 const source:any={vessel:work.vessel,voyage:work.voyage};
 for(const side of sides){
  const node=side==='origin'?'ORIGIN_TERMINAL':'DESTINATION_TERMINAL';
  source[side+'PortCode']=work[side+'PortCode']||job[side+'PortCode'];
  source[side]=job.billPorts?.[side]||work.routeLocations?.[node]||'';
 }
 return source;
}

function routePorts(rows:any[],side:typeof sides[number]){
 const ports=rows.map(row=>port(row?.[side],row?.[side+'PortCode']));
 // Resolve a bare code only against a known selection or explicit name/code pair.
 const named=new Map<string,Port>();
 for(const item of ports)if(item.code&&item.name&&item.name!==item.code&&!named.has(item.code))named.set(item.code,item);
 return ports.map(item=>!item.code&&!item.country?named.get(item.name)??item:item);
}
function portMismatch(data:any,sources:any[]){
 return sides.some(side=>{
  const ports=routePorts([data,...sources],side);
  return ports.slice(1).some(other=>differentPort(ports[0]!,other));
 });
}

export async function assertJobSailing(db:any,job:any,bills:any[],fields:any){
 const route=jobSailing({...job,billPorts:await billPortLabels(db,job)});
 const changes:any={vessel:fields.vessel,voyage:fields.voyage};
 for(const side of sides)if(fields.routeLocations||Object.hasOwn(fields,side+'PortCode')){
  changes[side]=route[side];changes[side+'PortCode']=route[side+'PortCode'];
 }
 if(sailingMismatch(changes,bills.map(billSailing)))throw createHttpError(409,'FREIGHT_VOYAGE_MISMATCH');
}

export function sailingChanged(before:any,after:any){
 return sides.some(key=>clean(before?.[key])!==clean(after?.[key]))||fields.some(key=>identity(key,before?.[key])!==identity(key,after?.[key]));
}
export function sailingMismatch(data:any,sources:any[]){
 return portMismatch(data,sources)||fields.some(key=>{
  const value=identity(key,data?.[key]);
  return value&&sources.some(source=>identity(key,source?.[key])&&identity(key,source[key])!==value);
 });
}

export async function assertSailing(db:any,job:any,bills:any[],candidate:any,excludeId?:string){
 if(job.mode!=='SEA')return;
 const route=jobSailing({...job,billPorts:await billPortLabels(db,job)});
 const sources=[route,...bills.filter(b=>!excludeId||b.id!==excludeId).map(billSailing)];
 if(sailingMismatch(candidate,sources))throw createHttpError(409,'FREIGHT_VOYAGE_MISMATCH');
}

// Use each linked House once. Never attribute an entire shared Master to a single job.
export function seaVoyage(job:any,bills:any[]){
 if(job.mode!=='SEA'||!bills.length)return null;
 const sources=[jobSailing(job),...bills.map(billSailing)];
 const conflicts:string[]=[];
 for(const side of sides){
  const ports=routePorts(sources,side);
  if(ports.some((item,index)=>ports.some((other,j)=>j<index&&differentPort(item,other))))conflicts.push(side);
 }
 const values=agreedSailingFields(sources,conflicts);
 if(conflicts.length)return {...values,conflict:true,conflicts};
 const houses=bills.filter(b=>b.kind==='HOUSE'),masters=bills.filter(b=>b.kind==='MASTER');
 const cargo:any[]=[];
 let incomplete=false;
 for(const master of masters){
  const children=houses.filter(h=>h.masterId===master.id);
  if(children.length)cargo.push(...children);
  else if(master.linkedJobCount>1)incomplete=true;
  else cargo.push(master);
 }
 if(!masters.length)cargo.push(...houses);
 else if(houses.some(h=>!masters.some(m=>m.id===h.masterId)))incomplete=true;
 const units=new Map<string,any[]>();
 for(const bill of cargo){
  const unit=canonicalBillUnit(bill.data?.unit,bill.data?.quantity);
  if(!unit){incomplete=true;continue;}
  if(!units.has(unit))units.set(unit,[]);
  units.get(unit)!.push(bill);
 }
 const packages=[...units].map(([unit,rows])=>({unit,quantity:sumBillAmounts(rows,'quantity')}));
 return {...values,incomplete,numbers:cargo.map(b=>b.number),packages,
  weightKg:sumBillAmounts(cargo,'weightKg'),cbm:sumBillAmounts(cargo,'cbm')};
}

export function agreedSailingFields(sources:any[],conflicts:string[]=[]){
 const values:Record<string,string>={};
 for(const field of fields){
  const known=sources.map(data=>clean(data?.[field])).filter(Boolean);
  if(new Set(known.map(value=>identity(field,value))).size>1)conflicts.push(field);
  else if(known.length)values[field]=known[0]!;
 }
 return values;
}
