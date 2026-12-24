import {createHash} from 'node:crypto';
import {createHttpError} from '../utils/http';

const clean=(value:unknown)=>typeof value==='string'?value.trim():'';
const roles=['shipper','consignee','notify'];

// Only persisted job and B/L values participate. The browser sends an opaque
// selection key, never the address or an arbitrary company to create.
export function salesDocumentParties(job:any,bills:any[]=[]){
 const result:any[]=[];
 for(const source of [job,...bills]){
  if(!source)continue;
  const data=source.data||{};
  for(const role of roles){
   const party=data[role+'Party']||{};
   const [first,...rest]=clean(data[role]).split(/\r?\n/);
   const name=clean(party.name)||clean(first);
   if(!name||/^(?:same as (?:the )?(?:consignee|shipper)|to order|n\/a|-+)$/i.test(name))continue;
   const fields={name,address:clean(party.address)||rest.join('\n').trim()||null,
    country:clean(party.country)||null,businessNumber:clean(party.businessNumber)||null,
    phone:clean(party.phone)||null,email:clean(party.email)||null};
   const ref=source===job?data[role+'Id']:null;
   const key='sr:'+createHash('sha256').update(JSON.stringify([job.orgId,job.id,source===job?null:source.id,fields])).digest('hex');
   result.push({...fields,id:key,ref,role,billId:source===job?null:source.id});
  }
 }
 return result;
}

export async function listSalesDocumentParties(db:any,job:any,bills:any[]){
 const documents=salesDocumentParties(job,bills);
 if(!documents.length)return [];
 const links=await db.$queryRawUnsafe(`SELECT "after"->>'salesPartyKey' AS key,"after"->>'partyId' AS id
  FROM "FreightAudit" WHERE "orgId"=$1 AND entity='charge-drafts'
  AND "after"->>'jobId'=$2 AND "after"->>'salesPartyKey' IS NOT NULL`,job.orgId,job.id);
 const ids=new Map(links.map((link:any)=>[link.key,Number(link.id)]));
 return documents.map(row=>({...row,ref:ids.get(row.id)||row.ref}));
}

export async function resolveSalesDocumentParty(tx:any,job:any,bill:any,key:string,chargeId:string){
 const previous=await tx.$queryRawUnsafe(`SELECT "after"->>'partyId' AS id,"after"->>'targetBillId' AS bill,"sourceId" FROM "FreightAudit"
  WHERE "orgId"=$1 AND entity='charge-drafts' AND "after"->>'salesPartyKey'=$2
  AND "after"->>'jobId'=$3 ORDER BY ("sourceId"=$4) DESC,version DESC LIMIT 1`,job.orgId,key,job.id,chargeId);
 const candidate=salesDocumentParties(job,[bill]).find(row=>row.id===key);
 if(!candidate&&(previous[0]?.sourceId!==chargeId||previous[0]?.bill!==(bill?.id??null)))throw createHttpError(409,'SHIPPING_CHANGED');
 if(previous.length)return Number(previous[0].id);
 const {name,address,country,businessNumber,phone,email}=candidate;
 const created=await tx.organization.create({data:{type:'MATERIAL_SUPPLIER',ownerOrgId:job.orgId,
  name,address,country,businessNumber,phone,email},select:{id:true}});
 return created.id;
}
