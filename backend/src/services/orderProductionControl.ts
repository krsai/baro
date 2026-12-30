import {createHttpError} from '../utils/http';
import {requireOrderTargetAdmin} from './orderShipments';
import {assertAssignmentProcessRefs} from '../utils/assignmentSnapshotIntegrity';
import {resolveAssignmentPlanCloseMode} from '../production/assignmentProgress';

const fail=(status:number, code:string):never=>{throw createHttpError(status,code);};
const day=(date:Date)=>new Date(date.getTime()+7*3600000).toISOString().slice(0,10);
const history=(plan:any):any[]=>Array.isArray(plan.completionAdjustmentHistory)?plan.completionAdjustmentHistory.filter(Boolean):[];
const manual=(p:any)=>p.isCompleted && p.closeBasis==='MANUAL' && ['MANUAL_PROGRESS_ADJUSTMENT','RECORD_OMISSION'].includes(p.completionReason);
const source='ORDER_ADMIN';
const dateValue=(key:string)=>key?new Date(key+'T00:00:00Z'):null;

export async function orderProductionControl(db:any,orgId:number,actorId:number,orderId:number,progress:any,input?:any){
  if(!Number.isSafeInteger(orderId)||orderId<=0)fail(400,'INVALID_ORDER_ID');
  return db.$transaction(async(tx:any)=>{
    const actor=await requireOrderTargetAdmin(tx,orgId,actorId);
    const order=await tx.workOrder.findFirst({where:{id:orderId,sellerOrgId:orgId},
      include:{workOrderItems:{include:{style:{select:{name:true}}}},priorCompletions:{where:{canceledAt:null}}}});
    if(!order)fail(404,'ORDER_NOT_FOUND');
    const plans:any[]=await tx.assignmentPlan.findMany({where:{orgId,OR:[{workOrderId:orderId},
      {workOrderId:null,assignmentCard:{is:{workOrderId:orderId}}}]},orderBy:{id:'asc'},
      include:{factory:{select:{name:true}},style:{select:{name:true}}}});
    const getProgress=async(list:any[])=>list.length?progress(orgId,list.map(p=>p.externalId),{db:tx}):[];
    const rows:any[]=await getProgress(plans);
    const find=(p:any)=>rows.find(r=>r.id===p.externalId);
    const ordered=(styleId:number)=>order.workOrderItems.reduce((sum:number,i:any)=>sum+(i.styleId===styleId?i.totalQuantity:0),0);
    const locked=(p:any)=>!!(order.invoiceFinalLockedAt || !find(p) || find(p).isPayrollLocked ||
      !ordered(p.styleId) || order.priorCompletions.some((i:any)=>i.styleId===p.styleId));
    const today=day(new Date());
    const version=order.updatedAt.toISOString();
    if(input===undefined){
      const demand = new Map<number, { name: string; quantity: number }>();
      for (const item of order.workOrderItems) {
        if (item.totalQuantity < 0) continue;
        const row = demand.get(item.styleId) ?? { name: item.style?.name || '-', quantity: 0 };
        row.quantity += item.totalQuantity;
        demand.set(item.styleId, row);
      }
      for (const plan of plans) {
        const row = demand.get(plan.styleId);
        if (row && plan.styleId != null) row.quantity -= Math.max(0, plan.assignmentQuantity ?? 0);
      }
      const allocationGaps = [...demand].filter(([, row]) => row.quantity !== 0)
        .map(([styleId, row]) => ({ styleId, ...row }));
      return {today,version,allocationGaps,orderNumber:order.orderNumber,plans:plans.map(p=>{
        const r=find(p);
        return {id:p.id,version:p.updatedAt.toISOString(),style:p.style?.name,styleId:p.styleId,factory:p.factory?.name,
          ordered:ordered(p.styleId),planned:p.assignmentQuantity,recorded:r?.producedQuantity,
          percent:r?.displayProgressPercent,completed:!!r?.isCompleted,quantity:p.closedQty,
          lastDate:r?.lastWorkDate,minQuantity:Math.max(1,r?.producedQuantity||0,r?.qcPassedTotal||0),completedDate:p.completedAt?.toISOString().slice(0,10),
          action:locked(p)?null:manual(p)?'REOPEN':!r.isCompleted&&!p.isCompleted&&p.assignmentQuantity>0?'COMPLETE':null,
          history:history(p).map(({actor,action,adjustedAt,quantity,completedDate,reason})=>({actor,action,adjustedAt,quantity,completedDate,reason}))};
      }),unassigned:order.workOrderItems.filter((i:any)=>!plans.some(p=>p.styleId===i.styleId)).map((i:any)=>i.style?.name||'-')};
    }
    const {action,items,requestId,completedDate}=input||{};
    const reason=typeof input?.reason==='string'?input.reason.trim():'';
    if(!['COMPLETE','REOPEN'].includes(action)||!reason||reason.length>1000||typeof requestId!=='string'||
      !/^[\w-]{12,100}$/.test(requestId)||!Array.isArray(items)||!items.length||items.length>plans.length||
      new Set(items.map((i:any)=>i?.id)).size!==items.length)fail(400,'INVALID_COMPLETION');
    const closing=action==='COMPLETE';
    if(closing&&(typeof completedDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(completedDate)||
      completedDate>today||completedDate<'1900-01-01'||!Number.isFinite(Date.parse(completedDate))||
      dateValue(completedDate)?.toISOString().slice(0,10)!==completedDate))fail(400,'INVALID_COMPLETION_DATE');
    const selected=items.map((i:any)=>plans.find(p=>p.id===i?.id));
    if(selected.some((p:any)=>!p))fail(404,'ASSIGNMENT_NOT_FOUND');
    const previous=plans.flatMap(p=>history(p).filter(h=>h.source===source&&h.requestId===requestId));
    const fingerprint=JSON.stringify([actorId,action,reason,completedDate,input.version,items.map((i:any)=>[i.id,i.version,i.quantity])]);
    if(previous.length){
      if(previous.length!==items.length||previous.some(h=>h.fingerprint!==fingerprint))fail(409,'COMPLETION_RETRY_MISMATCH');
      return {ok:true};
    }
    if(input.version!==version)fail(409,'STALE_EDIT');
    if(closing)await assertAssignmentProcessRefs(tx,orgId,selected);
    const now=new Date();
    for(const [index,p] of selected.entries()){
      const item=items[index],r=find(p);
      if(locked(p)||item.version!==p.updatedAt.toISOString()||
         (closing?(r.isCompleted||p.isCompleted||!(p.assignmentQuantity>0)):!manual(p)))fail(409,'COMPLETION_LOCKED');
      const quantity=closing?item.quantity:p.closedQty;
      if(closing&&(!Number.isSafeInteger(quantity)||quantity<=0||quantity>2147483647||
        quantity<(r.producedQuantity||0)||quantity<(r.qcPassedTotal||0)||completedDate<r.lastWorkDate))fail(400,'INVALID_COMPLETION_VALUES');
      const last=history(p).at(-1);
      const audit={source,requestId,fingerprint,actorId,actor:actor.name,adjustedAt:now.toISOString(),
        action:closing?'MANUAL_COMPLETE':'REOPEN',reason,quantity,completedDate:closing?completedDate:p.completedAt?.toISOString().slice(0,10),
        priorExclusion:p.atTrainingExcluded,priorReason:p.atTrainingExclusionReason,priorFinalQuantity:p.finalQuantity};
      const date=closing?dateValue(completedDate):null;
      const changed=await tx.assignmentPlan.updateMany({where:{id:p.id,orgId,updatedAt:p.updatedAt,isCompleted:p.isCompleted},
        data:{updatedByEmployeeId:actorId,updatedAt:new Date(Math.max(+now,+p.updatedAt+1)),
          completionAdjustmentHistory:[...history(p),audit],isCompleted:closing,
          finalQuantity:closing?quantity:last?.source===source?last.priorFinalQuantity??null:null,closedQty:closing?quantity:null,completedAt:date,productionCompletedAt:date,
          closedAt:date,closedBy:closing?actor.name:null,closeBasis:closing?'MANUAL':null,
          closeMode:closing?resolveAssignmentPlanCloseMode({closedQty:quantity,targetQty:p.assignmentQuantity}):null,
          completionReason:closing?'MANUAL_PROGRESS_ADJUSTMENT':null,
          atTrainingExcluded:closing?true:last?.source===source?!!last.priorExclusion:p.atTrainingExcluded,
          atTrainingExclusionReason:closing?source:last?.source===source?last.priorReason??null:p.atTrainingExclusionReason,
          candidateEndDate:date,renderEndDate:date,forecastCompletedAt:null,forecastBasis:'UNAVAILABLE',
          scheduleStatus:closing?'PRODUCTION_COMPLETED':'IN_PROGRESS'}});
      if(changed.count!==1)fail(409,'STALE_EDIT');
    }
    if(!closing){
      const refreshed=await getProgress(selected);
      for(const p of selected){
        const r=refreshed.find((row:any)=>row.id===p.externalId);
        if(!r||r.isCompleted)fail(409,'PRODUCTION_ALREADY_COMPLETE');
        await tx.assignmentPlan.update({where:{id:p.id},data:{candidateEndDate:dateValue(r.candidateEndDate),
          renderEndDate:dateValue(r.renderEndDate),forecastCompletedAt:dateValue(r.forecastCompletedAt),
          forecastBasis:r.forecastBasis,scheduleStatus:r.scheduleStatus}});
      }
    }
    return {ok:true};
  },{isolationLevel:input===undefined?'RepeatableRead':'Serializable',timeout:60000});
}

export function registerOrderProductionControl(app:any,db:any,gates:any){
  const handle=(write:boolean)=>async(req:any,res:any)=>{
    const access=await gates.requireOrgRole(req,res,{allowedRoles:['ADMIN'],allowSystemAdmin:false});
    if(!access)return;
    res.setHeader('Cache-Control','no-store');
    return res.json(await orderProductionControl(db,access.organization.id,access.employee?.id||gates.actorId(),
      Number(req.params.id),gates.progress,write?req.body??{}:undefined));
  };
  app.get('/orders/:id/production-control',handle(false));
  app.post('/orders/:id/production-control',handle(true));
}
