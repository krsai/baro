export async function classifyLogistics(client,orgId,entityId){
 return client.$transaction(async db=>{
 const actor=await db.employee.findFirstOrThrow({where:{orgId,status:'ACTIVE',orgRole:'ADMIN'}});
 const role=await db.partnerRole.findUniqueOrThrow({where:{code:'LOGISTICS_PROVIDER'}});
 const industry=await db.settingServiceDefault.upsert({where:{code:'TEST_STAGE_LOGISTICS'},update:{},create:{code:'TEST_STAGE_LOGISTICS',nameKo:'물류',nameEn:'Logistics',nameVi:'Logistics',entryMode:'LOGISTICS',requiredFields:[],partnerRoleId:role.id}});
 await db.partnerClassification.upsert({where:{orgId_entityId:{orgId,entityId}},update:{},create:{orgId,entityId,updatedByEmployeeId:actor.id}});
 await db.partnerClassificationIndustry.createMany({data:[{orgId,entityId,systemIndustryId:industry.id}],skipDuplicates:true});
 });
}
