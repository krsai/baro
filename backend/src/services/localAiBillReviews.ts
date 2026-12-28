import {agreedSailingFields,billSailing} from './shippingVoyage';
import {linkedJobBills} from './freightMasterLinks';
import {fillDocumentOperations} from './shippingDocumentOperations';
import {reviewChoices,reviewPatch} from './shippingReviewChoices';
import {billPortLabels} from './billPortLabels';
import {billPartyBasis,forwarderPartyReferences} from './shippingBillPartyBasis';
import {billHouseTotalChecks,houseTotalFinding} from './shippingBillReviewTotals';
import {equivalentBillCheck} from './shippingBillComparison';
import {createHash,randomUUID} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {retryEditTransaction} from '../utils/editRevision';
import {shippingReviewTargets,extractionValues,project} from './shippingReviewTargets';
import {validateBillExtraction} from './localAiBills';
import {documentFields} from './shippingTradeDocuments';
import {freightForwarder} from './freightOperations';

const fail=(code:string,status=400):never=>{throw createHttpError(status,code);};
const fields=['shipper','consignee','notify','origin','destination','cargo','quantity','unit','weightKg','cbm','vessel','voyage','etd','eta','deliveryDate'];
const normalized=(value:any)=>String(value??'').normalize('NFKC').toUpperCase().replace(/\s+/g,' ').trim();
export function billReviewSnapshot(job:any,bill:any,extraction:any){
 const work={...job.data,...job.data?.workDetails},checks:any[]=[];
 const partyBasis=billPartyBasis(job,bill);
 const houses=bill.reviewHouses||job.bills?.filter((row:any)=>row.kind==='HOUSE'&&!row.deletedAt&&row.masterId===bill.id)||[];
 for(const field of fields){
  // Master parties may intentionally be forwarders, unlike the actual HBL parties.
  if(partyBasis!=='TRANSPORT'&&['shipper','consignee','notify'].includes(field))continue;
  if(['quantity','weightKg','cbm','unit'].includes(field)&&(bill.kind==='HOUSE'||houses.length||job.multipleMasters))continue;
  if(bill.kind==='MASTER'&&Number(bill.linkedJobCount)>1)continue;
  if(['etd','eta','deliveryDate'].includes(field)&&!String(bill.data?.[field]??'').trim())continue;
  const expected=String(['origin','destination'].includes(field)?job.billPorts?.[field]||'':(field==='deliveryDate'?work.routeDateDESTINATION_DOOR||work.deliveryDate:field==='etd'?work.routeDateORIGIN_TERMINAL||work.etd:field==='eta'?work.routeDateDESTINATION_TERMINAL||work.eta:work[field])??''),actual=String(bill.data?.[field]??'');
  if(expected.trim()&&(!['quantity','weightKg','cbm'].includes(field)||Number(expected)>0))checks.push({field,source:'TRANSPORT',expected,actual,...(field==='unit'?{expectedQuantity:work.quantity,actualQuantity:bill.data?.quantity}:{}),...(['origin','destination'].includes(field)?{portCode:work[field==='origin'?'originPortCode':'destinationPortCode']||job[field==='origin'?'originPortCode':'destinationPortCode']}:{} )});
 }
 if(partyBasis==='HOUSE_EXPECTED')checks.push({field:'houseBill',source:'DOCUMENT',expected:'HBL / Direct BL',actual:''});
 checks.push(...billHouseTotalChecks(bill,houses));
 if(extraction?.number?.trim())checks.push({field:'number',source:'FILE',expected:extraction.number,actual:bill.number});
 if(extraction?.data)for(const field of fields){
  const expected=String(extraction.data[field]??''),actual=String(bill.data?.[field]??'');
  if(expected.trim())checks.push({field,source:'FILE',expected,actual,...(field==='unit'?{expectedQuantity:extraction.data.quantity,actualQuantity:bill.data?.quantity}:{})});
 }
 const snapshot={comparisonVersion:2,billVersion:bill.version,number:bill.number,partyBasis,checks,houseBills:houses.map((row:any)=>({id:row.id,version:row.version,number:row.number}))};
 return {snapshot,sourceHash:createHash('sha256').update(JSON.stringify(snapshot)).digest('hex')};
}
async function sources(db:any,orgId:number,jobId:string){
 const [job]=await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1 AND "orgId"=$2 AND baro_shipping_active(id)',jobId,orgId);
 if(!job)fail('FREIGHT_NOT_FOUND',404);
 const bills=await db.$queryRawUnsafe(`SELECT b.*,q.result AS extraction,q."jobId" AS "importJobId",(SELECT count(*)::int FROM "FreightJobMaster" m WHERE m."masterBillId"=b.id AND m."deletedAt" IS NULL) AS "linkedJobCount" FROM "FreightBill" b LEFT JOIN "LocalAiBillImport" q ON q.id=b.data->>'sourceImportId' AND q."orgId"=b."orgId" AND NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"=q."orgId" AND r."sourceKind"='IMPORT' AND r."sourceId"=q.id) WHERE b."orgId"=$1 AND b."deletedAt" IS NULL AND b.data->>'excludedFromJobAt' IS NULL AND (b.kind='HOUSE' AND b."jobId"=$2 OR EXISTS(SELECT 1 FROM "FreightJobMaster" m WHERE m."masterBillId"=b.id AND m."jobId"=$2 AND m."orgId"=$1 AND m."deletedAt" IS NULL)) ORDER BY b.id`,orgId,jobId);
 const houses=await db.$queryRawUnsafe(`SELECT id,"masterId",number,version,data FROM "FreightBill" WHERE "orgId"=$1 AND kind='HOUSE' AND "deletedAt" IS NULL AND data->>'excludedFromJobAt' IS NULL AND baro_shipping_active("jobId") AND ("jobId"=$2 OR "masterId"=ANY($3::text[])) ORDER BY id`,orgId,jobId,bills.filter((row:any)=>row.kind==='MASTER').map((row:any)=>row.id));
 for(const bill of bills){bill.hasHouses=bill.kind==='MASTER'&&houses.some((house:any)=>house.masterId===bill.id||!house.masterId);bill.reviewHouses=houses.filter((house:any)=>house.masterId===bill.id);}
 return {job:{...job,multipleMasters:bills.filter((bill:any)=>bill.kind==='MASTER').length>1,billPorts:await billPortLabels(db,job),forwarderParties:await forwarderPartyReferences(db,orgId)},bills};
}
async function reviewSources(db:any,orgId:number,jobId:string){
 const {job,bills}=await sources(db,orgId,jobId);
 return {job,targets:await shippingReviewTargets(db,job,bills,billReviewSnapshot)};
}
const basis=(row:any)=>row.resolvedHash||row.snapshot.basisHash||row.sourceHash;
export async function queueBillReviews(db:any,orgId:number,jobId:string,requestKey?:string,repeatIds:string[]=[]){
 const {job,targets}=await reviewSources(db,orgId,jobId);
 if(job.receiptStatus!=='ACCEPTED'||job.status==='CANCELLED')return;
 const previous=await latestReviews(db,orgId,jobId);
 for(const target of targets){
  if(!requestKey&&target.snapshot.fallback)continue;
  const last=previous.find((r:any)=>r.billId===target.id);
  if(last&&basis(last)===target.sourceHash){
   if(!requestKey&&last.errorCode!=='SUPERSEDED')continue;
   if(last.status==='READY'&&!repeatIds.includes(last.id))continue;
   if(last.status==='PROCESSING')continue;
   // An automatic comparison waiting to run can be upgraded to a full file read.
   if(last.status==='PENDING'&&(last.snapshot.requestKey||!target.fileId))continue;
  }
  const snapshot={...target.snapshot,basisHash:target.sourceHash,...(requestKey?{requestKey,fileId:target.fileId}: {})};
  const hash=createHash('sha256').update(JSON.stringify([target.sourceHash,requestKey||last?.id||'initial'])).digest('hex');
  await db.$executeRawUnsafe(`UPDATE "LocalAiBillReview" SET status='FAILED',"errorCode"='SUPERSEDED' WHERE "orgId"=$1 AND "jobId"=$2 AND "billId"=$3 AND "sourceHash"<>$4 AND status='PENDING'`,orgId,jobId,target.id,hash);
  await db.$executeRawUnsafe(`INSERT INTO "LocalAiBillReview"(id,"orgId","jobId","billId",kind,"sourceHash",snapshot) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb) ON CONFLICT DO NOTHING`,randomUUID(),orgId,jobId,target.id,target.kind,hash,JSON.stringify(snapshot));
 }
}
async function latestReviews(db:any,orgId:number,jobId:string){
 return db.$queryRawUnsafe(`SELECT DISTINCT ON (r."billId") r.*,a."actorId" AS "confirmedBy",a."createdAt" AS "confirmedAt",a."after"->>'name' AS "confirmedName",a."after"->>'resolvedHash' AS "resolvedHash",a."after"->'choices' AS choices
  FROM "LocalAiBillReview" r LEFT JOIN "FreightAudit" a ON a."orgId"=r."orgId" AND a.entity='bill-review-clear' AND a."sourceId"=r.id AND a.version=1
  WHERE r."orgId"=$1 AND r."jobId"=$2 ORDER BY r."billId",r."runNumber" DESC`,orgId,jobId);
}
export async function readBillReviews(db:any,orgId:number,actorId:number,jobId:string){
 await freightForwarder(db,orgId,actorId);
 const {job,targets}=await reviewSources(db,orgId,jobId);
 const rows=await latestReviews(db,orgId,jobId);
 const reviews=targets.flatMap((target:any)=>{
  const row=rows.find((item:any)=>item.billId===target.id);
  if(!row)return [];
  const {runNumber,...record}=row;
  const result=row.result?.findings?{...row.result,findings:row.result.findings.filter((finding:any)=>{
   // Keep saved choice indexes intact. Older rechecks omitted the first extraction's count.
   if(!row.confirmedBy&&finding.source==='REREAD'&&finding.field==='unit'){
    const fileUnit=row.snapshot.checks.find((c:any)=>c.source==='FILE'&&c.field==='unit');
    return !equivalentBillCheck({...finding,actualQuantity:fileUnit?.expectedQuantity});
   }
   return !['shipper','consignee','notify','origin','destination'].includes(finding.field)||!equivalentBillCheck(finding);
  })}:row.result;
  return [{...record,number:target.number,result,stale:basis(row)!==target.sourceHash}];
 });
 for(const row of reviews)if(!row.confirmedBy&&!row.stale&&row.result?.findings?.length){
  row.options=await reviewChoices(db,job,row.result.findings,row.snapshot);
  row.jobVersion=job.version;
 }
 // Expose only liveness, never the identity or work of another company.
 const waiting=reviews.filter((row:any)=>!row.stale&&['PENDING','PROCESSING'].includes(row.status));
 if(waiting.length){
  const [worker]=await db.$queryRawUnsafe(`SELECT EXISTS(SELECT 1 FROM "SystemLocalAiConnection"
   WHERE id=1 AND enabled AND "lastSeenAt">CURRENT_TIMESTAMP-INTERVAL '60 seconds') AS online`);
  for(const row of waiting)row.workerOnline=worker.online;
 }
 return {rows:reviews};
}
// Each review ID identifies one immutable comparison. Retries retain the first reviewer.
export async function confirmBillReview(db:any,orgId:number,actorId:number,jobId:string,reviewId:string,input:any={}){
 return db.$transaction(async(tx:any)=>{
  const employee=await freightForwarder(tx,orgId,actorId);
  const [job]=await tx.$queryRawUnsafe(`SELECT * FROM "FreightJob" WHERE "orgId"=$1 AND id=$2 AND "receiptStatus"='ACCEPTED' AND status<>'CANCELLED' FOR UPDATE`,orgId,jobId);
  if(!job)fail('BL_REVIEW_STALE',409);
  const current=await readBillReviews(tx,orgId,actorId,jobId);
  const row=current.rows.find((item:any)=>item.id===reviewId);
  if(!row||row.stale||row.status!=='READY'||!row.result?.findings?.length)fail('BL_REVIEW_STALE',409);
  if(row.confirmedBy){
   if(input.choices&&JSON.stringify(row.choices)!==JSON.stringify(input.choices))fail('BL_REVIEW_STALE',409);
   return current;
  }
  const choices=input.choices??row.options.map(()=>'keep');
  const fields=reviewPatch(job,row,choices);
  let resolvedHash=basis(row);
  if(Object.keys(fields).length){
   if(input.version!==job.version)fail('BL_REVIEW_STALE',409);
   const {saveJobOperationDetails}=await import('./freightJobWorkflow.js');
   await saveJobOperationDetails(tx,orgId,actorId,jobId,{version:job.version,requestId:randomUUID(),fields},tx);
   const updated=await reviewSources(tx,orgId,jobId);
   resolvedHash=updated.targets.find((t:any)=>t.id===row.billId)?.sourceHash;
   if(!resolvedHash)fail('BL_REVIEW_STALE',409);
  }
  await tx.$executeRawUnsafe(`INSERT INTO "FreightAudit"(id,"orgId",entity,"sourceId",version,"actorId","after")
   VALUES($1,$2,'bill-review-clear',$3,1,$4,$5::jsonb) ON CONFLICT ("orgId",entity,"sourceId",version) DO NOTHING`,
   randomUUID(),orgId,row.id,actorId,JSON.stringify({name:employee.name,jobId,billId:row.billId,sourceHash:row.sourceHash,resolvedHash,choices,fields,jobVersion:job.version}));
  if(Object.keys(fields).length)await queueBillReviews(tx,orgId,jobId);
  return readBillReviews(tx,orgId,actorId,jobId);
 });
}

