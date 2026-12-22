import { Prisma } from '@prisma/client';
import { createHttpError } from '../utils/http';

const id = (value: any): number | null => {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};
const reference = (row: any) => JSON.stringify([
  id(row.assignmentPlanId), id(row.styleId), id(row.styleProcessId), id(row.outsourcingPartnerId),
]);

// The contractor performs work belonging to this factory's real assignment.
// A style code, an assignment card, or a vendor relationship is not an assignment.
export async function assertOutsourcedAssignmentScope({
  db, orgId, factoryId, records, existingRecords = [], workDate, resolveSnapshot, lock = false,
}: {
  db: any; orgId: number; factoryId: number | null; records: any[]; existingRecords?: any[];
  workDate: string; resolveSnapshot: (plan: any, workDate: string) => any; lock?: boolean;
}) {
  if (!id(factoryId)) throw createHttpError(400, 'factoryId is required');
  if (!records.length) throw createHttpError(400, 'Outsourced work requires an assigned production row.');
  for (const [index, row] of records.entries()) {
    if (!id(row.assignmentPlanId)) throw createHttpError(400, `records[${index}].assignmentPlanId is required`);
  }
  const planIds = [...new Set(records.map(row => id(row.assignmentPlanId)!))].sort((a,b) => a-b);
  if (lock) {
    await db.$queryRaw(Prisma.sql`SELECT id FROM "AssignmentPlan"
      WHERE "orgId"=${orgId} AND id IN (${Prisma.join(planIds)}) ORDER BY id FOR SHARE`);
  }
  const plans = await db.assignmentPlan.findMany({
    where: { orgId, factoryId, id: { in: planIds } },
    select: { id: true, orgId: true, factoryId: true, styleId: true, workOrderId: true, isCompleted: true,
      closedAt: true, ctReviewRequired: true, styleProcessVersionId: true,
      assignmentCtSnapshot: true, assignmentProcessRevisionHistory: true },
  });
  const byId = new Map<number, any>(plans.map((plan: any) => [plan.id, plan]));
  const preserved = new Set(existingRecords.map(reference));
  for (const row of records) {
    const plan = byId.get(id(row.assignmentPlanId)!);
    if (!plan || plan.orgId !== orgId || plan.factoryId !== factoryId) {
      throw createHttpError(409, 'Outsourced work must use an existing assignment in the selected company and factory.');
    }
    if (!id(plan.styleId) || id(row.styleId) !== plan.styleId) {
      throw createHttpError(409, 'Outsourced work style must match its factory assignment.');
    }
    if (row.workOrderId !== undefined && id(row.workOrderId) !== id(plan.workOrderId)) {
      throw createHttpError(409, 'Outsourced work order must match its factory assignment.');
    }
    const retained = preserved.has(reference(row));
    if (!retained && (plan.isCompleted || plan.closedAt)) {
      throw createHttpError(409, 'Select an open factory assignment for new outsourced work.');
    }
    const snapshot = resolveSnapshot(plan, workDate);
    const processes = Array.isArray(snapshot?.processes) ? snapshot.processes : [];
    // Old saved references remain available for corrections after a process revision.
    // New selections always require the actual assigned process ID, never its name.
    if (!id(row.styleProcessId) || (!retained && !processes.some((process: any) => id(process.styleProcessId) === id(row.styleProcessId)))) {
      throw createHttpError(409, 'Outsourced work process must belong to the selected factory assignment.');
    }
  }
}

// Moving a used assignment would detach an existing factory's outsourced history.
export async function assertOutsourcedAssignmentChanges({ db, orgId, changes }: {
  db: any; orgId: number; changes: Array<{ id: number; data: any }>;
}) {
  const ids = [...new Set(changes.map(change => change.id))].sort((a,b) => a-b);
  if (!ids.length) return;
  await db.$queryRaw(Prisma.sql`SELECT id FROM "AssignmentPlan"
    WHERE "orgId"=${orgId} AND id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`);
  const [plans, used] = await Promise.all([
    db.assignmentPlan.findMany({ where: { orgId, id: { in: ids } }, select: { id: true, factoryId: true, styleId: true, workOrderId: true } }),
    db.outsourcedWorkRecord.findMany({ where: { orgId, assignmentPlanId: { in: ids } }, select: { assignmentPlanId: true }, distinct: ['assignmentPlanId'] }),
  ]);
  const usedIds = new Set(used.map((row: any) => row.assignmentPlanId));
  const byId = new Map<number, any>(plans.map((plan: any) => [plan.id, plan]));
  for (const change of changes) {
    const previous = byId.get(change.id);
    if (!previous || !usedIds.has(change.id)) continue;
    if (['factoryId','styleId','workOrderId'].some(key => change.data[key] !== undefined && id(change.data[key]) !== id(previous[key]))) {
      throw createHttpError(409, 'An assignment with outsourced work cannot change its factory, style or order.');
    }
  }
}
