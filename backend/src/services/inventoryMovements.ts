import {withQuantityReviews,confirmQuantityReview} from './quantityReview';
import {representativeStock,prepareCompositeSpecs,isBundleUnit,assertMaterialReportingUnit} from './materialConversion';
import {inventoryUnitVariant} from './inventoryUnitSelection';
import {isWindingUnit,windingSpec,inventoryVariantIdentity} from './materialWinding';
import {stockColorVariant,registerStockColorRoutes} from './inventoryStockColors';
import {negativeInventoryBalances} from './inventoryBalanceAlerts';
import {createHash,randomUUID} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {createHttpError} from '../utils/http';
import {materialItemOwnerScope,MATERIAL_OWNER_SELECT} from './materialOwner';
import {createInventoryApproval,registerInventoryApprovalRoutes} from './inventoryApprovals';
import {prepareInventoryPurchase} from './inventoryPurchase';
import {systemMaterialOptions,resolveSystemMaterialMaster} from './materialItems';

const invalid=()=>createHttpError(400,'INVALID_INVENTORY_MOVEMENT');
const axes=['length','width','height'];
const quantityPattern=/^-?\d{1,16}(\.\d{1,4})?$/;
const digest=(value:any)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const modes=(base:any)=>({
 dimensions:false,
 color:base.materialSettings?.masterInputs?.color??base.materialSettings?.colorInput??'HIDDEN',
 type:base.materialSettings?.masterInputs?.type??base.attributeInputs?.type??'HIDDEN',
});
const masterOptions=(db:any,orgId:number)=>db.materialItem.findMany({where:{orgId},orderBy:{createdAt:'asc'}});
async function readMaster(db:any,orgId:number,id:string,actorId?:number){
 const master=id.startsWith('system:')?await resolveSystemMaterialMaster(db,orgId,id,actorId!==undefined,actorId):await db.materialItem.findFirst({where:{id,orgId}});
 if(!master)throw invalid();
 const base=await db.transactionCodeBase.findFirst({where:{id:master.baseId,isActive:true}});
 if(!base?.materialSettings?.enabled)throw invalid();
 return {master,fields:modes(base)};
}

