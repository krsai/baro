import {companyIndustryMenuFeatures} from './industryMenuPolicy';
import {companyRoleFeatures} from '../utils/companyRoleAccess';
import {createHash,randomUUID} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {retryEditTransaction} from '../utils/editRevision';
const fail=(code:string,status=400):never=>{throw createHttpError(status,code);};
const hash=(value:any)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const text=(value:any,max:number)=>typeof value==='string'&&value.length<=max?value.trim():fail('SHIPPING_INVALID_INPUT');
const key=(value:any)=>typeof value==='string'&&/^[\w-]{8,100}$/.test(value)?value:fail('SHIPPING_INVALID_INPUT');
export async function shippingActor(db:any,orgId:number,actorId:number){
 if(!Number.isSafeInteger(actorId)||actorId<=0||!Number.isSafeInteger(orgId)||orgId<=0)fail('SHIPPING_ACCESS_DENIED',403);
 const actor=await db.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE',orgRole:{in:['ADMIN','OPERATOR','ACCOUNTANT']},organization:{type:'MANUFACTURER',isActive:true,ownerOrgId:null}}});
 if(!actor)fail('SHIPPING_ACCESS_DENIED',403);return actor;
}
export async function requireOrderTargetAdmin(db:any,orgId:number,actorId:number){
 const actor=await shippingActor(db,orgId,actorId);
 if(actor.orgRole!=='ADMIN')fail('TARGET_ACCESS_DENIED',403);
 const policy=await db.systemSetting.findUnique({where:{key:'ROLE_ACCESS_POLICY'}});
 const configured=policy?.value?.MANUFACTURER?companyRoleFeatures(policy.value,'MANUFACTURER','ADMIN'):undefined;
 if(Array.isArray(configured)&&!configured.includes('ORDER'))fail('TARGET_ACCESS_DENIED',403);
 return actor;
}
async function order(db:any,orgId:number,id:number,lock=false){
 if(!Number.isSafeInteger(id)||id<=0)fail('SHIPPING_NOT_FOUND',404);
 if(lock)await db.$queryRawUnsafe('SELECT id FROM "WorkOrder" WHERE id=$1 AND "orgId"=$2 FOR UPDATE',id,orgId);
 const row=await db.workOrder.findFirst({where:{id,orgId,OR:[{sellerOrgId:orgId},{sellerOrgId:null}]},include:{customerOrg:{select:{id:true,name:true,nameKo:true,nameVi:true}},workOrderItems:{include:{style:{select:{id:true,code:true,name:true}},color:true},orderBy:[{sortOrder:'asc'},{id:'asc'}]}}});
 if(!row)fail('SHIPPING_NOT_FOUND',404);return row;
}
export async function loadOrderShippingExclusions(db:any,orgId:number,orders:any[]){
 const ids=orders.filter(row=>row.orgId===orgId&&(row.sellerOrgId==null||row.sellerOrgId===orgId)).map(row=>row.id);
 if(!ids.length)return new Set<number>();
 const rows=await db.$queryRawUnsafe('SELECT "workOrderId" FROM "OrderShippingPolicy" WHERE "orgId"=$1 AND "workOrderId"=ANY($2::integer[]) AND excluded',orgId,ids);
 return new Set<number>(rows.map((row:any)=>row.workOrderId));
}
async function policy(db:any,orgId:number,workOrderId:number){
 return (await db.$queryRawUnsafe('SELECT * FROM "OrderShippingPolicy" WHERE "orgId"=$1 AND "workOrderId"=$2',orgId,workOrderId))[0]||{excluded:false,version:0,reason:''};
}
const shippingSizeSet=(items:any[])=>items.some(item=>Object.keys(item.sizeQuantities||{}).some(size=>['100','110','120','130','140','150','160','170','180','190','200'].includes(size)))?'URD_NUMERIC':'LEGACY_APPAREL';
export function shippingCells(items:any[],shipments:any[],sizeSetCode=shippingSizeSet(items)){
 const sizes=sizeSetCode==='URD_NUMERIC'?['100','110','120','130','140','150','160','170','180','190','200']:['XS','S','M','L','XL','2XL','3XL','4XL','FREE'];
 const genders=sizeSetCode==='URD_NUMERIC'?['U']:['M','W','U'];
 const groupKey=(item:any)=>JSON.stringify([item.styleId??item.style?.id??item.id,item.colorId??item.color?.id??item.id]);
 const groups=new Map<string,any[]>(),groupByItem=new Map<number,string>();
 for(const item of items){const key=groupKey(item),group=groups.get(key)||[];group.push(item);groups.set(key,group);groupByItem.set(item.id,key);}
 const linesByGroup=new Map<string,any[]>();
 for(const shipment of shipments){if(shipment.cancelledAt)continue;for(const line of shipment.lines){
  const key=groupByItem.get(line.itemId);if(key===undefined)continue;
  const lines=linesByGroup.get(key)||[];lines.push(line);linesByGroup.set(key,lines);
 }}
 return [...groups.entries()].flatMap(([key,group])=>{
  const lines=linesByGroup.get(key)||[],itemsById=new Map(group.map(item=>[item.id,item]));
  const shippedByCell=new Map<string,number>();
  for(const line of lines){const key=JSON.stringify([line.gender||itemsById.get(line.itemId)?.gender||'U',line.size]);shippedByCell.set(key,(shippedByCell.get(key)||0)+line.quantity);}
  const allSizes=[...new Set([...sizes,...group.flatMap(item=>Object.keys(item.sizeQuantities||{})),...lines.map((c:any)=>c.size)])];
  return [...new Set([...genders,...group.map(item=>item.gender||'U')])].flatMap(gender=>allSizes.map(size=>{
   const item=group.find(item=>(item.gender||'U')===gender)||group[0];
   const ordered=group.filter(item=>(item.gender||'U')===gender).reduce((n,item)=>n+(Number(item.sizeQuantities?.[size])||0),0);
   const shipped=shippedByCell.get(JSON.stringify([gender,size]))||0;
   return {itemId:item.id,size,gender,ordered,shipped,remaining:Math.max(0,ordered-shipped),excess:Math.max(0,shipped-ordered),style:item.style,color:item.color};
  }));
 });
}
export async function shippingDetail(db:any,orgId:number,actorId:number,id:number){
 await shippingActor(db,orgId,actorId);const row=await order(db,orgId,id);
 const shipments=await db.$queryRawUnsafe('SELECT s.*,e.name AS "createdByName",c.name AS "cancelledByName" FROM "OrderShipment" s JOIN "Employee" e ON e.id=s."createdByEmployeeId" LEFT JOIN "Employee" c ON c.id=s."cancelledByEmployeeId" WHERE s."orgId"=$1 AND s."workOrderId"=$2 ORDER BY s."shipmentDate" DESC,s."createdAt" DESC',orgId,id);
 const cells=shippingCells(row.workOrderItems,shipments,shippingSizeSet(row.workOrderItems));
 return {order:{...row,sizeSetCode:shippingSizeSet(row.workOrderItems)},policy:await policy(db,orgId,id),shipments,finalShipment:shipments.find((shipment:any)=>shipment.isFinal&&!shipment.cancelledAt)||null,cells,totals:{ordered:cells.reduce((n,c)=>n+c.ordered,0),shipped:cells.reduce((n,c)=>n+c.shipped,0),remaining:cells.reduce((n,c)=>n+c.remaining,0),excess:cells.reduce((n,c)=>n+c.excess,0)}};
}
export async function listOrderShipments(db:any,orgId:number,actorId:number,input:any={}){
 await shippingActor(db,orgId,actorId);
 const from=text(input.from||'',10),to=text(input.to||'',10),q=text(input.q||'',200);
 for(const date of [from,to])if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date))fail('SHIPPING_INVALID_INPUT');
 if(from&&to&&from>to)fail('SHIPPING_INVALID_INPUT');
 const page=Number(input.page||0);if(!Number.isSafeInteger(page)||page<0||page>1000000)fail('SHIPPING_INVALID_INPUT');
 const status=input.status||'active';if(!['active','cancelled','all'].includes(status))fail('SHIPPING_INVALID_INPUT');
 const where=`FROM "OrderShipment" s JOIN "WorkOrder" w ON w.id=s."workOrderId" AND w."orgId"=s."orgId" LEFT JOIN "Organization" c ON c.id=w."customerId" JOIN "Employee" e ON e.id=s."createdByEmployeeId" WHERE s."orgId"=$1 AND (w."sellerOrgId"=$1 OR w."sellerOrgId" IS NULL) AND ($2='' OR s."shipmentDate">=$2) AND ($3='' OR s."shipmentDate"<=$3) AND ($4='' OR strpos(lower(concat_ws(' ',w."orderNumber",c.name,c."nameKo",c."nameVi",s."transportReference",s.remark,s.lines::text)),lower($4))>0) AND ($5='all' OR ($5='active' AND s."cancelledAt" IS NULL) OR ($5='cancelled' AND s."cancelledAt" IS NOT NULL))`;
 const params=[orgId,from,to,q,status];
 const count=await db.$queryRawUnsafe('SELECT count(*)::integer AS total '+where,...params);
 const rows=await db.$queryRawUnsafe('SELECT s.*,w."orderNumber",c.name AS "customerName",c."nameKo" AS "customerNameKo",c."nameVi" AS "customerNameVi",e.name AS "createdByName" '+where+' ORDER BY s."shipmentDate" DESC,s."createdAt" DESC,s.id DESC LIMIT 50 OFFSET $6',...params,page*50);
 return {rows,total:count[0].total};
}
export async function saveShippingPolicy(db:any,orgId:number,actorId:number,id:number,input:any){
 return retryEditTransaction(db,tx=>saveShippingPolicyInTransaction(tx,orgId,actorId,id,input));
}
export async function saveShippingPolicyInTransaction(db:any,orgId:number,actorId:number,id:number,input:any){
 await requireOrderTargetAdmin(db,orgId,actorId);if(typeof input?.excluded!=='boolean'||!Number.isSafeInteger(input.version)||input.version<0)fail('SHIPPING_INVALID_INPUT');
 const clientKey=key(input.clientKey),reason=text(input.reason||'',1000);
 const requestHash=hash({id,excluded:input.excluded,version:input.version,reason});
 const tx=db;
  await requireOrderTargetAdmin(tx,orgId,actorId);await order(tx,orgId,id,true);
  const old=(await tx.$queryRawUnsafe('SELECT * FROM "OrderShippingPolicyEvent" WHERE "orgId"=$1 AND "clientKey"=$2',orgId,clientKey))[0];if(old){if(old.requestHash!==requestHash||old.actorId!==actorId)fail('SHIPPING_CHANGED',409);return old.snapshot;}
  const before=await policy(tx,orgId,id);if(before.version!==input.version)fail('SHIPPING_CHANGED',409);
  const snapshot={excluded:input.excluded,reason,version:before.version+1};
  await tx.$executeRawUnsafe('INSERT INTO "OrderShippingPolicy"("orgId","workOrderId",excluded,reason,version,"updatedByEmployeeId") VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT("workOrderId") DO UPDATE SET excluded=EXCLUDED.excluded,reason=EXCLUDED.reason,version=EXCLUDED.version,"updatedByEmployeeId"=EXCLUDED."updatedByEmployeeId","updatedAt"=CURRENT_TIMESTAMP',orgId,id,input.excluded,reason,snapshot.version,actorId);
  await tx.$executeRawUnsafe('INSERT INTO "OrderShippingPolicyEvent"(id,"orgId","workOrderId","clientKey","requestHash",snapshot,"actorId") VALUES($1,$2,$3,$4,$5,$6::jsonb,$7)',randomUUID(),orgId,id,clientKey,requestHash,JSON.stringify({before,...snapshot}),actorId);return snapshot;
}
const prepareShipmentInput=(id:number,input:any)=>{
 const clientKey=key(input?.clientKey),shipmentDate=text(input.shipmentDate,10),remark=text(input.remark||'',2000),transportReference=text(input.transportReference||'',200);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(shipmentDate)||!Number.isFinite(Date.parse(shipmentDate+'T00:00:00Z'))||new Date(shipmentDate+'T00:00:00Z').toISOString().slice(0,10)!==shipmentDate||!Array.isArray(input.lines)||!input.lines.length||input.lines.length>2000)fail('SHIPPING_INVALID_INPUT');
 const lines=input.lines.map((c:any)=>{if(!Number.isSafeInteger(c?.itemId)||c.itemId<=0||!Number.isSafeInteger(c.quantity)||c.quantity<=0||c.quantity>2147483647||typeof c.size!=='string'||!c.size||c.size.length>80||(c.gender!==undefined&&!['M','W','U'].includes(c.gender)))fail('SHIPPING_INVALID_INPUT');return {itemId:c.itemId,size:c.size,quantity:c.quantity,...(c.gender!==undefined?{gender:c.gender}:{})};}).sort((a:any,b:any)=>a.itemId-b.itemId||a.size.localeCompare(b.size)||String(a.gender||'').localeCompare(String(b.gender||'')));
 if(new Set(lines.map((c:any)=>c.itemId+':'+(c.gender||'')+':'+c.size)).size!==lines.length)fail('SHIPPING_INVALID_INPUT');if(input.isFinal!==undefined&&typeof input.isFinal!=='boolean')fail('SHIPPING_INVALID_INPUT');const isFinal=input.isFinal===true;const requestHash=hash({id,shipmentDate,remark,lines,...(isFinal?{isFinal:true}:{}),...(transportReference?{transportReference}:{})});

 return {clientKey,shipmentDate,remark,transportReference,lines,isFinal,requestHash};
};
async function createShipmentInTransaction(tx:any,orgId:number,actorId:number,id:number,prepared:any){
 await shippingActor(tx,orgId,actorId);
 const row=await order(tx,orgId,id,true);
 const {clientKey,requestHash}=prepared;
  const old=(await tx.$queryRawUnsafe('SELECT * FROM "OrderShipment" WHERE "orgId"=$1 AND "clientKey"=$2',orgId,clientKey))[0];if(old){if(old.requestHash!==requestHash)fail('SHIPPING_CHANGED',409);return old;}
 return insertLockedShipment(tx,orgId,actorId,row,prepared);
}
// Call only after authorizing the actor, locking this order and checking replay in this transaction.
async function insertLockedShipment(tx:any,orgId:number,actorId:number,row:any,prepared:any){
  const {id}=row;
  const {clientKey,shipmentDate,remark,transportReference,lines,isFinal,requestHash}=prepared;
  if((await tx.$queryRawUnsafe('SELECT id FROM "OrderShipment" WHERE "orgId"=$1 AND "workOrderId"=$2 AND "isFinal" AND "cancelledAt" IS NULL',orgId,id)).length)fail('SHIPPING_ALREADY_FINAL',409);
  if((await policy(tx,orgId,id)).excluded)fail('SHIPPING_MANAGEMENT_EXCLUDED',409);
  const cells=shippingCells(row.workOrderItems,[],row.sizeSetCode);
  const snapshots=lines.map((line:any)=>{const gender=line.gender??row.workOrderItems.find((item:any)=>item.id===line.itemId)?.gender??'U';const cell=cells.find((c:any)=>c.itemId===line.itemId&&c.size===line.size&&c.gender===gender)!;if(!cell)fail('SHIPPING_INVALID_LINES');return {...line,style:cell.style,color:cell.color,gender:cell.gender};});
  if(new Set(snapshots.map((c:any)=>JSON.stringify([c.style?.id??c.itemId,c.color?.id??c.itemId,c.gender,c.size]))).size!==snapshots.length)fail('SHIPPING_INVALID_INPUT');
  return (await tx.$queryRawUnsafe('INSERT INTO "OrderShipment"(id,"orgId","workOrderId","clientKey","requestHash","shipmentDate",remark,lines,"createdByEmployeeId","isFinal","transportReference") VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11) RETURNING *',randomUUID(),orgId,id,clientKey,requestHash,shipmentDate,remark,JSON.stringify(snapshots),actorId,isFinal,transportReference))[0];

}
export async function createOrderShipment(db:any,orgId:number,actorId:number,id:number,input:any){
 await shippingActor(db,orgId,actorId);const prepared=prepareShipmentInput(id,input);
 return retryEditTransaction(db,(tx:any)=>createShipmentInTransaction(tx,orgId,actorId,id,prepared));
}
export async function updateOrderShipment(db:any,orgId:number,actorId:number,id:number,shipmentId:string,input:any){
 await shippingActor(db,orgId,actorId);
 const reason=text(input?.reason||'',800);if(!reason)fail('SHIPPING_REASON_REQUIRED');
 if(!Number.isSafeInteger(input.version)||input.version<1)fail('SHIPPING_INVALID_INPUT');
 const prepared=prepareShipmentInput(id,input);
 prepared.requestHash=hash({shipmentId,version:input.version,reason,requestHash:prepared.requestHash});
 return retryEditTransaction(db,async(tx:any)=>{
  await shippingActor(tx,orgId,actorId);const row=await order(tx,orgId,id,true);
  const receipt=(await tx.$queryRawUnsafe('SELECT * FROM "OrderShipment" WHERE "orgId"=$1 AND "clientKey"=$2',orgId,prepared.clientKey))[0];
  if(receipt){if(receipt.requestHash!==prepared.requestHash||receipt.createdByEmployeeId!==actorId)fail('SHIPPING_CHANGED',409);return receipt;}
  const before=(await tx.$queryRawUnsafe('SELECT * FROM "OrderShipment" WHERE "orgId"=$1 AND "workOrderId"=$2 AND id=$3',orgId,id,shipmentId))[0];
  if(!before)fail('SHIPPING_NOT_FOUND',404);
  await protectBatch(tx,orgId,before);
  if(before.cancelledAt||before.version!==input.version)fail('SHIPPING_CHANGED',409);
  if((await tx.$queryRawUnsafe(`SELECT i.id FROM "Invoice" i JOIN "InvoiceOrder" o ON o."invoiceId"=i.id WHERE i."sellerOrgId"=$1 AND o."workOrderId"=$2 AND i.status='ISSUED' AND i.snapshot->'fields'->>'billingMode'='FINAL_SHIPMENT'`,orgId,id)).length)fail('SHIPPING_FINAL_INVOICE_LINKED',409);
  await tx.$queryRawUnsafe('UPDATE "OrderShipment" SET "cancelledAt"=CURRENT_TIMESTAMP,"cancelledByEmployeeId"=$1,"cancellationReason"=$2,version=version+1 WHERE id=$3 AND "orgId"=$4',actorId,'Correction: '+reason+' [replacement '+prepared.clientKey+']',shipmentId,orgId);
  return insertLockedShipment(tx,orgId,actorId,row,prepared);
 });
}
export async function setOrderShipmentFinal(db:any,orgId:number,actorId:number,id:number,shipmentId:string,input:any){
 await shippingActor(db,orgId,actorId);
 if(typeof input?.isFinal!=='boolean'||!Number.isSafeInteger(input.version)||input.version<1)fail('SHIPPING_INVALID_INPUT');
 const clientKey=key(input.clientKey),requestHash=hash({id,shipmentId,version:input.version,isFinal:input.isFinal});
 return retryEditTransaction(db,async(tx:any)=>{
  await shippingActor(tx,orgId,actorId);await order(tx,orgId,id,true);
  const old=(await tx.$queryRawUnsafe('SELECT * FROM "OrderShipmentFinalEvent" WHERE "orgId"=$1 AND "clientKey"=$2',orgId,clientKey))[0];
  if(old){if(old.requestHash!==requestHash||old.actorId!==actorId)fail('SHIPPING_CHANGED',409);return {id:shipmentId,isFinal:old.afterFinal,version:old.sourceVersion+1};}
  const before=(await tx.$queryRawUnsafe('SELECT * FROM "OrderShipment" WHERE "orgId"=$1 AND "workOrderId"=$2 AND id=$3',orgId,id,shipmentId))[0];
  if(!before)fail('SHIPPING_NOT_FOUND',404);

  if(before.cancelledAt||before.version!==input.version)fail('SHIPPING_CHANGED',409);
  if(before.isFinal===input.isFinal)return before;
  if(input.isFinal&&(await tx.$queryRawUnsafe('SELECT id FROM "OrderShipment" WHERE "orgId"=$1 AND "workOrderId"=$2 AND "isFinal" AND "cancelledAt" IS NULL AND id<>$3',orgId,id,shipmentId)).length)fail('SHIPPING_ALREADY_FINAL',409);
  const eventId=randomUUID();
  await tx.$executeRawUnsafe('INSERT INTO "OrderShipmentFinalEvent"(id,"orgId","workOrderId","shipmentId","clientKey","requestHash","sourceVersion","beforeFinal","afterFinal","actorId") VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',eventId,orgId,id,shipmentId,clientKey,requestHash,before.version,before.isFinal,input.isFinal,actorId);
  await tx.$queryRawUnsafe("SELECT set_config('baro.shipment_final_event',$1,true)",eventId);
  return (await tx.$queryRawUnsafe('UPDATE "OrderShipment" SET "isFinal"=$1,version=version+1 WHERE id=$2 AND "orgId"=$3 RETURNING *',input.isFinal,shipmentId,orgId))[0];
 });
}
export async function cancelOrderShipment(db:any,orgId:number,actorId:number,id:number,shipmentId:string,input:any){
 await shippingActor(db,orgId,actorId);const reason=text(input?.reason||'',1000);if(!reason)fail('SHIPPING_REASON_REQUIRED');
 return retryEditTransaction(db,async(tx:any)=>{
  await shippingActor(tx,orgId,actorId);await order(tx,orgId,id,true);
  const before=(await tx.$queryRawUnsafe('SELECT * FROM "OrderShipment" WHERE "orgId"=$1 AND "workOrderId"=$2 AND id=$3',orgId,id,shipmentId))[0];if(!before)fail('SHIPPING_NOT_FOUND',404);
  await protectBatch(tx,orgId,before);
  if(before.cancelledAt){if(before.cancellationReason===reason)return before;fail('SHIPPING_CHANGED',409);}
  if((await tx.$queryRawUnsafe(`SELECT i.id FROM "Invoice" i JOIN "InvoiceOrder" o ON o."invoiceId"=i.id WHERE i."sellerOrgId"=$1 AND o."workOrderId"=$2 AND i.status='ISSUED' AND i.snapshot->'fields'->>'billingMode'='FINAL_SHIPMENT'`,orgId,id)).length)fail('SHIPPING_FINAL_INVOICE_LINKED',409);
  if(before.version!==input.version)fail('SHIPPING_CHANGED',409);
  return (await tx.$queryRawUnsafe('UPDATE "OrderShipment" SET "cancelledAt"=CURRENT_TIMESTAMP,"cancelledByEmployeeId"=$1,"cancellationReason"=$2,version=version+1 WHERE id=$3 AND "orgId"=$4 RETURNING *',actorId,reason,shipmentId,orgId))[0];
 });
}
export function registerOrderShipmentRoutes(app:any,db:any,gates:any){
 const route=(method:string,path:string,action:any)=>app[method](path,async(req:any,res:any)=>{
  const access=await gates.requireOrgRole(req,res,{allowedRoles:['ADMIN','OPERATOR','ACCOUNTANT'],allowSystemAdmin:false});if(!access)return;
  const orgId=access.organization.id,actorId=gates.actorId();const actor=await shippingActor(db,orgId,actorId);
  if(!await gates.canAccess({orgType:access.organization.type,orgRole:actor.orgRole,feature:'ORDER'}))fail('SHIPPING_ACCESS_DENIED',403);
  if(path==='/orders/shipment-batches'&&method==='get'&&(!await gates.canAccess({orgType:access.organization.type,orgRole:actor.orgRole,feature:'SHIPPING_REQUEST'})||!(await companyIndustryMenuFeatures(db,orgId,access.organization.type)).includes('SHIPPING_REQUEST')))fail('SHIPPING_ACCESS_DENIED',403);
  res.json(await action(req,orgId,actorId));
 });
 route('get','/orders/outbound-orders',(r:any,o:number)=>outboundOrders(db,o,r.query.q));
 route('post','/orders/shipment-batches',(r:any,o:number,a:number)=>createShipmentBatch(db,o,a,r.body));
 route('get','/orders/shipment-batches',(r:any,o:number)=>outboundList(db,o,r.query));
 route('get','/orders/shipment-history',(r:any,o:number,a:number)=>listOrderShipments(db,o,a,r.query));
 route('get','/orders/:orderId/shipments',(r:any,o:number,a:number)=>shippingDetail(db,o,a,Number(r.params.orderId)));
 route('put','/orders/:orderId/shipments/:shipmentId',(r:any,o:number,a:number)=>updateOrderShipment(db,o,a,Number(r.params.orderId),r.params.shipmentId,r.body));
 route('post','/orders/:orderId/shipments',(r:any,o:number,a:number)=>createOrderShipment(db,o,a,Number(r.params.orderId),r.body));
 route('put','/orders/:orderId/shipments/:shipmentId/final',(r:any,o:number,a:number)=>setOrderShipmentFinal(db,o,a,Number(r.params.orderId),r.params.shipmentId,r.body));
 route('put','/orders/:orderId/shipping-policy',()=>fail('SHIPPING_POLICY_RETIRED',410));
 route('post','/orders/:orderId/shipments/:shipmentId/cancel',(r:any,o:number,a:number)=>cancelOrderShipment(db,o,a,Number(r.params.orderId),r.params.shipmentId,r.body));
}

