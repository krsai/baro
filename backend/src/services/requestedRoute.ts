import {createHttpError} from '../utils/http';
import {parseRouteStops,stopsFitRoute} from './shippingRouteStops';

// The request snapshot carries only choices made by the requester.
export function requestedRoute(scope:any, mode:string, terminalRoute:boolean) {
 const result:any={start:scope.start,end:scope.end};
 for(const [key,anchor] of [['startPoint','ORIGIN_TERMINAL'],['endPoint','DESTINATION_TERMINAL']] as const)if(scope[key]!=null){
  if(mode!=='SEA'||!terminalRoute||scope[key]!=='MAIN_CARRIAGE'||scope[key==='startPoint'?'start':'end']!==anchor)throw createHttpError(400,'TRANSPORT_INVALID');
  result[key]=scope[key];
 }
 if(scope.stops!==undefined){
  result.stops=parseRouteStops(scope.stops);
  if(!stopsFitRoute(result.stops,scope,terminalRoute))throw createHttpError(400,'TRANSPORT_INVALID');
 }
 for(const side of ['origin','destination']){
  const facility=side+'Facility', fees=side+'Fees';
  const payer=side+'Payer';
  if(scope[payer]!=null){
   if(!terminalRoute||!['SELLER','BUYER','CUSTOMER','OTHER'].includes(scope[payer]))throw createHttpError(400,'TRANSPORT_INVALID');
   result[payer]=scope[payer];
  }
  if(scope[facility]!=null){
   if(mode!=='SEA'||!['CFS','CY'].includes(scope[facility]))throw createHttpError(400,'TRANSPORT_INVALID');
   result[facility]=scope[facility];
  }
  for(const key of [fees,side+'Customs'])if(scope[key]!=null){
   if(!terminalRoute||!['INCLUDED','EXCLUDED'].includes(scope[key]))throw createHttpError(400,'TRANSPORT_INVALID');
   result[key]=scope[key];
  }
 }
 if(scope.packing!=null){
  if(typeof scope.packing!=='boolean')throw createHttpError(400,'TRANSPORT_INVALID');
  result.packing=scope.packing;
  if(scope.packing && scope.packingPlace!=null){
   if(typeof scope.packingPlace!=='string'||scope.packingPlace.length>300)throw createHttpError(400,'TRANSPORT_INVALID');
   result.packingPlace=scope.packingPlace;
  }
 }
 return result;
}
