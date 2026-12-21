import {createHttpError} from '../utils/http';
import {hasNamedOriginPickup} from './shippingRouteStops';
export function shippingRouteFields(data:any,mode:string){
 if(data.routeLocations===undefined&&data.routeLocationDetails===undefined)return {};
 const fail=():never=>{throw createHttpError(400,'SHIPPING_ROUTE_REQUIRED');};
 const expressDoors=mode==='AIR'&&data.transportService==='EXPRESS'&&data.workScope?.start==='ORIGIN_DOOR'&&data.workScope?.end==='DESTINATION_DOOR';
 const nodes=mode==='ROAD'||expressDoors?['ORIGIN_DOOR','DESTINATION_DOOR']:['ORIGIN_DOOR','ORIGIN_TERMINAL','DESTINATION_TERMINAL','DESTINATION_DOOR'];
 const storedNodes=mode==='ROAD'?nodes:['ORIGIN_DOOR','ORIGIN_TERMINAL','DESTINATION_TERMINAL','DESTINATION_DOOR'];
 if(!data.routeLocations||typeof data.routeLocations!=='object'||Array.isArray(data.routeLocations))fail();
 const locations:any={};
 for(const node of storedNodes)if(data.routeLocations[node]!==undefined){const v=data.routeLocations[node];if(typeof v!=='string'||v.length>160)fail();locations[node]=v.trim();}
 const start=nodes.indexOf(data.workScope?.start),end=nodes.indexOf(data.workScope?.end);if(start<0||end<=start)fail();
 const optionalDoor=hasNamedOriginPickup(data.workScope);
 if(optionalDoor&&locations.ORIGIN_DOOR===undefined&&data.origin){
  if(typeof data.origin!=='string'||data.origin.length>160)fail();
  locations.ORIGIN_DOOR=data.origin.trim();
 }
 for(const node of [nodes[start]!,nodes[end]!]){
  if(node==='ORIGIN_DOOR'&&optionalDoor)continue;
  if(!locations[node]||(mode==='SEA'&&node.endsWith('TERMINAL')&&!data[node==='ORIGIN_TERMINAL'?'originPortCode':'destinationPortCode']))fail();
 }
 if(mode==='SEA')for(const [node,key] of [['ORIGIN_TERMINAL','originPortCode'],['DESTINATION_TERMINAL','destinationPortCode']] as const){
  if(nodes.slice(start,end+1).includes(node)&&Boolean(locations[node])!==Boolean(data[key]))fail();
 }
 const details:any={};
 if(data.routeLocationDetails!==undefined){
  if(!data.routeLocationDetails||typeof data.routeLocationDetails!=='object'||Array.isArray(data.routeLocationDetails))fail();
  for(const node of storedNodes)if(data.routeLocationDetails[node]!==undefined){
   const source=data.routeLocationDetails[node];if(!source||typeof source!=='object'||Array.isArray(source))fail();
   const contact:any={};for(const [key,max]of Object.entries({label:200,contactName:320,phone:320})){
    const value=source[key]??'';if(typeof value!=='string'||value.length>max)fail();contact[key]=value.trim();
   }
   if(source.country){if(!['KR','VN'].includes(source.country))fail();contact.country=source.country;}
   if(source.address!==undefined){if(typeof source.address!=='string'||source.address.length>1000)fail();contact.address=source.address.trim();}
   details[node]=contact;
  }
 }
 return {routeLocations:locations,...(data.routeLocationDetails===undefined?{}:{routeLocationDetails:details}),origin:locations[nodes[start]!]||'',destination:locations[nodes[end]!]};
}
