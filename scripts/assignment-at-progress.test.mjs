import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { loadSourceBindings } from './helpers/source-bindings.mjs';
const require = createRequire(import.meta.url);
const { calculateAssignmentAtProgress } = require('../backend/dist/production/assignmentAtProgress.js');
const { summarizeStyleProduction, assignmentProgressRatio } = require('../backend/dist/services/productionProgress.js');
const { invoiceOrderProgress } = require('../backend/dist/services/invoiceOrderProgress.js');
const prediction = (a, b = 0) => ({ version: 'shared-at-v1', a, b, smallQuantityBoundary: 100 });
const input = (totals = [[1, 100], [2, 0]]) => ({ styleId: 7, plannedQuantity: 100,
  processes: [{ styleProcessId: 1, applicableQuantity: 100 }, { styleProcessId: 2, applicableQuantity: 100 }],
  processTotalsByKey: new Map(totals.map(([id, q]) => [`style-process:${id}`, q])),
  predictions: new Map([[1, { styleId: 7, prediction: prediction(10) }], [2, { styleId: 7, prediction: prediction(90) }]]),
});
const row = (id, plannedAt, completedAt, extra = {}) => ({ id, progressBasis: 'AT', plannedQuantity: 100,
  plannedAtTotalSeconds: plannedAt, completedAtTotalSeconds: completedAt, atProgressRatio: completedAt / plannedAt,
  producedQuantity: 0, operationalProgressRatio: .5, ...extra });

test('AT weights completed process quantities: the fast process alone is 10%, not 50%', () => {
  const result = calculateAssignmentAtProgress(input());
  assert.equal(result.plannedAtTotalSeconds, 10000);
  assert.equal(result.completedAtTotalSeconds, 1000);
  assert.equal(result.atProgressRatio, .1);
  assert.equal(calculateAssignmentAtProgress(input([[1, 0], [2, 100]])).atProgressRatio, .9);
  assert.equal(calculateAssignmentAtProgress(input([[1, 100], [2, 50]])).atProgressRatio, .55);
});

test('overproduction, foreign process IDs and vendor/CT prices cannot credit unfinished processes', () => {
  const args = input([[1, 1000], [2, 0], [999, 5000]]);
  args.processes[0].ctSeconds = 99999; args.processes[0].outsourceUnitPrice = 99999;
  assert.equal(calculateAssignmentAtProgress(args).atProgressRatio, .1);
  assert.equal(calculateAssignmentAtProgress(input([[1, 1000], [2, 1000]])).atProgressRatio, 1);
});

test('gender targets and quantity-dependent AT use each process target; zero-target processes need no AT', () => {
  const args = input([[1, 100], [2, 15]]);
  args.processes[1].applicableQuantity = 30;
  args.predictions.set(2, { styleId: 7, prediction: prediction(10, 10000) });
  const at = 10 + 10000 * (2 - 30 / 100) / 100;
  const result = calculateAssignmentAtProgress(args);
  assert.equal(result.plannedAtTotalSeconds, 1000 + 30 * at);
  assert.equal(result.completedAtTotalSeconds, 1000 + 15 * at);
  args.processes[1].applicableQuantity = 0; args.predictions.delete(2);
  assert.equal(calculateAssignmentAtProgress(args).atProgressRatio, 1);
});

test('missing AT, wrong style, duplicate or invalid identities fail closed without changing physical quantities', () => {
  for (const mutate of [a => a.predictions.delete(2), a => a.predictions.get(2).styleId = 8,
    a => a.processes.push(a.processes[0]), a => a.processes[0].styleProcessId = null,
    a => a.predictions.get(2).prediction = prediction(0)]) {
    const args = input(); mutate(args);
    assert.equal(calculateAssignmentAtProgress(args).atProgressRatio, null);
  }
  const missing = row('a', null, null, { atProgressRatio: null, producedQuantity: 12, isAtProgressUnknown: true });
  assert.equal(assignmentProgressRatio(missing), null);
  const summary = summarizeStyleProduction(100, [missing]);
  assert.equal(summary.progressPercent, null); assert.equal(summary.producedQuantity, 12);
  assert.equal(summary.isProgressUnknown, false); assert.equal(summary.isAtProgressUnknown, true);
  assert.equal(assignmentProgressRatio({ ...missing, isCompleted: true }), 1);
});

test('style and order rollups weight AT seconds rather than averaging quantity percentages', () => {
  const rows = [row('a', 1000, 1000, { isCompleted: true, producedQuantity: 100 }), row('b', 9000, 0)];
  const summary = summarizeStyleProduction(200, rows);
  assert.equal(summary.progressPercent, 10); assert.equal(summary.producedQuantity, 100);
  const order = { id: 1, totalQuantity: 200, workOrderItems: [{ styleId: 7, totalQuantity: 100 }, { styleId: 8, totalQuantity: 100 }] };
  const plans = [{ externalId: 'a', workOrderId: 1, styleId: 7 }, { externalId: 'b', workOrderId: 1, styleId: 8 }];
  assert.equal(invoiceOrderProgress(order, plans, rows).progressPercent, 10);
  rows[1] = { ...rows[1], plannedAtTotalSeconds: null, completedAtTotalSeconds: null, atProgressRatio: null, producedQuantity: 5 };
  const unknown = invoiceOrderProgress(order, plans, rows);
  assert.equal(unknown.progressPercent, null); assert.equal(unknown.producedQuantity, 105);
});

