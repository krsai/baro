import {randomUUID,createHash} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {jobStagePartnerIds,partnerStages} from './jobStagePartners';
import {attachmentPath} from './evidenceStorage';
import {freightForwarder} from './freightOperations';
import {purchaseCatalog,mapPurchaseCodes} from './purchaseCodeMapping';

const invalid=(code='SHIPPING_INVALID',status=400):never=>{throw createHttpError(status,code);};
const key=(v:any)=>typeof v==='string'&&/^[\w-]{8,80}$/.test(v);
const text=(v:any)=>typeof v==='string'&&v.length<=500&&!v.includes('\0');
export function validReading(r:any){
 const fields=(row:any,names:string)=>row&&Object.keys(row).length===names.split(' ').length&&names.split(' ').every(k=>text(row[k]));
 return !!r&&Object.keys(r).length===7&&['supplier','number','bill','chargeDate','remark'].every(k=>text(r[k]))&&
 Array.isArray(r.lines)&&r.lines.length>0&&r.lines.length<=50&&r.lines.every((l:any)=>{
  if(!l||!(l.stage===''||partnerStages.includes(l.stage)))return false;
  const {mapping,...cost}=l;
  return fields(cost,'description quantity quantityUnit unitPrice priceCurrency currencyCode net vatRate vat vatCurrency rate stage evidence')&&
   (mapping===undefined||fields(mapping,'base status reason')&&['HIGH','REVIEW','MISSING'].includes(mapping.status));
 })&&
 Array.isArray(r.payments)&&r.payments.length<=50&&r.payments.every((p:any)=>fields(p,'currencyCode total evidence'));
}

export async function enqueuePurchase(db:any,job:any,actorId:number,input:any){
 const {id,chargeId,attachmentId,base64}=input;
 if(!key(id)||!key(chargeId)||!key(attachmentId)||typeof base64!=='string'||base64.length>8388608)invalid();
 const orgId=job.orgId;
 if(input.targetBillId!=null&&(typeof input.targetBillId!=='string'||!input.targetBillId||input.targetBillId.length>100))invalid();
 const file=await db.evidenceAttachment.findFirst({where:{id:attachmentId,orgId,status:'READY',purpose:'EXPENSE',createdByEmployeeId:actorId}});
 if(!file||!['application/pdf','image/jpeg','image/png','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'].includes(file.contentType))invalid();
 const bytes=Buffer.from(base64,'base64');
 if(bytes.toString('base64')!==base64||createHash('sha256').update(bytes).digest('hex')!==file.sha256)invalid();
 const partners=await jobStagePartnerIds(db,orgId,job.id);
 const ids=[...new Set(Object.values(partners).flat())];
 if(input.partyId!=null&&!ids.includes(input.partyId))invalid();
 const catalog=await purchaseCatalog(db,orgId,ids,input.partyId??null);
 const scope=job.data?.workScope||{};
 const context={version:job.version,services:job.data?.servicePlan?.services,incoterms:job.data?.incoterms,originFees:scope.originFees,destinationFees:scope.destinationFees,mode:job.mode,service:job.service,start:scope.startPoint||scope.start,end:scope.endPoint||scope.end,partners,
  catalog,origin:job.data?.originPortCode,destination:job.data?.destinationPortCode,targetBillId:input.targetBillId||null};
 await db.$executeRawUnsafe(`INSERT INTO "PurchaseReview"(id,"orgId","jobId","chargeId","actorId","attachmentId","sourceHash",mime,base64,context)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb) ON CONFLICT(id) DO NOTHING`,id,orgId,job.id,chargeId,actorId,attachmentId,file.sha256,file.contentType,base64,JSON.stringify(context));
 return readPurchase(db,orgId,job.id,actorId,id,chargeId,attachmentId);
}
export async function readPurchase(db:any,orgId:number,jobId:string,actorId:number,id:string,chargeId:string,attachmentId:string){
 const [row]=await db.$queryRawUnsafe(`SELECT id,status,result,context,"createdAt",EXISTS(SELECT 1 FROM "PurchaseReview" b WHERE b."orgId"=a."orgId" AND b.decision IS NOT NULL AND b."sourceHash"=a."sourceHash") AS duplicate
 FROM "PurchaseReview" a WHERE id=$1 AND "orgId"=$2 AND "jobId"=$3 AND "actorId"=$4 AND "chargeId"=$5 AND "attachmentId"=$6`,id,orgId,jobId,actorId,chargeId,attachmentId);
 if(!row)invalid('SHIPPING_NOT_FOUND',404);
 const {catalog,...context}=row.context;
 return {...row,context,warnings:row.result?invoiceWarnings(row.result):[]};
}
// Derived from the queue: changing pages or opening a result never acknowledges it.
export async function purchaseInbox(db:any,orgId:number,actorId:number,runId?:string){
 const rows=await db.$queryRawUnsafe(`
 WITH latest AS (
  SELECT DISTINCT ON (p."jobId",p."sourceHash") p.id,p."jobId",p."chargeId",p."attachmentId",p."createdAt",p.status,
   j.number AS "jobNumber",p.context->>'targetBillId' AS "targetBillId",p.context->'catalog'->>'selected' AS "partyId",
   j.version::text<>p.context->>'version' AS stale,f."originalFileName" AS filename,
   (SELECT count(*)::int FROM jsonb_array_elements(p.result->'codeSuggestions') c WHERE c->>'status'<>'AUTO') AS checks
  FROM "PurchaseReview" p
  JOIN "FreightJob" j ON j.id=p."jobId" AND j."orgId"=p."orgId"
  JOIN "EvidenceAttachment" f ON f.id=p."attachmentId" AND f."orgId"=p."orgId" AND f."createdByEmployeeId"=p."actorId"
  WHERE p."orgId"=$1 AND p."actorId"=$2 AND p.decision IS NULL AND f.status='READY' AND f.purpose='EXPENSE'
   AND j."receiptStatus"='ACCEPTED' AND j.status<>'CANCELLED' AND baro_shipping_active(j.id)
   AND NOT EXISTS(SELECT 1 FROM "PurchaseReview" d WHERE d."orgId"=$1 AND d."sourceHash"=p."sourceHash" AND d.decision IS NOT NULL)
   AND NOT EXISTS(SELECT 1 FROM "ShippingChargeDraft" d WHERE d.id=p."chargeId")
   AND NOT EXISTS(SELECT 1 FROM "FreightAudit" a WHERE a."orgId"=$1 AND a.entity='charge-deletions' AND a."sourceId"=p."chargeId")
  ORDER BY p."jobId",p."sourceHash",p."createdAt" DESC,p.id DESC
 )
 SELECT * FROM latest WHERE ($3::text IS NULL OR id=$3) ORDER BY "createdAt" DESC`,orgId,actorId,runId??null);
 return rows.map((r:any)=>({...r,partyId:r.partyId?Number(r.partyId):null,
  ...(runId?{file:{path:attachmentPath(r.attachmentId,r.filename),reference:''}}:{})}));
}

