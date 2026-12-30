import {serverDeclaration} from './helpers/server-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../backend/package.json', import.meta.url));
const revision = require('../backend/dist/utils/editRevision.js');

test('card rebuild rejects a newer board before writes and accepts a freshly recomputed candidate', async () => {
  let cards = [{ id: 1, updatedAt: new Date(1000) }];
  let writes = 0;
  const tx = {
    assignmentBoardState: { findUnique: async () => null },
    assignmentPlan: { findMany: async () => [] },
    assignmentCard: { findMany: async () => cards },
  };
  const db = { ...tx, $transaction: async (run, options) => {
    assert.equal(options.isolationLevel, 'Serializable');
    return run(tx);
  } };
  const old = await revision.assignmentBoardRevision(db, 1);
  cards = [{ id: 1, updatedAt: new Date(2000) }];
  const write = async client => { assert.equal(client, tx); writes++; return 'saved'; };
  await assert.rejects(revision.commitAssignmentCardRebuild(db, 1, old, write), error => error.status === 409);
  assert.equal(writes, 0);
  const fresh = await revision.assignmentBoardRevision(db, 1);
  assert.equal(await revision.commitAssignmentCardRebuild(db, 1, fresh, write), 'saved');
  assert.equal(writes, 1);
});

test('card rebuild rolls back failed writes and converts post-check serialization races to stale edits', async () => {
  let persisted = ['original'];
  let conflict = false;
  const db = { $transaction: async run => {
    const draft = [...persisted];
    const tx = {
      assignmentBoardState: { findUnique: async () => null },
      assignmentPlan: { findMany: async () => [] },
      assignmentCard: { findMany: async () => [] }, draft,
    };
    const result = await run(tx);
    if (conflict) throw Object.assign(new Error('concurrent board writer'), { code: 'P2034' });
    persisted = draft;
    return result;
  } };
  const empty = revision.editRevision([null, [], []]);
  await assert.rejects(revision.commitAssignmentCardRebuild(db, 1, empty, async tx => {
    tx.draft.splice(0, 1, 'partial'); throw new Error('upsert failed');
  }), /upsert failed/);
  assert.deepEqual(persisted, ['original']);
  conflict = true;
  await assert.rejects(revision.commitAssignmentCardRebuild(db, 1, empty, async tx => {
    tx.draft.splice(0, 1, 'stale candidate');
  }), error => error.status === 409 && error.message === revision.STALE_EDIT);
  assert.deepEqual(persisted, ['original']);
});

