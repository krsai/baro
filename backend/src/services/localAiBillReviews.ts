import {billPortLabels} from './billPortLabels';
import {billPartyBasis,forwarderPartyReferences} from './shippingBillPartyBasis';
import {billHouseTotalChecks,houseTotalFinding} from './shippingBillReviewTotals';
import {equivalentBillCheck} from './shippingBillComparison';
import {createHash,randomUUID} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {retryEditTransaction} from '../utils/editRevision';
import {fillDocumentOperations} from './shippingDocumentOperations';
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
  if(['quantity','weightKg','cbm','unit'].includes(field)&&(bill.kind==='HOUSE'||houses.length))continue;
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
 const bills=await db.$queryRawUnsafe(`SELECT b.*,q.result AS extraction,(SELECT count(*)::int FROM "FreightJobMaster" m WHERE m."masterBillId"=b.id AND m."deletedAt" IS NULL) AS "linkedJobCount" FROM "FreightBill" b LEFT JOIN "LocalAiBillImport" q ON q.id=b.data->>'sourceImportId' AND q."orgId"=b."orgId" AND NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"=q."orgId" AND r."sourceKind"='IMPORT' AND r."sourceId"=q.id) WHERE b."orgId"=$1 AND b."deletedAt" IS NULL AND (b."jobId"=$2 OR EXISTS(SELECT 1 FROM "FreightJobMaster" m WHERE m."masterBillId"=b.id AND m."jobId"=$2 AND m."orgId"=$1 AND m."deletedAt" IS NULL)) ORDER BY b.id`,orgId,jobId);
 const houses=await db.$queryRawUnsafe(`SELECT id,"masterId",number,version,data FROM "FreightBill" WHERE "orgId"=$1 AND kind='HOUSE' AND "deletedAt" IS NULL AND baro_shipping_active("jobId") AND ("jobId"=$2 OR "masterId"=ANY($3::text[])) ORDER BY id`,orgId,jobId,bills.filter((row:any)=>row.kind==='MASTER').map((row:any)=>row.id));
 for(const bill of bills){bill.hasHouses=bill.kind==='MASTER'&&houses.some((house:any)=>house.masterId===bill.id||!house.masterId);bill.reviewHouses=houses.filter((house:any)=>house.masterId===bill.id);}
 return {job:{...job,billPorts:await billPortLabels(db,job),forwarderParties:await forwarderPartyReferences(db,orgId)},bills};
}
export async function queueBillReviews(db:any,orgId:number,jobId:string){
 const {job,bills}=await sources(db,orgId,jobId);
 if(job.receiptStatus!=='ACCEPTED'||job.status==='CANCELLED')return;
 for(const bill of bills){
  const {snapshot,sourceHash}=billReviewSnapshot(job,bill,bill.extraction);
  await db.$executeRawUnsafe(`UPDATE "LocalAiBillReview" SET status='FAILED',"errorCode"='SUPERSEDED' WHERE "orgId"=$1 AND "jobId"=$2 AND "billId"=$3 AND "sourceHash"<>$4 AND status='PENDING'`,orgId,jobId,bill.id,sourceHash);
  await db.$executeRawUnsafe(`INSERT INTO "LocalAiBillReview"(id,"orgId","jobId","billId",kind,"sourceHash",snapshot) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb) ON CONFLICT("orgId","jobId","billId","sourceHash") DO UPDATE SET status='PENDING',"errorCode"=NULL WHERE "LocalAiBillReview"."errorCode"='SUPERSEDED'`,randomUUID(),orgId,jobId,bill.id,bill.kind,sourceHash,JSON.stringify(snapshot));
 }
}
export async function readBillReviews(db:any,orgId:number,actorId:number,jobId:string){
 await freightForwarder(db,orgId,actorId);
 const {job,bills}=await sources(db,orgId,jobId);
 const rows=await db.$queryRawUnsafe(`SELECT r.*,a."actorId" AS "confirmedBy",a."createdAt" AS "confirmedAt",a."after"->>'name' AS "confirmedName"
  FROM "LocalAiBillReview" r LEFT JOIN "FreightAudit" a ON a."orgId"=r."orgId" AND a.entity='bill-review-clear' AND a."sourceId"=r.id AND a.version=1
  WHERE r."orgId"=$1 AND r."jobId"=$2 ORDER BY r."createdAt" DESC,r.id DESC`,orgId,jobId);
 return {rows:bills.flatMap((bill:any)=>{const hash=billReviewSnapshot(job,bill,bill.extraction).sourceHash,row=rows.find((item:any)=>item.billId===bill.id&&item.sourceHash===hash)||rows.find((item:any)=>item.billId===bill.id);
  if(!row)return [];
  const result=row.result?.findings?{...row.result,findings:row.result.findings.filter((finding:any)=>
   !['shipper','consignee','notify'].includes(finding.field)||!equivalentBillCheck(finding))}:row.result;
  return [{...row,result,stale:row.sourceHash!==hash}];
 })};
}
// Each review ID identifies one immutable comparison. Retries retain the first reviewer.
export async function confirmBillReview(db:any,orgId:number,actorId:number,jobId:string,reviewId:string){
 return db.$transaction(async(tx:any)=>{
  const employee=await freightForwarder(tx,orgId,actorId);
  const [job]=await tx.$queryRawUnsafe(`SELECT id FROM "FreightJob" WHERE "orgId"=$1 AND id=$2 AND "receiptStatus"='ACCEPTED' AND status<>'CANCELLED' FOR UPDATE`,orgId,jobId);
  if(!job)fail('BL_REVIEW_STALE',409);
  const current=await readBillReviews(tx,orgId,actorId,jobId);
  const row=current.rows.find((item:any)=>item.id===reviewId);
  if(!row||row.stale||row.status!=='READY'||!row.result?.findings?.length)fail('BL_REVIEW_STALE',409);
  if(row.confirmedBy)return current;
  await tx.$executeRawUnsafe(`INSERT INTO "FreightAudit"(id,"orgId",entity,"sourceId",version,"actorId","after")
   VALUES($1,$2,'bill-review-clear',$3,1,$4,$5::jsonb) ON CONFLICT ("orgId",entity,"sourceId",version) DO NOTHING`,
   randomUUID(),orgId,row.id,actorId,JSON.stringify({name:employee.name,jobId,billId:row.billId,sourceHash:row.sourceHash}));
  return readBillReviews(tx,orgId,actorId,jobId);
 });
}

