import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ts = require('../backend/node_modules/typescript');
const { editTransaction, STALE_EDIT } = require('../backend/dist/utils/editRevision.js');
const { planOrderItemWrites } = require('../backend/dist/utils/orderItemIdentity.js');
const { recordOrderQuantityReduction } = require('../backend/dist/services/orderQuantityChange.js');
const source = readFileSync('backend/src/index.ts', 'utf8');
const start = source.indexOf('app.put("/orders/:orderId"');
const code = ts.transpileModule(source.slice(start, source.indexOf('const requireInvoiceAccess', start)), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;

function harness({ lock = false, stale = false, conflict = false, failCards = false, failImpact = false } = {}) {
  let handler, writes = 0, checkedTx = false, committed = false;
  const existing = { id: 1, orderId: 'a', updatedAt: new Date('2026-09-16'), orderNumber: 'A', items: [] };
  const tx = {
    workOrder: {
      findFirst: async () => ({ ...existing, updatedAt: stale ? new Date('2026-09-17') : existing.updatedAt }),
      update: async () => { writes++; return existing; }, findUnique: async () => existing,
    }, workOrderItem: { findMany: async () => [] },
  };
  const deps = {
    app: { put: (_path, callback) => { handler = callback; } },
    orderManagementNumber: async order=>'ORD-'+order.id,
    prisma: { workOrder: { findFirst: async () => existing }, $transaction: async (run, options) => {
      assert.equal(options.isolationLevel, 'Serializable');
      const result = await run(tx);
      if (conflict) throw Object.assign(new Error(), { code: 'P2034' });
      committed = true; return result;
    } },
    requireOrgRole: async () => ({ organization: { id: 7 } }), getOrderAccessWhere: () => [{ sellerOrgId: 7 }],
    ORG_MANAGEMENT_ROLES: ['ADMIN', 'OPERATOR', 'ACCOUNTANT'],
    WORK_ORDER_RESPONSE_INCLUDE: {}, normalizeOrderPayload: () => ({ ...existing }),
    isOrderModificationLocked: async (_order, db) => { if (db) { assert.equal(db, tx); checkedTx = true; return lock; } return false; },
    toPositiveIntOrNull: Number, resolveOrderPartiesOrThrow: async () => ({ buyer: { id: 8 }, seller: { id: 7 } }),
    syncOrderItemColorSnapshots: async rows => rows, syncOrderItemStyleRefs: async rows => rows,
    findSharedOrderConflict: async () => null, normalizeOrderItems: rows => rows,
    attachInstructions: require('../backend/dist/services/orderInstructions.js').attachInstructions, getCurrentRequestActorEmployeeId: () => null,
    editTransaction, STALE_EDIT, createHttpError: (status, message) => Object.assign(new Error(message), { status }),
    ORDER_MODIFICATION_LOCK_ERROR: 'locked', Prisma: { JsonNull: null }, planOrderItemWrites,
    guardOrderSaveAssignments: async (db) => { assert.equal(db, tx); if (failImpact) throw Error('assignment review'); },
    annotateAssignmentPlanRowsWithPayrollLocks: () => {},
    recordOrderQuantityReduction, getRequesterEmail: () => 'test@baro.local',
    buildAssignmentPlanProgressRows: async () => [],
    loadOrderWorkflowStatuses: async (_db, _orders, _loadProgress, viewerOrgId) => {
      assert.equal(viewerOrgId, 7);
      return new Map([[1, 'RECEIVED']]);
    },
    rebuildOrderPartyCardsTx: async (db, orgIds) => { assert.equal(db, tx); assert.ok(orgIds.includes(7)); assert.ok(orgIds.includes(8)); if (failCards) throw Error('card failed'); },
    getOrderModificationLockState: async () => ({}), toOrderResponse: value => value,
  };
  new Function(...Object.keys(deps), code)(...Object.values(deps));
  return { run: (body = {}) => handler({ params: { orderId: 'a' }, body }, {
    locals: {}, status(status) { this.statusCode = status; return this; },
    json(value) { return { ...value, statusCode: this.statusCode }; },
  }),
    state: () => ({ writes, checkedTx, committed }) };
}

test('order edit rechecks a newly acquired lock inside the write transaction', async () => {
  const app = harness({ lock: true });
  await assert.rejects(app.run(), /locked/);
  assert.deepEqual(app.state(), { writes: 0, checkedTx: true, committed: false });
});
test('order edit refuses a source changed during normalization before writing items', async () => {
  const app = harness({ stale: true });
  await assert.rejects(app.run(), /STALE_EDIT/);
  assert.equal(app.state().writes, 0);
});
test('order edit rejects the outdated revision supplied by a second editor', async () => {
  const app = harness();
  const result = await app.run({ expectedUpdatedAt: '2026-09-15T00:00:00.000Z' });
  assert.equal(result.statusCode, 409);
  assert.equal(result.error, STALE_EDIT);
  assert.equal(app.state().writes, 0);
});
test('successful edit commits; serialization conflict never reports success', async () => {
  const app = harness(); await app.run(); assert.equal(app.state().committed, true);
  const raced = harness({ conflict: true }); await assert.rejects(raced.run(), /STALE_EDIT/);
  assert.equal(raced.state().committed, false);
});
test('impact refusal precedes writes and card failure prevents an order-only commit', async () => {
  const impact = harness({ failImpact: true }); await assert.rejects(impact.run(), /assignment review/);
  assert.equal(impact.state().writes, 0);
  const cards = harness({ failCards: true }); await assert.rejects(cards.run(), /card failed/);
  assert.equal(cards.state().committed, false);
});
