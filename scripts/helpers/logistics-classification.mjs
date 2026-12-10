export async function classifyLogistics(client,orgId,entityId,code='FWD'){
 return client.$transaction(async db=>{
 const actor=await db.employee.findFirstOrThrow({where:{orgId,status:'ACTIVE',orgRole:'ADMIN'}});
 const role=await db.partnerRole.findUniqueOrThrow({where:{code:'LOGISTICS_PROVIDER'}});
 const industry=await db.settingServiceDefault.upsert({where:{code},update:{},create:{code,nameKo:'물류',nameEn:code,nameVi:'Logistics',entryMode:'LOGISTICS',requiredFields:[],partnerRoleId:role.id}});
 await db.partnerClassification.upsert({where:{orgId_entityId:{orgId,entityId}},update:{},create:{orgId,entityId,updatedByEmployeeId:actor.id}});
 await db.partnerClassificationIndustry.createMany({data:[{orgId,entityId,systemIndustryId:industry.id}],skipDuplicates:true});
 });
}
