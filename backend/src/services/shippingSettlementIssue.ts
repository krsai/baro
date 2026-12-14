import {assertJobPurchasePartner} from './jobStagePartners';
import {Prisma} from '@prisma/client';
import {createHttpError} from '../utils/http';
import {freightForwarder} from './freightOperations';
import {retryEditTransaction} from '../utils/editRevision';

const fail=(code:string,status=409):never=>{throw createHttpError(status,code);};
export async function readShippingSettlementIssue(db:any,orgId:number,actorId:number,jobId:string,chargeId:string){
 await freightForwarder(db,orgId,actorId);
 const [row]=await db.$queryRawUnsafe('SELECT "chargeId","issuedAt",snapshot FROM "ShippingSettlementIssue" WHERE "chargeId"=$1 AND "orgId"=$2 AND "jobId"=$3',chargeId,orgId,jobId);
 if(!row)fail('SHIPPING_NOT_FOUND',404);
 return row;
}
export async function issueShippingSettlement(db:any,orgId:number,actorId:number,jobId:string,chargeId:string,input:any){
 if(!input||typeof input.clientKey!=='string'||!/^[a-zA-Z0-9_-]{8,80}$/.test(input.clientKey)||!Number.isSafeInteger(input.version)||input.version<1||Object.keys(input).some(key=>!['clientKey','version'].includes(key)))fail('SHIPPING_INVALID',400);
 return retryEditTransaction(db,async(tx:any)=>{
  await freightForwarder(tx,orgId,actorId);
  const [charge]=await tx.$queryRawUnsafe('SELECT c.*,c.amount::text AS amount,c.quantity::text AS quantity,c."unitPrice"::text AS "unitPrice",s.number::text AS "settlementNumber",s."targetBillId",j.number AS "jobNumber",j.status AS "jobStatus",j."receiptStatus" FROM "ShippingChargeDraft" c JOIN "ShippingChargeSettlement" s ON s."chargeId"=c.id JOIN "FreightJob" j ON baro_shipping_active(j.id) AND j.id=c."jobId" AND j."orgId"=c."orgId" WHERE c.id=$1 AND c."orgId"=$2 AND c."jobId"=$3 FOR UPDATE OF c,j',chargeId,orgId,jobId);
  if(!charge)fail('SHIPPING_NOT_FOUND',404);
  const [old]=await tx.$queryRawUnsafe('SELECT * FROM "ShippingSettlementIssue" WHERE "chargeId"=$1',chargeId);
  if(old){if(old.clientKey!==input.clientKey||old.chargeVersion!==input.version)fail('SHIPPING_CHARGE_DOCUMENT_LINKED');return {chargeId:old.chargeId,issuedAt:old.issuedAt,snapshot:old.snapshot};}
  if(charge.version!==input.version)fail('SHIPPING_CHANGED');
  if(charge.receiptStatus!=='ACCEPTED'||charge.jobStatus==='CANCELLED')fail('SHIPPING_NOT_ACCEPTED');
  if(!charge.partyId||charge.billId)fail('SHIPPING_INVALID',400);
  if(charge.direction==='PURCHASE')await assertJobPurchasePartner(tx,orgId,jobId,charge.partyId);
  const fields={id:true,code:true,name:true,nameKo:true,nameVi:true,address:true,phone:true,email:true};
  const company=await tx.organization.findUnique({where:{id:orgId},select:fields});
  const party=await tx.organization.findUnique({where:{id:charge.partyId},select:fields});
  const bill=charge.targetBillId?await tx.freightBill.findFirst({where:{id:charge.targetBillId,orgId,deletedAt:null},select:{id:true,kind:true,number:true}}):null;
  if(!company||!party||charge.targetBillId&&!bill)fail('SHIPPING_BILL_SCOPE');
  const snapshot={version:1,remark:charge.remark||'',number:'ST-'+charge.settlementNumber.padStart(6,'0'),direction:charge.direction,chargeDate:charge.chargeDate,jobId,jobNumber:charge.jobNumber,company,party,bill,currencyCode:charge.currencyCode,evidenceFiles:charge.evidenceFiles||[],items:charge.entryLines?.map((row:any)=>{if(row.vatRate===undefined)return row;const subtotal=new Prisma.Decimal(row.amount),vatAmount=subtotal.mul(row.vatRate).div(100).toDecimalPlaces((row.currencyCode||charge.currencyCode)==='USD'?2:0,Prisma.Decimal.ROUND_HALF_UP);return {...row,subtotal:row.amount,vatAmount:vatAmount.toString(),amount:subtotal.add(vatAmount).toString()};})||[{description:charge.description,quantity:charge.quantity||'1',quantityUnit:charge.quantityUnit||'',unitPrice:charge.unitPrice??charge.amount,amount:charge.amount,currencyCode:charge.currencyCode}]};
  const [issued]=await tx.$queryRawUnsafe('INSERT INTO "ShippingSettlementIssue"("chargeId","orgId","jobId","chargeVersion","clientKey","issuedByEmployeeId",snapshot) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb) RETURNING "chargeId","issuedAt",snapshot',chargeId,orgId,jobId,input.version,input.clientKey,actorId,JSON.stringify(snapshot));
  return issued;
 });
}
