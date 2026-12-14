import {randomUUID,createHash} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {createHttpError} from '../utils/http';
import {validateInventoryPurchase} from './inventoryPurchase';

export async function applyInventoryUpdate(tx:any,orgId:number,requestId:string){
 const [r]=await tx.$queryRaw`SELECT * FROM "InventoryApprovalRequest" WHERE id=${requestId} AND "orgId"=${orgId}`;
 if(r?.operation!=='UPDATE'||r.status!=='APPROVED')throw createHttpError(409,'INVENTORY_MOVEMENT_CHANGED');
 await validateInventoryPurchase(tx,orgId,r.movementId);
 const p=r.proposedSnapshot;
 const count=await tx.$executeRaw`UPDATE "InventoryMovement" SET "movementDate"=${p.date}::date,quantity=${p.quantity}::numeric,remark=${p.remark},revision=revision+1 WHERE id=${r.movementId} AND "orgId"=${orgId} AND revision=${r.targetRevision}`;
 if(count!==1)throw createHttpError(409,'INVENTORY_MOVEMENT_CHANGED');
}

export function registerInventoryUpdateRoute(app:any,db:any,access:any,createApproval:any){
 app.post('/inventory-entry/:id/update-request',async(req:any,res:any)=>{
  const scope=await access(req,res,'INVENTORY_MOVEMENTS');if(!scope)return;
  const body=req.body??{},date=new Date(body.date+'T00:00:00Z');
  if(Object.keys(body).some(key=>!['clientKey','revision','approvalRevision','approvalSelection','date','quantity','remark'].includes(key))||typeof body.clientKey!=='string'||!/^[\w-]{8,100}$/.test(body.clientKey)||!Number.isSafeInteger(body.revision)||typeof body.quantity!=='string'||!/^\-?\d{1,16}(\.\d{1,4})?$/.test(body.quantity)||Number(body.quantity)===0||!/^\d{4}-\d{2}-\d{2}$/.test(body.date)||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==body.date||date.getUTCFullYear()<1900||typeof body.remark!=='string'||body.remark.length>500)throw createHttpError(400,'INVALID_INVENTORY_MOVEMENT');
  const hash=createHash('sha256').update(JSON.stringify([req.params.id,body.revision,body.date,body.quantity,body.remark,body.approvalRevision,body.approvalSelection??{}])).digest('hex');
  const result=await db.$transaction(async(tx:any)=>{
   await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${scope.orgId} FOR UPDATE`;
   await tx.$queryRaw`SELECT set_config('baro.inventory_actor',${String(scope.actorId)},true)`;
   const [prior]=await tx.$queryRaw`SELECT * FROM "InventoryApprovalRequest" WHERE "orgId"=${scope.orgId} AND "clientKey"=${body.clientKey}`;
   if(prior){if(prior.operation!=='UPDATE'||prior.requestHash!==hash||prior.drafterId!==scope.actorId)throw createHttpError(409,'INVENTORY_RETRY_MISMATCH');return {id:prior.id,status:prior.status};}
   const [m]=await tx.$queryRaw`SELECT *,(to_jsonb(m)||jsonb_build_object('quantity',m.quantity::text)) AS snapshot FROM "InventoryMovement" m WHERE id=${req.params.id} AND "orgId"=${scope.orgId} FOR UPDATE`;
   if(!m||m.status!=='APPROVED'||m.revision!==body.revision||Math.sign(Number(m.quantity))!==Math.sign(Number(body.quantity)))throw createHttpError(409,'INVENTORY_MOVEMENT_CHANGED');
   if((await tx.$queryRaw`SELECT id FROM "InventoryApprovalRequest" WHERE "movementId"=${m.id} AND status='PENDING'`).length)throw createHttpError(409,'INVENTORY_MOVEMENT_CHANGED');
   await validateInventoryPurchase(tx,scope.orgId,m.id);
   const proposed={date:body.date,quantity:new Prisma.Decimal(body.quantity).toFixed(4),remark:body.remark.trim()};
   const id=await createApproval(tx,scope,m,'UPDATE',body,{id:randomUUID(),hash,before:m.snapshot,proposed});
   const [r]=await tx.$queryRaw`SELECT status FROM "InventoryApprovalRequest" WHERE id=${id}`;
   return {id,status:r.status};
  },{isolationLevel:'Serializable'});
  res.status(201).json(result);
 });
}