export function registerInventoryMovementRoutes(app:any,db:any,access:any){
 registerInventoryApprovalRoutes(app,db,access);
 registerStockColorRoutes(app,db,access);
 const negativeStock=(confirm=false)=>async(req:any,res:any)=>{
  const scope=await access(req,res,'INVENTORY_STOCK');if(!scope)return;
  const dashboard=await access(req,res,'DASHBOARD');if(!dashboard)return;
  const page=Number(req.query.page??0);
  if(dashboard.orgId!==scope.orgId||!Number.isSafeInteger(page)||page<0||page>10000)throw invalid();
  res.setHeader?.('Cache-Control','no-store');
  const context={orgId:scope.orgId,actorId:scope.actorId,kind:'NEGATIVE_STOCK' as const};
  const load=(tx:any)=>negativeInventoryBalances(tx,scope.orgId,page);
  res.json(confirm?await confirmQuantityReview(db,context,req.body,load):await withQuantityReviews(db,context,await load(db)));
 };
 app.get('/inventory-entry/negative-stock',negativeStock());
 app.post('/inventory-entry/negative-stock/review',negativeStock(true));
 app.get('/inventory-entry/employees',async(req:any,res:any)=>{
  const scope=await access(req,res,'INVENTORY_MOVEMENTS');if(!scope)return;
  res.json({currentEmployeeId:scope.actorId,employees:await db.employee.findMany({where:{orgId:scope.orgId,status:'ACTIVE'},select:{id:true,name:true,employeeNo:true},orderBy:[{name:'asc'},{id:'asc'}]})});
 });
 app.get('/inventory-entry/items',async(req:any,res:any)=>{
  const scope=await access(req,res,'INVENTORY_MOVEMENTS');if(!scope)return;
  const allowed=await systemMaterialOptions(db,scope.orgId),ids=allowed.map((row:any)=>row.baseId);
  if(!ids.length){res.json([]);return;}
  res.json(await db.$queryRaw`SELECT v.id,v."masterId",v."baseId",v.revision,v.attributes,i.data AS master,b."materialSettings" AS "materialSettings"
   FROM "InventoryVariant" v JOIN "MaterialItem" i ON i.id=v."masterId" AND i."orgId"=v."orgId" AND i."baseId"=v."baseId"
   JOIN "TransactionCodeBase" b ON b.id=v."baseId" WHERE NOT EXISTS(SELECT 1 FROM "MaterialVariantDeletion" d WHERE d."orgId"=v."orgId" AND d."variantId"=v.id) AND v."orgId"=${scope.orgId} AND v."baseId"=ANY(${ids}::integer[]) AND NOT EXISTS(SELECT 1 FROM "InventoryStockItem" stock JOIN "InventoryVariant" definition ON definition.id=stock."definitionId" AND definition."orgId"=stock."orgId" WHERE stock."orgId"=v."orgId" AND stock."variantId"=v.id AND definition."masterId"<>v."masterId") ORDER BY i.data->'baseSnapshot'->>'code',v.id`);
 });
 app.get('/inventory-entry/purchase-expenses',async(req:any,res:any)=>{
  const scope=await access(req,res,'INVENTORY_MOVEMENTS');if(!scope)return;
  const {master}=await readMaster(db,scope.orgId,String(req.query.masterId||''));
  const rows=await db.$queryRaw`SELECT baro_inventory_purchase_source(${scope.orgId}::integer,${master.id}::text,c.id,r.version) AS source
   FROM "PartnerTransactionCost" c JOIN "ExpenseRequest" r ON r.id=c."expenseRequestId" AND r."orgId"=c."orgId"
   WHERE c."orgId"=${scope.orgId} AND c."materialItemId"=${master.id} AND r."deletedAt" IS NULL AND (c."materialVariantId" IS NULL OR c."materialVariantId"=${String(req.query.variantId||'')} OR EXISTS(SELECT 1 FROM "InventoryStockItem" stock WHERE stock."orgId"=c."orgId" AND stock."variantId"=${String(req.query.variantId||'')} AND stock."definitionId"=c."materialVariantId"))
   AND NOT EXISTS(SELECT 1 FROM "InventoryVariant" selected WHERE selected.id=${String(req.query.variantId||'')} AND selected."orgId"=${scope.orgId} AND selected.attributes ? 'winding' AND c."materialItemSnapshot"->'winding' IS DISTINCT FROM selected.attributes->'winding') ORDER BY r."requestDate" DESC,r.id DESC,c."expenseRequestLine"`;
  res.json(rows.map((row:any)=>row.source).filter(Boolean));
 });
 app.get('/inventory-entry/masters',async(req:any,res:any)=>{
  const scope=await access(req,res,'INVENTORY_MOVEMENTS');if(!scope)return;
  const masters=await masterOptions(db,scope.orgId);
  const active=await db.transactionCodeBase.findMany({where:{id:{in:masters.map((row:any)=>row.baseId)},isActive:true,materialSettings:{path:['enabled'],equals:true}},select:{id:true}});
  const activeIds=new Set(active.map((row:any)=>row.id));
  const sharedBaseIds=new Set(masters.filter((row:any)=>row.data.sharedMaster).map((row:any)=>row.baseId));
  const unique=new Map<string,any>();
  for(const row of masters){
   if(!activeIds.has(row.baseId)||(!row.data.sharedMaster&&sharedBaseIds.has(row.baseId)))continue;
   const key=row.baseId+':'+row.unitId;
   if(!unique.has(key))unique.set(key,row);
  }
  const defaults=await systemMaterialOptions(db,scope.orgId);
  res.json([...defaults,...[...unique.values()].filter((row:any)=>!defaults.some((d:any)=>d.baseId===row.baseId&&d.unitId===row.unitId))]);
 });
 app.get('/inventory-entry/options',async(req:any,res:any)=>{
  const scope=await access(req,res,'INVENTORY_MOVEMENTS');if(!scope)return;
  const {orgId}=scope,{master,fields}=await readMaster(db,orgId,String(req.query.masterId||''));
  const [variants,owners,colors,types]=await Promise.all([
   db.$queryRaw`SELECT id,attributes FROM "InventoryVariant" v WHERE "orgId"=${orgId} AND "masterId"=${master.id} AND NOT EXISTS(SELECT 1 FROM "MaterialVariantDeletion" d WHERE d."orgId"=v."orgId" AND d."variantId"=v.id) ORDER BY id`,
   db.organization.findMany({where:materialItemOwnerScope(orgId),select:MATERIAL_OWNER_SELECT,orderBy:{name:'asc'}}),
   fields.color!=='HIDDEN'?db.attrColor.findMany({orderBy:{code:'asc'}}):[],
   fields.type!=='HIDDEN'?db.codeItemType.findMany({where:{orgId,baseId:master.baseId},orderBy:{id:'asc'}}):[],
  ]);
  const measurePresets=await db.$queryRaw`SELECT DISTINCT attributes->'winding' AS winding,attributes->'bundle' AS bundle FROM "InventoryVariant" v WHERE "orgId"=${orgId} AND "baseId"=${master.baseId} AND NOT EXISTS(SELECT 1 FROM "MaterialVariantDeletion" d WHERE d."orgId"=v."orgId" AND d."variantId"=v.id) AND (attributes ? 'winding' OR attributes ? 'bundle')`;
  const base=await db.transactionCodeBase.findUnique({where:{id:master.baseId}});
  const reportingUnit=base.materialSettings?.representativeUnitId?await db.expenseUnit.findUnique({where:{id:base.materialSettings.representativeUnitId}}):null;
  res.json({fields,variants,owners,colors,types,measurePresets,reportingUnit,measureUnits:await db.expenseUnit.findMany({where:{isActive:true,categories:{hasSome:['LENGTH','AREA','WEIGHT','VOLUME','COUNT','PACKAGING']}}}),units:(await systemMaterialOptions(db,orgId,master.baseId)).map((row:any)=>({masterId:row.id,...row.data.unit}))});
 });
 app.post('/inventory-entry',async(req:any,res:any)=>{
  const scope=await access(req,res,'INVENTORY_MOVEMENTS');if(!scope)return;
  const {orgId,actorId}=scope,input=req.body??{};
  const batch=input.lines!==undefined;
  if(batch&&(!Array.isArray(input.lines)||!input.lines.length||input.lines.length>50))throw invalid();
  const saveLine=async(tx:any,body:any)=>{
   if(typeof body.clientKey!=='string'||!/^[\w-]{8,100}$/.test(body.clientKey)||typeof body.masterId!=='string'||typeof body.quantity!=='string'||!quantityPattern.test(body.quantity)||Number(body.quantity)===0||!/^\d{4}-\d{2}-\d{2}$/.test(body.date||'')||typeof body.remark!=='string'||body.remark.length>500)throw invalid();
   const date=new Date(body.date+'T00:00:00Z');
   if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==body.date||date.getUTCFullYear()<1900)throw invalid();
   const hash=digest(body);
   const [prior]=await tx.$queryRaw`SELECT id,"actorId","requestHash" FROM "InventoryMovement" WHERE "orgId"=${orgId} AND "clientKey"=${body.clientKey}`;
   if(prior){
    if(prior.actorId!==actorId||prior.requestHash!==hash)throw createHttpError(409,'INVENTORY_RETRY_MISMATCH');
    return {id:prior.id};
   }
   const [deletedPrior]=await tx.$queryRaw`SELECT id,operation,"requestHash","drafterId" FROM "InventoryApprovalRequest" WHERE "orgId"=${orgId} AND "clientKey"=${body.clientKey}`;
   if(deletedPrior){if(deletedPrior.operation!=='CREATE'||deletedPrior.drafterId!==actorId||deletedPrior.requestHash!==hash)throw createHttpError(409,'INVENTORY_RETRY_MISMATCH');return {id:deletedPrior.id};}
   const userEmployeeId=body.userEmployeeId??actorId;
   if(!Number.isSafeInteger(userEmployeeId)||userEmployeeId<=0)throw invalid();
   const user=await tx.employee.findFirst({where:{id:userEmployeeId,orgId,status:'ACTIVE'},select:{id:true,name:true,employeeNo:true}});
   if(!user)throw createHttpError(400,'INVALID_INVENTORY_USER');
   let {master,fields}=await readMaster(tx,orgId,body.masterId,actorId);
   let variantId=body.variantId;
   if(variantId){
    if(typeof variantId!=='string')throw invalid();
    const [selected]=await tx.$queryRaw`SELECT * FROM "InventoryVariant" v WHERE NOT EXISTS(SELECT 1 FROM "MaterialVariantDeletion" d WHERE d."orgId"=v."orgId" AND d."variantId"=v.id) AND id=${variantId} AND "orgId"=${orgId} AND "masterId"=${master.id} FOR UPDATE`;
    if(!selected)throw invalid();
    windingSpec(selected.attributes.winding,isWindingUnit(master.data.unit)&&!selected.attributes.bundle);
    if(body.variantRevision!==undefined&&(!Number.isSafeInteger(body.variantRevision)||selected.revision!==body.variantRevision))throw createHttpError(409,'VARIANT_CHANGED');
    const coloredId=await stockColorVariant(tx,orgId,selected,body.colorId,fields);
    const [colored]=coloredId===selected.id?[selected]:await tx.$queryRaw`SELECT * FROM "InventoryVariant" WHERE id=${coloredId} AND "orgId"=${orgId}`;
    const stocked=await inventoryUnitVariant(tx,orgId,actorId,colored,body.unitId,body);
    master=stocked.master;
    variantId=stocked.variant.id;
   }else{
    if(body.unitId!==undefined&&body.unitId!==master.unitId)throw createHttpError(400,'INVALID_EXPENSE_UNIT');
    if(!Number.isSafeInteger(body.ownerId)||body.ownerId<=0)throw invalid();
    const owner=await tx.organization.findFirst({where:{AND:[materialItemOwnerScope(orgId),{id:body.ownerId}]},select:MATERIAL_OWNER_SELECT});
    if(!owner)throw invalid();
    const colorId=body.colorId??null,typeId=body.typeId??null;
    if((fields.color==='REQUIRED'&&!colorId)||(fields.color==='HIDDEN'&&colorId)||(fields.type==='REQUIRED'&&!typeId)||(fields.type==='HIDDEN'&&typeId))throw invalid();
    if((colorId!==null&&!Number.isSafeInteger(colorId))||(typeId!==null&&!Number.isSafeInteger(typeId)))throw invalid();
    const color=colorId?await tx.attrColor.findUnique({where:{id:colorId}}):null;
    const type=typeId?await tx.codeItemType.findFirst({where:{id:typeId,orgId,baseId:master.baseId}}):null;
    if(colorId&&!color||typeId&&!type)throw invalid();
    const dimensions:Record<string,string>={};
    if(fields.dimensions)for(const axis of axes){
     const value=body.dimensions?.[axis];
     if(typeof value!=='string'||!/^\d{1,12}(\.\d{1,4})?$/.test(value)||Number(value)<=0)throw invalid();
     dimensions[axis]=new Prisma.Decimal(value).toString();
    }
    const specs=await prepareCompositeSpecs(tx,body),bundle=specs.bundle;
    const winding=windingSpec(specs.winding,isWindingUnit(master.data.unit)&&!bundle);
    if(isBundleUnit(master.data.unit)&&!winding&&!bundle)throw createHttpError(400,'BUNDLE_SPEC_REQUIRED');
    await assertMaterialReportingUnit(tx,await tx.transactionCodeBase.findUnique({where:{id:master.baseId}}),master.data.unit,{winding,bundle});
    if(!isWindingUnit(master.data.unit)&&winding)throw invalid();
    const identity=inventoryVariantIdentity(owner.id,colorId,typeId,dimensions,winding,bundle);
    const [existing]=await tx.$queryRaw`SELECT id FROM "InventoryVariant" WHERE "orgId"=${orgId} AND "masterId"=${master.id} AND identity=${identity}`;
    variantId=existing?.id??randomUUID();
    if(!existing)await tx.$executeRaw`INSERT INTO "InventoryVariant" (id,"orgId","masterId","baseId","ownerId","colorId","typeId",attributes,identity)
     VALUES (${variantId},${orgId},${master.id},${master.baseId},${owner.id},${colorId},${typeId},${JSON.stringify({owner,color,type,dimensions,...(winding?{winding}:{}),...(bundle?{bundle}:{})})}::jsonb,${identity})`;
   }
   const purchase=await prepareInventoryPurchase(tx,orgId,master.id,variantId,body.quantity,body);
   const id=randomUUID();
   await tx.$executeRaw`INSERT INTO "InventoryMovement" (id,"orgId","variantId","actorId","userEmployeeId","userSnapshot","clientKey","requestHash","movementDate",quantity,remark,status,"purchaseRequired","expenseItemId","expenseRequestId","expenseRequestVersion","purchaseSnapshot")
    VALUES (${id},${orgId},${variantId},${actorId},${user.id},${JSON.stringify(user)}::jsonb,${body.clientKey},${hash},${body.date}::date,${body.quantity}::numeric,${body.remark.trim()},'PENDING',${purchase.required},${purchase.source?.expenseItemId??null},${purchase.source?.requestId??null},${purchase.source?.version??null},${purchase.source?JSON.stringify(purchase.source):null}::jsonb)`;
   await createInventoryApproval(tx,scope,{id,revision:1},'CREATE',body);
   return {id};
  };
  const result=await db.$transaction(async(tx:any)=>{
   // Serialize company stock writes so retries and simultaneous variant creation reuse one identity.
   await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${orgId} FOR UPDATE`;
   await tx.$queryRaw`SELECT set_config('baro.inventory_actor',${String(actorId)},true)`;
   if(!batch)return saveLine(tx,input);
   // Bind every retry, including the first line, to the entire ordered submission.
   const batchHash=digest(input),ids=[];
   for(const [index,line] of input.lines.entries()){
    if(!line||typeof line.variantId!=='string'||!line.variantId||!Number.isSafeInteger(line.variantRevision))throw invalid();
    const saved=await saveLine(tx,{...line,date:input.date,remark:input.remark,userEmployeeId:input.userEmployeeId,
     approvalRevision:input.approvalRevision,approvalSelection:input.approvalSelection,batchHash,
     clientKey:index===0?input.clientKey:digest([input.clientKey,index])});
    ids.push(saved.id);
   }
   return {ids};
  });
  res.status(201).json(result);
 });
 app.get('/inventory-entry/history',async(req:any,res:any)=>{
  const scope=await access(req,res,'INVENTORY_MOVEMENTS');if(!scope)return;
  const variantId=req.query.variantId??null;if(variantId!==null&&(typeof variantId!=='string'||!/^[\w-]{1,100}$/.test(variantId)))throw invalid();
  res.json(await db.$queryRaw`SELECT m.id,m.revision,m.status,m."movementDate"::text AS date,m.quantity::text,m.remark,m."userEmployeeId",m."userSnapshot",m."purchaseSnapshot",v.attributes,i.data AS master,
   EXISTS(SELECT 1 FROM "InventoryApprovalRequest" r WHERE r."movementId"=m.id AND r.operation='UPDATE' AND r.status='PENDING') AS "updatePending",
   EXISTS(SELECT 1 FROM "InventoryApprovalRequest" r WHERE r."movementId"=m.id AND r.operation='DELETE' AND r.status='PENDING') AS "deletePending"
   FROM "InventoryMovement" m JOIN "InventoryVariant" v ON v.id=m."variantId"
   JOIN "MaterialItem" i ON i.id=v."masterId" WHERE m."orgId"=${scope.orgId} AND (${variantId}::text IS NULL OR m."variantId"=${variantId}::text) ORDER BY m."movementDate" DESC,m."createdAt" DESC`);
 });
 app.get('/inventory-entry/stock',async(req:any,res:any)=>{
  const scope=await access(req,res,'INVENTORY_STOCK');if(!scope)return;
  const rows=await db.$queryRaw`SELECT v.id,v.revision,v."baseId",v."masterId",v.attributes,i.data AS master,balance.quantity::text AS quantity,
    (v."colorId" IS NULL AND balance.quantity>0 AND b."isActive" AND b."materialSettings"->>'enabled'='true' AND coalesce(b."materialSettings"->'masterInputs'->>'color',b."materialSettings"->>'colorInput','HIDDEN')<>'HIDDEN') AS "colorMissing"
   FROM baro_inventory_stock_balances(${scope.orgId}::integer) balance JOIN "InventoryVariant" v ON v.id=balance.id AND v."orgId"=${scope.orgId}
   JOIN "MaterialItem" i ON i.id=v."masterId" AND i."orgId"=v."orgId" JOIN "TransactionCodeBase" b ON b.id=v."baseId"
   WHERE balance.quantity<>0 ORDER BY v.id`;
  res.json((await representativeStock(db,scope.orgId,rows)).filter((row:any)=>Number(row.quantity)!==0));
 });
}
