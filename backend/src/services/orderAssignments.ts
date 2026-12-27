export function groupOrderPlans(plans:any[]){
  const byOrder=new Map<number,any[]>();
  for(const plan of plans){
    const id=plan.workOrderId??plan.assignmentCard?.workOrderId;
    const bucket=byOrder.get(id)||[];
    bucket.push(plan);
    byOrder.set(id,bucket);
  }
  return byOrder;
}

// Prefer the direct order FK; the card FK only fills an absent link.
export const orderAssignmentWhere = (orderId: number, orgId?: number) => ({ OR: [
  { workOrderId: orderId },
  { workOrderId: null, assignmentCard: { is: { workOrderId: orderId, ...(orgId == null ? {} : { orgId }) } } },
] });

export const orderAssignmentPlans = (orderId: number, plans: any[]) => plans.filter(plan =>
  (plan.workOrderId ?? plan.assignmentCard?.workOrderId) === orderId);