export async function claimPurchase(db:any,orgId:number){
 const [row]=await db.$queryRawUnsafe(`UPDATE "PurchaseReview" SET status='PROCESSING',"leaseToken"=$2,"leaseUntil"=CURRENT_TIMESTAMP+interval '15 minutes',attempts=attempts+1
 WHERE id=(SELECT id FROM "PurchaseReview" WHERE "orgId"=$1 AND status='PENDING' AND baro_shipping_active("jobId") ORDER BY "createdAt" LIMIT 1 FOR UPDATE SKIP LOCKED)
 RETURNING id,mime,base64,context,"leaseToken"`,orgId,randomUUID());
 return row?{...row,id:'purchase:'+row.id,type:'PURCHASE_REVIEW'}:null;
}
export async function finishPurchase(db:any,id:string,input:any,authorize:any){
 const [row]=await db.$queryRawUnsafe('SELECT "orgId",context FROM "PurchaseReview" WHERE id=$1',id);
 if(!row)invalid('LOCAL_AI_JOB_NOT_FOUND',404);
 await authorize(row.orgId);
 const ok=!input.errorCode&&validReading(input.result);
 const result=ok&&row.context.catalog?{...input.result,codeSuggestions:mapPurchaseCodes(row.context.catalog,input.result)}:input.result;
 const count=await db.$executeRawUnsafe(`UPDATE "PurchaseReview" SET status=$3,result=$4::jsonb,model=$5,"leaseUntil"=NULL,"errorCode"=$6,base64=CASE WHEN $3='READY' THEN NULL ELSE base64 END
 WHERE id=$1 AND status='PROCESSING' AND "leaseToken"=$2 AND "leaseUntil">CURRENT_TIMESTAMP`,id,input.leaseToken,ok?'READY':'FAILED',ok?JSON.stringify(result):null,String(input.model||'').slice(0,100),ok?null:'PURCHASE_FAILED');
 if(!count)invalid('LOCAL_AI_LEASE_EXPIRED',409);
 return {ok:true};
}