// The ':' namespace cannot be supplied by the single-shipment API.
// Both immutable keys are scoped to the requesting company.
const batchPattern=/^out_[a-f0-9-]{36}$/;
async function lockBatch(tx:any,orgId:number,batch:string){
 await tx.$queryRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))::text','outbound:'+orgId+':'+batch);
}
async function batchRows(db:any,orgId:number,batch:string){
 return db.$queryRawUnsafe(`SELECT s.*,w."orderNumber" FROM "OrderShipment" s JOIN "WorkOrder" w ON w.id=s."workOrderId" AND w."orgId"=s."orgId"
 WHERE s."orgId"=$1 AND s."clientKey"=$2||':'||s."workOrderId"::text ORDER BY s."workOrderId"`,orgId,batch);
}
async function linkedJob(db:any,orgId:number,batch:string){
 return (await db.$queryRawUnsafe('SELECT id FROM "FreightJob" WHERE "requesterOrgId"=$1 AND "clientKey"=$2 LIMIT 1',orgId,'shipping:'+orgId+':'+batch))[0];
}
async function protectBatch(tx:any,orgId:number,row:any){
 if(!row?.clientKey?.includes(':'))return;
 const batch=row.clientKey.split(':')[0];
 await lockBatch(tx,orgId,batch);
 if((await tx.$queryRawUnsafe('SELECT id FROM "FreightJob" WHERE "requesterOrgId"=$1 AND "clientKey"=$2 AND baro_shipping_active(id)',orgId,'shipping:'+orgId+':'+batch)).length||await tx.changeApprovalRequest.findFirst({where:{orgId,menu:'SHIPPING',sourceKind:'shippingDraft',sourceId:batch,status:'PENDING'}}))fail('SHIPPING_CHANGED',409);
}
export async function shipmentSource(db:any,orgId:number,actorId:number,batch:string,lock:boolean){
 if(!batchPattern.test(batch))fail('SHIPPING_INVALID_INPUT');
 const employee=await shippingActor(db,orgId,actorId);
 const settings=await db.systemSetting.findUnique({where:{key:'ROLE_ACCESS_POLICY'}});
 const {sanitizeRoleAccessPolicy}=await import('./roleAccessPolicy.js');
 if(!companyRoleFeatures(sanitizeRoleAccessPolicy(settings?.value),'MANUFACTURER',employee.orgRole).includes('ORDER')||!(await companyIndustryMenuFeatures(db,orgId,'MANUFACTURER')).includes('ORDER'))fail('SHIPPING_ACCESS_DENIED',403);
 if(lock)await lockBatch(db,orgId,batch);
 const rows=await batchRows(db,orgId,batch);
 if(!rows.length||rows.some((s:any)=>s.cancelledAt)||await linkedJob(db,orgId,batch))fail('SHIPPING_CHANGED',409);
 return rows.map((s:any)=>[s.id,s.version,s.orderNumber,s.lines]);
}
export async function createShipmentBatch(db:any,orgId:number,actorId:number,input:any){
 const batch=input?.clientKey;
 if(typeof batch!=='string'||!batchPattern.test(batch)||!Array.isArray(input.orders)||!input.orders.length||input.orders.length>50)fail('SHIPPING_INVALID_INPUT');
 const items=input.orders.map((item:any)=>{
  const id=item?.orderId;
  if(!Number.isSafeInteger(id)||id<=0)fail('SHIPPING_INVALID_INPUT');
  const prepared=prepareShipmentInput(id,{clientKey:batch,shipmentDate:input.shipmentDate,lines:item.lines});
  return {id,prepared:{...prepared,clientKey:batch+':'+id}};
 }).sort((a:any,b:any)=>a.id-b.id);
 if(new Set(items.map((item:any)=>item.id)).size!==items.length)fail('SHIPPING_INVALID_INPUT');
 return retryEditTransaction(db,async(tx:any)=>{
  await shippingActor(tx,orgId,actorId);
  await lockBatch(tx,orgId,batch);
  const old=await batchRows(tx,orgId,batch);
  if(old.length){
   if(old.length!==items.length||old.some((s:any,i:number)=>s.requestHash!==items[i].prepared.requestHash))fail('SHIPPING_CHANGED',409);
   return {batch};
  }
  let customer;
  for(const {id,prepared} of items){
   const row=await order(tx,orgId,id,true);
   const recipient=row.customerId||row.buyerOrgId;
   if(['EDITING','SETTLED','SHIPPED'].includes(row.status)||items.length>1&&(!recipient||customer&&customer!==recipient))fail('SHIPPING_CHANGED',409);
   customer=recipient;
   const shipments=await tx.$queryRawUnsafe('SELECT lines FROM "OrderShipment" WHERE "orgId"=$1 AND "workOrderId"=$2 AND "cancelledAt" IS NULL',orgId,id);
   const cells=shippingCells(row.workOrderItems,shipments,shippingSizeSet(row.workOrderItems));
   for(const line of prepared.lines){
    const cell=cells.find(c=>c.itemId===line.itemId&&c.gender===line.gender&&c.size===line.size);
    if(!cell||line.quantity>cell.remaining)fail('SHIPPING_INVALID_LINES',409);
   }
   await insertLockedShipment(tx,orgId,actorId,row,prepared);
  }
  return {batch};
 });
}
export async function outboundList(db:any,orgId:number,query:any){
 const offset=Number(query.offset||0);
 if(!Number.isSafeInteger(offset)||offset<0)fail('SHIPPING_INVALID_INPUT');
 return db.$queryRawUnsafe(`WITH groups AS (
 SELECT split_part(s."clientKey",':',1) batch,max(s."shipmentDate") AS "day",max(s."createdAt") stamp,bool_or(s."cancelledAt" IS NOT NULL) cancelled,
 jsonb_agg(jsonb_build_object('id',w.id,'number',w."orderNumber",'qty',(SELECT sum((l->>'quantity')::int) FROM jsonb_array_elements(s.lines) l),'cancelled',s."cancelledAt" IS NOT NULL) ORDER BY w.id) orders
 FROM "OrderShipment" s JOIN "WorkOrder" w ON w.id=s."workOrderId" AND w."orgId"=s."orgId"
 WHERE s."orgId"=$1 AND ($3='' OR split_part(s."clientKey",':',1)=$3) AND s."clientKey" LIKE 'out%:%' GROUP BY 1 ORDER BY stamp DESC,1 LIMIT 51 OFFSET $2)
 SELECT g.*,j.id,j.number,j.status,j."receiptStatus",o.name company,
 EXISTS(SELECT 1 FROM "ChangeApprovalRequest" a WHERE a."orgId"=$1 AND a.menu='SHIPPING' AND a."sourceKind"='shippingDraft' AND a."sourceId"=g.batch AND a.status='PENDING') pending,
 EXISTS(SELECT 1 FROM "FreightJob" f WHERE f."requesterOrgId"=$1 AND f."clientKey"='shipping:'||$1::int::text||':'||g.batch) used,
 CASE WHEN j."receiptStatus"='ACCEPTED' THEN
 (SELECT string_agg(b.number,', ' ORDER BY b.number) FROM "FreightBill" b WHERE b."orgId"=j."orgId" AND b."jobId"=j.id AND b.kind='HOUSE' AND b."deletedAt" IS NULL AND b.data->>'excludedFromJobAt' IS NULL) END bills,
 CASE WHEN j."receiptStatus"='ACCEPTED' AND j.service='EXPRESS' THEN
 (SELECT string_agg(r->>'trackingNumber',', ') FROM jsonb_array_elements(coalesce(nullif(j.data#>'{workDetails,courierRefs}','null'),nullif(j.data->'courierRefs','null'),'[]')) r) END tracking
 FROM groups g LEFT JOIN "FreightJob" j ON j."requesterOrgId"=$1 AND j."clientKey"='shipping:'||$1::int::text||':'||g.batch AND baro_shipping_active(j.id)
 LEFT JOIN "Organization" o ON o.id=j."orgId" ORDER BY g.stamp DESC,g.batch`,orgId,offset,text(query.batch||'',50));
}

async function outboundOrders(db:any,orgId:number,q:string){
 return db.$queryRawUnsafe(`SELECT w.id,w."orderNumber",w."customerId",w."buyerOrgId",c.name FROM "WorkOrder" w
 LEFT JOIN "Organization" c ON c.id=w."customerId"
 WHERE w."orgId"=$1 AND (w."sellerOrgId"=$1 OR w."sellerOrgId" IS NULL)
 AND w.status NOT IN ('EDITING','SHIPPED','SETTLED') AND strpos(lower(concat_ws(' ',w."orderNumber",c.name,c."nameKo",c."nameVi")),lower($2))>0
 AND NOT EXISTS(SELECT 1 FROM "OrderShippingPolicy" p WHERE p."workOrderId"=w.id AND p."orgId"=$1 AND p.excluded)
 AND NOT EXISTS(SELECT 1 FROM "OrderShipment" s WHERE s."workOrderId"=w.id AND s."orgId"=$1 AND s."isFinal" AND s."cancelledAt" IS NULL)
 ORDER BY w.id DESC LIMIT 100`,orgId,text(q||'',200));
}