export async function requestBillReviews(db:any,orgId:number,actorId:number,jobId:string,clientKey:string=randomUUID(),repeatIds:string[]=[]){
 if(!Array.isArray(repeatIds)||repeatIds.some(id=>typeof id!=='string'))fail('BL_REVIEW_INVALID');
 if(typeof clientKey!=='string'||!/^[a-zA-Z0-9_-]{8,80}$/.test(clientKey))fail('BL_REVIEW_INVALID');
 await retryEditTransaction(db,async(tx:any)=>{
  await freightForwarder(tx,orgId,actorId);
  const [job]=await tx.$queryRawUnsafe(`SELECT id,mode,data FROM "FreightJob" WHERE id=$1 AND "orgId"=$2 AND baro_shipping_active(id) AND "receiptStatus"='ACCEPTED' AND status<>'CANCELLED' FOR UPDATE`,jobId,orgId);
  if(!job)fail('BL_REVIEW_STALE',409);
  const requestKey=createHash('sha256').update(JSON.stringify([orgId,jobId,actorId,clientKey])).digest('hex');
  const inserted=await tx.$executeRawUnsafe(`INSERT INTO "FreightAudit"(id,"orgId",entity,"sourceId",version,"actorId","after")
   VALUES($1,$2,'document-review-request',$3,1,$4,$5::jsonb) ON CONFLICT DO NOTHING`,randomUUID(),orgId,requestKey,actorId,JSON.stringify({jobId}));
  if(!inserted)return;
  // Fill before taking comparison snapshots so this request cannot invalidate its own reviews.
  if(job.mode==='SEA'){
   const work={...job.data,...job.data.workDetails};
   const bills=await linkedJobBills(tx,orgId,jobId);
   const data=agreedSailingFields(bills.map(billSailing));
   for(const field of Object.keys(data))if(String(work[field]??'').trim())delete data[field];
   if(Object.keys(data).length)await fillDocumentOperations(tx,{
    orgId,jobId,id:requestKey,createdByEmployeeId:actorId,result:{data}
   });
  }
  await queueBillReviews(tx,orgId,jobId,requestKey,repeatIds);
 });
 return readBillReviews(db,orgId,actorId,jobId);
}
export async function claimBillReview(db:any,orgId:number){
 const [row]=await db.$queryRawUnsafe(`WITH candidate AS (SELECT q.id FROM "LocalAiBillReview" q JOIN "FreightJob" j ON j.id=q."jobId" AND j."orgId"=q."orgId" WHERE q."orgId"=$1 AND q.status='PENDING' AND baro_shipping_active(j.id) AND j.status<>'CANCELLED' AND j."receiptStatus"='ACCEPTED' ORDER BY q."runNumber" FOR UPDATE OF q SKIP LOCKED LIMIT 1) UPDATE "LocalAiBillReview" q SET status='PROCESSING',attempts=attempts+1,"leaseToken"=$2,"leaseUntil"=CURRENT_TIMESTAMP+INTERVAL '15 minutes' FROM candidate c WHERE q.id=c.id RETURNING q.*`,orgId,randomUUID());
 if(!row)return null;
 const current=await reviewSources(db,orgId,row.jobId),bill=current.targets.find((item:any)=>item.id===row.billId);
 const [newer]=await db.$queryRawUnsafe(`SELECT id FROM "LocalAiBillReview" WHERE "orgId"=$1 AND "jobId"=$2 AND "billId"=$3 AND "runNumber">$4 LIMIT 1`,orgId,row.jobId,row.billId,row.runNumber);
 if(!bill||bill.sourceHash!==basis(row)||newer){
  await db.$executeRawUnsafe(`UPDATE "LocalAiBillReview" SET status='FAILED',"errorCode"='SUPERSEDED',"leaseUntil"=NULL,"leaseToken"=NULL WHERE id=$1`,row.id);return null;
 }
 let [file]=row.snapshot.fileId?await db.$queryRawUnsafe(`SELECT q.mime,q.base64,CASE WHEN q.kind='REFERENCE' THEN $4::text ELSE NULL END AS "documentKind"
  FROM "LocalAiBillImport" q WHERE q.id=$1 AND q."orgId"=$2 AND q."jobId"=$3 AND q.status IN ('READY','FAILED')
   AND NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"=q."orgId" AND r."sourceId"=q.id)`,row.snapshot.fileId,orgId,row.jobId,row.kind):[];
 if(!file&&row.snapshot.fallback&&row.snapshot.targetType==='DOCUMENT'){
  [file]=await db.$queryRawUnsafe(`SELECT d.snapshot->'tradeDocument'->'file'->>'mimeType' AS mime,
   d.snapshot->'tradeDocument'->'file'->>'base64' AS base64,d.kind AS "documentKind"
   FROM "FreightDocument" d WHERE d.id=$1 AND d."orgId"=$2 AND d."jobId"=$3 AND d.snapshot->'tradeDocument'->>'sourceMode'='FILE'
   AND NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"=d."orgId" AND r."sourceId"=d.id)`,row.snapshot.fileId,orgId,row.jobId);
 }
 return {...row,file,id:'review:'+row.id,type:'BILL_REVIEW'};
}
const reviewFailureCodes=new Set([
 'BL_OCR_UNAVAILABLE','BL_REVIEW_READBACK_FAILED','BL_REVIEW_INCOMPLETE',
 'BL_REVIEW_INVALID_RESPONSE','BL_REVIEW_REJECTED'
]);
export async function completeBillReview(db:any,id:string,input:any){
 const [row]=await db.$queryRawUnsafe('SELECT * FROM "LocalAiBillReview" WHERE id=$1',id);
 if(!row)fail('LOCAL_AI_JOB_NOT_FOUND',404);
 let result:any=null;
 if(!input.errorCode){
  if(!input.result||!Array.isArray(input.result.findings)||input.result.findings.length>row.snapshot.checks.length||Object.keys(input.result).some(key=>key!=='findings'&&!(key==='readback'&&row.snapshot.fileId)))fail('BL_REVIEW_INVALID');
  const seen=new Set();
  let findings=input.result.findings.map((finding:any)=>{
   if(!finding||Object.keys(finding).some(key=>!['index','severity','messages'].includes(key))||!Number.isInteger(finding.index)||finding.index<0||finding.index>=row.snapshot.checks.length||seen.has(finding.index)||!['WARNING','INFO'].includes(finding.severity)||!finding.messages||Object.keys(finding.messages).length!==3||!['ko','en','vi'].every(lang=>typeof finding.messages[lang]==='string'&&finding.messages[lang].trim()&&finding.messages[lang].length<=1000))fail('BL_REVIEW_INVALID');
   seen.add(finding.index);return {...row.snapshot.checks[finding.index],severity:finding.severity,messages:finding.messages};
  });
  // Preserve precise numeric discrepancies even when the model skips a comparison.
  if(row.snapshot.targetType)row.snapshot.checks.forEach((check:any,index:number)=>{
   if(seen.has(index)||!['quantity','weightKg','cbm','bill','etd','eta','deliveryDate'].includes(check.field)||equivalentBillCheck(check))return;
   findings.push({...check,severity:'WARNING',messages:{ko:'비교한 값이 다릅니다.',en:'The values differ.',vi:'Các giá trị khác nhau.'}});
  });
  // Literal party differences remain visible even if the model misses one.
  row.snapshot.checks.forEach((check:any,index:number)=>{if(!seen.has(index)&&['shipper','consignee'].includes(check.field)&&normalized(check.expected)!==normalized(check.actual))findings.push({...check,severity:'WARNING',messages:{ko:'당사자 정보가 다릅니다. 원본을 확인해 주세요.',en:'Party details differ. Check the originals.',vi:'Thông tin các bên khác nhau. Vui lòng kiểm tra bản gốc.'}});});
  const houseCheck=row.snapshot.checks.find((check:any)=>check.field==='houseBill');
  if(houseCheck){const existing=findings.findIndex((finding:any)=>finding.field==='houseBill');if(existing>=0)findings.splice(existing,1);findings.push({...houseCheck,severity:'INFO',messages:{ko:'포워더가 기재되어 있습니다. HBL 사용 여부와 수하인의 역할을 확인해 주세요.',en:'A forwarder is named. Confirm HBL usage and the consignee role.',vi:'Chứng từ ghi bên giao nhận. Vui lòng xác nhận việc sử dụng HBL và vai trò người nhận.'}});}
  findings=findings.filter((finding:any)=>finding.source!=='HOUSES'&&!equivalentBillCheck(finding,row.snapshot.checks));
  for(const check of row.snapshot.checks.filter((check:any)=>check.source==='HOUSES')){const finding=houseTotalFinding(check);if(finding)findings.push(finding);}
  // Never replace the import or a saved document with the second reading.
  let rereadCount=0;
  if(row.snapshot.fileId){
   const [original]=await db.$queryRawUnsafe(`SELECT q.result,q.kind FROM "LocalAiBillImport" q WHERE q.id=$1 AND q."orgId"=$2 AND q."jobId"=$3 AND q.status IN ('READY','FAILED')
    AND NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"=q."orgId" AND r."sourceId"=q.id)`,row.snapshot.fileId,row.orgId,row.jobId);
   if(!input.result.readback||!original&&!row.snapshot.fallback)fail('BL_REVIEW_INVALID');
   if(row.snapshot.fallback){
    const reading=project(row.snapshot.targetType==='DOCUMENT'?documentFields(input.result.readback.document,true):validateBillExtraction(input.result.readback).data);
    for(const [field,expected] of Object.entries(row.snapshot.fallback)){
     const actual=String(reading[field]??'');
     if(!actual)continue;
     rereadCount++;
     if(!equivalentBillCheck({field,expected,actual,source:'TRANSPORT',expectedQuantity:row.snapshot.fallback.quantity,actualQuantity:reading.quantity}))findings.push({field,expected,actual,source:'TRANSPORT',severity:'WARNING',
      messages:{ko:'파일 재판독값과 운송 정보가 다릅니다.',en:'The new reading differs from the shipment.',vi:'Dữ liệu đọc lại khác với lô hàng.'}});
    }
   }else{
    const before=extractionValues(original.result),after=extractionValues(original.kind==='REFERENCE'?
     {document:documentFields(input.result.readback.document,true)}:validateBillExtraction(input.result.readback));
    for(const field of new Set([...Object.keys(before),...Object.keys(after)])){
     const expected=after[field]||'',actual=before[field]||'';
     if(!expected&&!actual)continue;
     rereadCount++;
     const quantityKey=field.replace(/[^.]+$/,'quantity');
     if(equivalentBillCheck({field:field.split('.').pop(),expected,actual,
      expectedQuantity:after[quantityKey],actualQuantity:before[quantityKey]}))continue;
     findings.push({field,expected,actual,source:'REREAD',severity:'WARNING',messages:{
      ko:'다시 판독한 값과 최초 판독값이 다릅니다. 원본을 확인해 주세요.',
      en:'The new reading differs from the first reading. Check the original file.',
      vi:'Giá trị đọc lại khác với lần đầu. Vui lòng kiểm tra tệp gốc.'}});
    }
   }
  }
  result={findings,checkedCount:row.snapshot.checks.length+rereadCount,...(rereadCount?{rereadCount}:{})};
 }
 const count=await db.$executeRawUnsafe(`UPDATE "LocalAiBillReview" SET status=$3,result=$4::jsonb,"errorCode"=$5,model=$6,"completedAt"=CURRENT_TIMESTAMP,"leaseUntil"=NULL WHERE id=$1 AND status='PROCESSING' AND "leaseToken"=$2 AND "leaseUntil">CURRENT_TIMESTAMP`,id,input.leaseToken,input.errorCode?'FAILED':'READY',result?JSON.stringify(result):null,input.errorCode?(reviewFailureCodes.has(input.errorCode)?input.errorCode:'BL_REVIEW_FAILED'):null,String(input.model||'').slice(0,100));
 if(!count)fail('LOCAL_AI_LEASE_EXPIRED',409);
 return {ok:true};
}
