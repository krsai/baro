import {createHttpError} from '../utils/http';
import {canonicalBillUnit} from './shippingBillComparison';
import {sumBillAmounts} from './shippingBillReviewTotals';
import {shippingWorkData} from './shippingWorkData';

const fields=['vessel','voyage'];
const clean=(value:any)=>String(value??'').trim().replace(/\s+/g,' ');
const identity=(key:string,value:any)=>clean(value).toUpperCase().replace(key==='voyage'?/^V(?:OY(?:AGE)?)?\.\s*/:/^M\/V\s+/,'');
export function sailingChanged(before:any,after:any){
 return fields.some(key=>identity(key,before?.[key])!==identity(key,after?.[key]));
}
export function sailingMismatch(data:any,sources:any[]){
 return fields.some(key=>{
  const value=identity(key,data?.[key]);
  return value&&sources.some(source=>identity(key,source?.[key])&&identity(key,source[key])!==value);
 });
}

export function assertSailing(job:any,bills:any[],candidate:any,excludeId?:string){
 if(job.mode!=='SEA')return;
 const sources=[shippingWorkData(job.data),...bills.filter(b=>b.id!==excludeId).map(b=>b.data)];
 if(sailingMismatch(candidate,sources))throw createHttpError(409,'FREIGHT_VOYAGE_MISMATCH');
}

// Use each linked House once. Never attribute an entire shared Master to a single job.
export function seaVoyage(job:any,bills:any[]){
 if(job.mode!=='SEA'||!bills.length)return null;
 const sources=[shippingWorkData(job.data),...bills.map(b=>b.data)];
 const values:Record<string,string>={};
 for(const field of fields){
  const known=sources.map(data=>clean(data?.[field])).filter(Boolean);
  if(new Set(known.map(value=>identity(field,value))).size>1)return {conflict:true};
  values[field]=known[0]||'';
 }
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
