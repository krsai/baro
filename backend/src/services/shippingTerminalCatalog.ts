import {randomUUID} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {retryEditTransaction} from '../utils/editRevision';
import {assertShippingEnglish} from './shippingEnglish';

export async function saveShippingTerminal(db:any,scope:any,code:string,input:any){
 const invalid=()=>{throw createHttpError(400,'SHIPPING_INVALID');};
 if(!/^[A-Z]{2}[A-Z0-9]{3}$/.test(code)||typeof input?.id!=='string'||!/^[-\w]{8,80}$/.test(input.id)||typeof input.name!=='string'||!input.name.trim()||input.name.length>200)invalid();
 if(!input.data||typeof input.data!=='object'||Array.isArray(input.data))invalid();
 const name=input.name.trim(),data:any={};
 for(const [key,max]of Object.entries({address:1000,contactName:320,phone:320})){
  const value=input.data?.[key]??'';if(typeof value!=='string'||value.length>max)invalid();data[key]=value.trim();
 }
 assertShippingEnglish({label:name,...data},{},['label','address','contactName']);
 return retryEditTransaction(db,async(tx:any)=>{
  const actor=await tx.employee.findFirst({where:{id:scope.actorId,orgId:scope.orgId,status:'ACTIVE',orgRole:{in:['ADMIN','OPERATOR','ACCOUNTANT']}},select:{id:true}});
  const company=await tx.organization.findFirst({where:{id:scope.orgId,isActive:true},select:{id:true}});
  if(!actor||!company)throw createHttpError(403,'SHIPPING_ACCESS_DENIED');
  // Serialize duplicate registrations across callers and preserve exact retry bodies.
  await tx.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR UPDATE',scope.orgId);
  const old=(await tx.$queryRawUnsafe('SELECT * FROM "ShippingPortTerminal" WHERE id=$1',input.id))[0];
  if(old){
   if(old.orgId!==scope.orgId)throw createHttpError(404,'SHIPPING_NOT_FOUND');
   if(old.portCode!==code||old.name!==name||Object.keys(data).some(key=>old.data[key]!==data[key]))throw createHttpError(409,'SHIPPING_CHANGED');
   return old;
  }
  const ports=await tx.$queryRawUnsafe('SELECT code FROM "ShippingPort" WHERE code=$1 AND "isActive" AND "deletedAt" IS NULL FOR SHARE',code);
  if(!ports.length)throw createHttpError(409,'SHIPPING_PORT_UNAVAILABLE');
  const rows=await tx.$queryRawUnsafe('SELECT * FROM "ShippingPortTerminal" WHERE "orgId"=$1 AND "portCode"=$2 AND name=$3 AND data=$4::jsonb',scope.orgId,code,name,JSON.stringify(data));
  if(rows.length)return rows[0];
  const [saved]=await tx.$queryRawUnsafe('INSERT INTO "ShippingPortTerminal"(id,"orgId","portCode",name,data,"createdByEmployeeId") VALUES($1,$2,$3,$4,$5::jsonb,$6) RETURNING *',input.id,scope.orgId,code,name,JSON.stringify(data),scope.actorId);
  await tx.$executeRawUnsafe('INSERT INTO "FreightAudit"(id,"orgId",entity,"sourceId",version,"actorId","after") VALUES($1,$2,\'shipping-port-terminals\',$3,1,$4,$5::jsonb)',randomUUID(),scope.orgId,saved.id,scope.actorId,JSON.stringify(saved));
  return saved;
 });
}