function units(v:any){
 if(typeof v!=='string'||!/^\d{1,24}(\.\d{1,4})?$/.test(v))invalid('PURCHASE_TOTAL');
 const [n,f='']=v.split('.');
 return BigInt(n)*10000n+BigInt(f.padEnd(4,'0'));
}
export function checkPayments(lines:any[],payments:any[]){
 const sums=new Map<string,bigint>();
 for(const line of lines){
  const step=line.currencyCode==='USD'?100n:10000n,net=units(line.amount);
  const vat=(net*units(line.vatRate||'0')+500000n*step)/(1000000n*step)*step;
  sums.set(line.currencyCode,(sums.get(line.currencyCode)||0n)+net+vat);
 }
 if(!Array.isArray(payments)||!payments.length||payments.length!==sums.size)invalid('PURCHASE_TOTAL');
 for(const p of payments){
  if(!p||sums.get(p.currencyCode)!==units(p.total))invalid('PURCHASE_TOTAL');
  sums.delete(p.currencyCode);
 }
}
// Compare invoice evidence independently of the model. All arithmetic uses 4 decimal places.
export function invoiceWarnings(result:any){
 const warnings:string[]=[],seen=new Set<string>();
 const decimal=(v:string)=>/^\d{1,24}(\.\d{1,4})?$/.test(v)?units(v):null;
 for(const [i,l] of result.lines.entries()){
  const warn=(k:string)=>warnings.push((i+1)+': '+k);
  const q=decimal(l.quantity),price=decimal(l.unitPrice),net=decimal(l.net),vat=decimal(l.vat),rate=decimal(l.vatRate);
  const fx=l.priceCurrency===l.currencyCode?10000n:decimal(l.rate);
  if(!l.currencyCode||!l.priceCurrency||!fx||!q||price===null||net===null||((q*price+5000n)/10000n*fx+5000n)/10000n!==net)warn('FX / NET');
  const step=l.currencyCode==='USD'?100n:10000n;
  if(net===null||vat===null||rate===null||l.vatCurrency!==l.currencyCode||(net*rate+500000n*step)/(1000000n*step)*step!==vat)warn('VAT');
    if(l.priceCurrency===l.currencyCode&&l.rate&&fx!==decimal(l.rate))warn('FX');
  const signature=JSON.stringify([l.description.trim().toUpperCase(),l.quantity,l.quantityUnit]);
  if(seen.has(signature))warn('×2?');
  seen.add(signature);
 }
 try{checkPayments(result.lines.map((l:any)=>({...l,amount:l.net})),result.payments);}catch{warnings.push('Σ / PAYABLE');}
 return warnings;
}
export function reviewChoices(lines:any[],a:any,first:any,last:any,runs:any[]){
 const keys=['description','quantity','quantityUnit','unitPrice','currencyCode','vatRate'];
 return Object.fromEntries(lines.map((l:any)=>{
  const i=a.previousIds.indexOf(l.id);
  return [l.id,Object.fromEntries(keys.map(k=>{
   const choice=a.choices?.[l.id]?.[k];
   const source=choice==='first'?first.lines[i]:choice==='last'?last.lines[i]:choice==='keep'?a.previous?.[i]:runs.find(r=>r.id===choice)?.result.lines[i];
   return [k,source&&source[k]===l[k]?choice:'manual'];
  }))];
 }));
}
export async function confirmPurchase(tx:any,job:any,actorId:number,input:any,lines:any[],files:any[],version:number){
 const a=input.purchaseReview,orgId=job.orgId;
 if(input.direction!=='PURCHASE'||input.billId||!lines?.length||lines.some(l=>!l.transactionCodeId||!l.currencyCode||l.vatRate===undefined)||!key(a.id)||!key(a.firstId)||!text(a.number)||!a.number.trim()||a.confirmed!==true)invalid();
 const selectionIds=[...new Set(lines.flatMap(l=>Object.values(a.choices?.[l.id]||{})).filter(key))];
 if(a.appliedId&&key(a.appliedId))selectionIds.push(a.appliedId);
 if(selectionIds.length>301)invalid();
 const runs=await tx.$queryRawUnsafe(`SELECT * FROM "PurchaseReview" WHERE "orgId"=$1 AND "jobId"=$2 AND "chargeId"=$3 AND "actorId"=$4 AND status='READY' AND (id IN ($5,$6) OR id IN (SELECT jsonb_array_elements_text($7::jsonb))) FOR UPDATE`,orgId,job.id,input.id,actorId,a.id,a.firstId,JSON.stringify(selectionIds));
 const run=runs.find((r:any)=>r.id===a.id),first=runs.find((r:any)=>r.id===a.firstId);
 if(!run||!first||first.createdAt>run.createdAt||run.attachmentId!==first.attachmentId||run.context.version!==job.version||run.context.targetBillId!==(input.targetBillId||null)||run.decision)invalid('SHIPPING_CHANGED',409);
 if(runs.some((r:any)=>r.attachmentId!==run.attachmentId||r.createdAt<first.createdAt||r.createdAt>run.createdAt))invalid();
 const file=await tx.evidenceAttachment.findFirst({where:{orgId,id:run.attachmentId,status:'READY',purpose:'EXPENSE'}});
 if(!file||!files?.some(f=>f.path===attachmentPath(file.id,file.originalFileName)))invalid();
 checkPayments(lines,a.payments);
 const actor=await freightForwarder(tx,orgId,actorId);
 if(!Array.isArray(a.previousIds)||!Array.isArray(a.previous)||a.previous.length>50||a.previousIds.length>50)invalid();
 if(a.previousIds.some((id:any)=>!key(id))||new Set(a.previousIds).size!==a.previousIds.length||a.previous.some((row:any)=>!row||['description','quantity','quantityUnit','unitPrice','currencyCode','vatRate'].some(k=>row[k]!=null&&!text(row[k]))))invalid();
 const header={chargeDate:text(a.header?.chargeDate)?a.header.chargeDate:'',partyId:Number.isSafeInteger(a.header?.partyId)?a.header.partyId:null,
  remark:typeof a.header?.remark==='string'?a.header.remark.slice(0,5000):''};
 const applied=runs.find((r:any)=>r.id===(a.appliedId||first.id));
 if(!applied||applied.context.targetBillId!==run.context.targetBillId||applied.context.version!==run.context.version)invalid();
 const codeMappings=lines.flatMap(l=>{
  const i=a.previousIds.indexOf(l.id);
  const source=applied.result.lines[i],suggestion=applied.result.codeSuggestions?.[i];
  if(!source?.description.trim()||!suggestion)return [];
  const verified=a.choices?.[l.id]?.transactionCodeId==='manual';
  if(!a.appliedId&&!verified)return [];
  if(!verified&&(suggestion.transactionCodeId!==l.transactionCodeId||suggestion.partyId!=null&&suggestion.partyId!==input.partyId))invalid();
  return [{lineId:l.id,runId:applied.id,suggestion,description:source.description,stage:source.stage,transactionCodeId:l.transactionCodeId,
   code:l.code,vatRate:l.vatRate,verified,source:!verified?'AUTO':suggestion.transactionCodeId===l.transactionCodeId?'CONFIRMED':'SELECTED'}];
 });
 const excluded=applied.result.lines.flatMap((item:any,i:number)=>{
  const id=a.previousIds[i];
  return id&&Array.isArray(a.excludedIds)&&a.excludedIds.includes(id)&&!lines.some(l=>l.id===id)?[{id,item,runId:applied.id}]:[];
 });
 const decision={header,codeMappings,...(excluded.length?{excluded}:{}),actorId,name:actor.name,version,number:a.number.trim(),firstId:first.id,first:first.result,firstAt:first.createdAt,reviewedAt:run.createdAt,partyId:input.partyId,
  chargeDate:input.chargeDate,remark:input.remark,lines,payments:a.payments,warnings:invoiceWarnings(run.result),choices:reviewChoices(lines,a,first.result,run.result,runs),previous:a.previous,previousIds:a.previousIds};
 if(JSON.stringify(decision).length>500000)invalid();
 if((await tx.$queryRawUnsafe(`SELECT id FROM "PurchaseReview" WHERE "orgId"=$1 AND decision IS NOT NULL AND ("sourceHash"=$2 OR (decision->>'partyId'=$3 AND upper(trim(decision->>'number'))=upper(trim($4))))`,orgId,run.sourceHash,String(input.partyId),decision.number)).length)invalid('PURCHASE_DUPLICATE',409);
 await tx.$executeRawUnsafe('UPDATE "PurchaseReview" SET decision=$2::jsonb WHERE id=$1',run.id,JSON.stringify(decision));
}