test('rebuild captures revision before source reads and retries the whole computation on stale edits', () => {
  const source = readFileSync(new URL('../backend/src/index.ts', import.meta.url), 'utf8');
  const rebuild = source.slice(source.indexOf('const rebuildAssignmentCardsForOrg ='), source.indexOf('const ASSIGNMENT_CARD_REBUILD_RETRYABLE_PRISMA_CODES'));
  assert.ok(rebuild.indexOf('const rebuildRevision =') < rebuild.indexOf('tx => rebuildAssignmentCardsForOrgTx'));
  assert.match(rebuild, /commitAssignmentCardRebuild\(\s*prisma, orgId, rebuildRevision/);
  const retry = source.slice(source.indexOf('const isRetryableAssignmentCardRebuildError ='), source.indexOf('const enqueueAssignmentCardRebuildForOrg ='));
  assert.match(retry, /error.message === STALE_EDIT/);
  assert.match(retry, /return await rebuildAssignmentCardsForOrg\(orgId, options\)/);
  assert.match(retry, /attempt >= ASSIGNMENT_CARD_REBUILD_MAX_ATTEMPTS/);
});

test('transactional card rebuild routes all source and storage work through the supplied client', async () => {
  const block = require('typescript').transpileModule(serverDeclaration('rebuildAssignmentCardsForOrgTx'), {compilerOptions:{target:99}}).outputText;
  assert.ok(block.length > 0);
  assert.doesNotMatch(block, /prisma\.|\$transaction|refreshUnlinkedAssignmentPlanSnapshotsForOrg/);
  const calls = [];
  let failWrite = false;
  const db = {
    organization: { findUnique: async () => ({ id: 2, type: 'MANUFACTURER' }) },
    style: { findMany: async () => [{ id: 7, timeBucketSetVersion: { entries: [] } }] },
    workOrder: { findMany: async () => [] },
    assignmentPlan: { findMany: async ({ where }) => { assert.equal(where.orgId, 2); calls.push('plans'); return []; } },
  };
  const check = (name, client) => { assert.equal(client, db, name); calls.push(name); };
  const context = {
    console,
    ...require('../backend/dist/utils/styleOwnership.js'),
    ...require('../backend/dist/utils/reconcileAssignmentCards.js'),
    common_1: { ensureArray: value => value ?? [] },
    styleOwnership_1: require('../backend/dist/utils/styleOwnership.js'),
    getOrderAccessWhere: () => [], WORK_ORDER_ITEM_WITH_COLOR_INCLUDE: {},
    loadAssignmentCardsForOrg: async ({ db: client }) => { check('savedCards', client); return []; },
    isManufacturerOrg: () => true,
    loadRelationshipTimeBucketContextByStyleId: async ({ db: client }) => { check('relationship', client); return new Map(); },
    applyRelationshipTimeBucketContexts: ({ styles }) => styles,
    ensureStyleProcessStorageForStyles: async (styles, { db: client }) => { check('processes', client); return new Map(); },
    ensureStyleStandardsForQuantities: async ({ db: client }) => { check('standards', client); return new Map(); },
    ensureArray: value => value ?? [], collectStyleQuantityRequirementsFromOrders: () => new Map(),
    buildAssignmentCardsFromOrders: () => [],
    reconcileAssignmentCards_1: require('../backend/dist/utils/reconcileAssignmentCards.js'),
    syncAssignmentCardsForOrg: async ({ db: client }) => { check('write', client); if (failWrite) throw new Error('card failure'); return [{ id: 'saved' }]; },
  };
  vm.runInNewContext(`${block}\nthis.run = rebuildAssignmentCardsForOrgTx;`, context);
  const result = await context.run(2, db);
  assert.equal(result.syncedCards[0].id, 'saved');
  assert.equal(result.manufacturerScope, true);
  assert.deepEqual(calls, ['savedCards', 'relationship', 'processes', 'standards', 'plans', 'write']);
  failWrite = true;
  await assert.rejects(context.run(2, db), /card failure/);
});

function salaryHarness() {
  let data = {
    items: [{ id: 1, code: 'incentiveTotal', nameKo: '생산수당', nameEn: 'Production Allowance', nameVi: 'Phụ cấp sản lượng', category: 'INCENTIVE', payTypes: ['OUTPUT'], formula: ['PRODUCTION_ALLOWANCE'], payCycle: 'MONTHLY', paymentMonths: Array.from({ length: 12 }, (_, i) => i + 1), required: true, isActive: true }],
    rates: [], versions: [{ id: 1, versionNumber: 1, effectiveMonth: '1900-01', confirmedDate: new Date('2026-01-01'), snapshot: {} }], currency: 'VND',
  };
  let generation = 0;
  let failRate = false;
  const client = (get) => ({
    factory: { findFirst: async () => ({ id: 1, salaryCurrency: { code: get().currency }, organization: {} }), update: async () => ({}) },
    employeeGrade: { findMany: async () => [] },
    currency: { findUnique: async () => ({ id: 1 }) },
    salaryItem: {
      findMany: async () => structuredClone(get().items),
      upsert: async ({ update }) => { Object.assign(get().items[0], update); return get().items[0]; },
      updateMany: async () => ({ count: 0 }),
    },
    salaryItemRate: { findMany: async () => structuredClone(get().rates), deleteMany: async () => { if(failRate) throw new Error("simulated rate failure"); get().rates = []; }, createMany: async ({ data }) => { get().rates = data; } },
  });
  const db = client(() => data);
  db.$transaction = async (run, options) => {
    assert.equal(options.isolationLevel, 'Serializable');
    const start = generation;
    const draft = structuredClone(data);
    const result = await run(client(() => draft));
    if (generation !== start) throw Object.assign(new Error('serialization conflict'), { code: 'P2034' });
    data = draft; generation++; return result;
  };
  const routes = new Map();
  const router = Object.fromEntries(['get', 'put', 'post'].map(method => [method, (path, fn) => routes.set(`${method} ${path}`, fn)]));
  const exports = {};
  const dependencies = {
    '../utils/versionApplication': require('../backend/dist/utils/versionApplication.js'),
    express: { Router: () => router }, '../db': { prisma: db },
    '../middleware/access': { getOrganizationByQuery: async () => ({ id: 1 }), getRequesterEmail: () => 'tester' },
    '../utils/editRevision': revision,
    '../utils/http': require('../backend/dist/utils/http.js'),
    '../utils/localizedName': require('../backend/dist/utils/localizedName.js'),
    './salaryFormula': require('../backend/dist/employees/salaryFormula.js'),
    '../currency': { normalizeCurrencyCode: code => code === 'VND' ? code : null },
  };
  vm.runInNewContext(readFileSync(new URL('../backend/dist/employees/salarySystem.routes.js', import.meta.url), 'utf8'), { exports, require: name => { if(name.startsWith('./'))return require('../backend/dist/employees/'+name.slice(2));assert.ok(dependencies[name], name); return dependencies[name]; } });
  exports.createSalarySystemRouter({ requireSalarySystemManager: async () => true });
  return {
    data: () => data,
    failRate: () => { failRate = true; },
    async call(method, path, body = {}) {
      const response = { status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; } };
      await routes.get(`${method} ${path}`)({ query: { factoryId: 1 }, body }, response);
      return response.body;
    },
    payload(expectedRevision) { return { expectedRevision, createVersion: true, currencyCode: 'VND', items: structuredClone(data.items), rates: [] }; },
  };
}

