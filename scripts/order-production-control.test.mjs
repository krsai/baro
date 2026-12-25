import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {buildAssignmentPlanProgressRows as progress} from '../backend/dist/production/assignmentProgress.js';
import control from '../backend/dist/services/orderProductionControl.js';

test('admin-only order completion is atomic, reversible and independent of work records',async()=>{
 const f=await changeApprovalFixture();
 try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,admin=s.people.admin.id;
  await db.organization.update({where:{id:org},data:{type:'MANUFACTURER'}});
  const factory=await db.factory.create({data:{orgId:org,name:'Production'}});
  await db.orgRelationship.create({data:{manufacturerOrgId:org,brandOrgId:s.vendor.id}});
  const style=await db.style.create({data:{orgId:org,customerOrgId:s.vendor.id,code:'CONTROL',name:'Control'}});
  const proc=await db.styleProcess.create({data:{orgId:org,styleId:style.id,processCode:'SEW',processName:'Sew'}});
  const order=await db.workOrder.create({data:{orgId:org,sellerOrgId:org,buyerOrgId:s.vendor.id,orderId:randomUUID(),orderNumber:'CONTROL',workOrderItems:{create:{totalQuantity:20,styleId:style.id}}}});
  const snapshot={processes:[{styleProcessId:proc.id}]};
  for(let i=0;i<2;i++)await db.assignmentPlan.create({data:{orgId:org,factoryId:factory.id,externalId:randomUUID(),workOrderId:order.id,styleId:style.id,assignmentQuantity:10,startIndex:i,endIndex:i+1,assignmentCtSnapshot:snapshot,assignmentStSnapshot:snapshot}});
  const run=(input,actor=admin,company=org)=>control.orderProductionControl(db,company,actor,order.id,progress,input);
  const before=await run();
  assert.equal(before.plans.length,2);
  const body={requestId:randomUUID(),action:'COMPLETE',reason:'Confirmed',version:before.version,completedDate:before.today,items:before.plans.map(p=>({id:p.id,quantity:9,version:p.version}))};
  const other=await db.employee.findFirstOrThrow({where:{orgId:org,orgRole:{not:'ADMIN'}}});
  await assert.rejects(run(undefined,other.id),/ACCESS_DENIED/);
  await assert.rejects(run(body,other.id),/ACCESS_DENIED/);
  await assert.rejects(run(body,admin,s.other.id),/ACCESS_DENIED/);
  await assert.rejects(run({...body,completedDate:'2999-02-28'}),/INVALID_COMPLETION_DATE/);
  await assert.rejects(run({...body,items:[body.items[0],{...body.items[1],quantity:0}]}),/INVALID_COMPLETION_VALUES/);
  assert.ok((await run()).plans.every(p=>!p.completed));
  await run(body);await run(body);
  await assert.rejects(run({...body,reason:'Changed'}),/RETRY_MISMATCH/);
  await assert.rejects(run({...body,requestId:randomUUID()}),/LOCKED/);
  const saved=await run();
  const actual=await progress(org,(await db.assignmentPlan.findMany({where:{workOrderId:order.id}})).map(p=>p.externalId),{db});
  assert.equal(actual.length,2);
  assert.ok(actual.every(r=>r.isCompleted && r.completionTargetQuantity===9 && r.producedQuantity===0 && r.completionAdjustmentHistory.length===0));
  assert.ok(saved.plans.every(p=>p.action==='REOPEN'&&p.quantity===9&&p.history.length===1));
  const where={orgId:org,workOrderId:order.id,atTrainingExcluded:true};
  assert.equal(await db.assignmentPlan.count({where}),2);
  const cancel={requestId:randomUUID(),version:saved.version,action:'REOPEN',reason:'Correction',items:saved.plans.map(({id,version})=>({id,version}))};
  await run(cancel);await run(cancel);
  assert.equal(await db.assignmentPlan.count({where}),0);
  assert.ok((await run()).plans.every(p=>!p.completed&&p.history.length===2&&p.history[1].reason==='Correction'));
  assert.equal(await db.workRecord.count({where:{assignmentPlanId:{in:saved.plans.map(p=>p.id)}}}),0);
 }finally{await f.close();}
});
