import { groupOrderPlans, orderAssignmentPlans } from './orderAssignments';
import { invoiceOrderProgress } from './invoiceOrderProgress';
import { loadInvoiceBillingCoverage, billingCoversProduction } from './invoiceWorkflow';
import {loadOrderReceiptSettlement} from './orderReceiptSettlement';
export { orderAssignmentPlans } from './orderAssignments';

export type OrderWorkflowStatus = 'RECEIVED' | 'ASSIGNED' | 'PRODUCTION' | 'COMPLETED';

// Production belongs to the seller. Deletion checks still cover every linked plan.
const productionPlans = (order: any, plans: any[]) => orderAssignmentPlans(order.id, plans)
  .filter(plan => order.sellerOrgId == null || plan.orgId == null || plan.orgId === order.sellerOrgId);

// A production percentage is never evidence of an approved completion.
export function orderWorkflowState(
  order: any,
  plans: any[],
  production?: { isCompleted: boolean; assignments?: Array<{ completed: boolean }> },
  viewerOrgId?: number,
): { workflowStatus: OrderWorkflowStatus; productionFinished: boolean } {
  const related = productionPlans(order, plans);
  const prior = (order.priorCompletions || []).filter((entry: any) => !entry.canceledAt);
  const history = prior.length > 0 || production?.assignments?.some(row => row.completed) || related.some(plan => plan._count?.workRecords > 0 || plan._count?.outsourcedWorkRecords > 0 || plan.isCompleted);
  const required = new Map<number, number>();
  for (const item of order.workOrderItems || []) {
    const quantity = Math.max(0, Number(item.totalQuantity) || 0);
    if (quantity > 0) required.set(item.styleId, (required.get(item.styleId) || 0) + quantity);
  }
  const allocated = new Map<number, number>();
  for (const plan of related) allocated.set(plan.styleId, (allocated.get(plan.styleId) || 0) + Math.max(0, Number(plan.assignmentQuantity) || 0));
  const covered = required.size > 0 && [...required].every(([styleId, quantity]) => (allocated.get(styleId) || 0) >= quantity);
  const hasCompletionEvidence = related.length > 0;
  // Use the same completion evidence as the assignment board/report, never a
  // rounded percentage or just the legacy manual-completion flag. Retain the
  // allocation-coverage and reopened-plan guards even with historical credit.
  const finished = covered && hasCompletionEvidence && (production
    ? production.isCompleted && production.assignments?.length === related.length &&
      production.assignments.every(row => row.completed)
    : related.every(plan => plan.isCompleted === true));
  if (!finished) {
    return { workflowStatus: history ? 'PRODUCTION' : covered ? 'ASSIGNED' : 'RECEIVED', productionFinished: false };
  }

  const sellerView = !viewerOrgId || viewerOrgId === order.sellerOrgId;
  const excluded = viewerOrgId && order.invoiceTargetPolicy?.orgId === viewerOrgId &&
    order.invoiceTargetPolicy.excluded === true;
  const settled = order.isReceiptSettled === true &&
    (order.isBillingComplete === true || order.isFullyInvoiced === true);
  return { workflowStatus: sellerView && (excluded || settled) ? 'COMPLETED' : 'PRODUCTION', productionFinished: true };
}

export function orderWorkflowStatus(...args: Parameters<typeof orderWorkflowState>): OrderWorkflowStatus {
  return orderWorkflowState(...args).workflowStatus;
}

export async function loadOrderWorkflowStatuses(
  db: any,
  orders: any[],
  loadProgress?: (orgId: number, ids: string[]) => Promise<any[]>,
  viewerOrgId?: number,
): Promise<Map<number, OrderWorkflowStatus>> {
  if (!orders.length) return new Map();
  const billing = await loadInvoiceBillingCoverage(db, orders);
  const receipts=await loadOrderReceiptSettlement(db,orders,billing,viewerOrgId);
  orders = orders.map(order => ({ ...order, isFullyInvoiced: billing.get(order.id)?.complete === true,isBillingComplete:billing.get(order.id)?.complete===true,isReceiptSettled:receipts.get(order.id)===true }));
  const ids = orders.map(order => order.id);
  const plans = await db.assignmentPlan.findMany({ where: { OR: [
    { workOrderId: { in: ids } }, { assignmentCard: { is: { workOrderId: { in: ids } } } },
  ] }, select: { orgId: true, externalId: true, workOrderId: true, styleId: true, assignmentQuantity: true, isCompleted: true,
    assignmentCard: { select: { workOrderId: true } },
    _count: { select: { workRecords: true, outsourcedWorkRecords: true } },
  } });
  const byOrder = groupOrderPlans(plans);
  const relatedTo = (order: any) => productionPlans(order, byOrder.get(order.id) ?? []);
  if (!loadProgress) return new Map(orders.map(order => [order.id, orderWorkflowStatus(order, relatedTo(order), undefined, viewerOrgId)]));
  const idsByOrg = new Map<number, Set<string>>();
  for (const order of orders) for (const plan of relatedTo(order)) {
    const ids = idsByOrg.get(plan.orgId) ?? new Set<string>();
    ids.add(plan.externalId);
    idsByOrg.set(plan.orgId, ids);
  }
  const progressByOrg = new Map(await Promise.all([...idsByOrg].map(async ([orgId, keys]) => {
    const rows = await loadProgress(orgId, [...keys]);
    return [orgId, new Map(rows.map(row => [row.id, row]))] as const;
  })));
  return new Map(orders.map(order => {
    const related = relatedTo(order);
    const progress = related.flatMap(plan => {
      const row = progressByOrg.get(plan.orgId)?.get(plan.externalId);
      return row ? [{ ...row, id: `${plan.orgId}:${row.id}` }] : [];
    });
    const scopedPlans = related.map(plan => ({ ...plan, externalId: `${plan.orgId}:${plan.externalId}` }));
    const production = invoiceOrderProgress(order, scopedPlans, progress);
    return [order.id, orderWorkflowStatus({ ...order, isFullyInvoiced: billingCoversProduction(billing.get(order.id), production) }, related, production, viewerOrgId)];
  }));
}
