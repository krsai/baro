// Capability rules refer to registered industry codes/names, never organization names.
const normalize=(value:string)=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').normalize('NFC').toUpperCase().replace(/[^A-Z0-9\uAC00-\uD7AF]/g,'');
const aliases:Record<string,string[]>={
 forwarder:['FWD','FORWARDER','FREIGHT_FORWARDER','FREIGHT_FORWARDING','포워더','포워딩','Giao nhận','Freight Forwarder'],
 sea:['SHIPPING_LINE','SHIPPING_COMPANY','SEA_CARRIER','OCEAN_CARRIER','OCEAN_SHIPPING','선사','해운사','Shipping Line','Hãng tàu'],
 air:['AIRLINE','AIR_CARRIER','항공사','Airline','Hãng hàng không'],
 truck:['TRUCK','TRUCKER','TRUCKING','TRUCKING_COMPANY','트러커','트럭킹','Trucking Company','Vận tải đường bộ'],
 terminal:['TERMINAL','CFS','CY','TERMINAL_OPERATOR','터미널','터미널 운영사','Container Yard'],
 warehouse:['WAREHOUSE','WAREHOUSING','창고','창고업','Kho bãi'],
 packing:['PACKING','PACKING_CENTER','포장','포장업','포장센터'],
 customs:['CUSTOMS','CUSTOMS_BROKER','통관','관세사','Customs Broker']
};
const stages=['pickup','exportCustoms','originHandling','mainCarriage','destinationHandling','importCustoms','delivery','packing'];
export function logisticsStageKeys(industry:any){
 const names=[industry.code,industry.nameKo,industry.nameEn,industry.nameVi].filter(Boolean).map(normalize).filter(Boolean);
 const kinds=Object.entries(aliases).filter(([,values])=>values.some(value=>names.includes(normalize(value)))).map(([kind])=>kind);
 return [...new Set(kinds.flatMap(kind=>kind==='forwarder'?stages.map(stage=>stage+':*'):kind==='sea'?['mainCarriage:SEA']:kind==='air'?['mainCarriage:AIR']:kind==='truck'?['pickup:*','delivery:*','mainCarriage:ROAD','mainCarriage:EXPRESS']:kind==='terminal'||kind==='warehouse'?['originHandling:*','destinationHandling:*']:kind==='packing'?['packing:*']:['exportCustoms:*','importCustoms:*']))];
}
export async function logisticsIndustryAssignments(db:any,orgId:number,entityIds:number[]){
 if(!entityIds.length)return [];
 const rows=await db.partnerClassificationIndustry.findMany({where:{orgId,entityId:{in:entityIds},industry:{isActive:true,retirement:null,partnerRole:{code:'LOGISTICS_PROVIDER'}}},select:{entityId:true,industry:{select:{id:true,code:true,nameKo:true,nameEn:true,nameVi:true,sortOrder:true}}}});
 return rows.map((row:any)=>({entityId:row.entityId,...row.industry,stageKeys:logisticsStageKeys(row.industry)}));
}
export async function stagePartnerEligible(db:any,orgId:number,entityId:number,stage:string,mode:string,service:string){
 const key=stage+':'+(service==='EXPRESS'?'EXPRESS':mode);
 return (await logisticsIndustryAssignments(db,orgId,[entityId])).some((row:any)=>row.stageKeys.includes(stage+':*')||row.stageKeys.includes(key));
}
