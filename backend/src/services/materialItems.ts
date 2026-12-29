import {inventoryUnitVariant} from './inventoryUnitSelection';
import {materialUnits} from './materialUnits';
import {assertMaterialReportingUnit,physicalUnitMeasure,representativeStock} from './materialConversion';
import {isWindingUnit,windingSpec} from './materialWinding';
import {createHash,randomUUID} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {Prisma} from '@prisma/client';
import {effectiveExpenseCode} from './expenseCodeLinkPolicy';
import {prepareCodeItemAttributes} from './codeItemAttributes';
import {companyIndustryMenuFeatures} from './industryMenuPolicy';
import {normalizeLocalizedName} from '../utils/localizedName';
import {registerInventoryMovementRoutes} from './inventoryMovements';
import {materialMasterCode,materialItemRequirements} from './materialCodeSettings';
import {registerInventoryVariantRoutes} from './inventoryVariants';
import {registerMaterialRegistrationRoutes,materialRegistrationPolicy} from './materialRegistration';
import {canDraftApprovalPolicy} from './approvalDrafterScope';

const fail=(code:string):never=>{throw createHttpError(400,code);};
export const materialSnapshot=(row:any)=>({id:row.id,baseId:row.baseId,industryId:row.industryId,unitId:row.unitId,...row.data});
export async function prepareMaterialSelection(tx:any,orgId:number,code:any,body:any,previous?:any,actorId?:number){
 const id=body.materialItemId===undefined?previous?.materialItemId??null:body.materialItemId||null;
 const variantId=body.materialVariantId===undefined?previous?.materialItemSnapshot?.variantId??null:body.materialVariantId;
 const unchangedVariant=variantId===(previous?.materialItemSnapshot?.variantId??null);
 if(variantId&&!id)fail('INVALID_MATERIAL_ITEM');
 if(unchangedVariant&&variantId&&body.materialVariantRevision!=null&&body.materialVariantRevision!==previous?.materialItemSnapshot?.variantRevision)throw createHttpError(409,'ACCOUNTING_INDUSTRY_CHANGED');
 if(previous?.transactionCodeId===code.id&&!previous.materialItemId&&!id)return {};
 if(previous?.transactionCodeId===code.id&&id===(previous.materialItemId??null)&&unchangedVariant)return id?{materialItemId:id,materialItemSnapshot:previous.materialItemSnapshot}:{};
 if(!id){if(code.base?.materialSettings?.enabled)fail('MATERIAL_ITEM_REQUIRED');return previous?.materialItemId?{materialItemId:null,materialItemSnapshot:Prisma.DbNull}:{};}
 if(typeof id!=='string'||id.length>100)fail('INVALID_MATERIAL_ITEM');
 const row=id.startsWith('system:')?await resolveSystemMaterialMaster(tx,orgId,id,true,actorId):await tx.materialItem.findFirst({where:{id,orgId,baseId:code.baseId}});
 if(!row||row.baseId!==code.baseId||!code.base?.materialSettings?.enabled)fail('INVALID_MATERIAL_ITEM');
 if(body.materialVariantRequired||variantId){
  if(typeof variantId!=='string'||!Number.isSafeInteger(body.materialVariantRevision))fail('MATERIAL_ITEM_REQUIRED');
  const [variant]=await tx.$queryRaw`SELECT id,revision,attributes FROM "InventoryVariant" v WHERE NOT EXISTS(SELECT 1 FROM "MaterialVariantUnitChange" c WHERE c."orgId"=v."orgId" AND c."oldVariantId"=v.id) AND NOT EXISTS(SELECT 1 FROM "MaterialVariantDeletion" d WHERE d."orgId"=v."orgId" AND d."variantId"=v.id) AND id=${variantId} AND "orgId"=${orgId} AND "masterId"=${row.id} AND "baseId"=${code.baseId} FOR SHARE`;
  if(!variant||variant.revision!==body.materialVariantRevision)throw createHttpError(409,'ACCOUNTING_INDUSTRY_CHANGED');
  windingSpec(variant.attributes.winding,isWindingUnit(row.data.unit)&&!variant.attributes.bundle);
  const base=await tx.transactionCodeBase.findUnique({where:{id:code.baseId}}),fields=materialItemRequirements(base);
  await assertMaterialReportingUnit(tx,base,row.data.unit,variant.attributes);
  if(fields.type==='REQUIRED'&&!variant.attributes.type||fields.color==='REQUIRED'&&!variant.attributes.color)fail('MATERIAL_ITEM_REQUIRED');
  const a=variant.attributes;
  return {materialItemId:row.id,materialItemSnapshot:{...materialSnapshot(row),variantId:variant.id,variantRevision:variant.revision,itemOwnerOrgId:a.owner.id,itemOwnerSnapshot:a.owner,itemTypeId:a.type?.id??null,itemAttributeSnapshot:{type:a.type??null},color:a.color??null,details:a.dimensions??{},...(a.winding?{winding:a.winding}:{}),...(a.bundle?{bundle:a.bundle}:{})}};
 }
 return {materialItemId:row.id,materialItemSnapshot:materialSnapshot(row)};
}
// Resolve a document's explicit purchase unit without changing its selected definition.
export async function prepareMaterialInputSelection(tx:any,orgId:number,code:any,body:any,previous?:any,actorId?:number){
 const selection:any=await prepareMaterialSelection(tx,orgId,code,body,previous,actorId),snapshot=selection.materialItemSnapshot;
 if(!snapshot||body.materialMeasure===undefined&&(body.unitId==null||body.unitId===snapshot.unitId))return selection;
 if(!Number.isSafeInteger(actorId)||!await tx.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE',orgRole:{in:['ADMIN','OPERATOR','ACCOUNTANT']}}}))throw createHttpError(403,'ACTIVE_EMPLOYEE_REQUIRED');
 if(body.materialMeasure!==undefined&&(!body.materialMeasure||typeof body.materialMeasure!=='object'||Array.isArray(body.materialMeasure)||Object.keys(body.materialMeasure).some(key=>!['bundle','winding'].includes(key))))fail('INVALID_BUNDLE_SPEC');
 if(body.materialMeasure?.bundle||body.materialMeasure?.winding){
  const base=await tx.transactionCodeBase.findUnique({where:{id:code.baseId}});
  const target=base.materialSettings?.representativeUnitId?await tx.expenseUnit.findUnique({where:{id:base.materialSettings.representativeUnitId}}):null;
  const inputUnit=await tx.expenseUnit.findUnique({where:{id:body.unitId??snapshot.unitId}});
  if(target&&physicalUnitMeasure(inputUnit)?.dimension===physicalUnitMeasure(target)?.dimension)fail('MATERIAL_UNIT_INCOMPATIBLE');
 }
 const [source]=await tx.$queryRaw`SELECT * FROM "InventoryVariant" WHERE id=${snapshot.variantId} AND "orgId"=${orgId} AND "masterId"=${selection.materialItemId} FOR SHARE`;
 if(!source||source.revision!==snapshot.variantRevision)throw createHttpError(409,'ACCOUNTING_INDUSTRY_CHANGED');
 await tx.$queryRaw`SELECT set_config('baro.variant_actor',${String(actorId)},true)`;
 const {master,variant}=await inventoryUnitVariant(tx,orgId,actorId!,source,body.unitId??snapshot.unitId,body.materialMeasure??{},false);
 const a=variant.attributes;
 return {materialItemId:master.id,materialItemSnapshot:{...materialSnapshot(master),variantId:variant.id,variantRevision:variant.revision,itemOwnerOrgId:a.owner.id,itemOwnerSnapshot:a.owner,itemTypeId:a.type?.id??null,itemAttributeSnapshot:{type:a.type??null},color:a.color??null,details:a.dimensions??{},...(a.winding?{winding:a.winding}:{}),...(a.bundle?{bundle:a.bundle}:{})}};
}
export async function prepareLedgerMaterial(tx:any,orgId:number,body:any,previous?:any){
 if((body.evidenceType||'FILE')!=='FILE'||body.counterparty?.kind==='ACCOUNT'){
  if(body.materialItemId)fail('INVALID_MATERIAL_ITEM');return {};
 }
 const code=body.accountingCodeId?await tx.transactionCode.findFirst({where:{id:body.accountingCodeId,ownerOrgId:orgId},include:{base:true}}):null;
 if(!code)return {};
 const historical=previous?.evidenceType==='FILE'&&previous.accountingCodeId===code.id?{...previous,transactionCodeId:previous.accountingCodeId}:undefined;
 return prepareMaterialSelection(tx,orgId,code,{...body,materialVariantRequired:true},historical);
}
export async function registerMaterialItem(tx:any,orgId:number,actorId:number,body:any,systemDefault=false){
 if(typeof body.clientKey!=='string'||!/^[\w-]{8,100}$/.test(body.clientKey))fail('INVALID_MATERIAL_ITEM');
 if(!Number.isSafeInteger(body.baseId)||body.baseId<=0||!Number.isSafeInteger(body.unitId)||body.unitId<=0||body.colorId!=null&&(!Number.isSafeInteger(body.colorId)||body.colorId<=0))fail('INVALID_MATERIAL_ITEM');
 const requestHash=createHash('sha256').update(JSON.stringify(body)).digest('hex');
 const previous=await tx.materialItem.findUnique({where:{orgId_clientKey:{orgId,clientKey:body.clientKey}}});
 if(previous){if(previous.requestHash!==requestHash||previous.createdByEmployeeId!==actorId)fail('MATERIAL_RETRY_MISMATCH');return previous;}
 if(body.colorId!=null)fail('INVALID_MATERIAL_COLOR');
 if(body.itemOwnerOrgId!=null||body.itemTypeId!=null)fail('INVALID_MATERIAL_ITEM');
 // Match catalogue writers; key-share the company before the FK/audited-policy work.
 await tx.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR KEY SHARE',orgId);
 await tx.$queryRawUnsafe('LOCK TABLE "TransactionCodeBase", "SettingTransactionCodeDefault", "TransactionCode" IN SHARE ROW EXCLUSIVE MODE');
 await tx.$queryRawUnsafe('SELECT id FROM "TransactionCodeBase" WHERE id=$1 FOR UPDATE',body.baseId);
 const base=await tx.transactionCodeBase.findFirst({where:{id:body.baseId,isActive:true},include:{industryLinks:{include:{industry:{include:{retirement:true}}}}}});
 const industry=base?.industryLinks.find((link:any)=>link.industry.isActive&&!link.industry.retirement&&link.industry.materialManagement)?.industry;
 if(!base||!industry||!base.materialSettings?.enabled)fail('INVALID_MATERIAL_CODE');
 if(body.materialRevision!==base.materialRevision||body.industryRevision!==industry.materialManagementRevision)throw createHttpError(409,'ACCOUNTING_INDUSTRY_CHANGED');
 const local=await tx.transactionCode.findFirst({where:{baseId:base.id,ownerOrgId:orgId,isActive:true},include:{base:true}});
 if(!local)fail('INVALID_MATERIAL_CODE');
 const policy=await tx.expenseCodeLinkPolicy.findUnique({where:{orgId_baseId:{orgId,baseId:base.id}}});
 if(body.policyAuditId!==(policy?.auditId??null))throw createHttpError(409,'ACCOUNTING_INDUSTRY_CHANGED');
 const code=materialMasterCode(effectiveExpenseCode(local,policy)),attributes=await prepareCodeItemAttributes(tx,orgId,body,code);
 const details:any={};for(const key of ['length','width','height'])if(body.details?.[key])details[key]=String(body.details[key]).trim();
 const sharedMaster=body.sharedMaster===true;
 if(sharedMaster&&await tx.materialItem.findFirst({where:{orgId,baseId:base.id,...(systemDefault?{unitId:body.unitId}:{})},select:{id:true}}))throw createHttpError(409,'MATERIAL_ITEM_DUPLICATE');
 const dimensions=!sharedMaster&&code.base.requiredFields?.includes('length');
 if(dimensions){for(const key of ['length','width','height'])if(!/^\d{1,12}(\.\d{1,4})?$/.test(details[key]||'')||Number(details[key])<=0)fail('INVALID_MATERIAL_DIMENSIONS');}
 else if(Object.keys(details).length)fail('INVALID_MATERIAL_DIMENSIONS');
 if((sharedMaster&&base.materialUnitId!=null||base.materialSettings?.unitCategories!==undefined)&&!materialUnits(base,await tx.expenseUnit.findMany({where:{isActive:true}})).some((unit:any)=>unit.id===body.unitId))throw createHttpError(409,'ACCOUNTING_INDUSTRY_CHANGED');
 const unit=await tx.expenseUnit.findFirst({where:{id:body.unitId,isActive:true}});if(!unit)fail('INVALID_EXPENSE_UNIT');
 const data={...normalizeLocalizedName(base),...attributes,details,unit,color:null,...(sharedMaster?{sharedMaster}:{}),baseSnapshot:{id:base.id,code:base.code,nameKo:base.nameKo,nameEn:base.nameEn,nameVi:base.nameVi},industrySnapshot:{id:industry.id,nameKo:industry.nameKo,nameEn:industry.nameEn,nameVi:industry.nameVi},policyAuditId:policy?.auditId??null,inputSettings:{attributeInputs:code.base.attributeInputs??{},requiredFields:sharedMaster?[]:code.base.requiredFields,materialSettings:code.base.materialSettings},materialRevision:base.materialRevision,industryRevision:industry.materialManagementRevision};
 const identityDetails=Object.fromEntries(Object.entries(details).map(([key,value])=>[key,new Prisma.Decimal(value as string).toString()]));
 const identityKey=createHash('sha256').update(JSON.stringify({name:data.nameEn.toUpperCase(),owner:attributes.itemOwnerOrgId,customer:attributes.itemCustomerId,type:attributes.itemTypeId,unitId:unit.id,colorId:null,details:identityDetails})).digest('hex');
 return tx.materialItem.create({data:{id:randomUUID(),orgId,baseId:base.id,industryId:industry.id,unitId:unit.id,ownerOrgId:attributes.itemOwnerOrgId??null,customerId:attributes.itemCustomerId??null,typeId:attributes.itemTypeId??null,colorId:null,policyAuditId:policy?.auditId??null,data,identityKey,clientKey:body.clientKey,requestHash,createdByEmployeeId:actorId}});
}
// Read-only system references; a real company FK is created only by a business save.
export async function systemMaterialOptions(db:any,orgId:number,baseId?:number){
 const codes=await db.transactionCode.findMany({where:{ownerOrgId:orgId,isActive:true,...(baseId?{baseId}:{}),base:{isActive:true}},include:{base:{include:{industryLinks:{include:{industry:{include:{retirement:true}}}}}}}});
 const [units,existing]=await Promise.all([db.expenseUnit.findMany({where:{isActive:true},orderBy:[{sortOrder:'asc'},{id:'asc'}]}),db.materialItem.findMany({where:{orgId,...(baseId?{baseId}:{})},orderBy:{createdAt:'asc'}})]);
 const seen=new Set();return codes.filter((code:any)=>!seen.has(code.baseId)&&seen.add(code.baseId)).flatMap((code:any)=>{
  const base=code.base;return materialUnits(base,units).flatMap((selectedUnit:any)=>{const industry=base.industryLinks.find((link:any)=>link.industry.isActive&&!link.industry.retirement&&link.industry.materialManagement)?.industry,unit=selectedUnit;
  if(!base.materialSettings?.enabled||!industry||!unit)return [];
  const saved=existing.find((row:any)=>row.baseId===base.id&&row.unitId===unit.id&&row.data.sharedMaster)||existing.find((row:any)=>row.baseId===base.id&&row.unitId===unit.id);
  return [saved||{id:`system:${base.id}:${unit.id}:${base.materialRevision}`,orgId,baseId:base.id,industryId:industry.id,unitId:unit.id,data:{...normalizeLocalizedName(base),sharedMaster:true,unit,details:{},baseSnapshot:{id:base.id,code:base.code,...normalizeLocalizedName(base)},materialRevision:base.materialRevision,industryRevision:industry.materialManagementRevision}}];});
 });
}
export async function resolveSystemMaterialMaster(db:any,orgId:number,id:string,write=false,actorId?:number){
 const match=/^system:([1-9]\d*):([1-9]\d*):(\d+)$/.exec(id);if(!match)return fail('INVALID_MATERIAL_ITEM');
 if(write){if(!Number.isSafeInteger(actorId)||!await db.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE',orgRole:{in:['ADMIN','OPERATOR','ACCOUNTANT']}}}))throw createHttpError(403,'ACTIVE_EMPLOYEE_REQUIRED');await db.$queryRaw`SELECT id FROM "Organization" WHERE id=${orgId} FOR UPDATE`;}
 const row=(await systemMaterialOptions(db,orgId,Number(match[1]))).find((item:any)=>item.unitId===Number(match[2]));
 const base=await db.transactionCodeBase.findFirst({where:{id:Number(match[1]),isActive:true}});
 if(!row||base.materialRevision!==Number(match[3]))throw createHttpError(409,'ACCOUNTING_INDUSTRY_CHANGED');
 if(!write||!row.id.startsWith('system:'))return row;
 const policy=await db.expenseCodeLinkPolicy.findUnique({where:{orgId_baseId:{orgId,baseId:row.baseId}}});
 return registerMaterialItem(db,orgId,actorId!,{clientKey:randomUUID(),baseId:row.baseId,unitId:row.unitId,sharedMaster:true,details:{},policyAuditId:policy?.auditId??null,materialRevision:base.materialRevision,industryRevision:row.data.industryRevision},true);
}
// Colour variants displayed in their own right keep their balance. Hidden purchase
// units belong to their visible definition, even when it is a colour variant.
export async function attachItemStock(db:any,orgId:number,items:any[]){
 const visible=new Map(items.map(item=>[item.id,item]));
 for(const item of items)item.stockBalances=[];
 if(!items.length)return;
 const rows:any[]=await db.$queryRaw`SELECT v.id,v."baseId",v.attributes,i.data AS master,
   balance.quantity::text AS quantity,s."definitionId"
   FROM baro_inventory_stock_balances(${orgId}::integer) balance
   JOIN "InventoryVariant" v ON v.id=balance.id AND v."orgId"=${orgId}
   JOIN "MaterialItem" i ON i.id=v."masterId" AND i."orgId"=v."orgId"
   LEFT JOIN "InventoryStockItem" s ON s."orgId"=v."orgId" AND s."variantId"=v.id
   WHERE balance.quantity<>0 ORDER BY v.id`;
 for(const row of rows)row.itemId=visible.has(row.id)?row.id:row.definitionId;
 const balances=await representativeStock(db,orgId,rows.filter(row=>visible.has(row.itemId)),true);
 for(const row of balances){
  const unit=row.master.unit||{};
  visible.get(row.itemId).stockBalances.push({quantity:row.quantity,unit:{id:unit.id,code:unit.code,nameKo:unit.nameKo,nameEn:unit.nameEn,nameVi:unit.nameVi}});
 }
}
export function registerMaterialItemRoutes(app:any,db:any,gates:any){
 const access=async(req:any,res:any,feature:string,includeStock=false)=>{
  const scope=await gates.requireOrgRole(req,res,{allowedRoles:feature==='BANK_LEDGER'?['ADMIN','ACCOUNTANT']:['ADMIN','OPERATOR','ACCOUNTANT'],allowSystemAdmin:false});if(!scope)return null;
  const employee=await db.employee.findFirst({where:{id:gates.actorId(),orgId:scope.organization.id,status:'ACTIVE'}});
  const roles=feature==='BANK_LEDGER'?['ADMIN','ACCOUNTANT']:['ADMIN','OPERATOR','ACCOUNTANT'];
  const features=await companyIndustryMenuFeatures(db,scope.organization.id,scope.organization.type);
  if(!employee||!roles.includes(employee.orgRole)||!features.includes(feature)||!await gates.canAccessCodeItems?.({orgType:scope.organization.type,orgRole:employee.orgRole,feature}))throw createHttpError(403,'FEATURE_ACCESS_DENIED');
  if(includeStock&&features.includes('INVENTORY_STOCK')&&
    await gates.canAccessCodeItems?.({orgType:scope.organization.type,orgRole:employee.orgRole,feature:'INVENTORY_STOCK'}))
   return {orgId:scope.organization.id,actorId:employee.id,stock:true};
  return {orgId:scope.organization.id,actorId:employee.id};
 };
 registerInventoryMovementRoutes(app,db,access);
 const registrationAccess=async(req:any,res:any,feature:string)=>{
  const scope=await gates.requireOrgRole(req,res,{allowedRoles:['ADMIN','OPERATOR','ACCOUNTANT'],allowSystemAdmin:false});if(!scope)return null;
  const orgId=scope.organization.id,actorId=gates.actorId();
  const employee=await db.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE'}});
  if(!(await companyIndustryMenuFeatures(db,orgId,scope.organization.type)).includes(feature)||!await canDraftApprovalPolicy(db,orgId,employee,await materialRegistrationPolicy(db,orgId)))throw createHttpError(403,'INVENTORY_DRAFTER_NOT_ALLOWED');
  return {orgId,actorId};
 };
 registerMaterialRegistrationRoutes(app,db,async(req:any,res:any,feature:string)=>req.path?.endsWith('/registration-preview')||req.method==='POST'&&req.path==='/material-items/variants'?registrationAccess(req,res,feature):access(req,res,feature));
 registerInventoryVariantRoutes(app,db,async(req:any,res:any,feature:string)=>{
  if(req.method!=='GET')return access(req,res,feature);
  try{return await access(req,res,feature);}catch(error:any){if(error.status!==403)throw error;return registrationAccess(req,res,feature);}
 },false);
 app.get('/material-items/options',async(req:any,res:any)=>{
  const scope=await access(req,res,req.query?.context==='LEDGER'?'BANK_LEDGER':req.query?.context==='INVOICE'?'INVOICE':'OUTSOURCING_RECORD');if(!scope)return;
  const baseId=Number(req.query.baseId);if(!Number.isSafeInteger(baseId)||baseId<=0)fail('INVALID_MATERIAL_CODE');
  if(req.query.variants==='1'){
   const rows=await db.$queryRaw`SELECT i.id,i."baseId",i."industryId",i."unitId",i.data,v.id AS "variantId",v.revision AS "variantRevision",v.attributes FROM "InventoryVariant" v JOIN "MaterialItem" i ON i.id=v."masterId" AND i."orgId"=v."orgId" AND i."baseId"=v."baseId" WHERE v."orgId"=${scope.orgId} AND v."baseId"=${baseId} AND NOT EXISTS(SELECT 1 FROM "MaterialVariantUnitChange" c WHERE c."orgId"=v."orgId" AND c."oldVariantId"=v.id) AND NOT EXISTS(SELECT 1 FROM "MaterialVariantDeletion" d WHERE d."orgId"=v."orgId" AND d."variantId"=v.id) ORDER BY v.id`;
   const base=await db.transactionCodeBase.findUnique({where:{id:baseId}}),fields=materialItemRequirements(base||{});
   return res.json(rows.filter((row:any)=>(fields.type!=='REQUIRED'||row.attributes.type)&&(fields.color!=='REQUIRED'||row.attributes.color)).map((row:any)=>({...row,data:{...row.data,variantId:row.variantId,variantRevision:row.variantRevision,itemOwnerOrgId:row.attributes.owner.id,itemOwnerSnapshot:row.attributes.owner,itemTypeId:row.attributes.type?.id??null,itemAttributeSnapshot:{type:row.attributes.type??null},color:row.attributes.color??null,details:row.attributes.dimensions??{},...(row.attributes.winding?{winding:row.attributes.winding}:{}),...(row.attributes.bundle?{bundle:row.attributes.bundle}:{})}})));
  }
  const rows=await db.materialItem.findMany({where:{orgId:scope.orgId,baseId},orderBy:{createdAt:'desc'}});
  const defaults=req.query?.context==='LEDGER'?[]:await systemMaterialOptions(db,scope.orgId,baseId);
  res.json([...rows,...defaults.filter((row:any)=>!rows.some((saved:any)=>saved.id===row.id))]);
 });
 app.get('/material-items',async(req:any,res:any)=>{
  const scope=await access(req,res,'INVENTORY_MATERIALS');if(!scope)return;
  res.json(await db.materialItem.findMany({where:{orgId:scope.orgId},orderBy:{createdAt:'desc'}}));
 });
 app.get('/material-items/variants',async(req:any,res:any)=>{
  const scope=await access(req,res,'INVENTORY_MATERIALS',req.query?.stock==='1');if(!scope)return;
  const items=await db.$queryRaw`WITH purchases AS (
    SELECT COALESCE(stock."definitionId",c."materialVariantId") AS variant,c.currency,c."unitId",
           c."transactionDate" AS day,sum(c.amount) AS amount,sum(c.quantity) AS quantity,
           r."partnerOrgId" AS supplier,grouping(r."partnerOrgId") AS combined
    FROM "PartnerTransactionCost" c
    JOIN "ExpenseRequest" r ON r.id=c."expenseRequestId" AND r."orgId"=c."orgId"
    LEFT JOIN "InventoryStockItem" stock ON stock."orgId"=c."orgId" AND stock."variantId"=c."materialVariantId"
    WHERE c."orgId"=${scope.orgId} AND c."materialVariantId" IS NOT NULL AND c.quantity>0
      AND baro_inventory_purchase_source(c."orgId",c."materialItemId",c.id,r.version) IS NOT NULL
    GROUP BY 1,c.currency,c."unitId",c."transactionDate",ROLLUP(r."partnerOrgId")
   ), series AS (
    SELECT variant,currency,"unitId",supplier,combined,
      round(sum(amount)/sum(quantity),CASE WHEN currency IN ('VND','KRW') THEN 0 ELSE 4 END)::text AS price,
      jsonb_agg(jsonb_build_object('date',day,'price',round(amount/quantity,CASE WHEN currency IN ('VND','KRW') THEN 0 ELSE 4 END)::text) ORDER BY day) AS history
    FROM purchases GROUP BY variant,currency,"unitId",supplier,combined
   ), breakdown AS (
    SELECT s.variant,s.currency,s."unitId",
      jsonb_agg(jsonb_build_object('id',s.supplier,'nameEn',o.name,'nameKo',o."nameKo",'nameVi',o."nameVi",
        'price',s.price,'history',s.history) ORDER BY o.name,s.supplier) AS suppliers
    FROM series s LEFT JOIN "Organization" o ON o.id=s.supplier AND o."ownerOrgId"=${scope.orgId}
    WHERE s.combined=0 GROUP BY s.variant,s.currency,s."unitId"
   ), prices AS (
    SELECT p.variant,jsonb_agg(jsonb_build_object('currency',p.currency,'price',p.price,'history',p.history,
      'suppliers',d.suppliers,'unit',jsonb_build_object('nameKo',u."nameKo",'nameEn',u."nameEn",'nameVi',u."nameVi"))
      ORDER BY p.currency,p."unitId") AS entries
    FROM series p JOIN "ExpenseUnit" u ON u.id=p."unitId"
    JOIN breakdown d USING (variant,currency,"unitId") WHERE p.combined=1 GROUP BY p.variant
   )
   SELECT v.id,prices.entries AS "purchasePrices",v."masterId",i."baseId",v."ownerId",v.revision,v.managed,i.data->'baseSnapshot' AS "baseSnapshot",EXISTS(SELECT 1 FROM "InventoryMovement" m WHERE m."orgId"=v."orgId" AND m."variantId"=v.id) OR EXISTS(SELECT 1 FROM "PartnerTransactionCost" c WHERE c."orgId"=v."orgId" AND c."materialVariantId"=v.id) OR EXISTS(SELECT 1 FROM "BankLedgerEntry" ledger WHERE ledger."orgId"=v."orgId" AND ledger."materialVariantId"=v.id) OR EXISTS(SELECT 1 FROM "InvoiceGeneralLine" invoice WHERE invoice."sellerOrgId"=v."orgId" AND invoice."materialVariantId"=v.id) OR EXISTS(SELECT 1 FROM "MaterialRegistrationRequest" registration WHERE registration."orgId"=v."orgId" AND registration."resultVariantId"=v.id) OR EXISTS(SELECT 1 FROM "InventoryStockItem" stock WHERE stock."orgId"=v."orgId" AND (stock."variantId"=v.id OR stock."definitionId"=v.id)) OR EXISTS(SELECT 1 FROM "MaterialVariantUnitChange" change WHERE change."orgId"=v."orgId" AND change."newVariantId"=v.id) AS used,NOT baro_material_variant_business_used(v."orgId",v.id) AS "canDelete",jsonb_build_object('owner',v.attributes->'owner','type',v.attributes->'type','color',v.attributes->'color','dimensions',v.attributes->'dimensions') || CASE WHEN v.attributes ? 'winding' THEN jsonb_build_object('winding',v.attributes->'winding') ELSE '{}'::jsonb END || CASE WHEN v.attributes ? 'bundle' THEN jsonb_build_object('bundle',v.attributes->'bundle') ELSE '{}'::jsonb END AS attributes,i.data->'unit' AS unit,b."materialSettings" AS "materialSettings"
   FROM "InventoryVariant" v JOIN "MaterialItem" i ON i.id=v."masterId" AND i."orgId"=v."orgId" AND i."baseId"=v."baseId"
   JOIN "TransactionCodeBase" b ON b.id=v."baseId"
   LEFT JOIN prices ON prices.variant=v.id
   WHERE v."orgId"=${scope.orgId} AND NOT EXISTS(SELECT 1 FROM "MaterialVariantUnitChange" c WHERE c."orgId"=v."orgId" AND c."oldVariantId"=v.id) AND NOT EXISTS(SELECT 1 FROM "MaterialVariantDeletion" d WHERE d."orgId"=v."orgId" AND d."variantId"=v.id) AND NOT EXISTS(SELECT 1 FROM "InventoryStockItem" stock JOIN "InventoryVariant" definition ON definition.id=stock."definitionId" AND definition."orgId"=stock."orgId" WHERE stock."orgId"=v."orgId" AND stock."variantId"=v.id AND definition."masterId"<>v."masterId") ORDER BY i."baseId",v.id`;
  if(scope.stock)await attachItemStock(db,scope.orgId,items);
  res.json(items);
 });
 app.get('/material-items/catalogue',async(req:any,res:any)=>{
  const context=req.query?.context;
  const feature=context==='INVENTORY'?'INVENTORY_MOVEMENTS':context==='LEDGER'?'BANK_LEDGER':context==='INVOICE'?'INVOICE':context==='EXPENSE'?'OUTSOURCING_RECORD':'INVENTORY_MATERIALS';
  const scope=await access(req,res,feature);if(!scope)return;
  const baseId=['LEDGER','INVOICE','EXPENSE'].includes(context)?Number(req.query.baseId):null;
  if(baseId!==null&&(!Number.isSafeInteger(baseId)||baseId<=0))fail('INVALID_MATERIAL_CODE');
  // Shared SYSTEM catalogue; company overrides and company stock never define a master.
  const bases=await db.transactionCodeBase.findMany({where:{...(baseId?{id:baseId}:{}),isActive:true,materialSettings:{path:['enabled'],equals:true}},include:{industryLinks:{include:{industry:{include:{retirement:true}}}}},orderBy:{code:'asc'}});
  res.json({codes:bases.filter((base:any)=>base.industryLinks.some((link:any)=>link.industry.isActive&&!link.industry.retirement&&link.industry.materialManagement)).map((base:any)=>({baseId:base.id,base})),units:await db.expenseUnit.findMany({where:{isActive:true},orderBy:{sortOrder:'asc'}})});
 });
 app.post('/material-items',async(req:any,res:any)=>{
  const scope=await access(req,res,'INVENTORY_MATERIALS');if(!scope)return;
  try{res.status(201).json(await db.$transaction((tx:any)=>registerMaterialItem(tx,scope.orgId,scope.actorId,req.body),{isolationLevel:'Serializable'}));}
  catch(error:any){if(error.code==='P2002')throw createHttpError(409,'MATERIAL_ITEM_DUPLICATE');throw error;}
 });
}
