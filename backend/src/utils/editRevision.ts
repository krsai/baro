import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { createHttpError } from "./http";

export const STALE_EDIT = "STALE_EDIT: data changed in another screen; reload before saving";
export const editRevision = (value: unknown): string => createHash("sha256")
  .update(JSON.stringify(value, (key, item) => key === "updatedAt" || key === "updatedBy" ? undefined : item))
  .digest("hex");

export const assertEditRevision = (expected: unknown, current: string) => {
  if (typeof expected !== "string" || expected !== current) throw createHttpError(409, STALE_EDIT);
};

// Serializable transactions also reject writers that raced after the revision check.
// A raw SQL allocator reports PostgreSQL serialization/deadlock SQLSTATE via P2010.
const transactionConflict=(error:any)=>error?.code==='P2034'||error?.code==='P2002'
  ||error?.code==='P2010'&&['40001','40P01'].includes(String(error?.meta?.code));
export const editTransaction = async <T>(db: any, run: (tx: Prisma.TransactionClient) => Promise<T>, timeout = 30000): Promise<T> => {
  try {
    return await db.$transaction(run, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout });
  } catch (error: any) {
    if (transactionConflict(error)) throw createHttpError(409, STALE_EDIT);
    throw error;
  }
};

// Ledger sequence allocation is intentionally derived inside the transaction.
// Retry the whole read/validate/write unit when concurrent serializable writers
// conflict; never retry validation or business-rule failures.
export const retryEditTransaction = async <T>(db: any, run: (tx: Prisma.TransactionClient) => Promise<T>, timeout = 30000, attempts = 3): Promise<T> => {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await db.$transaction(run, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout });
    } catch (error: any) {
      if (!transactionConflict(error) || attempt === attempts) {
        if (transactionConflict(error)) throw createHttpError(409, STALE_EDIT);
        throw error;
      }
    }
  }
  throw createHttpError(409, STALE_EDIT);
};

export const assignmentBoardRevision = async (db: any, orgId: number) => {
  const [state, plans, cards] = await Promise.all([
    db.assignmentBoardState.findUnique({ where: { orgId }, select: { updatedAt: true } }),
    db.assignmentPlan.findMany({ where: { orgId }, select: { id: true, updatedAt: true }, orderBy: { id: "asc" } }),
    db.assignmentCard.findMany({ where: { orgId }, select: { id: true, updatedAt: true }, orderBy: { id: "asc" } }),
  ]);
  return editRevision([state?.updatedAt ?? null, plans.map((row: any) => [row.id, row.updatedAt]), cards.map((row: any) => [row.id, row.updatedAt])]);
};

// Reject a changed board before running the caller's rebuild/write operation.
// Source reads inside the callback share its Serializable transaction.
export const commitAssignmentCardRebuild = async <T>(
  db: any, orgId: number, expectedRevision: string,
  write: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> => editTransaction(db, async tx => {
  assertEditRevision(expectedRevision, await assignmentBoardRevision(tx, orgId));
  return write(tx);
});
