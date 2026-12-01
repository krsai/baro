import {routeNodes} from '../constants/freightRouteScope.js';
export function effectivePickup(stops, confirmedOrigin) {
 return confirmedOrigin??stops?.find(stop=>stop.pickup==='CUSTOMER_DELIVERS');
}
export function mainCarriageScope(mode, service, scope, pickup=effectivePickup(scope?.stops)) {
 if(!['SEA','AIR','ROAD'].includes(mode))return null;
 const nodes=routeNodes(mode,service);
 const start=nodes.indexOf(scope?.start), end=nodes.indexOf(scope?.end);
 if(start<0||end<=start)return 'UNCONFIRMED';
 // Door-only routes have no terminal anchors for an intermediate pickup.
 const express=service==='EXPRESS'||mode==='ROAD';
 const first=nodes.indexOf(express?'ORIGIN_DOOR':'ORIGIN_TERMINAL');
 if(start>first||end<=first)return 'EXCLUDED';
 if(!pickup)return 'INCLUDED';
 const anchor=nodes.indexOf(pickup.after);
 if(express||anchor<0)return 'UNCONFIRMED';
 if(anchor===first)return 'PARTIAL';
 return anchor<first?'INCLUDED':'EXCLUDED';
}
export function hasNamedOriginPickup(scope){
 const pickup=effectivePickup(scope?.stops);
 return scope?.start==='ORIGIN_DOOR'&&pickup?.after==='ORIGIN_DOOR'&&Boolean(pickup.place?.trim());
}
export function routeLocations(data,mode){
 const result={...data.routeLocations};
 if(data.routeLocations&&result.ORIGIN_DOOR===undefined&&hasNamedOriginPickup(data.workScope)&&data.origin)
  result.ORIGIN_DOOR=data.origin;
 // Read legacy endpoints without rewriting the saved record on view.
 if(!data.routeLocations){
  if(data.workScope?.start)result[data.workScope.start]=data.origin||'';
  if(data.workScope?.end)result[data.workScope.end]=data.destination||'';
  if(mode==='SEA')for(const [node,key]of [['ORIGIN_TERMINAL','originPortCode'],['DESTINATION_TERMINAL','destinationPortCode']])if(data[key]&&!result[node])result[node]=data[key];
 }
 return result;
}
export function confirmedCarriageScope(mode,service,scope,stops,origin){
 if(!scope||(!Array.isArray(stops)&&!origin))return undefined;
 return mainCarriageScope(mode,service,scope,effectivePickup(stops??scope.stops,origin)??null);
}
export function routePatch(data,mode,scope,locations=routeLocations(data,mode)){
 return {workScope:scope,routeLocations:locations,origin:locations[scope.start]||'',destination:locations[scope.end]||'',...(mode!=='SEA'?{originPortCode:null,destinationPortCode:null}:{})};
}
export function routeComplete(data,mode){
 const nodes=routeNodes(mode,data.transportService),start=nodes.indexOf(data.workScope?.start),end=nodes.indexOf(data.workScope?.end),locations=routeLocations(data,mode);
 return start>=0&&end>start&&[nodes[start],nodes[end]].every(node=>{
  if(node==='ORIGIN_DOOR'&&hasNamedOriginPickup(data.workScope))return true;
  return locations[node]?.trim()&&(mode!=='SEA'||!node.endsWith('TERMINAL')||data[node==='ORIGIN_TERMINAL'?'originPortCode':'destinationPortCode']);
 });
}
