import {logisticsStageKeys} from './logisticsStageIndustries';

const nameKey=(value:any)=>String(value||'').split(/\r?\n/)[0]!.normalize('NFKC').toUpperCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\bLOGIS\b/g,'LOGISTICS').replace(/(?:\s+(?:CO|COMPANY|LTD|LIMITED|INC|CORPORATION))+$/g,'').trim();
export function billPartyBasis(job:any,bill:any,references:any[]=job.forwarderParties||[]){
 if(bill.kind!=='MASTER')return 'TRANSPORT';
 if(bill.hasHouses||job.bills?.some((row:any)=>row.kind==='HOUSE'&&!row.deletedAt&&(!row.masterId||row.masterId===bill.id)))return 'HOUSE';
 const names=references.flatMap((party:any)=>[party.name,party.nameKo,party.nameVi]).map(nameKey).filter(Boolean);
 const matches=['shipper','consignee'].some(field=>{
  const actual=nameKey(bill.data?.[field]);
  return actual&&names.some((name:string)=>actual===name||name.length>=8&&name.split(' ').length>=2&&actual.startsWith(name+' '));
 });
 return matches?'HOUSE_EXPECTED':'TRANSPORT';
}

export async function forwarderPartyReferences(db:any,orgId:number){
 const assignments=await db.partnerClassificationIndustry.findMany({where:{orgId,industry:{isActive:true,retirement:null,partnerRole:{code:'LOGISTICS_PROVIDER'}}},select:{entityId:true,industry:{select:{code:true,nameKo:true,nameEn:true,nameVi:true}}}});
 const ids=[orgId,...assignments.filter((row:any)=>logisticsStageKeys(row.industry).includes('packing:*')&&logisticsStageKeys(row.industry).includes('mainCarriage:*')).map((row:any)=>row.entityId)];
 return db.organization.findMany({where:{id:{in:[...new Set(ids)]}},select:{name:true,nameKo:true,nameVi:true}});
}
