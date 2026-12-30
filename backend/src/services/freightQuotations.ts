import {companyRoleFeatures} from '../utils/companyRoleAccess';
import {randomUUID,createHash} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {createHttpError} from '../utils/http';
import {retryEditTransaction} from '../utils/editRevision';
import {validateVolumeFormula} from '../utils/validateVolumeFormula';
import {freightForwarder,freightOptions,scopedParty} from './freightOperations';

const Decimal=Prisma.Decimal.clone({precision:60});
const fail=(code='QUOTATION_INVALID',status=400):never=>{throw createHttpError(status,code);};
const text=(v:any,max=200)=>typeof v==='string'&&v.length<=max?v.trim():fail();
const key=(v:any)=>typeof v==='string'&&/^[\w-]{8,80}$/.test(v)?v:fail();
const decimal=(v:any,positive=false,scale=4)=>{if(!new RegExp('^\\d{1,12}(\\.\\d{1,'+scale+'})?$').test(String(v)))fail();const n=new Decimal(v);if(positive&&n.lte(0))fail();return n.toFixed();};
const day=(v:any)=>{const s=text(v??'',10);if(s&&(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(Date.parse(s))||new Date(s+'T00:00:00Z').toISOString().slice(0,10)!==s))fail();return s;};
export function quotationData(input:any){
 if(!input||!['SEA','AIR','ROAD','EXPRESS'].includes(input.mode))fail();
 const result:any={mode:input.mode,origin:text(input.origin??''),destination:text(input.destination??''),cargo:text(input.cargo??'',1000),incoterms:text(input.incoterms??'',40),service:text(input.service??'',80),validUntil:day(input.validUntil),conditions:text(input.conditions??'',4000),internalMemo:text(input.internalMemo??'',4000),weightKg:decimal(input.weightKg??'0'),cbm:decimal(input.cbm??'0',false,6)};
 result.cbmFormula=validateVolumeFormula(result.cbm,input.cbmFormula);
 for(const field of ['customerId','shipperId','consigneeId','notifyId']){const n=input[field];if(n!=null&&(!Number.isSafeInteger(n)||n<=0))fail();result[field]=n??null;}
 if(!Array.isArray(input.lines)||input.lines.length>100)fail();
 const ids=new Set();result.lines=input.lines.map((row:any)=>{
  const id=key(row.id);if(ids.has(id)||!['AP','AR'].includes(row.direction)||!Number.isSafeInteger(row.partyId)||row.partyId<=0||!['USD','VND','KRW'].includes(row.currency))fail();ids.add(id);
  const quantity=decimal(row.quantity,true),unitPrice=decimal(row.unitPrice),taxRate=decimal(row.taxRate??'0');if(new Decimal(taxRate).gt(100))fail();
  const description=text(row.description,300);if(!description)fail();
  const amount=new Decimal(quantity).mul(unitPrice),tax=amount.mul(taxRate).div(100);
  return {id,direction:row.direction,partyId:row.partyId,currency:row.currency,description,quantity,unit:text(row.unit??'',40),unitPrice,taxRate,amount:amount.toFixed(),tax:tax.toFixed(),total:amount.add(tax).toFixed()};
 });
 result.totals=Object.fromEntries(['USD','VND','KRW'].map(currency=>{
  const sum=(direction:string,field:string)=>result.lines.filter((l:any)=>l.currency===currency&&l.direction===direction).reduce((n:any,l:any)=>n.add(l[field]),new Decimal(0));
  const purchase=sum('AP','amount'),sales=sum('AR','amount');
  return [currency,{purchase:purchase.toFixed(),sales:sales.toFixed(),margin:sales.sub(purchase).toFixed(),purchaseTotal:sum('AP','total').toFixed(),salesTotal:sum('AR','total').toFixed()}];
 }));return result;
}
export async function quotationActor(db:any,orgId:number,actorId:number){
 const actor=await freightForwarder(db,orgId,actorId);
 const setting=await db.systemSetting.findUnique({where:{key:'ROLE_ACCESS_POLICY'},select:{value:true}}),raw=setting?.value;
 const values=raw?.SERVICE?companyRoleFeatures(raw,'SERVICE',actor.orgRole):undefined;
 const features=Array.isArray(values)?values.filter((v:any)=>typeof v==='string').map((v:string)=>v.trim().toUpperCase()):values;
 // New menu inherits existing freight access once; a saved v22 denial remains denied.
 const allowed=Array.isArray(features)?features.includes('FREIGHT_QUOTATION')||(Number(raw?.__schemaVersion??raw?.schemaVersion??0)<22&&(features.includes('FREIGHT')||actor.orgRole==='ADMIN'&&Number(raw?.__schemaVersion??raw?.schemaVersion??0)<16)):actor.orgRole==='ADMIN';
 if(!allowed)fail('QUOTATION_ACCESS_DENIED',403);return actor;
}
export async function quotationDetail(db:any,orgId:number,actorId:number,id:string){
 await quotationActor(db,orgId,actorId);const row=(await db.$queryRawUnsafe('SELECT *,baro_document_name("orgId",\'FreightQuotation\',id) AS "managementNumber" FROM "FreightQuotation" WHERE id=$1 AND "orgId"=$2',key(id),orgId))[0];if(!row)fail('QUOTATION_NOT_FOUND',404);return row;
}
export async function saveQuotation(db:any,orgId:number,actorId:number,input:any){
 await quotationActor(db,orgId,actorId);const id=key(input.id),nonce=key(input.clientKey),action=input.action??'SAVE';
 if(!['SAVE','CONFIRM','LINK','CANCEL'].includes(action))fail();
 const fingerprint=createHash('sha256').update(JSON.stringify(input)).digest('hex');
 return retryEditTransaction(db,async(tx:any)=>{
  await quotationActor(tx,orgId,actorId);
  await tx.$queryRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))::text',`quotation:${id}`);
  const old=(await tx.$queryRawUnsafe('SELECT * FROM "FreightQuotation" WHERE id=$1 FOR UPDATE',id))[0];
  if(old&&old.orgId!==orgId)fail('QUOTATION_NOT_FOUND',404);
  if(old?.lastKey===nonce){if(old.lastHash!==fingerprint)fail('QUOTATION_KEY_CONFLICT',409);return old;}
  if(old&&old.version!==input.version)fail('QUOTATION_CHANGED',409);
  if(!old&&action!=='SAVE'||old&&['LINKED','CANCELLED'].includes(old.status))fail('QUOTATION_LOCKED',409);
  let data=old?.data,title=old?.title,status=old?.status??'DRAFT',snapshot=old?.snapshot??null,jobId=old?.jobId??null;
  if(action==='SAVE'||action==='CONFIRM'){
   if(old&&old.status!=='DRAFT')fail('QUOTATION_LOCKED',409);
   data=quotationData(input.data);title=text(input.title);if(!title)fail();
   const partyIds=[...new Set<number>([data.customerId,data.shipperId,data.consigneeId,data.notifyId,...data.lines.map((l:any)=>l.partyId)].filter(Boolean))];
   const parties=await Promise.all(partyIds.map(p=>scopedParty(tx,orgId,p)));
   if(action==='CONFIRM'){
    if(!data.origin||!data.destination||!data.cargo||!data.validUntil||!data.lines.some((l:any)=>l.direction==='AR')||!data.lines.some((l:any)=>l.direction==='AP'))fail('QUOTATION_CONFIRM_REQUIRED');
    snapshot={title,data,parties,issuer:await tx.organization.findUnique({where:{id:orgId},select:{name:true,address:true,phone:true,email:true}}),confirmedAt:new Date().toISOString(),confirmedBy:actorId};status='CONFIRMED';
   }
  }else if(action==='LINK'){
   if(old?.status!=='CONFIRMED')fail('QUOTATION_LOCKED',409);jobId=key(input.jobId);
   const job=(await tx.$queryRawUnsafe('SELECT id,status,"receiptStatus" FROM "FreightJob" WHERE baro_shipping_active(id) AND id=$1 AND "orgId"=$2 FOR UPDATE',jobId,orgId))[0];
   if(!job||job.status==='CANCELLED'||job.receiptStatus!=='ACCEPTED')fail('QUOTATION_JOB_SCOPE');status='LINKED';
  }else{if(old?.status!=='CONFIRMED'||!text(input.reason??'',1000))fail('QUOTATION_CANCEL_REASON');status='CANCELLED';}
  const rows=old?await tx.$queryRawUnsafe('UPDATE "FreightQuotation" SET title=$1,data=$2::jsonb,status=$3,snapshot=$4::jsonb,"jobId"=$5,version=version+1,"updatedByEmployeeId"=$6,"lastKey"=$7,"lastHash"=$8,"updatedAt"=CURRENT_TIMESTAMP WHERE id=$9 AND "orgId"=$10 RETURNING *',title,JSON.stringify(data),status,snapshot?JSON.stringify(snapshot):null,jobId,actorId,nonce,fingerprint,id,orgId):await tx.$queryRawUnsafe('INSERT INTO "FreightQuotation"(id,"orgId",title,data,"createdByEmployeeId","updatedByEmployeeId","lastKey","lastHash") VALUES($1,$2,$3,$4::jsonb,$5,$5,$6,$7) RETURNING *',id,orgId,title,JSON.stringify(data),actorId,nonce,fingerprint);
  const row=rows[0];
  for(const partyId of [...new Set<number>([data.customerId,data.shipperId,data.consigneeId,data.notifyId,...data.lines.map((l:any)=>l.partyId)].filter(Boolean))])await tx.$executeRawUnsafe('INSERT INTO "FreightQuotationParty"("quotationId","orgId","partyId") VALUES($1,$2,$3) ON CONFLICT DO NOTHING',id,orgId,partyId);
  await tx.$executeRawUnsafe('INSERT INTO "FreightQuotationEvent"(id,"quotationId","orgId",version,"actorId","before","after") VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)',randomUUID(),id,orgId,row.version,actorId,old?JSON.stringify(old):null,JSON.stringify({...row,action,reason:action==='CANCEL'?input.reason:null}));
  return row;
 });
}
// Customer documents are constructed from an explicit whitelist; no AP or margin data escapes.
export function customerQuotation(row:any,partyId:number){
 if(!row.snapshot||!['CONFIRMED','LINKED'].includes(row.status))fail('QUOTATION_NOT_CONFIRMED',409);
 const s=row.snapshot,d=s.data,lines=d.lines.filter((l:any)=>l.direction==='AR'&&l.partyId===partyId);
 if(!lines.length)fail();
 return {id:row.id,managementNumber:row.managementNumber,title:s.title,issuer:s.issuer,confirmedAt:s.confirmedAt,recipient:s.parties.find((p:any)=>p.id===partyId),mode:d.mode,origin:d.origin,destination:d.destination,cargo:d.cargo,weightKg:d.weightKg,cbm:d.cbm,incoterms:d.incoterms,service:d.service,validUntil:d.validUntil,conditions:d.conditions,lines:lines.map(({id,description,quantity,unit,unitPrice,currency,taxRate,amount,tax,total}:any)=>({id,description,quantity,unit,unitPrice,currency,taxRate,amount,tax,total})),totals:Object.fromEntries([...new Set<string>(lines.map((l:any)=>l.currency))].map(c=>[c,lines.filter((l:any)=>l.currency===c).reduce((n:any,l:any)=>n.add(l.total),new Decimal(0)).toFixed()]))};
}
export function registerQuotationRoutes(app:any,db:any,gates:any){
 const access=async(req:any,res:any)=>{const ctx=await gates.requireOrgRole(req,res,{allowedRoles:['ADMIN','OPERATOR','ACCOUNTANT'],allowSystemAdmin:false});if(!ctx)return null;const orgId=ctx.organization.id,actorId=gates.actorId();await quotationActor(db,orgId,actorId);return {orgId,actorId};};
 const route=(method:string,path:string,fn:any)=>app[method](path,async(req:any,res:any)=>{const ctx=await access(req,res);if(ctx)res.json(await fn(ctx,req));});
 route('get','/freight-quotations/options',async({orgId,actorId}:any)=>({parties:await freightOptions(db,orgId,actorId),jobs:await db.$queryRawUnsafe('SELECT id,number FROM "FreightJob" WHERE baro_shipping_active(id) AND "orgId"=$1 AND "receiptStatus"=\'ACCEPTED\' AND status<>\'CANCELLED\' ORDER BY "updatedAt" DESC',orgId)}));
 route('get','/freight-quotations',({orgId}:any)=>db.$queryRawUnsafe('SELECT id,title,status,version,"jobId","updatedAt",data->>\'mode\' AS mode FROM "FreightQuotation" WHERE "orgId"=$1 ORDER BY "updatedAt" DESC',orgId));
 route('get','/freight-quotations/:id',({orgId,actorId}:any,req:any)=>quotationDetail(db,orgId,actorId,req.params.id));
 route('post','/freight-quotations',({orgId,actorId}:any,req:any)=>saveQuotation(db,orgId,actorId,req.body));
 route('get','/freight-quotations/:id/customer',async({orgId,actorId}:any,req:any)=>customerQuotation(await quotationDetail(db,orgId,actorId,req.params.id),Number(req.query.partyId)));
}
