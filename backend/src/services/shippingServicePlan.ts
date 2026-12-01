import {createHttpError} from '../utils/http';
import {assertShippingEnglish} from './shippingEnglish';

const serviceKeys=['pickup','originHandling','exportCustoms','mainCarriage','destinationHandling','importCustoms','delivery','insurance'];
const fail=():never=>{throw createHttpError(400,'SHIPPING_SERVICE_PLAN_INVALID');};
const object=(value:any)=>value&&typeof value==='object'&&!Array.isArray(value);
const member=(value:any,choices:string[])=>typeof value==='string'&&choices.includes(value)?value:fail();

// Internal planning only: no counterparty IDs, monetary entries or public snapshot fields.
export function shippingServicePlan(value:any,previous:any={}){
 if(!object(value)||value.version!==1||Object.keys(value).some(key=>!['version','originTerminal','destinationTerminal','originFacility','destinationFacility','services','incotermsVersion'].includes(key)))fail();
 const result:any={version:1};
 for(const key of ['originTerminal','destinationTerminal'])if(value[key]!==undefined)result[key]=member(value[key],['UNCONFIRMED','CY','CFS','TERMINAL']);
 for(const key of ['originFacility','destinationFacility'])if(value[key]!==undefined){
  const facility=value[key];if(!object(facility)||Object.keys(facility).some(field=>!['name','address'].includes(field)))fail();
  result[key]={};for(const field of ['name','address'])if(facility[field]!==undefined){if(typeof facility[field]!=='string'||facility[field].length>(field==='name'?200:500))fail();result[key][field]=facility[field].trim();}
  assertShippingEnglish(result[key],previous?.[key],['name','address']);
 }
 if(value.incotermsVersion!==undefined)result.incotermsVersion=member(value.incotermsVersion,['','2020','2010']);
 if(value.services!==undefined){
  if(!object(value.services)||Object.keys(value.services).some(key=>!serviceKeys.includes(key)))fail();
  result.services={};
  for(const [key,row] of Object.entries<any>(value.services)){
   if(!object(row)||Object.keys(row).some(field=>!['scope','quote','bearer','settlement'].includes(field)))fail();
   result.services[key]={};
   for(const [field,choices] of Object.entries({settlement:['INCLUDED','EXCLUDED'],scope:['UNCONFIRMED','OUR_SCOPE','NOT_OUR_SCOPE'],quote:['UNCONFIRMED','INCLUDED','EXTRA','EXCLUDED'],bearer:['UNCONFIRMED','SELLER','BUYER','CUSTOMER','OTHER']}))if(row[field]!==undefined)result.services[key][field]=member(row[field],choices);
  }
 }
 return result;
}
