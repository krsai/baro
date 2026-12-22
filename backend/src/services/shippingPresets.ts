import {randomUUID} from 'node:crypto';
import {assertShippingEnglish} from './shippingEnglish';
import {createHttpError} from '../utils/http';
import {retryEditTransaction} from '../utils/editRevision';
import {scopedParty} from './freightOperations';
import {directoryShippingParty} from './shippingPartyDirectory';
import {shippingGeneralCustomerId} from './shippingGeneralCustomer';
import {normalizeStoredAddress} from './companyDocumentContact';
import {normalizeTextField} from '../utils/humanTextCase';
const fail=(code='SHIPPING_INVALID',status=400):never=>{throw createHttpError(status,code);};
const clean=(value:any,max:number)=>{if(typeof value!=='string'||value.length>max)fail();return value.trim();};
async function bucket(db:any,scope:any,customerId:number){
 if(!Number.isSafeInteger(customerId))fail();
 if(scope.org.type==='SERVICE')await scopedParty(db,scope.orgId,customerId);
 else if(customerId!==scope.orgId)fail('SHIPPING_ACCESS_DENIED',403);
}
export function presetFields(kind:string,value:any,partyId:number|null=null){
 if(!value||typeof value!=='object'||Array.isArray(value))fail();
 const keys=kind==='REQUESTER'?{name:200,phone:80}:kind==='PARTY'?{...(partyId==null?{name:200}:{}),address:1000,contactName:320,phone:320,email:320}:kind==='LOCATION'?{address:160,contactName:320,phone:320}:fail();
 const data:any={};for(const [key,max] of Object.entries(keys))data[key]=clean(value[key]??'',max);
 if(kind==='PARTY'&&value.businessNumber!==undefined)data.businessNumber=clean(value.businessNumber,80);
 if(kind==='LOCATION'&&!data.address)fail();
 if(value.country!==undefined&&value.country!==''){if(!['KR','VN'].includes(value.country))fail();data.country=value.country;}
 if(kind==='REQUESTER'&&(partyId!==null||!data.name||!/^\d{1,80}$/.test(data.phone)))fail();
 if(kind==='REQUESTER'&&value.address!==undefined)data.address=clean(value.address,1000);
 if(typeof data.address==='string')data.address=normalizeStoredAddress(data.address);
 if(typeof data.contactName==='string')data.contactName=normalizeTextField(data.contactName,'contactName');
 if(kind==='PARTY'&&partyId==null)data.name=data.name.toUpperCase();
 if(kind==='REQUESTER')data.name=normalizeTextField(data.name,'contactName');
 return data;
}
async function locationOwner(db:any,scope:any,customerId:number,value:any,create=false):Promise<{partyId:number|null,ownerPresetId:string|null}|null>{
 if(typeof value==='string'){if(value.length>4096)fail();try{value=JSON.parse(value);}catch{fail();}}
 if(!value||typeof value!=='object'||Array.isArray(value))fail();
 if(value.id!=null){
  if(!Number.isSafeInteger(value.id)||value.id<=0)fail();
  if(value.id!==scope.orgId)await scopedParty(db,scope.orgId,value.id).catch(async(error:any)=>{if(error.message!=='FREIGHT_PARTY_SCOPE')throw error;return directoryShippingParty(db,scope.orgId,value.id);});
  return {partyId:value.id,ownerPresetId:null};
 }
 if(value.presetId!=null){
  if(typeof value.presetId!=='string')fail();
  const rows=await db.$queryRawUnsafe('SELECT id FROM "ShippingPreset" WHERE id=$1 AND "orgId"=$2 AND "customerId"=$3 AND kind=\'PARTY\' AND "partyId" IS NULL AND "deletedAt" IS NULL',value.presetId,scope.orgId,customerId);
  if(!rows.length)fail('SHIPPING_ACCESS_DENIED',403);
  return {partyId:null,ownerPresetId:rows[0].id};
 }
 const data=presetFields('PARTY',value),fields=['name','businessNumber','address','contactName','phone','email','country'].filter(key=>value[key]!=null);
 if(!data.name)fail();
 const rows=await db.$queryRawUnsafe('SELECT id,data FROM "ShippingPreset" WHERE "orgId"=$1 AND "customerId"=$2 AND kind=\'PARTY\' AND "partyId" IS NULL AND "deletedAt" IS NULL',scope.orgId,customerId);
 const matches=rows.filter((row:any)=>fields.every(key=>String(row.data[key]||'').trim().toUpperCase()===String(data[key]||'').trim().toUpperCase()));
 if(matches.length>1)fail('SHIPPING_CHANGED',409);
 if(matches.length===1)return {partyId:null,ownerPresetId:matches[0].id};
 if(!create)return null;
 // Only an explicit facility save may register its previously unsaved party.
 const saved=await writeShippingPreset(db,scope,{id:randomUUID(),customerId,kind:'PARTY',label:data.name,data},false);
 return {partyId:null,ownerPresetId:saved.id};
}
export async function listShippingPresets(db:any,scope:any,customerId:number,kind:string,owner?:any){
 await bucket(db,scope,customerId);if(!['PARTY','LOCATION','REQUESTER'].includes(kind))fail();
 if(kind==='REQUESTER'&&(scope.org.type!=='SERVICE'||await shippingGeneralCustomerId(db,scope.orgId)!==customerId))fail('SHIPPING_ACCESS_DENIED',403);
 if(kind==='LOCATION'&&owner!==undefined){
  const target=await locationOwner(db,scope,customerId,owner);if(!target)return [];
  return db.$queryRawUnsafe('SELECT id,label,kind,data,"partyId","ownerPresetId",version FROM "ShippingPreset" WHERE "orgId"=$1 AND "customerId"=$2 AND kind=$3 AND "deletedAt" IS NULL AND "partyId" IS NOT DISTINCT FROM $4::int AND "ownerPresetId" IS NOT DISTINCT FROM $5::text ORDER BY label,id',scope.orgId,customerId,kind,target.partyId,target.ownerPresetId);
 }
 return db.$queryRawUnsafe('SELECT id,label,kind,data,"partyId","ownerPresetId",version FROM "ShippingPreset" WHERE "orgId"=$1 AND "customerId"=$2 AND kind=$3 AND "deletedAt" IS NULL ORDER BY label,id',scope.orgId,customerId,kind);
}
export async function saveShippingPreset(db:any,scope:any,input:any,remove=false){
 return retryEditTransaction(db,(tx:any)=>writeShippingPreset(tx,scope,input,remove));
}
async function writeShippingPreset(tx:any,scope:any,input:any,remove:boolean):Promise<any>{
  await bucket(tx,scope,input.customerId);
  if(typeof input.id!=='string'||!/^[-\w]{8,80}$/.test(input.id))fail();
  await tx.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR UPDATE',scope.orgId);
  const old=(await tx.$queryRawUnsafe('SELECT * FROM "ShippingPreset" WHERE id=$1',input.id))[0];
  if(old&&(old.orgId!==scope.orgId||old.customerId!==input.customerId))fail('SHIPPING_NOT_FOUND',404);
  if(remove&&!old)fail('SHIPPING_NOT_FOUND',404);
  if(remove&&old.deletedAt)return {id:old.id,version:old.version};
  if(remove&&old.kind==='PARTY'&&(await tx.$queryRawUnsafe('SELECT id FROM "ShippingPreset" WHERE "ownerPresetId"=$1 AND "deletedAt" IS NULL LIMIT 1',old.id)).length)fail('SHIPPING_LOCATION_OWNER_IN_USE',409);
  const owner=!remove&&input.kind==='LOCATION'&&input.locationOwner!==undefined?await locationOwner(tx,scope,input.customerId,input.locationOwner,true):null;
  const partyId=owner?owner.partyId:remove?old.partyId:input.partyId??null;
  const ownerPresetId=owner?owner.ownerPresetId:old?.ownerPresetId??null;
  if(old?.kind==='LOCATION'&&(old.partyId!=null||old.ownerPresetId!=null)&&(old.partyId!==partyId||old.ownerPresetId!==ownerPresetId))fail('SHIPPING_CHANGED',409);
  if(partyId!=null){if(!Number.isSafeInteger(partyId))fail();if(partyId!==scope.orgId)await scopedParty(tx,scope.orgId,partyId).catch(async(error:any)=>{if(error.message!=='FREIGHT_PARTY_SCOPE'||(remove?old.kind:input.kind)!=='LOCATION')throw error;return directoryShippingParty(tx,scope.orgId,partyId);});}
  const kind=remove?old.kind:input.kind,data=remove?old.data:presetFields(kind,input.data,partyId),rawLabel=remove?old.label:clean(input.label,200),label=!remove&&kind==='REQUESTER'?normalizeTextField(rawLabel,'contactName'):!remove&&kind==='PARTY'&&partyId==null?data.name:rawLabel;
  if(kind==='REQUESTER'&&(scope.org.type!=='SERVICE'||await shippingGeneralCustomerId(tx,scope.orgId)!==input.customerId))fail('SHIPPING_ACCESS_DENIED',403);
  if(!label)fail();
  if(!remove){assertShippingEnglish(data,old?.data);assertShippingEnglish({label},{label:old?.label},['label']);}
  if(!remove&&old&&!old.deletedAt&&old.partyId===partyId&&old.ownerPresetId===ownerPresetId&&old.kind===kind&&old.label===label&&JSON.stringify(presetFields(kind,old.data,partyId))===JSON.stringify(data)&&Object.keys(data).every(key=>old.data[key]===data[key]))return old;
  // New local IDs from a document/registered-address copy are not new addresses.
  // The owning-company row lock above serializes simultaneous identical adds.
  if(!remove&&!old&&kind==='LOCATION'){
   const key=(title:string,details:any)=>JSON.stringify([title,...['address','contactName','phone','country'].map(field=>details[field]||'')].map(value=>String(value).trim().replace(/\s+/g,' ').toLowerCase()));
   const existing=await listShippingPresets(tx,scope,input.customerId,'LOCATION');
   const same=existing.find((row:any)=>row.partyId===partyId&&row.ownerPresetId===ownerPresetId&&key(row.label,presetFields('LOCATION',row.data))===key(label,data));
   if(same)return same;
  }
  if(old&&(old.deletedAt||old.version!==input.version))fail('SHIPPING_CHANGED',409);
  const rows=old?await tx.$queryRawUnsafe('UPDATE "ShippingPreset" SET label=$1,data=$2::jsonb,"deletedAt"=$3,version=version+1,"updatedByEmployeeId"=$4,"updatedAt"=CURRENT_TIMESTAMP,"partyId"=$6,"ownerPresetId"=$7 WHERE id=$5 RETURNING *',label,JSON.stringify(data),remove?new Date():null,scope.actorId,input.id,partyId,ownerPresetId):await tx.$queryRawUnsafe('INSERT INTO "ShippingPreset"(id,"orgId","customerId",kind,label,data,"partyId","createdByEmployeeId","updatedByEmployeeId","ownerPresetId") VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$8,$9) RETURNING *',input.id,scope.orgId,input.customerId,kind,label,JSON.stringify(data),partyId,scope.actorId,ownerPresetId);
  await tx.$executeRawUnsafe('INSERT INTO "FreightAudit"(id,"orgId",entity,"sourceId",version,"actorId","before","after") VALUES($1,$2,\'shipping-presets\',$3,$4,$5,$6::jsonb,$7::jsonb)',randomUUID(),scope.orgId,input.id,rows[0].version,scope.actorId,old?JSON.stringify(old):null,JSON.stringify(rows[0]));
  return rows[0];
}
