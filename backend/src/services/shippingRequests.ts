import {namedDocument} from './documentFileName';
import {enqueuePurchase,readPurchase,confirmPurchase,purchaseInbox} from './purchaseReview';
import {srRoutes} from './srAnalysis';
import {listSalesDocumentParties,resolveSalesDocumentParty} from './shippingSalesParties';
import {assertShippingDeletable} from './shippingDeletionReasons';
import {FINANCIAL_CURRENCIES,financialCurrencySupported} from './financialCurrency';
import {jobPurchasePartnerIds,assertJobPurchasePartner} from './jobStagePartners';
import {shippingFinancialDrafts,submitShippingFinancialDocument,presentShippingFinancialDrafts} from './shippingFinancialDocuments';
import {resolveAccountingCode,ACCOUNTING_CODE_INCLUDE} from './accountingCode';
import {issueShippingSettlement,readShippingSettlementIssue} from './shippingSettlementIssue';
import {confirmedHandover} from './confirmedHandover';
import {assertShippingIncoterms} from './shippingIncoterms';
import {hasNamedOriginPickup,inheritRouteStops,parseRouteStops,assertLogicalRouteStops} from './shippingRouteStops';
import {companyRoleFeatures} from '../utils/companyRoleAccess';
import {shippingChargeLines} from './shippingChargeLines';
import {isDeepStrictEqual} from 'node:util';
import {normalizeDocumentEvidence} from './documentEvidence';
import {validateAttachmentEvidence} from './evidenceAttachments';
import {validateCostDate} from './partnerTransactionCost';
import {shippingChargeSource} from './shippingChargeDocuments';
import {searchShippingCompanies,recentShippingParties} from './shippingPartyDirectory';
import {assertShippingEnglishData} from './shippingEnglish';
import {assertDistinctShippingParties} from './shippingParties';
import {listShippingPresets,saveShippingPreset} from './shippingPresets';
import {shippingGeneralCustomer} from './shippingGeneralCustomer';
import {validateOogTransition} from './shippingCargo';
import {searchShippingPorts,validateShippingPorts,shippingPortTerminals} from './shippingPorts';
import {saveShippingTerminal} from './shippingTerminalCatalog';
import {searchShippingAirports} from './shippingAirports';
import {createHash,randomUUID} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {retryEditTransaction} from '../utils/editRevision';
import {freightActor,freightForwarder,freightOptions,scopedParty} from './freightOperations';
import {transportSnapshot,transportPartners} from './transportExchange';
import {companyIndustryMenuFeatures} from './industryMenuPolicy';
const fail=(code:string,status=400):never=>{throw createHttpError(status,code);};
async function actor(db:any,orgId:number,actorId:number){
 await freightActor(db,orgId,actorId);
 const org=await db.organization.findFirst({where:{id:orgId,isActive:true,ownerOrgId:null,OR:[{dataOwnerOrgId:null},{dataOwnerOrgId:orgId}],type:{in:['SERVICE','MANUFACTURER','BRAND']}},select:{id:true,type:true,name:true}});
 if(!org)fail('SHIPPING_ACCESS_DENIED',403);return org;
}
const requestFields=(input:any)=>{
 if(Object.keys(input||{}).some(key=>!['mode','data','clientKey','forwarderOrgId','version'].includes(key)))fail('SHIPPING_INVALID');
 assertDistinctShippingParties({id:input?.data?.shipperId},{id:input?.data?.consigneeId});
 const value=transportSnapshot({...input,status:'DRAFT'});
 for(const key of ['destination','shipper','consignee','cargo'])if(!value.data[key]?.trim())fail('TRANSPORT_REQUIRED');
 if(!value.data.origin?.trim()&&!hasNamedOriginPickup(value.data.workScope))fail('TRANSPORT_REQUIRED');
 if(!value.data.workScope)fail('TRANSPORT_REQUIRED');
 return value;
};
const projection=(row:any)=>({id:row.id,number:row.number,ownerOrgId:row.orgId,requestCreatedByOrgId:row.requestCreatedByOrgId,company:row.company,receiptStatus:row.receiptStatus,version:row.version,updatedAt:row.updatedAt,createdAt:row.createdAt,request:row.requestSnapshot?transportSnapshot(row.requestSnapshot):null,scopeChanged:Boolean(row.scopeChangedAt||row.data?.routeScopeChangedAt),shared:row.sharedSnapshot?transportSnapshot(row.sharedSnapshot):null});
async function memberJob(tx:any,orgId:number,id:string,lock=false){
 const row=(await tx.$queryRawUnsafe(`SELECT j.*,o.name AS company FROM "FreightJob" j JOIN "Organization" o ON o.id=j."orgId" WHERE baro_shipping_active(j.id) AND j.id=$1 AND (j."orgId"=$2 OR j."requesterOrgId"=$2)${lock?' FOR UPDATE OF j':''}`,id,orgId))[0];
 if(!row)fail('SHIPPING_NOT_FOUND',404);return row;
}
export async function listShippingRequests(db:any,orgId:number,actorId:number){
 const org=await actor(db,orgId,actorId);
 if(org.type==='SERVICE')return db.$queryRawUnsafe('SELECT j.* FROM "FreightJob" j WHERE baro_shipping_active(j.id) AND j."orgId"=$1 ORDER BY j."createdAt" DESC,j.id LIMIT 500',orgId);
 const rows=await db.$queryRawUnsafe('SELECT j.id,j.number,j."orgId",j."requestCreatedByOrgId",j."receiptStatus",j.version,j."updatedAt",j."createdAt",j."requestSnapshot",j."sharedSnapshot",j.data->>\'routeScopeChangedAt\' AS "scopeChangedAt",o.name AS company FROM "FreightJob" j JOIN "Organization" o ON o.id=j."orgId" WHERE baro_shipping_active(j.id) AND j."requesterOrgId"=$1 ORDER BY j."createdAt" DESC,j.id LIMIT 500',orgId);
 return rows.map(projection);
}
export async function lookupShippingParties(db:any,orgId:number,actorId:number,input:any){
 const org=await actor(db,orgId,actorId),customerId=Number(input.customerId);
 if((customerId!==orgId&&!(await freightOptions(db,orgId,actorId)).some((row:any)=>row.id===customerId))||(customerId===orgId&&org.type==='SERVICE'))fail('FREIGHT_PARTY_SCOPE',403);
 return input.query?searchShippingCompanies(db,orgId,String(input.query)):recentShippingParties(db,orgId,customerId);
}
export async function listShippingRequesters(db:any,orgId:number,actorId:number){
 const org=await actor(db,orgId,actorId);
 if(org.type!=='SERVICE')fail('SHIPPING_ACCESS_DENIED',403);
 // Read only the company's verified collection-customer FK; never infer it from a name/code.
 return db.$queryRawUnsafe(`SELECT j.data->>'actualRequesterName' AS name,j.data->>'actualRequesterPhone' AS phone
 FROM "FreightJob" j JOIN "ShippingGeneralCustomer" g ON g."orgId"=j."orgId" AND g."customerId"=j."customerId"
 WHERE baro_shipping_active(j.id) AND j."orgId"=$1 AND j.service='EXPRESS' AND j.data->>'generalCustomer'='true'
 AND btrim(j.data->>'actualRequesterName')<>'' AND btrim(j.data->>'actualRequesterPhone')<>''
 GROUP BY j.data->>'actualRequesterName',j.data->>'actualRequesterPhone'
 ORDER BY max(j."createdAt") DESC,j.data->>'actualRequesterName',j.data->>'actualRequesterPhone'`,orgId);
}
export async function readShippingRequest(db:any,orgId:number,actorId:number,id:string){
 await actor(db,orgId,actorId);const row=await memberJob(db,orgId,id);
 if(row.orgId===orgId)return {...row,events:await db.$queryRawUnsafe('SELECT version,action,"actorOrgId","actorId","createdAt" FROM "ShippingRequestEvent" WHERE "jobId"=$1 AND "orgId"=$2 ORDER BY version',id,orgId)};
 const routeStops=row.data?.workDetails?.routeStops;
 const confirmedRoute=routeStops===undefined?{}:{routeStops:parseRouteStops(routeStops),routeStopsMode:row.mode,routeStopsService:row.service};
 const current=transportSnapshot({mode:row.mode,status:row.status,data:{...row.data,...row.data?.workDetails,workScope:row.data.workScope?{...row.data.workScope,stops:row.data.workDetails?.routeStops??row.data.workScope.stops}:undefined}});
 return {...projection(row),current,scopeChanged:Boolean(row.data?.routeScopeChangedAt)||!isDeepStrictEqual(current.data.workScope,row.requestSnapshot?.data?.workScope),...confirmedRoute,confirmedHandover:confirmedHandover(row.data?.workDetails?.confirmedHandover||{}),documents:await db.$queryRawUnsafe('SELECT id,snapshot,"createdAt" FROM "ShippingDocumentShare" WHERE "jobId"=$1 AND "orgId"=$2 ORDER BY "createdAt",id',id,row.orgId)};
}
export async function shareShippingDocument(db:any,orgId:number,actorId:number,id:string,input:any){
 if(typeof input.documentId!=='string'||Object.keys(input).some(key=>key!=='documentId'))fail('SHIPPING_INVALID');
 return retryEditTransaction(db,async(tx:any)=>{
  await actor(tx,orgId,actorId);const job=await memberJob(tx,orgId,id,true);
  if(job.orgId!==orgId)fail('SHIPPING_ACCESS_DENIED',403);
  if(job.receiptStatus!=='ACCEPTED'||!job.requesterOrgId)fail('SHIPPING_NOT_ACCEPTED',409);
  const old=(await tx.$queryRawUnsafe('SELECT id FROM "ShippingDocumentShare" WHERE "jobId"=$1 AND "documentId"=$2',id,input.documentId))[0];if(old)return old;
  const document=(await tx.$queryRawUnsafe('SELECT * FROM "FreightDocument" WHERE id=$1 AND "orgId"=$2 AND "jobId"=$3',input.documentId,orgId,id))[0];
  if(!document)fail('SHIPPING_NOT_FOUND',404);
  const original=document.snapshot,source=transportSnapshot(original.source);
  const snapshot={number:document.number,kind:document.kind,sourceVersion:document.sourceVersion,snapshot:{issuer:Object.fromEntries(['name','nameKo','nameVi','address','representative','phone','email'].map(key=>[key,original.issuer?.[key]??''])),source:{...source,number:job.number},draft:true,deliveryConfirmed:false}};
  const shareId=randomUUID();
  await tx.$executeRawUnsafe('INSERT INTO "ShippingDocumentShare"(id,"orgId","jobId","documentId",snapshot,"createdByEmployeeId") VALUES($1,$2,$3,$4,$5::jsonb,$6)',shareId,orgId,id,input.documentId,JSON.stringify(snapshot),actorId);
  return {id:shareId};
 });
}
export async function validateShippingRequestWrite(db:any,orgId:number,actorId:number,input:any,previous?:any){
 const org=await actor(db,orgId,actorId);
 if(!previous&&!['MANUFACTURER','BRAND'].includes(org.type))fail('SHIPPING_ACCESS_DENIED',403);
 if(previous&&((previous.requesterOrgId!==orgId&&previous.orgId!==orgId)||previous.receiptStatus!=='PENDING'))fail('SHIPPING_ACCESS_DENIED',403);
 const value=requestFields(input);
 assertLogicalRouteStops(value.data.workScope?.stops,value.mode,previous?.data?.workScope?.stops);
 assertShippingIncoterms(value.mode,value.data.incoterms,value.data.transportService??previous?.service);
 assertShippingEnglishData(value.data,previous?.data);
 validateOogTransition(value.data,previous?.data);
 await validateShippingPorts(db,value.data,previous?.data);
 if(!previous){
  if(!(await transportPartners(db,orgId)).some((p:any)=>p.id===input.forwarderOrgId&&p.type==='SERVICE'))fail('TRANSPORT_PARTNER_REQUIRED',403);
  const customers=await db.$queryRawUnsafe(`SELECT p.id FROM "Organization" p WHERE p."isActive" AND p.id<>$1 AND (p."ownerOrgId"=$1 OR p."dataOwnerOrgId"=$1 OR EXISTS(SELECT 1 FROM "OrgRelationship" r WHERE r."manufacturerOrgId"=$1 AND r."brandOrgId"=p.id)) AND baro_shipping_customer_org($1::integer,p.id)=$2 ORDER BY p.id LIMIT 2`,input.forwarderOrgId,orgId);
  if(customers.length!==1)fail('SHIPPING_CUSTOMER_MAPPING_REQUIRED',409);
 }
 return value;
}
export async function submitShippingRequest(db:any,orgId:number,actorId:number,input:any){
 const value=requestFields(input);
 validateOogTransition(value.data);
 if(typeof input.clientKey!=='string'||!/^[a-zA-Z0-9_-]{8,80}$/.test(input.clientKey)||!Number.isSafeInteger(input.forwarderOrgId))fail('SHIPPING_INVALID');
 const digest=createHash('sha256').update(JSON.stringify({forwarder:input.forwarderOrgId,value})).digest('hex');
 return retryEditTransaction(db,async (tx:any)=>{
  const org=await actor(tx,orgId,actorId);if(!['MANUFACTURER','BRAND'].includes(org.type))fail('SHIPPING_ACCESS_DENIED',403);
  await (await import('./shippingWriteApproval.js')).assertShippingWriteApproval(tx,orgId,actorId,'CREATE',input);
  await validateShippingPorts(tx,value.data);
  if(!(await transportPartners(tx,orgId)).some((p:any)=>p.id===input.forwarderOrgId&&p.type==='SERVICE'))fail('TRANSPORT_PARTNER_REQUIRED',403);
  await tx.$queryRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))::text',`shipping:${orgId}:${input.clientKey}`);
  const key=`shipping:${orgId}:${input.clientKey}`;
  const previous=(await tx.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE "orgId"=$1 AND "clientKey"=$2',input.forwarderOrgId,key))[0];
  if(previous){if(!(await tx.$queryRawUnsafe('SELECT baro_shipping_active($1) AS active',previous.id))[0].active)fail('SHIPPING_DELETED',409);if(previous.requestHash!==digest||previous.requesterOrgId!==orgId)fail('SHIPPING_CHANGED',409);return projection(previous);}
  assertLogicalRouteStops(value.data.workScope?.stops,value.mode);
  assertShippingIncoterms(value.mode,value.data.incoterms,value.data.transportService);
  assertShippingEnglishData(value.data);
  // Resolve the forwarder's own local customer by explicit company connections.
  // Never infer identity from names or copy the sender's foreign IDs.
  const customers=await tx.$queryRawUnsafe(`SELECT p.id,p.name FROM "Organization" p WHERE p."isActive" AND p.id<>$1 AND (p."ownerOrgId"=$1 OR p."dataOwnerOrgId"=$1 OR EXISTS(SELECT 1 FROM "OrgRelationship" r WHERE r."manufacturerOrgId"=$1 AND r."brandOrgId"=p.id)) AND baro_shipping_customer_org($1::integer,p.id)=$2 ORDER BY p.id LIMIT 2`,input.forwarderOrgId,orgId);
  if(customers.length!==1)fail('SHIPPING_CUSTOMER_MAPPING_REQUIRED',409);
  const customer=customers[0],id=randomUUID();
  await tx.$queryRawUnsafe("SELECT set_config('baro.shipping_actor_org',$1,true),set_config('baro.shipping_actor_id',$2,true)",String(orgId),String(actorId));
  const row=(await tx.$queryRawUnsafe(`INSERT INTO "FreightJob"(id,"orgId","clientKey","requestHash",number,"customerId",mode,service,"houseStatus",status,data,"receiptStatus","requesterOrgId","requestCreatedByOrgId","requestCreatedByEmployeeId","requestSnapshot")
   VALUES($1,$2,$3,$4,$5,$6,$7,$12,'NONE','DRAFT',$8::jsonb,'PENDING',$9,$9,$10,$11::jsonb) RETURNING *`,id,input.forwarderOrgId,key,digest,`SR-${id.slice(0,8).toUpperCase()}`,customer.id,value.mode,JSON.stringify({...value.data,customer:{name:customer.name},...(value.data.customerRole?{[value.data.customerRole+'Id']:customer.id}:{})}),orgId,actorId,JSON.stringify(value),value.data.transportService||'GENERAL'))[0];
  return projection(row);
 });
}
export async function actOnShippingRequest(db:any,orgId:number,actorId:number,id:string,input:any){
 if(!['EDIT','ACCEPT','PUBLISH'].includes(input.action)||!Number.isSafeInteger(input.version)||Object.keys(input).some(key=>!['action','version','mode','data'].includes(key)))fail('SHIPPING_INVALID');
 return retryEditTransaction(db,async (tx:any)=>{
  await actor(tx,orgId,actorId);const row=await memberJob(tx,orgId,id,true),owner=row.orgId===orgId;
  if(input.action==='EDIT')await (await import('./shippingWriteApproval.js')).assertShippingWriteApproval(tx,orgId,actorId,'UPDATE',input,id);
  if(input.action==='ACCEPT'&&owner&&row.receiptStatus==='ACCEPTED'&&row.version===input.version+1)return {id,version:row.version};
  if(row.version!==input.version)fail('SHIPPING_CHANGED',409);
  if(!owner&&(input.action!=='EDIT'||row.receiptStatus!=='PENDING'))fail('SHIPPING_ACCESS_DENIED',403);
  await tx.$queryRawUnsafe("SELECT set_config('baro.shipping_actor_org',$1,true),set_config('baro.shipping_actor_id',$2,true)",String(orgId),String(actorId));
  let updated;
  if(input.action==='ACCEPT'&&owner&&row.receiptStatus==='PENDING'){
   updated=await tx.$queryRawUnsafe(`UPDATE "FreightJob" SET "receiptStatus"='ACCEPTED',"updatedByEmployeeId"=$1,version=version+1,"updatedAt"=CURRENT_TIMESTAMP WHERE id=$2 RETURNING *`,actorId,id);
   const [schema]=await tx.$queryRawUnsafe(`SELECT to_regclass('"SrAnalysis"') IS NOT NULL AS ready`);
   if(schema.ready){
    const {attachSrDocuments}=await import('./srDocuments.js');
    updated[0]=await attachSrDocuments(tx,orgId,actorId,updated[0]);
   }
  }else if(input.action==='PUBLISH'&&owner&&row.receiptStatus==='ACCEPTED'){
   const snapshot=transportSnapshot(row);
   updated=await tx.$queryRawUnsafe('UPDATE "FreightJob" SET "sharedSnapshot"=$1::jsonb,"updatedByEmployeeId"=$2,version=version+1,"updatedAt"=CURRENT_TIMESTAMP WHERE id=$3 RETURNING *',JSON.stringify(snapshot),actorId,id);
  }else if(input.action==='EDIT'&&row.receiptStatus==='PENDING'){
   const value=requestFields({mode:input.mode,data:{...input.data,workScope:inheritRouteStops(input.data?.workScope,row.data.workScope)}});
   assertLogicalRouteStops(value.data.workScope?.stops,value.mode,row.data.workScope?.stops);
   assertShippingIncoterms(value.mode,value.data.incoterms,value.data.transportService??row.service);
   assertShippingEnglishData(value.data,row.data);
   validateOogTransition(value.data,row.data);
   await validateShippingPorts(tx,value.data,row.data);
   const oldPublic=transportSnapshot(row).data;
   const privateData=Object.fromEntries(Object.entries(row.data).filter(([key])=>!(key in oldPublic)));
   const nextData:any={...privateData,...value.data};if(!owner)for(const role of ['shipper','consignee','notify'])if(JSON.stringify(oldPublic[role+'Party'])!==JSON.stringify(value.data[role+'Party'])||oldPublic[role]!==value.data[role])delete nextData[role+'Id'];if(value.data.customerRole){for(const role of ['shipper','consignee','notify'])if(role!==value.data.customerRole&&nextData[role+'Id']===row.customerId)delete nextData[role+'Id'];nextData[value.data.customerRole+'Id']=row.customerId;}
   updated=await tx.$queryRawUnsafe(`UPDATE "FreightJob" SET mode=$1,service=$7,data=$2::jsonb,"requestSnapshot"=$3::jsonb,"updatedByEmployeeId"=CASE WHEN $5 THEN $6::integer ELSE "updatedByEmployeeId" END,version=version+1,"updatedAt"=CURRENT_TIMESTAMP WHERE id=$4 RETURNING *`,value.mode,JSON.stringify(nextData),JSON.stringify(value),id,owner,actorId,value.data.transportService||row.service);
  }else fail('SHIPPING_ACTION_INVALID',409);
  return {id,version:updated[0].version};
 });
}
export async function deleteUnusedShippingRequest(db:any,orgId:number,actorId:number,id:string,input:any){
 if(!input||!Number.isSafeInteger(input.version)||Object.keys(input).some(key=>key!=='version'))fail('SHIPPING_INVALID');
 return retryEditTransaction(db,tx=>deleteUnusedShippingRequestTx(tx,orgId,actorId,id,input));
}
export async function deleteUnusedShippingRequestTx(tx:any,orgId:number,actorId:number,id:string,input:any){
  const [approval]=await tx.$queryRawUnsafe('SELECT id FROM "ChangeApprovalRequest" WHERE id=current_setting(\'baro.change_request_id\',true) AND "orgId"=$1 AND menu=\'SHIPPING\' AND operation=\'DELETE\' AND "sourceId"=$2 AND "sourceVersion"=$3 AND status=\'APPROVED\' AND "decidedByEmployeeId"=$4',orgId,id,input.version,actorId);
  if(!approval)fail('SHIPPING_APPROVAL_REQUIRED',409);
  await actor(tx,orgId,actorId);
  const matches=await tx.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1 AND ("orgId"=$2 OR "requesterOrgId"=$2) FOR UPDATE',id,orgId);
  if(!matches.length)return {id,deleted:true};
  const row=matches[0];
  if((row.requestCreatedByOrgId??row.orgId)!==orgId)fail('SHIPPING_ACCESS_DENIED',403);
  if(row.version!==input.version)fail('SHIPPING_CHANGED',409);
  await assertShippingDeletable(tx,row,orgId);
  await tx.$executeRawUnsafe('INSERT INTO "ShippingJobDeletion"("jobId","orgId","requestOrgId","requestId","sourceVersion","deletedByEmployeeId") VALUES($1,$2,$3,$4,$5,$6)',id,row.orgId,orgId,approval.id,row.version,actorId);
  return {id,deleted:true};
}
export async function shippingCharges(db:any,orgId:number,actorId:number,id:string){
 if((await actor(db,orgId,actorId)).type!=='SERVICE')fail('SHIPPING_ACCESS_DENIED',403);const row=await memberJob(db,orgId,id);
 if(row.orgId!==orgId)fail('SHIPPING_ACCESS_DENIED',403);
 const bills=await db.$queryRawUnsafe('SELECT b.id,b.kind,b.number,b.data FROM "FreightBill" b WHERE b."orgId"=$2 AND b."deletedAt" IS NULL AND b.data->>\'excludedFromJobAt\' IS NULL AND (b.kind=\'HOUSE\' AND b."jobId"=$1 OR b.kind=\'MASTER\' AND EXISTS(SELECT 1 FROM "FreightJobMaster" l WHERE l."masterBillId"=b.id AND l."jobId"=$1 AND l."orgId"=$2 AND l."deletedAt" IS NULL)) ORDER BY b."createdAt",b.id',id,orgId);
 const salesParties=await listSalesDocumentParties(db,row,bills);
 return {purchasePartnerIds:await jobPurchasePartnerIds(db,orgId,id),units:await db.expenseUnit.findMany({where:{isActive:true},orderBy:[{sortOrder:'asc'},{code:'asc'}]}),companyCountry:(await db.organization.findUnique({where:{id:orgId},select:{country:true}}))?.country,rows:await presentShippingFinancialDrafts(db,orgId,await db.$queryRawUnsafe('SELECT c.id,c.direction,c.description,c."currencyCode",c.amount::text,c.version,c."billId",c."partyId",c.quantity::text,c."unitPrice"::text,c."sourceKind",c."chargeDate",c."quantityUnit",c."evidenceFiles",c."entryLines",c.remark,s."targetBillId",s.number::text AS "settlementNumber",i."issuedAt",l."invoiceDraftId",l."invoiceId",l."expenseRequestId",d.content AS "nativeDraftContent" FROM "ShippingChargeDraft" c LEFT JOIN "ShippingChargeSettlement" s ON s."chargeId"=c.id LEFT JOIN "ShippingSettlementIssue" i ON i."chargeId"=c.id LEFT JOIN "ShippingChargeFinancialLink" l ON l."chargeId"=c.id LEFT JOIN "InvoiceDraft" d ON d.id=l."invoiceDraftId" AND d."sellerOrgId"=c."orgId" WHERE c."jobId"=$1 AND c."orgId"=$2 ORDER BY c."createdAt",c.id',id,orgId)),customerId:row.customerId,salesParties,bills:bills.map(({id,kind,number}:any)=>({id,kind,number})),currencies:await db.currency.findMany({where:{code:{in:[...FINANCIAL_CURRENCIES]}},select:{code:true,name:true},orderBy:{code:'asc'}}),parties:await freightOptions(db,orgId,actorId)};
}
export async function saveShippingCharge(db:any,orgId:number,actorId:number,id:string,input:any){
 if(typeof input.id!=='string'||!/^[a-zA-Z0-9_-]{8,80}$/.test(input.id)||!['PURCHASE','SALES'].includes(input.direction)||typeof input.description!=='string'||!input.description.trim()||input.description.length>500||typeof input.amount!=='string'||!/^\d{1,20}(?:\.\d{1,4})?$/.test(input.amount)||typeof input.currencyCode!=='string'||Object.keys(input).some(key=>!['id','direction','description','currencyCode','amount','version','billId','partyId','quantity','unitPrice','sourceKind','chargeDate','quantityUnit','evidenceFiles','entryLines','targetBillId','remark','purchaseReview'].includes(key)))fail('SHIPPING_INVALID');
 return retryEditTransaction(db,async(tx:any)=>{
  if((await actor(tx,orgId,actorId)).type!=='SERVICE')fail('SHIPPING_ACCESS_DENIED',403);const job=await memberJob(tx,orgId,id,true);
  if(job.orgId!==orgId)fail('SHIPPING_ACCESS_DENIED',403);
  if(job.receiptStatus!=='ACCEPTED'||job.status==='CANCELLED')fail('SHIPPING_NOT_ACCEPTED',409);
  if(!await tx.currency.findUnique({where:{code:input.currencyCode},select:{id:true}}))fail('SHIPPING_INVALID');
  const old=(await tx.$queryRawUnsafe('SELECT *,quantity::text AS quantity,"unitPrice"::text AS "unitPrice",amount=$2::numeric AS matches FROM "ShippingChargeDraft" WHERE id=$1 FOR UPDATE',input.id,input.amount))[0];
  if(!old&&(await tx.$queryRawUnsafe('SELECT id FROM "FreightAudit" WHERE "orgId"=$1 AND entity=\'charge-deletions\' AND "sourceId"=$2 LIMIT 1',orgId,input.id)).length)fail('SHIPPING_CHARGE_DELETED',409);
  if(old&&(old.orgId!==orgId||old.jobId!==id))fail('SHIPPING_NOT_FOUND',404);
  const billId=Object.hasOwn(input,'billId')?input.billId:old?.billId||null;
  const [settlement]=await tx.$queryRawUnsafe('SELECT "targetBillId",number::text AS "settlementNumber" FROM "ShippingChargeSettlement" WHERE "chargeId"=$1',input.id);
  if(old?.billId&&billId!==old.billId||settlement&&billId)fail('SHIPPING_BILL_SCOPE');
  const targetBillId=Object.hasOwn(input,'targetBillId')?input.targetBillId:settlement?.targetBillId||null;
  let selectedBill:any;
  if(targetBillId!==null&&(typeof targetBillId!=='string'||!(selectedBill=(await tx.$queryRawUnsafe('SELECT b.id,b.data FROM "FreightBill" b WHERE b.id=$1 AND b."orgId"=$2 AND b."deletedAt" IS NULL AND b.data->>\'excludedFromJobAt\' IS NULL AND (b.kind=\'HOUSE\' AND b."jobId"=$3 OR b.kind=\'MASTER\' AND EXISTS(SELECT 1 FROM "FreightJobMaster" l WHERE l."masterBillId"=b.id AND l."jobId"=$3 AND l."orgId"=$2 AND l."deletedAt" IS NULL)) FOR UPDATE',targetBillId,orgId,id))[0])))fail('SHIPPING_BILL_SCOPE');
  if(billId&&targetBillId)fail('SHIPPING_BILL_SCOPE');
  const salesPartyKey=typeof input.partyId==='string'&&/^sr:[a-f0-9]{64}$/.test(input.partyId)?input.partyId:null;
  if(salesPartyKey&&(input.direction!=='SALES'||billId))fail('SHIPPING_INVALID');
  const partyId=salesPartyKey?await resolveSalesDocumentParty(tx,job,selectedBill,salesPartyKey,input.id)
   :Object.hasOwn(input,'partyId')?input.partyId:old?.partyId||null;
  if(partyId!==null&&!Number.isSafeInteger(partyId))fail('SHIPPING_INVALID');
  const party=partyId===null?null:await scopedParty(tx,orgId,partyId);
  const resolved=salesPartyKey?{partyId,party}:{};
  const sourceKind=input.sourceKind??old?.sourceKind??'MANUAL';
  const chargeDate=input.chargeDate===undefined?old?.chargeDate||null:input.chargeDate===null||input.chargeDate===''?null:validateCostDate(input.chargeDate);
  const quantityUnit=input.quantityUnit===undefined?old?.quantityUnit||null:input.quantityUnit===null||input.quantityUnit===''?null:input.quantityUnit;
  if(quantityUnit!==null&&(typeof quantityUnit!=='string'||quantityUnit.length>80))fail('SHIPPING_INVALID');
  const evidenceFiles=input.evidenceFiles===undefined?old?.evidenceFiles||null:normalizeDocumentEvidence(input.evidenceFiles,old?.evidenceFiles||[]);
  // Operational settlement drafts may precede evidence. Validate any supplied
  // files here; the native expense request still requires evidence on submission.
  if(evidenceFiles?.length)await validateAttachmentEvidence(tx,orgId,evidenceFiles,'EXPENSE');
  if(input.direction==='SALES'&&(evidenceFiles||[]).some((file:any)=>file.sourceId))fail('SHIPPING_INVALID');
  const quantity=Object.hasOwn(input,'quantity')?input.quantity:old?.quantity??null,unitPrice=Object.hasOwn(input,'unitPrice')?input.unitPrice:old?.unitPrice??null;
  if(billId!==null&&(typeof billId!=='string'||billId.length>100)||!['MANUAL','ADDITIONAL'].includes(sourceKind))fail('SHIPPING_INVALID');
  const bill=billId?(await tx.$queryRawUnsafe('SELECT id,kind FROM "FreightBill" b WHERE id=$1 AND "jobId"=$2 AND "orgId"=$3 AND (kind=\'HOUSE\' OR EXISTS(SELECT 1 FROM "FreightJobMaster" l WHERE l."masterBillId"=b.id AND l."jobId"=$2 AND l."orgId"=$3 AND l."deletedAt" IS NULL)) AND "deletedAt" IS NULL AND data->>\'excludedFromJobAt\' IS NULL',billId,id,orgId))[0]:null;
  if(billId&&!bill)fail('SHIPPING_BILL_SCOPE');
  const units=(v:string)=>{const [n='0',f='']=v.split('.');return BigInt(n)*10000n+BigInt(f.padEnd(4,'0'));};
  if(quantity!==null||unitPrice!==null){
   if(typeof quantity!=='string'||!/^\d{1,16}(?:\.\d{1,4})?$/.test(quantity)||units(quantity)<=0n||typeof unitPrice!=='string'||!/^\d{1,20}(?:\.\d{1,4})?$/.test(unitPrice)||(units(quantity)*units(unitPrice)+5000n)/10000n!==units(input.amount))fail('SHIPPING_INVALID');
  }
  const remark=input.remark===undefined?old?.remark||'':input.remark;
  if(typeof remark!=='string'||remark.length>5000)fail('SHIPPING_INVALID');
  const entryLines=shippingChargeLines(input.entryLines===undefined?old?.entryLines??null:input.entryLines,input.amount,input.currencyCode);
  for(const line of entryLines||[]){if(line.vatRate!==undefined&&Number(line.vatRate)>0){const vatCode=resolveAccountingCode(await tx.transactionCode.findFirst({where:{id:line.transactionCodeId,ownerOrgId:orgId,isActive:true},include:ACCOUNTING_CODE_INCLUDE}));if(!vatCode?.vatEnabled)fail('LEDGER_ACCOUNTING_CODE_INVALID',400);}if(line.transactionCodeId){const prior=(old?.entryLines||[]).find((row:any)=>row.id===line.id&&row.transactionCodeId===line.transactionCodeId);if(prior){line.code=prior.code||'';line.codeDescription=prior.codeDescription||'';}else{const code=resolveAccountingCode(await tx.transactionCode.findFirst({where:{id:line.transactionCodeId,ownerOrgId:orgId,isActive:true},include:ACCOUNTING_CODE_INCLUDE}));if(!code)fail('LEDGER_ACCOUNTING_CODE_INVALID',400);line.code=code.code;line.codeDescription=(code.nameEn||code.code).slice(0,500);}}}
  for(const code of new Set<string>((entryLines||[]).map((row:any)=>row.currencyCode||input.currencyCode))){if(!await tx.currency.findUnique({where:{code},select:{id:true}}))fail('SHIPPING_INVALID');}
  const sameNumber=(a:any,b:any)=>a===null&&b===null||a!==null&&b!==null&&units(a)===units(b);
  if(old&&input.purchaseReview){
   const [prior]=await tx.$queryRawUnsafe(`SELECT decision FROM "PurchaseReview" WHERE id=$1 AND "orgId"=$2 AND "jobId"=$3 AND "chargeId"=$4 AND "actorId"=$5 AND decision IS NOT NULL`,input.purchaseReview.id,orgId,id,input.id,actorId);
   if(!prior||prior.decision.number!==input.purchaseReview.number?.trim()||!isDeepStrictEqual(prior.decision.payments,input.purchaseReview.payments))fail('SHIPPING_CHANGED',409);
  }
  if(old&&(billId||!settlement&&targetBillId===null||settlement&&settlement.targetBillId===targetBillId)&&old.matches&&old.remark===remark&&old.direction===input.direction&&old.description===input.description.trim()&&old.currencyCode===input.currencyCode&&old.billId===billId&&old.partyId===partyId&&old.sourceKind===sourceKind&&sameNumber(old.quantity,quantity)&&sameNumber(old.unitPrice,unitPrice)&&old.chargeDate===chargeDate&&old.quantityUnit===quantityUnit&&isDeepStrictEqual(old.evidenceFiles||null,evidenceFiles)&&isDeepStrictEqual(old.entryLines||null,entryLines))return {...resolved,id:old.id,version:old.version,settlementNumber:settlement?.settlementNumber||null};
  if(job.service==='EXPRESS'&&(entryLines||[{quantityUnit}]).some((line:any)=>line.quantityUnit?.trim().toUpperCase()==='CWT')
    && !(Number(job.data.workDetails?.chargeableWeightKg??job.data.chargeableWeightKg)>0))fail('FREIGHT_CWT_REQUIRED');
  if(!billId&&(!financialCurrencySupported(input.currencyCode)||(entryLines||[]).some((row:any)=>!financialCurrencySupported(row.currencyCode||input.currencyCode))))fail('FINANCIAL_CURRENCY_UNSUPPORTED',400);
  if(old&&(await tx.$queryRawUnsafe('SELECT "chargeId" FROM "ShippingChargeFinancialLink" WHERE "chargeId"=$1 AND ("invoiceDraftId" IS NOT NULL OR "invoiceId" IS NOT NULL OR "expenseRequestId" IS NOT NULL)',old.id)).length)fail('SHIPPING_CHARGE_DOCUMENT_LINKED',409);
  if(old&&old.version!==input.version)fail('SHIPPING_CHANGED',409);
  if(input.purchaseReview&&old)fail('SHIPPING_CHANGED',409);
  if(input.direction==='PURCHASE')await assertJobPurchasePartner(tx,orgId,id,partyId);
  const updated=old?await tx.$queryRawUnsafe('UPDATE "ShippingChargeDraft" SET direction=$1,description=$2,"currencyCode"=$3,amount=$4::numeric,version=version+1,"updatedByEmployeeId"=$5,"updatedAt"=CURRENT_TIMESTAMP,"billId"=$7,quantity=$8::numeric,"unitPrice"=$9::numeric,"sourceKind"=$10,"partyId"=$11,"chargeDate"=$12,"quantityUnit"=$13,"evidenceFiles"=$14::jsonb,"entryLines"=$15::jsonb,remark=$16 WHERE id=$6 RETURNING *',input.direction,input.description.trim(),input.currencyCode,input.amount,actorId,input.id,billId,quantity,unitPrice,sourceKind,partyId,chargeDate,quantityUnit,evidenceFiles===null?null:JSON.stringify(evidenceFiles),entryLines===null?null:JSON.stringify(entryLines),remark):await tx.$queryRawUnsafe('INSERT INTO "ShippingChargeDraft"(id,"orgId","jobId",direction,description,"currencyCode",amount,"createdByEmployeeId","updatedByEmployeeId","billId",quantity,"unitPrice","sourceKind","partyId","chargeDate","quantityUnit","evidenceFiles","entryLines",remark) VALUES($1,$2,$3,$4,$5,$6,$7::numeric,$8,$8,$9,$10::numeric,$11::numeric,$12,$13,$14,$15,$16::jsonb,$17::jsonb,$18) RETURNING *',input.id,orgId,id,input.direction,input.description.trim(),input.currencyCode,input.amount,actorId,billId,quantity,unitPrice,sourceKind,partyId,chargeDate,quantityUnit,evidenceFiles===null?null:JSON.stringify(evidenceFiles),entryLines===null?null:JSON.stringify(entryLines),remark);
  if(input.purchaseReview)await confirmPurchase(tx,job,actorId,input,entryLines,evidenceFiles,updated[0].version);
  updated[0].remark=remark;
  const [savedSettlement]=billId?[{settlementNumber:null}]:await tx.$queryRawUnsafe('INSERT INTO "ShippingChargeSettlement"("chargeId","orgId","jobId","targetBillId") VALUES($1,$2,$3,$4) ON CONFLICT("chargeId") DO UPDATE SET "targetBillId"=EXCLUDED."targetBillId" RETURNING number::text AS "settlementNumber"',input.id,orgId,id,targetBillId);
  await tx.$executeRawUnsafe('INSERT INTO "FreightAudit"(id,"orgId",entity,"sourceId",version,"actorId","before","after") VALUES($1,$2,\'charge-drafts\',$3,$4,$5,$6::jsonb,$7::jsonb)',randomUUID(),orgId,input.id,updated[0].version,actorId,old?JSON.stringify({...old,targetBillId:settlement?.targetBillId||null,settlementNumber:settlement?.settlementNumber||null}):null,JSON.stringify({...updated[0],salesPartyKey,targetBillId,settlementNumber:savedSettlement.settlementNumber}));
  return {...resolved,id:input.id,version:updated[0].version,settlementNumber:savedSettlement.settlementNumber};
 });
}
export async function deleteShippingCharge(db:any,orgId:number,actorId:number,jobId:string,chargeId:string,input:any){
 if(!input||!Number.isSafeInteger(input.version)||input.version<1||Object.keys(input).some(key=>key!=='version'))fail('SHIPPING_INVALID');
 return retryEditTransaction(db,async(tx:any)=>{
  await freightForwarder(tx,orgId,actorId);
  const [prior]=await tx.$queryRawUnsafe('SELECT "after" FROM "FreightAudit" WHERE "orgId"=$1 AND entity=\'charge-deletions\' AND "sourceId"=$2 AND version=$3',orgId,chargeId,input.version);
  if(prior){if(prior.after.jobId!==jobId)fail('SHIPPING_NOT_FOUND',404);return prior.after;}
  const job=await memberJob(tx,orgId,jobId,true);if(job.orgId!==orgId)fail('SHIPPING_ACCESS_DENIED',403);
  if(job.receiptStatus!=='ACCEPTED'||job.status==='CANCELLED')fail('SHIPPING_NOT_ACCEPTED',409);
  const [charge]=await tx.$queryRawUnsafe('SELECT c.*,s.number::text AS "settlementNumber",s."targetBillId" FROM "ShippingChargeDraft" c LEFT JOIN "ShippingChargeSettlement" s ON s."chargeId"=c.id WHERE c.id=$1 AND c."orgId"=$2 AND c."jobId"=$3 FOR UPDATE OF c',chargeId,orgId,jobId);
  if(!charge)fail('SHIPPING_NOT_FOUND',404);if(charge.version!==input.version)fail('SHIPPING_CHANGED',409);
  if(charge.billId||(await tx.$queryRawUnsafe('SELECT "chargeId" FROM "ShippingSettlementIssue" WHERE "chargeId"=$1 UNION ALL SELECT "chargeId" FROM "ShippingChargeFinancialLink" WHERE "chargeId"=$1',chargeId)).length)fail('SHIPPING_CHARGE_DOCUMENT_LINKED',409);
  await tx.$queryRawUnsafe("SELECT set_config('baro.charge_delete_id',$1,true),set_config('baro.charge_delete_version',$2,true),set_config('baro.charge_delete_actor',$3,true),set_config('baro.charge_delete_org',$4,true)",chargeId,String(input.version),String(actorId),String(orgId));
  await tx.$executeRawUnsafe('DELETE FROM "ShippingChargeSettlement" WHERE "chargeId"=$1 AND "orgId"=$2',chargeId,orgId);
  await tx.$executeRawUnsafe('DELETE FROM "ShippingChargeDraft" WHERE id=$1 AND "orgId"=$2',chargeId,orgId);
  const result={id:chargeId,jobId,version:input.version,deleted:true};
  await tx.$executeRawUnsafe('INSERT INTO "FreightAudit"(id,"orgId",entity,"sourceId",version,"actorId","before","after") VALUES($1,$2,\'charge-deletions\',$3,$4,$5,$6::jsonb,$7::jsonb)',randomUUID(),orgId,chargeId,input.version,actorId,JSON.stringify(charge),JSON.stringify(result));
  return result;
 });
}
export function registerShippingRequestRoutes(app:any,db:any,gates:any){
 for(const [kind,direction,feature] of [['invoices','SALES','INVOICE'],['expenses','PURCHASE','OUTSOURCING_RECORD']] as const){
  const financialAccess=async(req:any,res:any)=>{
   const ctx=await gates.requireOrgRole(req,res,{allowedRoles:['ADMIN','ACCOUNTANT','OPERATOR'],allowSystemAdmin:false});if(!ctx)return null;
   const orgId=ctx.organization.id,actorId=gates.actorId();
   const employee=actorId&&await db.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE'}});
   if(!employee||!companyRoleFeatures((await gates.loadPolicy()).policy,ctx.organization.type,employee.orgRole).includes(feature)||!(await companyIndustryMenuFeatures(db,orgId,ctx.organization.type)).includes(feature))fail('SHIPPING_ACCESS_DENIED',403);
   return {orgId,actorId};
  };
  app.get('/shipping-financial-documents/'+kind,async(req:any,res:any)=>{const scope=await financialAccess(req,res);if(scope){res.setHeader('Cache-Control','no-store');res.json(await shippingFinancialDrafts(db,scope.orgId,direction));}});
  app.post('/shipping-financial-documents/'+kind+'/:chargeId',async(req:any,res:any)=>{const scope=await financialAccess(req,res);if(scope){res.setHeader('Cache-Control','no-store');res.json(await submitShippingFinancialDocument(db,scope.orgId,scope.actorId,req.params.chargeId,direction,req.body));}});
 }
 const access=async(req:any,res:any)=>{
  const ctx=await gates.requireOrgRole(req,res,{allowedRoles:['ADMIN','OPERATOR','ACCOUNTANT'],allowSystemAdmin:false});if(!ctx)return null;
  const orgId=ctx.organization.id,actorId=gates.actorId(),org=await actor(db,orgId,actorId),policy=(await gates.loadPolicy()).policy;
  const feature='SHIPPING_REQUEST';
  if(!companyRoleFeatures(policy,org.type,ctx.employee.orgRole).includes(feature)||!(await companyIndustryMenuFeatures(db,orgId,org.type)).includes(feature))fail('SHIPPING_ACCESS_DENIED',403);
  return {orgId,actorId,org};
 };
 const route=(method:string,path:string,work:any)=>app[method]('/shipping-requests'+path,async(req:any,res:any)=>{const scope=await access(req,res);if(scope)res.json(await work(scope,req));});
 srRoutes(route,db);
 route('get','',({orgId,actorId}:any)=>listShippingRequests(db,orgId,actorId));
 route('delete','/:id',({orgId,actorId}:any,req:any)=>deleteUnusedShippingRequest(db,orgId,actorId,req.params.id,req.body));
 route('get','/options',async({orgId,actorId,org}:any)=>({self:await db.organization.findUnique({where:{id:orgId},select:{id:true,code:true,name:true,nameKo:true,nameVi:true,country:true,address:true,phone:true,email:true,representative:true}}).then((row:any)=>row?{...row,contactName:row.representative}:row),customers:await freightOptions(db,orgId,actorId),forwarders:org.type==='SERVICE'?[]:(await transportPartners(db,orgId)).filter((p:any)=>p.type==='SERVICE')}));
 route('get','/parties',({orgId,actorId}:any,req:any)=>lookupShippingParties(db,orgId,actorId,req.query));
 route('get','/presets',(scope:any,req:any)=>listShippingPresets(db,scope,Number(req.query.customerId),String(req.query.kind),req.query.locationOwner));
 route('get','/requesters',({orgId,actorId}:any)=>listShippingRequesters(db,orgId,actorId));
 route('post','/general-customer',({orgId,actorId,org}:any)=>{
  if(org.type!=='SERVICE')fail('SHIPPING_ACCESS_DENIED',403);
  return retryEditTransaction(db,async(tx:any)=>({id:await shippingGeneralCustomer(tx,orgId,actorId,null,true)}));
 });
 route('get','/ports/:code/terminals',({orgId}:any,req:any)=>shippingPortTerminals(db,orgId,req.params.code));
 route('post','/ports/:code/terminals',(scope:any,req:any)=>saveShippingTerminal(db,scope,req.params.code,req.body));
 route('get','/ports',(_scope:any,req:any)=>{
  if(req.query.kind==='AIR')return searchShippingAirports(req.query.q??'');
  if(req.query.kind!==undefined&&req.query.kind!=='SEA')fail('SHIPPING_INVALID');
  return searchShippingPorts(db,req.query.q??'');
 });
 route('post','/presets',(scope:any,req:any)=>saveShippingPreset(db,scope,req.body));
 route('delete','/presets/:presetId',(scope:any,req:any)=>saveShippingPreset(db,scope,{...req.body,id:req.params.presetId},true));
 route('get','/:id',({orgId,actorId}:any,req:any)=>readShippingRequest(db,orgId,actorId,req.params.id));
 // The shared route guard already checked SHIPPING_REQUEST and the industry.
 const chargeAccess=async({orgId,actorId}:any)=>freightForwarder(db,orgId,actorId);
 route('get','/charge-sources/:chargeId',async(scope:any,req:any)=>{await chargeAccess(scope);return shippingChargeSource(db,scope.orgId,scope.actorId,req.params.chargeId);});
 const purchaseAccess=async(scope:any)=>{
  const employee=await chargeAccess(scope);
  const policy=(await gates.loadPolicy()).policy;
  if(!companyRoleFeatures(policy,scope.org.type,employee.orgRole).includes('OUTSOURCING_RECORD')||!(await companyIndustryMenuFeatures(db,scope.orgId,scope.org.type)).includes('OUTSOURCING_RECORD'))fail('SHIPPING_ACCESS_DENIED',403);
 };
 route('get','/purchase-reviews/inbox',async(scope:any,req:any)=>{
  await purchaseAccess(scope);
  return purchaseInbox(db,scope.orgId,scope.actorId,typeof req.query.runId==='string'?req.query.runId:undefined);
 });
 const purchaseJob=async(scope:any,req:any)=>{
  await purchaseAccess(scope);
  const job=await memberJob(db,scope.orgId,req.params.id);
  if(job.orgId!==scope.orgId||job.status==='CANCELLED'||job.receiptStatus!=='ACCEPTED')fail('SHIPPING_NOT_ACCEPTED',409);
  return job;
 };
 route('post','/:id/purchase-reviews',async(scope:any,req:any)=>enqueuePurchase(db,await purchaseJob(scope,req),scope.actorId,req.body));
 route('get','/:id/purchase-reviews/:run',async(scope:any,req:any)=>{
  const job=await purchaseJob(scope,req);
  return readPurchase(db,scope.orgId,job.id,scope.actorId,req.params.run,req.query.chargeId,req.query.attachmentId);
 });
 route('get','/:id/purchase-history/:charge',async(scope:any,req:any)=>{
  const job=await purchaseJob(scope,req);
  return db.$queryRawUnsafe(`SELECT id,result,decision,"confirmedAt",context-'catalog' AS context FROM "PurchaseReview" WHERE "orgId"=$1 AND "jobId"=$2 AND "chargeId"=$3 AND decision IS NOT NULL`,scope.orgId,job.id,req.params.charge);
 });
 route('get','/:id/charges',async(scope:any,req:any)=>{await chargeAccess(scope);return shippingCharges(db,scope.orgId,scope.actorId,req.params.id);});
 route('post','/:id/settlements/:chargeId/issue',async(scope:any,req:any)=>{await chargeAccess(scope);return namedDocument(db,scope.orgId,'ShippingSettlementIssue',await issueShippingSettlement(db,scope.orgId,scope.actorId,req.params.id,req.params.chargeId,req.body));});
 route('get','/:id/settlements/:chargeId',async(scope:any,req:any)=>{await chargeAccess(scope);return namedDocument(db,scope.orgId,'ShippingSettlementIssue',await readShippingSettlementIssue(db,scope.orgId,scope.actorId,req.params.id,req.params.chargeId));});
 route('delete','/:id/charges/:chargeId',async(scope:any,req:any)=>{await chargeAccess(scope);return deleteShippingCharge(db,scope.orgId,scope.actorId,req.params.id,req.params.chargeId,req.body);});
 route('post','/:id/charges',async(scope:any,req:any)=>{if(req.body?.purchaseReview)await purchaseJob(scope,req);else await chargeAccess(scope);return saveShippingCharge(db,scope.orgId,scope.actorId,req.params.id,req.body);});
 route('post','/:id/documents/share',({orgId,actorId}:any,req:any)=>shareShippingDocument(db,orgId,actorId,req.params.id,req.body));
 route('post','',async({orgId,actorId}:any,req:any)=>(await import('./shippingWriteApproval.js')).submitShippingWrite(db,orgId,actorId,'CUSTOMER',req.body));
 route('post','/:id',async({orgId,actorId}:any,req:any)=>req.body?.action==='EDIT'?(await import('./shippingWriteApproval.js')).submitShippingWrite(db,orgId,actorId,'CUSTOMER',req.body,req.params.id):actOnShippingRequest(db,orgId,actorId,req.params.id,req.body));
}

// Compatibility import name; the same unused-only rules apply.
export const deleteRejectedShippingRequest=deleteUnusedShippingRequest;