test('unassigned quantities, prior completion and completion approval keep their existing meanings', () => {
  const half = row('a', 1000, 1000, { plannedQuantity: 50, producedQuantity: 50, isCompleted: true });
  assert.equal(summarizeStyleProduction(100, [half]).progressPercent, 50);
  assert.equal(summarizeStyleProduction(100, [half], [{ quantity: 50 }]).progressPercent, 50);
  assert.equal(summarizeStyleProduction(100, [half], [{ quantity: 100 }]).progressPercent, 100);
  assert.equal(summarizeStyleProduction(100, [row('a', 1000, 1000)]).progressPercent, 99);
  assert.equal(summarizeStyleProduction(100, [row('a', null, null, { isCompleted: true })]).progressPercent, 100);
});

test('AT reads are company/process scoped, use current model observations and never write snapshots', async () => {
  const calls = [];
  const db = { styleProcess: { findMany: async query => { calls.push(query); return [{ id: 1, orgId: 3, styleId: 7 }]; } } };
  const { loadAssignmentAtPredictions } = loadSourceBindings('backend/src/production/assignmentAtProgress.ts', ['loadAssignmentAtPredictions'], {
    AT_V2_MODEL_VERSION: 'current', loadStyleAtPredictions: async (rows, client, options) => {
      assert.equal(options.includeValidation, false);
      assert.equal(client, db); assert.equal(rows.get(7)[0].id, 1); return new Map([[1, prediction(10)]]);
    },
    resolveNormalizedAssignmentCtSnapshot: plan => plan.assignmentCtSnapshot,
  });
  const result = await loadAssignmentAtPredictions(db, 3, [{ assignmentCtSnapshot: { processes: [{ styleProcessId: 1 }] } }]);
  assert.deepEqual(calls[0].where, { orgId: 3, id: { in: [1] } });
  assert.equal(calls[0].include.atObservations.where.modelVersion, 'current');
  assert.equal(result.get(1).styleId, 7);
  assert.equal((await loadAssignmentAtPredictions(db, 3, [])).size, 0);
  const source = readFileSync('backend/src/production/assignmentProgress.ts', 'utf8');
  assert.match(source, /progressBasis: 'AT'/);
  assert.match(source, /processTotalsByKey: stats.processTotalsByKey/);
  assert.match(source, /const displayProgressPercent = displayProductionProgress\(progressPercent,/);
});

test('assignment UI preserves unknown AT instead of falling back to quantity progress', () => {
  for (const [at, completed, expected] of [[null, false, null], [10, false, 10], [null, true, 100]]) {
    const { rawWorkProgressPercent } = loadSourceBindings('frontend/src/pages/App/assign/AssignBoard.jsx', ['rawWorkProgressPercent'], {
      progressBasis: 'AT', isAtProgressUnknown: at == null, isProgressUnknown: false, isCompleted: completed,
      progressRow: { displayProgressPercent: at, operationalProgressPercent: 50 }, assignment: null,
      toRawPercentValue: value => value == null ? null : Number(value),
    });
    assert.equal(rawWorkProgressPercent, expected);
  }
});
test('outsourced output uses only the matching assigned ST in weighted totals', () => {
  const args = input([[1,100],[2,50]]);
  args.predictions.set(2,{styleId:7,prediction:{version:'outsourced-st-v1'}});
  args.processes[1].ctSeconds = 888;
  args.processes[1].outsourceUnitPrice = 999;
  assert.equal(calculateAssignmentAtProgress(args).atProgressRatio,null);
  args.stProcesses = [{styleProcessId:2,stSeconds:30},{styleProcessId:1,stSeconds:500}];
  const mixed = calculateAssignmentAtProgress(args);
  assert.equal(mixed.plannedAtTotalSeconds,4000);
  assert.equal(mixed.completedAtTotalSeconds,2500);
  args.predictions.set(1,{styleId:7,prediction:{version:'outsourced-st-v1'}});
  assert.equal(calculateAssignmentAtProgress(args).plannedAtTotalSeconds,53000);
  args.predictions.set(2,{styleId:7,prediction:null});
  assert.equal(calculateAssignmentAtProgress(args).atProgressRatio,null);
});
test('card totals keep the runtime outsourcing marker across process normalization', () => {
  const { calculateAssignmentCardTotalForOrderQuantity: total } = loadSourceBindings('backend/src/index.ts',
    ['calculateAssignmentCardTotalForOrderQuantity','resolveAssignmentCardStSeedSeconds'], {
      ...require('../backend/dist/style/processValues.js'),
      resolveAssignmentCardAtTotalSecondsForOrderQuantity: p => p.testAt ?? null,
    });
  const vendor = {styleProcessId:1,atSharedPrediction:{version:'outsourced-st-v1'},
    stBuckets:[{bucketQuantity:100,bucketStSeconds:30}]};
  assert.equal(total([vendor,{testAt:2000,stBuckets:vendor.stBuckets}],'at',100,[100]),5000);
  assert.equal(total([vendor],'at',1000,[100,1000]),null);
  assert.equal(total([{...vendor,atSharedPrediction:null}],'at',100,[100]),null);
});
