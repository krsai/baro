import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { loadSourceBindings } from './helpers/source-bindings.mjs';
import { createRequire } from 'node:module';
const { displayProductionProgress } = createRequire(import.meta.url)('../backend/dist/services/productionProgress.js');

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const backend = read('backend/src/production/assignmentProgress.ts');
const board = read('frontend/src/pages/App/assign/AssignBoard.jsx');
const drawer = read('frontend/src/components/QuantityReviewDrawer.jsx');
const capacity = read('frontend/src/pages/App/assign/utils/factoryMonthCapacity.js');

test('overproduction cannot replace unfinished work in another required process', () => {
  const { resolveCreditedProcessQuantity } = loadSourceBindings('backend/src/production/assignmentProgressCore.ts', ['resolveCreditedProcessQuantity']);
  const input = { requiredProcessGroups: [['shared'], ['male'], ['female']],
    applicableQuantityByKey: new Map([['shared', 60], ['male', 30], ['female', 30]]),
    plannedQuantity: 60, fallbackTotal: 120 };
  assert.equal(resolveCreditedProcessQuantity({ ...input, processTotalsByKey: new Map([['shared', 90], ['male', 30]]) }), 90);
  assert.equal(resolveCreditedProcessQuantity({ ...input, processTotalsByKey: new Map([['shared', 60], ['male', 30], ['female', 30]]) }), 120);
  assert.equal(resolveCreditedProcessQuantity({ ...input, processTotalsByKey: new Map([['unrelated', 500]]) }), 0);
});

test('review summary retains process diagnostics while work records load on demand', () => {
  const summary = backend.slice(backend.indexOf('reviewReason:'), backend.indexOf('quantityReview: includeQuantityReviewDetails'));
  assert.match(summary, /recordedTotalQuantity: totalDone/);
  assert.match(summary, /processTotals: reviewProcessTotals/);
  assert.doesNotMatch(summary, /workRecords:/);
  assert.match(backend, /quantityReview: includeQuantityReviewDetails\s*\?/);
  assert.match(board, /reviewReason: progressRow\?\.reviewReason/);
  assert.match(capacity, /reviewReason: assignment\?\.reviewReason/);
});

test('quantity menu opens the shared drawer for the scheduler-enriched assignment', () => {
  assert.match(board, /setQuantityReviewAssignmentId\(contextMenuState\.id\)/);
  assert.match(board, /<QuantityReviewDrawer/);
  assert.match(board, /externalId=\{quantityReviewAssignmentId\}/);
  assert.match(board, /resolveAssignmentWithSchedulerProgress\(quantityReviewAssignmentId\)/);
  assert.match(board, /applySchedulerProgressToAssignments\(\[assignment\]/);
});

test('shared drawer loads details only for a valid open assignment and cancels stale responses', () => {
  assert.match(drawer, /if \(!assignmentId \|\| !Number\.isFinite\(normalizedOrgId\) \|\| normalizedOrgId <= 0\)/);
  assert.match(drawer, /\/quantity-review/);
  assert.match(drawer, /forceRefresh: true/);
  assert.match(drawer, /if \(!cancelled\) setData/);
  assert.match(drawer, /abortController\.abort\(\)/);
  assert.match(read('backend/src/index.ts'), /includeQuantityReviewDetails: true/);
});

test('process rows expand linked records with each process own applicable quantity', () => {
  assert.match(drawer, /setExpandedProcessKey/);
  assert.match(drawer, /process\?\.applicableQuantity \?\? planned/);
  assert.match(drawer, /record\?\.styleProcessId[\s\S]*process\.styleProcessId/);
  assert.match(drawer, /aria-label=\{label\('연결된 작업기록'/);
});

test('linked records close the drawer before opening their source work log', () => {
  assert.match(drawer, /onOpenWorkLog=\{handleOpenWorkLog\}/);
  assert.match(drawer, /onClose\?\.\(\);\s*navigateToPath/);
  assert.match(drawer, /\/work-history\/\$\{workLogId\}/);
  assert.match(backend, /workLogId: toPositiveIntOrNull\(record\?\.workLogId\)/);
});

test('display progress remains uncapped while scheduler progress is bounded and unknown stays unknown', () => {
  for (const [operationalProgressPercent, progressForRemainingRatio, expected] of [[196, 1.96, 100], [60, 0.4, 40], [null, null, null]]) {
    const actual = loadSourceBindings('backend/src/production/assignmentProgress.ts', ['schedulerProgressPercent', 'displayProgressPercent'], { progressPercent: operationalProgressPercent, progressForRemainingRatio, displayProductionProgress, scheduleStatus: 'IN_PROGRESS', ASSIGNMENT_STATUS_PRODUCTION_COMPLETED: 'PRODUCTION_COMPLETED' });
    assert.equal(actual.displayProgressPercent, operationalProgressPercent);
    assert.equal(actual.schedulerProgressPercent, expected);
  }
});
test('gender-specific process targets follow each split quantity and never repeat an ambiguous order mix',()=>{
  const {assignmentGenderQuantities: split} = loadSourceBindings('backend/src/index.ts',['assignmentGenderQuantities'],{
    createHttpError:(status,message)=>Object.assign(new Error(message),{status}),
  });
  for(const category of ['male','female','unisex']){
    const order={total:100,male:0,female:0,unspecified:0,[category]:100};
    const parts=[40,60].map(q=>split(order,q,'a'));
    assert.deepEqual(parts.map(p=>[p.total,p[category]]),[[40,40],[60,60]]);
    assert.equal(order.total,100);
  }
  const mixed={total:100,male:40,female:60,unspecified:0};
  assert.deepEqual(split(mixed,100,'whole'),mixed);
  assert.throws(()=>split(mixed,40,'a'),e=>e.status===409&&e.message.includes('ASSIGNMENT_GENDER_SPLIT_REQUIRED'));
});
