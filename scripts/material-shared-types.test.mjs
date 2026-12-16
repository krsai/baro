import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import suggestions from '../backend/dist/services/materialTypeSuggestions.js';
import registration from '../backend/dist/services/materialRegistration.js';
import materials from '../backend/dist/services/materialItems.js';
import attributes from '../backend/dist/services/codeItemAttributes.js';

test('shared material names deduplicate references without exposing IDs or changing unit spelling',async()=>{
 let query;const row=(nameEn,extra={})=>({nameEn,nameKo:nameEn,nameVi:nameEn,...extra});
 const db={codeItemType:{findMany:async input=>{query=input;return [row('7mm',{id:10,orgId:2,createdByEmployeeId:4}),row('8mm'),row('8mm'),row('7MM'),row('Heavy Type'),row('heavy type')];}}};
 const result=await suggestions.sharedMaterialTypeSuggestions(db,74,[row('7mm')]);
 assert.deepEqual(query.where,{baseId:74});assert.deepEqual(query.select,{nameEn:true,nameKo:true,nameVi:true});
 assert.deepEqual(result.map(r=>r.nameEn),['8mm','7MM','Heavy Type']);
 for(const r of result)assert.deepEqual(Object.keys(r).sort(),['nameEn','nameKo','nameVi']);
});

test('companies reuse each other material type names with their own FK; browsing preserves company records',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db,{companyType:'MANUFACTURER'}),org=s.company.id,other=s.other.id,actor=s.people.admin.id,baseId=s.code.baseId;
  const gradeSet=await db.employeeGradeSet.create({data:{orgId:other,code:'SHARED',name:'Other grades'}});
  const grade=await db.employeeGrade.create({data:{orgId:other,setId:gradeSet.id,code:'ADMIN',name:'Admin',nameKo:'Admin',nameEn:'Admin',nameVi:'Admin',sortOrder:0}});
  const foreignActor=await db.employee.create({data:{orgId:other,name:'Other admin',email:'other-admin@example.test',orgRole:'ADMIN',gradeId:grade.id,status:'ACTIVE'}});
  const type=async(orgId,createdByEmployeeId,nameEn,selectedBase=baseId)=>db.codeItemType.create({data:{orgId,baseId:selectedBase,createdByEmployeeId,nameKey:nameEn,nameEn,nameKo:nameEn,nameVi:nameEn}});
  const seven=await type(org,actor,'7mm'),ten=await type(org,actor,'10mm'),eight=await type(other,foreignActor.id,'8mm');
  const base=await db.transactionCodeBase.findUnique({where:{id:baseId}});
  const another=await db.transactionCodeBase.create({data:{code:'OTH',nameEn:'Other material',nameKo:'Other material',nameVi:'Other material',entryMode:'GENERAL',serviceTypeId:base.serviceTypeId,expenseTypeId:base.expenseTypeId}});
  await type(other,foreignActor.id,'99mm',another.id);
  const own=()=>db.codeItemType.findMany({where:{orgId:org,baseId}}),theirs=()=>db.codeItemType.findMany({where:{orgId:other,baseId}});
  const before=await db.codeItemType.findMany({orderBy:{id:'asc'}});
  assert.deepEqual((await suggestions.sharedMaterialTypeSuggestions(db,baseId,await own())).map(r=>r.nameEn),['8mm']);
  assert.deepEqual((await suggestions.sharedMaterialTypeSuggestions(db,baseId,await theirs())).map(r=>r.nameEn),['7mm','10mm']);
  assert.deepEqual(await db.codeItemType.findMany({orderBy:{id:'asc'}}),before,'previewing shared names never creates local types');
  const code={id:s.code.id,baseId,base:{attributeInputs:{type:'REQUIRED'}}};
  await assert.rejects(attributes.prepareCodeItemAttributes(db,org,{itemTypeId:eight.id},code),/INVALID_ITEM_TYPE/,'foreign type IDs remain forbidden');
  await db.accountingCodeIndustry.create({data:{baseId,systemIndustryId:base.serviceTypeId}});
  await db.settingServiceDefault.update({where:{id:base.serviceTypeId},data:{materialManagement:true}});
  // Use the actual standard code when available; do not infer custom conversion factors.
  const m=(await db.expenseUnit.findMany()).find(u=>u.code.toLowerCase()==='m')||await db.expenseUnit.create({data:{code:'m',nameEn:'Meter',nameKo:'Meter',nameVi:'Meter',categories:['LENGTH']}});
  await db.transactionCodeBase.update({where:{id:baseId},data:{materialUnitId:m.id,materialSettings:{enabled:true,stockFields:['unit'],unitInput:'REQUIRED',colorInput:'HIDDEN',representativeUnitId:m.id,masterInputs:{owner:'REQUIRED',type:'REQUIRED',color:'HIDDEN'}}}});
  const routes=new Map();attributes.registerCodeItemAttributeRoutes({get:(path,handler)=>routes.set(path,handler),post(){}},db,{requireOrgRole:async()=>({organization:s.company}),actorId:()=>actor,canAccessCodeItems:async()=>true});
  let materialOptions,ordinaryOptions;
  await routes.get('/code-item-options')({method:'GET',query:{baseId,context:'MATERIAL',orgId:other}},{json(data){materialOptions=data;}});
  assert.ok(materialOptions.types.every(t=>t.orgId===org),'request parameters cannot change the local type owner');
  assert.deepEqual(materialOptions.sharedTypes.map(t=>t.nameEn),['8mm']);
  assert.ok(materialOptions.sharedTypes.every(t=>!('id' in t)&&!('orgId' in t)&&!('createdByEmployeeId' in t)));
  await routes.get('/code-item-options')({method:'GET',query:{baseId}},{json(data){ordinaryOptions=data;}});
  assert.equal(ordinaryOptions.sharedTypes,undefined,'ordinary accounting type options stay company scoped');
  assert.deepEqual(await db.codeItemType.findMany({orderBy:{id:'asc'}}),before,'opening actual option endpoints never creates company types');
  const master=(await materials.systemMaterialOptions(db,org,baseId)).find(r=>r.unitId===m.id);
  const save=typeText=>db.$transaction(tx=>registration.approveMaterialCandidate(tx,{orgId:org,actorId:actor},{baseId,masterId:master.id,ownerId:s.vendor.id,typeText},randomUUID()));
  const saved=await save('8mm');
  const [variant]=await db.$queryRaw`SELECT "typeId",attributes FROM "InventoryVariant" WHERE id=${saved.id} AND "orgId"=${org}`;
  assert.notEqual(variant.typeId,eight.id);assert.equal(variant.attributes.type.orgId,org);assert.equal(variant.attributes.type.nameEn,'8mm');
  assert.equal((await own()).filter(t=>t.nameEn==='8mm').length,1);
  await save('9mm');assert.ok((await suggestions.sharedMaterialTypeSuggestions(db,baseId,await theirs())).some(r=>r.nameEn==='9mm'),'a new company type becomes a shared reference for other companies');
  for(const original of [seven,ten,eight])assert.deepEqual(await db.codeItemType.findUnique({where:{id:original.id}}),original,'existing type records are immutable references');
 }finally{await f.close();}
});
