import { Prisma } from '@prisma/client';
import { createHttpError } from '../utils/http';

const identity = (row: any) => JSON.stringify([
  row.outsourcingPartnerId, row.assignmentPlanId, row.styleId, row.styleProcessId,
]);
const sameValues = (left: any, right: any) => identity(left) === identity(right)
  && left.quantity === right.quantity
  && new Prisma.Decimal(left.outsourceUnitPrice).equals(right.outsourceUnitPrice);

// Replacing every row breaks financial FKs and approval history, even on a note edit.
export async function saveOutsourcedRecordEdits({ db, orgId, workLogId, rows, nextLog }: {
  db: any; orgId: number; workLogId: number; rows: any[]; nextLog: any;
}) {
  await db.$queryRaw`SELECT id FROM "OutsourcedWorkRecord" WHERE "orgId"=${orgId} AND "workLogId"=${workLogId} ORDER BY id FOR UPDATE`;
  const existing = await db.outsourcedWorkRecord.findMany({
    where: { orgId, workLogId }, include: { transactionCost: { select: { id: true } } }, orderBy: { id: 'asc' },
  });
  const linked = existing.filter((row: any) => row.transactionCost);
  if (linked.length) {
    const log = await db.workLog.findFirst({ where: { id: workLogId, orgId }, select: {
      factoryId: true, displayDate: true, coverageStartDate: true, coverageEndDate: true,
    } });
    const effective = (source: any, key: string) => ['coverageStartDate','coverageEndDate'].includes(key) ? source[key] || source.displayDate : source[key];
    if (!log || ['factoryId','displayDate','coverageStartDate','coverageEndDate'].some(key => nextLog[key] !== undefined && effective(nextLog,key) !== effective(log,key))) {
      throw createHttpError(409, 'A work log linked to an expense request cannot change its factory or work dates.');
    }
  }
  const retained = new Set<number>();
  for (const { sourceRecordId, ...data } of rows) {
    const previous = sourceRecordId
      ? existing.find((row: any) => row.id === sourceRecordId)
      : existing.find((row: any) => !retained.has(row.id) && identity(row) === identity(data));
    if (sourceRecordId && (!previous || retained.has(previous.id))) {
      throw createHttpError(409, 'Outsourced work source changed. Reload the saved record.');
    }
    if (!previous) {
      await db.outsourcedWorkRecord.create({ data });
      continue;
    }
    retained.add(previous.id);
    if (sameValues(previous, data)) continue;
    if (previous.transactionCost) throw createHttpError(409, 'Edit financially linked outsourced work through its expense request.');
    await db.outsourcedWorkRecord.update({ where: { id: previous.id }, data: {
      ...data,
      ...(data.outsourcingPartnerId === previous.outsourcingPartnerId ? { outsourceVendorName: previous.outsourceVendorName } : {}),
    } });
  }
  const removed = existing.filter((row: any) => !retained.has(row.id));
  if (removed.some((row: any) => row.transactionCost)) throw createHttpError(409, 'Outsourced work linked to an expense request cannot be removed.');
  if (removed.length) await db.outsourcedWorkRecord.deleteMany({ where: { orgId, workLogId, id: { in: removed.map((row: any) => row.id) } } });
}
