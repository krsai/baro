// Build backend first. Only explicitly selected, open plans with frozen ST evidence.
const { Prisma, PrismaClient } = require('@prisma/client');
const { resolveStBucketQuantityFromValues } = require('../dist/style/processValues');
const { assertAssignmentProcessRefs } = require('../dist/utils/assignmentSnapshotIntegrity');

function recover(plan) {
  const version = plan.styleProcessVersion;
  const ct = plan.assignmentCtSnapshot;
  const quantity = plan.assignmentQuantity;
  if (plan.assignmentStSnapshot != null || !version || version.orgId !== plan.orgId ||
      version.styleId !== plan.styleId || version.id !== plan.styleProcessVersionId ||
      ct?.styleProcessVersionId !== version.id || !Number.isInteger(quantity) || quantity <= 0 ||
      !ct.processes?.length || ct.processes.length !== version.processSnapshot.length) {
    throw Error('Missing or conflicting historical version for ' + plan.id);
  }
  const rows = new Map(ct.processes.map(row => [row.styleProcessId, row]));
  const processes = version.processSnapshot.map(process => {
    const styleProcessId = process.styleProcessId ?? process.id;
    const row = rows.get(styleProcessId);
    rows.delete(styleProcessId);
    const bucketQuantity = resolveStBucketQuantityFromValues(quantity,
      process.stBuckets.map(bucket => bucket.bucketQuantity));
    const matches = process.stBuckets.filter(bucket => bucket.bucketQuantity === bucketQuantity);
    const stSeconds = matches[0]?.bucketStSeconds;
    if (!Number.isInteger(styleProcessId) || styleProcessId <= 0 || matches.length !== 1 ||
        !Number.isFinite(stSeconds) || stSeconds <= 0 || row?.basis !== 'ST' ||
        row.pieceCtSeconds !== stSeconds || !Number.isInteger(row.applicableQuantity) ||
        row.applicableQuantity < 0 || row.applicableQuantity > quantity) {
      throw Error('Unverified ST for plan ' + plan.id + ', process ' + styleProcessId);
    }
    return { styleProcessId, processCode: process.code, processName: process.name,
      productionStage: process.productionStage, genderScope: process.genderScope,
      applicableQuantity: row.applicableQuantity, bucketQuantity, stSeconds };
  });
  const total = processes.reduce((sum, row) => sum + row.applicableQuantity * row.stSeconds, 0);
  if (total <= 0 || total !== plan.assignmentStTotalSeconds) throw Error('ST total mismatch ' + plan.id);
  return { styleProcessVersionId: version.id, revision: version.versionNumber,
    confirmedDate: version.confirmedDate, processes, snapshotBy: 'SYSTEM:VERSIONED_ST_REPAIR',
    repairedAt: new Date().toISOString() };
}

async function repair(db, orgId, ids, apply = false) {
  if (!ids.length || ![orgId, ...ids].every(n => Number.isSafeInteger(n) && n > 0)) throw Error('Invalid scope');
  return db.$transaction(async tx => {
    const plans = await tx.assignmentPlan.findMany({
      where: { orgId, id: { in: ids }, isCompleted: false },
      include: { styleProcessVersion: true },
    });
    if (plans.length !== ids.length) throw Error('Plan scope mismatch');
    const restored = plans.map(plan => ({ ...plan, assignmentStSnapshot: recover(plan) }));
    await assertAssignmentProcessRefs(tx, orgId, restored);
    if (apply) for (const plan of restored) {
      const result = await tx.assignmentPlan.updateMany({
        where: { orgId, id: plan.id, isCompleted: false, updatedAt: plan.updatedAt,
          assignmentStSnapshot: { equals: Prisma.AnyNull } },
        data: { assignmentStSnapshot: plan.assignmentStSnapshot },
      });
      if (result.count !== 1) throw Error('Concurrent change ' + plan.id);
    }
    return restored.map(p => [p.id, p.assignmentStSnapshot.processes.length, p.assignmentStTotalSeconds]);
  }, { isolationLevel: 'Serializable', timeout: 60000 });
}

module.exports = { recover, repair };
if (require.main === module) {
  const db = new PrismaClient();
  const args = process.argv.slice(2);
  const apply = args[0] === '--apply';
  if (apply) args.shift();
  repair(db, Number(args.shift()), args.map(Number), apply)
    .then(rows => console.log(apply ? 'Applied' : 'Dry run', rows))
    .finally(() => db.$disconnect());
}