test('second salary editor cannot overwrite first editor; reload permits next save', async () => {
  const app = salaryHarness();
  const first = await app.call('get', '/salary-system/revision');
  const saved = await app.call('put', '/salary-system', app.payload(first.editRevision));
  assert.equal(app.data().versions.length, 1);
  await assert.rejects(app.call('put', '/salary-system', app.payload(first.editRevision)), error => error.status === 409);
  assert.equal(app.data().versions.length, 1);
  await app.call('put', '/salary-system', app.payload(saved.editRevision));
  assert.equal(app.data().versions.length, 1);
});

test('simultaneous salary saves commit only once without creating versions', async () => {
  const app = salaryHarness();
  const { editRevision } = await app.call('get', '/salary-system/revision');
  const results = await Promise.allSettled([app.call('put', '/salary-system', app.payload(editRevision)), app.call('put', '/salary-system', app.payload(editRevision))]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.find(r => r.status === 'rejected').reason.status, 409);
  assert.equal(app.data().versions.length, 1);
});

test('salary saves ignore retired dates and preserve archived versions', async () => {
  const app = salaryHarness();
  const versions=app.data().versions;
  versions.push({...versions[0],id:2,versionNumber:2,effectiveMonth:'2099-12'});
  const prior=structuredClone(versions);
  const first=await app.call('get','/salary-system/revision');
  const saved=await app.call('put','/salary-system',{...app.payload(first.editRevision),createVersion:false,effectiveMonth:'2020-01'});
  const again=await app.call('put','/salary-system',app.payload(saved.editRevision));
  assert.equal(again.versions,undefined);
  assert.deepEqual(app.data().versions,prior);
});

test('missing revision is rejected and failed rate update rolls back item changes', async () => {
  const app = salaryHarness();
  await assert.rejects(app.call('put', '/salary-system', app.payload()), error => error.status === 409);
  const before = structuredClone(app.data());
  const current = await app.call('get', '/salary-system/revision');
  app.failRate();
  await assert.rejects(app.call('put', '/salary-system', app.payload(current.editRevision)), /simulated rate failure/);
  assert.deepEqual(app.data(), before);
});

test('board revision detects updates, additions and deletions including an empty board', async () => {
  const rows = { plans: [], cards: [] };
  const db = {
    assignmentBoardState: { findUnique: async () => null },
    assignmentPlan: { findMany: async () => rows.plans },
    assignmentCard: { findMany: async () => rows.cards },
  };
  let previous = await revision.assignmentBoardRevision(db, 1);
  for (const change of [() => rows.plans.push({ id: 1, updatedAt: new Date(1000) }), () => { rows.plans[0].updatedAt = new Date(2000); }, () => rows.cards.push({ id: 1, updatedAt: new Date(1000) }), () => rows.plans.pop(), () => rows.cards.pop()]) {
    change();
    const current = await revision.assignmentBoardRevision(db, 1);
    assert.notEqual(current, previous);
    assert.throws(() => revision.assertEditRevision(previous, current), error => error.status === 409);
    previous = current;
  }
});

