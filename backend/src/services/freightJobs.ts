import {namedDocument} from './documentFileName';
import {assertSailing,sailingChanged,seaVoyage} from './shippingVoyage';
import {isImportHouse} from './importHouse';
import {srRoutes} from './srAnalysis';
import {removeShippingDocument} from './shippingDocumentRemoval';
import {confirmBillReview,queueBillReviews,readBillReviews,requestBillReviews} from './localAiBillReviews';
import {billPartyBasis,forwarderPartyReferences} from './shippingBillPartyBasis';
import {enqueueBillAnalysis,readBillAnalyses,retryBillAnalysis,registerBillAnalysis} from './localAiBills';
import {logisticsIndustryAssignments} from './logisticsStageIndustries';
import {jobStagePartners,jobStagePartnerIds} from './jobStagePartners';
import {syncJobFromBill,bookingDifference} from './shippingSharedData';
import {billPortLabels} from './billPortLabels';
import {linkedJobBills,searchJobMasters,changeJobMasterLink} from './freightMasterLinks';
import {randomUUID} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {retryEditTransaction} from '../utils/editRevision';
import {freightActor,freightForwarder,listFreight,saveFreight,isLogisticsStagePartner} from './freightOperations';
import {saveJobProgress,createJobDocument,saveJobOperationDetails} from './freightJobWorkflow';
import {saveShippingTradeDocument} from './shippingTradeDocuments';
import {billData} from './freightBillData';
import {billBranding,saveBillBranding,houseBillNumber} from './freightBillSettings';
const fail=(code:string,status=400):never=>{throw createHttpError(status,code);};
const text=(v:any,max=120)=>typeof v==='string'&&v.trim().length<=max?v.trim():fail('FREIGHT_INVALID_INPUT');
async function job(db:any,orgId:number,id:string,lock=false){
 const rows=await db.$queryRawUnsafe(`SELECT * FROM "FreightJob" WHERE baro_shipping_active(id) AND id=$1 AND "orgId"=$2${lock?' FOR UPDATE':''}`,id,orgId);
 if(!rows.length)fail('FREIGHT_NOT_FOUND',404);return rows[0];
}
export async function jobDetail(db:any,orgId:number,actorId:number,id:string){
 await freightActor(db,orgId,actorId);const row=await job(db,orgId,id);
 const bills=await linkedJobBills(db,orgId,id);
 const forwarderParties=await forwarderPartyReferences(db,orgId);
 for(const bill of bills)bill.partyBasis=billPartyBasis({...row,bills},bill,forwarderParties);
 const documents=await db.$queryRawUnsafe('SELECT id,kind,number,baro_document_name("orgId",\'FreightDocument\',id) AS "fileName",baro_document_name("orgId",\'FreightConversion\',id) AS "conversionFileName","sourceVersion","createdAt",snapshot->\'tradeDocument\'->>\'sourceMode\' AS "sourceMode" FROM "FreightDocument" WHERE "orgId"=$1 AND "jobId"=$2 AND NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"=$1 AND r."sourceKind"=\'DOCUMENT\' AND r."sourceId"="FreightDocument".id) ORDER BY "createdAt" DESC,id',orgId,id);
 const removedImports=await db.$queryRawUnsafe('SELECT "sourceId" FROM "ShippingDocumentRemoval" WHERE "orgId"=$1 AND ("jobId"=$2 OR "sourceId"=ANY($3::text[])) AND "sourceKind"=\'IMPORT\'',orgId,id,bills.map((bill:any)=>bill.data?.sourceImportId).filter(Boolean));
 const assignee=Number.isSafeInteger(row.data?.assigneeId)?await db.employee.findFirst({where:{id:row.data.assigneeId,orgId},select:{id:true,name:true,employeeNo:true}}):null;
 const billPorts=await billPortLabels(db,row);
 return {...row,seaVoyage:seaVoyage({...row,billPorts},bills),bookingDifference:bookingDifference(row,bills),scopeChanged:Boolean(row.data?.routeScopeChangedAt),stagePartners:await jobStagePartners(db,orgId,id),stagePartnerIds:await jobStagePartnerIds(db,orgId,id),bills,documents,removedImportIds:removedImports.map((row:any)=>row.sourceId),assignee,billPorts};
}
export async function jobOptions(db:any,orgId:number,actorId:number){
 const actor=await freightForwarder(db,orgId,actorId);
 const branding=await billBranding(db,orgId);
 const forwarder=await db.organization.findUnique({where:{id:orgId},select:{id:true,code:true,name:true,nameKo:true,nameVi:true,country:true,address:true,representative:true,phone:true,email:true}});
 return {billBranding:{...branding,canEdit:actor.orgRole==='ADMIN'},forwarder:{...forwarder,logisticsIndustries:(await logisticsIndustryAssignments(db,orgId,[orgId])).map(({entityId,...industry}:any)=>industry),isLogisticsPartner:await isLogisticsStagePartner(db,orgId,orgId)},employees:await db.employee.findMany({where:{orgId,status:'ACTIVE',orgRole:'OPERATOR'},select:{id:true,name:true,employeeNo:true},orderBy:{name:'asc'}}),currencies:await db.currency.findMany({select:{code:true,name:true},orderBy:{code:'asc'}})};
}
export async function saveJobBill(db:any,orgId:number,actorId:number,jobId:string,input:any,id?:string,remove=false){
 await freightForwarder(db,orgId,actorId);
 return retryEditTransaction(db,async(tx:any)=>{
  await freightForwarder(tx,orgId,actorId);
  if(id){const source=await tx.$queryRawUnsafe('SELECT "jobId" FROM "FreightBill" WHERE id=$1 AND "orgId"=$2',id,orgId);if(source.length)await tx.$queryRawUnsafe('SELECT id FROM "FreightJob" WHERE baro_shipping_active(id) AND "orgId"=$1 AND id=ANY($2::text[]) ORDER BY id FOR UPDATE',orgId,[jobId,source[0].jobId]);}
  const current=await job(tx,orgId,jobId,true);
  if(current.receiptStatus!=='ACCEPTED'||current.status==='CANCELLED')fail('SHIPPING_NOT_ACCEPTED',409);
  const before=id?(await tx.$queryRawUnsafe('SELECT b.* FROM "FreightBill" b WHERE id=$1 AND "orgId"=$2 AND (kind=\'HOUSE\' AND "jobId"=$3 OR kind=\'MASTER\' AND EXISTS(SELECT 1 FROM "FreightJobMaster" l WHERE l."jobId"=$3 AND l."orgId"=$2 AND l."masterBillId"=b.id AND l."deletedAt" IS NULL)) AND "deletedAt" IS NULL',id,orgId,jobId))[0]:null;
  if(remove&&id&&!before&&Number.isSafeInteger(input?.version)){
   const [done]=await tx.$queryRawUnsafe(`SELECT * FROM "FreightBill" WHERE id=$1 AND "orgId"=$2 AND "jobId"=$3 AND ("deletedAt" IS NOT NULL OR data->>'excludedFromJobAt' IS NOT NULL) AND version=$4 AND "updatedByEmployeeId"=$5`,id,orgId,jobId,input.version+1,actorId);
   if(done)return done;
  }
  if(before?.data?.excludedFromJobAt){
   if(remove&&input.exclude===true&&before.jobId===jobId&&before.version===input.version+1&&before.updatedByEmployeeId===actorId)return before;
   fail('FREIGHT_NOT_FOUND',404);
  }
  if(id&&!before)fail('FREIGHT_NOT_FOUND',404);
  if(remove&&input.jobVersion!==undefined&&input.jobVersion!==current.version)fail('FREIGHT_CHANGED',409);
  const kind=before?.kind||input.kind;if(!['MASTER','HOUSE'].includes(kind)||before&&input.kind&&input.kind!==kind||input.masterIds!==undefined)fail('FREIGHT_INVALID_INPUT');
  let number=remove?before.number:text(input.number??'');const issuer=remove?before.issuer:text(input.issuer??'',200);
  if(!number&&(kind==='MASTER'||current.mode!=='SEA'))fail('FREIGHT_REQUIRED');
  if(!remove&&kind==='MASTER'&&number&&(!before||before.number!==number)){
   const conflict=await tx.$queryRawUnsafe(`SELECT b.id FROM "FreightBill" b JOIN "FreightJobMaster" l ON l."orgId"=b."orgId" AND l."masterBillId"=b.id
     WHERE b."orgId"=$1 AND l."jobId"=$2 AND l."deletedAt" IS NULL AND b."deletedAt" IS NULL AND b.data->>'excludedFromJobAt' IS NULL AND upper(b.number)=upper($3) AND b.id<>$4 LIMIT 1`,orgId,jobId,number,id||input.id||'');
   if(conflict.length)fail('FREIGHT_MBL_NUMBER_EXISTS',409);
  }
  if(before?.houseNumberManaged&&!remove&&number&&number!==before.number)fail('FREIGHT_HBL_NUMBER_IMMUTABLE',409);
  if(before?.houseNumberManaged&&!number)number=before.number;
  const masterId=remove?before.masterId:input.masterId==null||input.masterId===''?null:text(input.masterId,100);

  const data=remove?before.data:input.data===undefined?before?.data||{}:billData(input.data);
  if(!remove){
   if(before?.data?.sourceImportId&&data.sourceImportId!==before.data.sourceImportId)fail('FREIGHT_INVALID_INPUT');
   if(data.sourceImportId){
    const [source]=await tx.$queryRawUnsafe('SELECT id,registration,"registeredBillId" FROM "LocalAiBillImport" WHERE id=$1 AND "orgId"=$2 AND "jobId"=$3 AND kind=$4 AND status=\'READY\' FOR UPDATE',data.sourceImportId,orgId,before?.jobId||jobId,kind);
    if(!source||source.registration?.sharedMasterId)fail('FREIGHT_INVALID_INPUT');
    if(source.registration?.autoRegister&&source.registeredBillId&&source.registeredBillId!==(before?.id||input.id))fail('FREIGHT_CHANGED',409);
    if(!number)fail('FREIGHT_REQUIRED');
   }
  }
  if(!remove&&before?.data?.cbmFormula&&input.data?.cbm!==undefined&&!Object.hasOwn(input.data,'cbmFormula'))data.cbmFormula='';
  if(!remove){
   const status=data.surrenderStatus||'NONE',oldStatus=before?.data?.surrenderStatus||'NONE';
   if(status!=='NONE'&&(current.mode!=='SEA'||data.releaseType==='SEA_WAYBILL'))fail('FREIGHT_SURRENDER_SCOPE');
   if(status==='REQUESTED'&&!data.surrenderRequestedAt||status==='CONFIRMED'&&(!data.surrenderConfirmedAt||!data.surrenderReference))fail('FREIGHT_SURRENDER_CONFIRMATION_REQUIRED');
   if(oldStatus==='CONFIRMED'&&status!=='CONFIRMED'&&!data.surrenderReason)fail('FREIGHT_SURRENDER_REASON_REQUIRED');
   if(data.surrenderRequestedAt&&data.surrenderConfirmedAt&&data.surrenderConfirmedAt<data.surrenderRequestedAt)fail('FREIGHT_INVALID_INPUT');
   for(const key of ['surrenderRecordedBy','surrenderRecordedAt']){delete data[key];if(before?.data?.[key])data[key]=before.data[key];}
   const changed=['surrenderStatus','surrenderRequestedAt','surrenderConfirmedAt','surrenderReference','surrenderReason'].some(key=>(data[key]||'')!==(before?.data?.[key]||''));
   if(kind!=='HOUSE'&&changed&&(status!=='NONE'||oldStatus!=='NONE'||['surrenderRequestedAt','surrenderConfirmedAt','surrenderReference','surrenderReason'].some(key=>data[key])))fail('FREIGHT_SURRENDER_SCOPE');
   if(changed&&status!=='NONE'||oldStatus==='CONFIRMED'&&status!==oldStatus){data.surrenderRecordedBy=String(actorId);data.surrenderRecordedAt=new Date().toISOString();}
  }
  if(before&&!remove&&before.number===number&&before.issuer===issuer&&before.masterId===masterId&&JSON.stringify(billData(before.data||{}))===JSON.stringify(data)){
   if(before.version===input.version||before.version===input.version+1)return before;
  }
  if(before&&before.version!==input.version)fail('FREIGHT_CHANGED',409);
  if(masterId&&(kind!=='HOUSE'||!(await tx.$queryRawUnsafe('SELECT b.id FROM "FreightBill" b WHERE id=$1 AND "orgId"=$2 AND kind=\'MASTER\' AND "deletedAt" IS NULL AND data->>\'excludedFromJobAt\' IS NULL AND EXISTS(SELECT 1 FROM "FreightJobMaster" l WHERE l."jobId"=$3 AND l."orgId"=$2 AND l."masterBillId"=b.id AND l."deletedAt" IS NULL) FOR SHARE',masterId,orgId,jobId)).length))fail('FREIGHT_MASTER_SCOPE');
  if(remove&&kind==='MASTER'&&(await tx.$queryRawUnsafe('SELECT id FROM "FreightBill" WHERE "masterId"=$1 AND "orgId"=$2 AND "deletedAt" IS NULL AND data->>\'excludedFromJobAt\' IS NULL',id,orgId)).length)fail('FREIGHT_MASTER_HAS_HOUSES',409);
  if(remove&&(await tx.$queryRawUnsafe('SELECT id FROM "ShippingChargeDraft" WHERE "billId"=$1 AND "orgId"=$2 UNION ALL SELECT "chargeId" AS id FROM "ShippingChargeSettlement" WHERE "targetBillId"=$1 AND "orgId"=$2 LIMIT 1',id,orgId)).length)fail('FREIGHT_BILL_HAS_CHARGES',409);
  if(remove&&(await tx.$queryRawUnsafe(`SELECT id FROM "FreightDocument" WHERE "orgId"=$1 AND NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"=$1 AND r."sourceKind"='DOCUMENT' AND r."sourceId"="FreightDocument".id) AND (snapshot->'source'->'bill'->>'id'=$2 OR snapshot->'source'->'master'->>'id'=$2) LIMIT 1`,orgId,id)).length)fail('FREIGHT_BILL_HAS_DOCUMENTS',409);
  if(remove&&kind==='MASTER'){
   if((await tx.$queryRawUnsafe('SELECT "jobId" FROM "FreightJobMaster" WHERE "masterBillId"=$1 AND "orgId"=$2 AND "jobId"<>$3 AND "deletedAt" IS NULL LIMIT 1',id,orgId,jobId)).length)fail('FREIGHT_MASTER_HAS_JOBS',409);
   await tx.$executeRawUnsafe('UPDATE "FreightJobMaster" SET "deletedAt"=CURRENT_TIMESTAMP,version=version+1,"updatedByEmployeeId"=$1,"updatedAt"=CURRENT_TIMESTAMP WHERE "masterBillId"=$2 AND "jobId"=$3 AND "orgId"=$4 AND "deletedAt" IS NULL',actorId,id,jobId,orgId);
  }
  // A client-generated ID makes creation safely retryable, without number merging.
  const billId=id||text(input.id,80);if(!billId)fail('FREIGHT_REQUIRED');
  let rows;
  if(before&&!remove&&kind==='HOUSE'){
   if(await isImportHouse(tx,orgId,current,kind)){
    if(!before.data?.sourceImportId||!number)fail('FREIGHT_DOCUMENT_REQUIRED');
    if(data.logoDataUrl&&data.logoDataUrl!==before.data.logoDataUrl)fail('FREIGHT_INVALID_INPUT');
   }
   await houseBillNumber(tx,orgId,number,before.id);
  }
  if(remove&&input.exclude===true){
   // Keep the registered row and the original import FK. Audit retains the previous Master allocation.
   if(!before||before.jobId!==jobId||!Number.isSafeInteger(input.jobVersion))fail('FREIGHT_CHANGED',409);
   rows=await tx.$queryRawUnsafe(`UPDATE "FreightBill" SET "masterId"=NULL,data=data||jsonb_build_object('excludedFromJobAt',CURRENT_TIMESTAMP),
    version=version+1,"updatedByEmployeeId"=$1,"updatedAt"=CURRENT_TIMESTAMP WHERE id=$2 AND "orgId"=$3 RETURNING *`,actorId,id,orgId);
  }else if(before){
   if(!remove&&current.mode==='SEA'&&(sailingChanged(before.data,data)||masterId&&masterId!==before.masterId)){
    await assertSailing(tx,current,await linkedJobBills(tx,orgId,jobId),data,id);
    if(kind==='MASTER'){
     const others=await tx.$queryRawUnsafe(`SELECT j.* FROM "FreightJob" j JOIN "FreightJobMaster" l ON l."jobId"=j.id AND j."orgId"=l."orgId" WHERE l."masterBillId"=$1 AND l."orgId"=$2 AND l."deletedAt" IS NULL AND j.id<>$3 AND baro_shipping_active(j.id) ORDER BY j.id FOR UPDATE OF j`,id,orgId,jobId);
     for(const other of others)await assertSailing(tx,other,await linkedJobBills(tx,orgId,other.id),data,id);
    }
   }
   if(!remove&&data.logoDataUrl&&data.logoDataUrl!==before.data?.logoDataUrl&&data.logoDataUrl!==(await billBranding(tx,orgId)).logoDataUrl)fail('FREIGHT_COMPANY_LOGO_REQUIRED');
   rows=await tx.$queryRawUnsafe('UPDATE "FreightBill" SET number=$1,issuer=$2,"masterId"=$3,"deletedAt"=$4,version=version+1,"updatedByEmployeeId"=$5,"updatedAt"=CURRENT_TIMESTAMP,data=$8::jsonb WHERE id=$6 AND "orgId"=$7 RETURNING *',number,issuer,masterId,remove?new Date():null,actorId,billId,orgId,JSON.stringify(data));
  }else{
   const previous=(await tx.$queryRawUnsafe('SELECT * FROM "FreightBill" WHERE id=$1',billId))[0];
   if(previous){if(kind==='MASTER'&&previous.data?.logoDataUrl==='')data.logoDataUrl='';if(input.data?.logoDataUrl===undefined&&previous.data?.logoDataUrl!==undefined)data.logoDataUrl=previous.data.logoDataUrl;const sameData=(value:any)=>JSON.stringify(billData(Object.fromEntries(Object.entries(value).filter(([key])=>!['surrenderRecordedBy','surrenderRecordedAt'].includes(key)))));if(previous.data?.excludedFromJobAt||previous.orgId!==orgId||previous.jobId!==jobId||previous.kind!==kind||number&&previous.number!==number||previous.issuer!==issuer||previous.masterId!==masterId||sameData(previous.data||{})!==sameData(data)||previous.deletedAt)fail('FREIGHT_CHANGED',409);return previous;}
   if(current.mode==='SEA')await assertSailing(tx,current,await linkedJobBills(tx,orgId,jobId),data);
   const imported=await isImportHouse(tx,orgId,current,kind);
   if(imported){
    if(!data.sourceImportId)fail('FREIGHT_DOCUMENT_REQUIRED');
    const removed=await tx.$queryRawUnsafe(`SELECT 1 FROM "ShippingDocumentRemoval" WHERE "orgId"=$1 AND "sourceKind" IN ('IMPORT','DOCUMENT') AND "sourceId"=$2`,orgId,data.sourceImportId);
    if(removed.length)fail('FREIGHT_DOCUMENT_REQUIRED');
   }
   const logo=kind==='MASTER'||imported?'':(await billBranding(tx,orgId)).logoDataUrl;if(kind==='MASTER'||imported)data.logoDataUrl='';else if(data.logoDataUrl===undefined)data.logoDataUrl=logo;else if(data.logoDataUrl&&data.logoDataUrl!==logo)fail('FREIGHT_COMPANY_LOGO_REQUIRED');
   if(kind==='HOUSE')number=await houseBillNumber(tx,orgId,number);
   rows=await tx.$queryRawUnsafe('INSERT INTO "FreightBill"(id,"orgId","jobId",kind,number,issuer,"masterId",data,"createdByEmployeeId","updatedByEmployeeId","houseNumberManaged") VALUES($1,$2,$3,$4,$5,$6,$7,$9::jsonb,$8,$8,$10) RETURNING *',billId,orgId,jobId,kind,number,issuer,masterId,actorId,JSON.stringify(data),kind==='HOUSE'&&!data.sourceImportId);
  }
  await tx.$executeRawUnsafe('INSERT INTO "FreightAudit"(id,"orgId",entity,"sourceId",version,"actorId","before","after") VALUES($1,$2,\'bills\',$3,$4,$5,$6::jsonb,$7::jsonb)',randomUUID(),orgId,billId,rows[0].version,actorId,before?JSON.stringify(before):null,JSON.stringify(rows[0]));
  if(!remove&&data.sourceImportId)await tx.$executeRawUnsafe('UPDATE "LocalAiBillImport" SET "registeredBillId"=$2,"registrationError"=NULL WHERE id=$1 AND registration->>\'autoRegister\'=\'true\' AND "registeredBillId" IS NULL',data.sourceImportId,billId);
  await syncJobFromBill(tx,actorId,current,before,rows[0]);
  if(!remove)await queueBillReviews(tx,orgId,jobId);
  return rows[0];
 });
}
// Legacy maintenance/test compatibility only; no public route uses composition setup.
export async function saveDocumentSetup(db:any,orgId:number,actorId:number,jobId:string,input:any){
 await freightForwarder(db,orgId,actorId);
 if(!input||Object.keys(input).some(key=>!['version','composition','documentType'].includes(key))||!['MASTER_ONLY','MASTER_HOUSE','HOUSE_ONLY'].includes(input.composition))fail('FREIGHT_INVALID_INPUT');
 return retryEditTransaction(db,async(tx:any)=>{
  await freightForwarder(tx,orgId,actorId);const current=await job(tx,orgId,jobId,true);
  if(current.receiptStatus!=='ACCEPTED'||current.status==='CANCELLED')fail('SHIPPING_NOT_ACCEPTED',409);
  const allowed=current.service==='EXPRESS'?['WAYBILL']:current.mode==='SEA'?['BILL_OF_LADING','SEA_WAYBILL']:current.mode==='AIR'?['AIR_WAYBILL']:['WAYBILL'];
  if(!allowed.includes(input.documentType))fail('FREIGHT_INVALID_INPUT');
  const setup={composition:input.composition,documentType:input.documentType};
  if(JSON.stringify(current.data.documentSetup)===JSON.stringify(setup))return current;
  if(current.version!==input.version)fail('FREIGHT_CHANGED',409);
  // Changing a display preference must never remove or reclassify saved bills.
  const bills=await tx.$queryRawUnsafe('SELECT kind FROM "FreightBill" WHERE "orgId"=$1 AND "jobId"=$2 AND "deletedAt" IS NULL AND data->>\'excludedFromJobAt\' IS NULL',orgId,jobId);
  if(bills.some((bill:any)=>input.composition==='MASTER_ONLY'&&bill.kind==='HOUSE'||input.composition==='HOUSE_ONLY'&&bill.kind==='MASTER'))fail('FREIGHT_COMPOSITION_HAS_BILLS',409);
  if(input.composition==='MASTER_ONLY'&&bills.filter((bill:any)=>bill.kind==='MASTER').length>1)fail('FREIGHT_COMPOSITION_HAS_BILLS',409);
  if(bills.length&&current.data.documentSetup?.documentType&&current.data.documentSetup.documentType!==input.documentType)fail('FREIGHT_COMPOSITION_HAS_BILLS',409);
  const rows=await tx.$queryRawUnsafe('UPDATE "FreightJob" SET data=$1::jsonb,version=version+1,"updatedByEmployeeId"=$2,"updatedAt"=CURRENT_TIMESTAMP WHERE id=$3 AND "orgId"=$4 RETURNING *',JSON.stringify({...current.data,documentSetup:setup}),actorId,jobId,orgId);
  await tx.$executeRawUnsafe('INSERT INTO "FreightAudit"(id,"orgId",entity,"sourceId",version,"actorId","before","after") VALUES($1,$2,\'document-setup\',$3,$4,$5,$6::jsonb,$7::jsonb)',randomUUID(),orgId,jobId,rows[0].version,actorId,JSON.stringify(current),JSON.stringify(rows[0]));
  return rows[0];
 });
}
export function prepareTransportJobInput(input:any,previous:any=null){
 if(!['shipper','consignee'].every(role=>input?.data?.[role+'Id']||input?.data?.[role+'Party']?.name?.trim()))fail('FREIGHT_PARTIES_REQUIRED');
 const general=input.service==='EXPRESS'&&input.data.generalCustomer===true;
 const role=general?null:input.data.customerRole||(input.customerId===input.data.shipperId?'shipper':input.customerId===input.data.consigneeId?'consignee':null);
 if(general?input.data.customerRole!=null:!role||!['shipper','consignee','forwarder',...(previous?.data?.customerRole==='notify'?['notify']:[])].includes(role)||role!=='forwarder'&&input.data[role+'Id']!==input.customerId)fail('FREIGHT_CUSTOMER_ROLE');
 if(!input.data.workScope)fail('FREIGHT_SCOPE_REQUIRED');
 return {...input,data:{...input.data,customerRole:role},status:previous?.status??'DRAFT',masterId:previous?.masterId??null,houseStatus:previous?.houseStatus??'NONE',houseNumber:previous?.houseNumber??null};
}
export function registerJobRoutes(app:any,db:any,access:any){
 const route=(method:string,path:string,work:any)=>app[method]('/freight/transport-jobs'+path,async(req:any,res:any)=>{const scope=await access(req,res);if(scope)res.json(await work(scope,req));});
 srRoutes(route,db);
 route('get','',({orgId,actorId}:any,req:any)=>listFreight(db,orgId,actorId,'jobs',req.query));
 route('put','/bill-branding',({orgId,actorId}:any,req:any)=>saveBillBranding(db,orgId,actorId,req.body));
 route('get','/options',({orgId,actorId}:any)=>jobOptions(db,orgId,actorId));
 route('delete','/:id/bl-imports/:importId',({orgId,actorId}:any,req:any)=>removeShippingDocument(db,orgId,actorId,req.params.id,'IMPORT',req.params.importId));
 route('delete','/:id/documents/:documentId',({orgId,actorId}:any,req:any)=>removeShippingDocument(db,orgId,actorId,req.params.id,'DOCUMENT',req.params.documentId));
 route('post','/:id/bl-imports',({orgId,actorId}:any,req:any)=>enqueueBillAnalysis(db,orgId,actorId,req.params.id,req.body));
 route('get','/:id/bl-imports/:importId',async({orgId,actorId}:any,req:any)=>{
  await readBillAnalyses(db,orgId,actorId,req.params.id);
  const [row]=await db.$queryRawUnsafe(`SELECT base64,mime,"fileName" AS "originalFileName",
   coalesce(baro_document_name("orgId",CASE WHEN kind='REFERENCE' THEN 'FreightDocument' ELSE 'LocalAiBillImport' END,id),"fileName") AS "fileName" FROM "LocalAiBillImport" WHERE id=$1 AND "orgId"=$2 AND "jobId"=$3 AND NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"=$2 AND r."sourceKind"='IMPORT' AND r."sourceId"=$1)`,req.params.importId,orgId,req.params.id);
  if(!row)fail('FREIGHT_NOT_FOUND',404);return row;
 });
 route('post','/:id/document-reviews/:reviewId/confirm',({orgId,actorId}:any,req:any)=>confirmBillReview(db,orgId,actorId,req.params.id,req.params.reviewId,req.body));
 route('get','/:id/document-reviews',({orgId,actorId}:any,req:any)=>readBillReviews(db,orgId,actorId,req.params.id));
 route('post','/:id/document-reviews',({orgId,actorId}:any,req:any)=>requestBillReviews(db,orgId,actorId,req.params.id,req.body?.clientKey,req.body?.repeatIds));
 route('get','/:id/bl-imports',({orgId,actorId}:any,req:any)=>readBillAnalyses(db,orgId,actorId,req.params.id));
 route('post','/:id/bl-imports/:importId/register',({orgId,actorId}:any,req:any)=>registerBillAnalysis(db,orgId,actorId,req.params.id,req.params.importId));
 route('get','/:id/trade-documents/:documentId/conversion',async({orgId,actorId}:any,req:any)=>{
  await freightForwarder(db,orgId,actorId);
  const [row]=await db.$queryRawUnsafe(`SELECT q.status,q.result FROM "LocalAiBillImport" q
   JOIN "FreightDocument" d ON d.id=q.id AND d."jobId"=q."jobId" AND d."orgId"=q."orgId"
   WHERE q.kind='REFERENCE' AND q."orgId"=$1 AND q."jobId"=$2 AND q.id=$3 AND baro_shipping_active(q."jobId")
   AND NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"=q."orgId" AND r."sourceId"=q.id)`,orgId,req.params.id,req.params.documentId);
  return row||{status:'ORIGINAL'};
 });
 route('post','/:id/bl-imports/:importId/retry',({orgId,actorId}:any,req:any)=>retryBillAnalysis(db,orgId,actorId,req.params.id,req.params.importId));
 route('get','/:id/master-bills',({orgId,actorId}:any,req:any)=>searchJobMasters(db,orgId,actorId,req.params.id,req.query.q||''));
 route('post','/:id/master-links/:masterId',({orgId,actorId}:any,req:any)=>changeJobMasterLink(db,orgId,actorId,req.params.id,req.params.masterId,req.body));
 route('delete','/:id/master-links/:masterId',({orgId,actorId}:any,req:any)=>changeJobMasterLink(db,orgId,actorId,req.params.id,req.params.masterId,req.body,true));
 route('get','/:id',({orgId,actorId}:any,req:any)=>jobDetail(db,orgId,actorId,req.params.id));
 const save=async({orgId,actorId}:any,req:any)=>{
  const {submitShippingWrite}=await import('./shippingWriteApproval.js');
  return submitShippingWrite(db,orgId,actorId,'FORWARDER',req.body,req.params.id);
 };
 route('post','',save);route('put','/:id',save);
 // Legacy documentSetup remains readable for old records; new composition writes are retired.
 route('put','/:id/progress',({orgId,actorId}:any,req:any)=>saveJobProgress(db,orgId,actorId,req.params.id,req.body));
 route('put','/:id/operation-details',({orgId,actorId}:any,req:any)=>saveJobOperationDetails(db,orgId,actorId,req.params.id,req.body));
 route('post','/:id/documents',async({orgId,actorId}:any,req:any)=>namedDocument(db,orgId,'FreightDocument',await createJobDocument(db,orgId,actorId,req.params.id,req.body)));
 route('post','/:id/trade-documents',async({orgId,actorId}:any,req:any)=>namedDocument(db,orgId,'FreightDocument',await saveShippingTradeDocument(db,orgId,actorId,req.params.id,req.body)));
 route('post','/:id/bills',({orgId,actorId}:any,req:any)=>saveJobBill(db,orgId,actorId,req.params.id,req.body));
 route('put','/:id/bills/:billId',({orgId,actorId}:any,req:any)=>saveJobBill(db,orgId,actorId,req.params.id,req.body,req.params.billId));
 route('delete','/:id/bills/:billId',({orgId,actorId}:any,req:any)=>saveJobBill(db,orgId,actorId,req.params.id,req.body,req.params.billId,true));
}