export async function requestBillReviews(db:any,orgId:number,actorId:number,jobId:string){
 await freightForwarder(db,orgId,actorId);
 await retryEditTransaction(db,async(tx:any)=>{
  const rows=await tx.$queryRawUnsafe(`SELECT * FROM "LocalAiBillImport" q WHERE "orgId"=$1 AND "jobId"=$2 AND status='READY' AND NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"=q."orgId" AND r."sourceId"=q.id AND r."sourceKind" IN ('IMPORT','DOCUMENT')) ORDER BY "completedAt",id`,orgId,jobId);
  for(const row of rows)await fillDocumentOperations(tx,row);
  await queueBillReviews(tx,orgId,jobId);
 });
 const current=await readBillReviews(db,orgId,actorId,jobId);
 for(const row of current.rows)if(!row.stale&&row.status==='FAILED')await db.$executeRawUnsafe(`UPDATE "LocalAiBillReview" SET status='PENDING',attempts=0,"errorCode"=NULL WHERE id=$1 AND status='FAILED'`,row.id);
 return readBillReviews(db,orgId,actorId,jobId);
}
export async function claimBillReview(db:any,orgId:number){
 const [row]=await db.$queryRawUnsafe(`WITH candidate AS (SELECT q.id FROM "LocalAiBillReview" q JOIN "FreightJob" j ON j.id=q."jobId" AND j."orgId"=q."orgId" JOIN "FreightBill" b ON b.id=q."billId" AND b."orgId"=q."orgId" WHERE q."orgId"=$1 AND q.status='PENDING' AND baro_shipping_active(j.id) AND j.status<>'CANCELLED' AND j."receiptStatus"='ACCEPTED' AND b."deletedAt" IS NULL ORDER BY q."createdAt",q.id FOR UPDATE OF q SKIP LOCKED LIMIT 1) UPDATE "LocalAiBillReview" q SET status='PROCESSING',attempts=attempts+1,"leaseToken"=$2,"leaseUntil"=CURRENT_TIMESTAMP+INTERVAL '15 minutes' FROM candidate c WHERE q.id=c.id RETURNING q.*`,orgId,randomUUID());
 if(!row)return null;
 const current=await sources(db,orgId,row.jobId),bill=current.bills.find((item:any)=>item.id===row.billId);
 if(!bill||billReviewSnapshot(current.job,bill,bill.extraction).sourceHash!==row.sourceHash){
  await db.$executeRawUnsafe(`UPDATE "LocalAiBillReview" SET status='FAILED',"errorCode"='SUPERSEDED',"leaseUntil"=NULL,"leaseToken"=NULL WHERE id=$1`,row.id);return null;
 }
 return {...row,id:'review:'+row.id,type:'BILL_REVIEW'};
}
export async function completeBillReview(db:any,id:string,input:any){
 const [row]=await db.$queryRawUnsafe('SELECT * FROM "LocalAiBillReview" WHERE id=$1',id);
 if(!row)fail('LOCAL_AI_JOB_NOT_FOUND',404);
 let result:any=null;
 if(!input.errorCode){
  if(!input.result||!Array.isArray(input.result.findings)||input.result.findings.length>40||Object.keys(input.result).some(key=>key!=='findings'))fail('BL_REVIEW_INVALID');
  const seen=new Set();
  let findings=input.result.findings.map((finding:any)=>{
   if(!finding||Object.keys(finding).some(key=>!['index','severity','messages'].includes(key))||!Number.isInteger(finding.index)||finding.index<0||finding.index>=row.snapshot.checks.length||seen.has(finding.index)||!['WARNING','INFO'].includes(finding.severity)||!finding.messages||Object.keys(finding.messages).length!==3||!['ko','en','vi'].every(lang=>typeof finding.messages[lang]==='string'&&finding.messages[lang].trim()&&finding.messages[lang].length<=1000))fail('BL_REVIEW_INVALID');
   seen.add(finding.index);return {...row.snapshot.checks[finding.index],severity:finding.severity,messages:finding.messages};
  });
  // Literal party differences remain visible even if the model misses one.
  row.snapshot.checks.forEach((check:any,index:number)=>{if(!seen.has(index)&&['shipper','consignee'].includes(check.field)&&normalized(check.expected)!==normalized(check.actual))findings.push({...check,severity:'WARNING',messages:{ko:'당사자 정보가 다릅니다. 원본을 확인해 주세요.',en:'Party details differ. Check the originals.',vi:'Thông tin các bên khác nhau. Vui lòng kiểm tra bản gốc.'}});});
  const houseCheck=row.snapshot.checks.find((check:any)=>check.field==='houseBill');
  if(houseCheck){const existing=findings.findIndex((finding:any)=>finding.field==='houseBill');if(existing>=0)findings.splice(existing,1);findings.push({...houseCheck,severity:'INFO',messages:{ko:'포워더가 기재되어 있습니다. HBL 사용 여부와 수하인의 역할을 확인해 주세요.',en:'A forwarder is named. Confirm HBL usage and the consignee role.',vi:'Chứng từ ghi bên giao nhận. Vui lòng xác nhận việc sử dụng HBL và vai trò người nhận.'}});}
  findings=findings.filter((finding:any)=>finding.source!=='HOUSES'&&!equivalentBillCheck(finding,row.snapshot.checks));
  for(const check of row.snapshot.checks.filter((check:any)=>check.source==='HOUSES')){const finding=houseTotalFinding(check);if(finding)findings.push(finding);}
  result={findings,checkedCount:row.snapshot.checks.length};
 }
 const count=await db.$executeRawUnsafe(`UPDATE "LocalAiBillReview" SET status=$3,result=$4::jsonb,"errorCode"=$5,model=$6,"completedAt"=CURRENT_TIMESTAMP,"leaseUntil"=NULL WHERE id=$1 AND status='PROCESSING' AND "leaseToken"=$2 AND "leaseUntil">CURRENT_TIMESTAMP`,id,input.leaseToken,input.errorCode?'FAILED':'READY',result?JSON.stringify(result):null,input.errorCode?'BL_REVIEW_FAILED':null,String(input.model||'').slice(0,100));
 if(!count)fail('LOCAL_AI_LEASE_EXPIRED',409);
 return {ok:true};
}