function revisionHookHarness() {
  const slots = [];
  let index = 0;
  let effects = [];
  const listeners = new Map();
  let onChange;
  let request = async () => ({ editRevision: 'first' });
  const react = {
    useState(initial) { const slot = index++; if (!(slot in slots)) slots[slot] = initial; return [slots[slot], value => { slots[slot] = typeof value === 'function' ? value(slots[slot]) : value; }]; },
    useRef(initial) { const slot = index++; return slots[slot] ??= { current: initial }; },
    useCallback(fn) { index++; return fn; },
    useEffect(fn, deps) {
      const slot = index++; const old = slots[slot];
      if (!old || deps.some((value, i) => value !== old.deps[i])) {
        old?.cleanup?.(); effects.push(() => { slots[slot] = { deps, cleanup: fn() }; });
      }
    },
  };
  const browser = { visibilityState: 'visible', addEventListener: (event, fn) => listeners.set(event, fn), removeEventListener: event => listeners.delete(event) };
  const exports = {};
  const ts = require('typescript');
  const source = readFileSync(new URL('../frontend/src/hooks/useEditRevision.js', import.meta.url), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports, require: name => name === 'react' ? react : name.includes('workspaceDataEvents') ? {subscribeWorkspaceDataChanged: fn=>{onChange=fn;return()=>{onChange=null;};}} : { requestJSON: (...args) => request(...args) },
    window: browser, document: browser, URL, setInterval: () => assert.fail('revision reads must not poll'), clearInterval: () => {},
  });
  return {
    render(options = {}) { index = 0; effects = []; const result = exports.default({ scope: 'org1', url: '/revision?orgId=1', ...options }); effects.forEach(fn => fn()); return result; },
    request(fn) { request = fn; },
    async changed() { onChange?.({orgId:1,topics:['assignment-board']});await new Promise(resolve=>setImmediate(resolve)); },
    browser,
  };
}

test('a saved-change event marks the current screen stale without adopting the remote revision', async () => {
  const app = revisionHookHarness();
  app.render().accept('first');
  app.render();
  await new Promise(resolve => setImmediate(resolve));
  app.request(async () => ({ editRevision: 'second' }));
  await app.changed();
  const stale = app.render();
  assert.equal(stale.stale, true);
  assert.equal(stale.revision, 'first');
  stale.accept('second');
  assert.equal(app.render().stale, false);
});

test('read failures, pending saves and a previous organization response cannot invalidate the new screen', async () => {
  const app = revisionHookHarness();
  app.render().accept('first');
  app.render({ busy: true });
  app.request(async () => { throw new Error('offline'); });
  await app.changed();
  assert.equal(app.render().stale, false);
  await app.changed();
  assert.equal(app.render().stale, false);
  const previous = app.render();
  const next = app.render({ scope: 'org2' });
  assert.equal(next.revision, null);
  previous.accept('old-response');
  assert.equal(app.render({ scope: 'org2' }).revision, null);
});
test('cancel and reset reject stale or missing board revisions before any writes', async () => {
  const source = readFileSync('backend/src/index.ts','utf8');
  const code = require('typescript').transpileModule(source.slice(
    source.indexOf('app.delete("/assignment-board-state/assignment/'),
    source.indexOf('app.put("/assignment-board-state"')), {compilerOptions:{target:99}}).outputText;
  const routes = new Map(), writes = [];
  const plan = {id:1,externalId:'a',updatedAt:new Date(1000),assignmentCard:{cardId:'c'}};
  const db = {
    assignmentBoardState:{findUnique:async()=>null,upsert:async()=>writes.push('state')},
    assignmentPlan:{findFirst:async()=>plan,findMany:async()=>[plan]},
    assignmentCard:{findMany:async()=>[],deleteMany:async()=>writes.push('cards')},
    $transaction:async(fn,options)=>{assert.equal(options.isolationLevel,'Serializable');return fn(db);},
  };
  vm.runInNewContext(code,{...revision,app:{delete:(path,fn)=>routes.set(path,fn)},prisma:db,Prisma:{JsonNull:null},
    ORG_MANAGEMENT_ROLES:[],requireOrgRole:async()=>({organization:{id:7}}),resolveOptionalString:v=>v,
    loadAssignmentCardsForOrg:async()=>[],assertAssignmentPlansCanBeDetached:async()=>{},
    detachWorkRecordsAndDeleteAssignmentPlans:async()=>writes.push('plans')});
  assert.equal(routes.size,2);
  const old = await revision.assignmentBoardRevision(db,7);
  plan.updatedAt = new Date(2000);
  for (const fn of routes.values()) {
    const run = expectedRevision => fn({params:{assignmentId:'a'},body:{expectedRevision}},{json:()=>{}});
    await assert.rejects(run(old),/STALE_EDIT/);
    await assert.rejects(run(undefined),/STALE_EDIT/);
    assert.deepEqual(writes,[]);
    await run(await revision.assignmentBoardRevision(db,7));
    assert.ok(writes.includes('plans'));
    writes.length=0;
  }
});
