import {createHttpError} from '../utils/http';

type RouteStop = {
 id:string, after:string, kind:string, place:string,
 pickup?:'CUSTOMER_DELIVERS', arrangedBy?:'CUSTOMER'|'FORWARDER'
};
const doors = ['ORIGIN_DOOR','DESTINATION_DOOR'];
const terminals = ['ORIGIN_DOOR','ORIGIN_TERMINAL','DESTINATION_TERMINAL','DESTINATION_DOOR'];
const invalid = ():never => { throw createHttpError(400,'TRANSPORT_INVALID'); };

// Read/print projections keep legacy stops. Only a real write rejects new or
// changed ground facilities between the departure and arrival sea ports.
export function assertLogicalRouteStops(stops:RouteStop[]|undefined,mode:string,previous:RouteStop[]=[]){
 if(mode!=='SEA')return;
 if(stops!==undefined&&!Array.isArray(stops))invalid();
 for(const stop of stops||[]){
  if(!stop||typeof stop!=='object')invalid();
  if(stop.after==='ORIGIN_TERMINAL'&&['PACKING_CENTER','CFS'].includes(stop.kind)&&!(Array.isArray(previous)?previous:[]).some(old=>['id','after','kind','place','pickup','arrangedBy'].every(key=>(old as any)[key]===(stop as any)[key])))invalid();
 }
}

export function hasNamedOriginPickup(scope:{start?:string,stops?:RouteStop[]}|undefined):boolean {
 return scope?.start==='ORIGIN_DOOR' && Array.isArray(scope.stops) &&
  scope.stops.some(stop=>stop?.after==='ORIGIN_DOOR' && stop.pickup==='CUSTOMER_DELIVERS' &&
   typeof stop.place==='string' && Boolean(stop.place.trim()));
}

export function parseRouteStops(input:unknown):RouteStop[] {
 if (!Array.isArray(input) || input.length>50) return invalid();
 const ids = new Set<string>();
 let hasPickup = false;
 return input.map(row=>{
  if (!row || typeof row!=='object' || Array.isArray(row) ||
      Object.keys(row).some(key=>!['id','after','kind','place','pickup','arrangedBy'].includes(key))) return invalid();
  if (typeof row.id!=='string' || !/^[A-Za-z0-9_-]{1,80}$/.test(row.id) || ids.has(row.id)) return invalid();
  if (!terminals.includes(row.after) || !['PACKING_CENTER','CFS','OTHER'].includes(row.kind)) return invalid();
  if (typeof row.place!=='string' || row.place.length>300) return invalid();
  if (row.pickup!==undefined) {
   if (row.pickup!=='CUSTOMER_DELIVERS' || hasPickup) return invalid();
   hasPickup = true;
  }
  if (row.arrangedBy!==undefined && !['CUSTOMER','FORWARDER'].includes(row.arrangedBy)) return invalid();
  ids.add(row.id);
  return {id:row.id,after:row.after,kind:row.kind,place:row.place.trim(),
   ...(row.pickup ? {pickup:row.pickup} : {}), ...(row.arrangedBy ? {arrangedBy:row.arrangedBy} : {})};
 });
}

export function stopsFitRoute(stops:RouteStop[], scope:{start:string,end:string}|undefined, terminalRoute:boolean) {
 const nodes = terminalRoute ? terminals : doors;
 const start = scope ? nodes.indexOf(scope.start) : 0;
 const end = scope ? nodes.indexOf(scope.end) : nodes.length-1;
 return stops.every(stop=>{
  const anchor = nodes.indexOf(stop.after);
  return start>=0 && anchor>=start && anchor<end;
 });
}

// Older request editors omit stops even when editing only cargo or contact data.
export function inheritRouteStops(scope:any,previous:any) {
 if(scope && scope.stops===undefined && previous?.stops!==undefined)return {...scope,stops:previous.stops};
 return scope;
}
