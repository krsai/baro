import { attendanceByWorker, attendanceChanges, buildAttendanceEntriesSignature } from '../frontend/src/pages/App/attendance/attendanceChanges.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAttendanceEmployeeVisibleOnDate } from '../frontend/src/pages/App/attendance/attendanceEmployment.js';
import managementPeriod from '../backend/dist/factories/factoryManagementStart.js';

const require = createRequire(import.meta.url);
const ts = require('../backend/node_modules/typescript');
const source = readFileSync('backend/src/index.ts', 'utf8');
const start = source.indexOf('app.put("/attendance-entries"');
const code = ts.transpileModule(source.slice(start, source.indexOf('app.get("/work-logs"', start)), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
const office = { id: 2, orgRole: 'OPERATOR', status: 'TERMINATED', joinedAt: '2025-10-24', leftAt: '2026-06-18' };

async function save(workDate, employee = office, change = { entries: [{ workerId: 2, clockIn: '08:00', clockOut: '17:00' }] }) {
  let handler, status = 200, writes = [];
  const tx = { attendanceEntry: {
    deleteMany: async ({where}) => writes.push({deleted:where}),
    upsert: async ({ create }) => { writes.push(create); return create; },
    findMany: async () => writes,
  } };
  const dependencies = {
    ...managementPeriod,
    ...require('../backend/dist/employees/payrollManagement.js'),
    app: { put: (_path, fn) => { handler = fn; } },
    requireOrgRole: async () => ({ organization: { id: 1 } }),
    ORG_MANAGEMENT_ROLES: ['ADMIN'], BUSINESS_TIME_ZONE: 'Asia/Ho_Chi_Minh',
    prisma: {
      factory: { findMany: async () => [{ id: 3, managementStartDate: '2025-01-01' }], findFirst: async () => ({ id: 3 }) },
      employee: { findMany: async ({ where, select }) => {
        assert.deepEqual(where, { orgId: 1, factoryId: 3, id: { in: [2] } });
        assert.equal(select.joinedAt, true);
        return employee ? [employee] : [];
      } },
      $transaction: async fn => fn(tx),
    },
    normalizeDateKey: value => value,
    toDateKeyInTimeZone: value => value || '',
    toPositiveIntOrNull: Number,
    toAttendanceEntryResponse: value => value,
    normalizeAttendanceEntryPayloadList: rows => ({
      rows, invalidWorkerEntryIndex: -1, invalidClockInEntryIndex: -1,
      invalidClockOutEntryIndex: -1, duplicateWorkerId: null,
    }),
  };
  new Function(...Object.keys(dependencies), code)(...Object.values(dependencies));
  const res = { status: value => { status = value; return res; }, json: value => value };
  await handler({ body: { factoryId: 3, workDate, ...change } }, res);
  return { status, writes };
}

test('attendance API persists retired office staff during employment including both boundaries', async () => {
  for (const date of ['2025-10-24', '2026-04-08', '2026-06-18']) {
    assert.equal(isAttendanceEmployeeVisibleOnDate(office, date), true);
    const result = await save(date);
    assert.equal(result.status, 200);
    assert.equal(result.writes.length, 1);
    assert.equal(result.writes[0].workerId, 2);
  }
});

test('attendance API rejects dates outside employment and employees outside the authorized factory without writes', async () => {
  for (const [date, employee] of [
    ['2025-10-23', office], ['2026-06-19', office],
    ['2026-06-19', { ...office, status: 'ACTIVE' }],
    ['2026-04-08', { ...office, leftAt: null }],
    ['2026-04-08', { ...office, status: 'PENDING' }], ['2026-04-08', null],
  ]) {
    assert.equal(isAttendanceEmployeeVisibleOnDate(employee, date), false);
    const result = await save(date, employee);
    assert.equal(result.status, 400);
    assert.equal(result.writes.length, 0);
  }
});

test('attendance API refuses manual entry for either exception group', async () => {
  for (const flags of [{ alwaysFullAttendance: true }, { payrollExcluded: true }]) {
    const result = await save('2026-04-08', { ...office, ...flags });
    assert.equal(result.status, 409);
    assert.equal(result.writes.length, 0);
  }
});

test('attendance API applies exclusions by work month rather than the latest employee state', async () => {
  const employee = { ...office, leftAt: null, status: 'ACTIVE', alwaysFullAttendance: false, payrollExcluded: false,
    payrollManagementVersions: [{ id: 1, effectiveMonth: '2026-11', alwaysFullAttendance: false, payrollExcluded: true }] };
  assert.equal((await save('2026-10-30', employee)).status, 200);
  const excluded = await save('2026-11-02', employee);
  assert.equal(excluded.status, 409);
  assert.equal(excluded.writes.length, 0);
});

test('attendance screens load office and retired staff and import errors use a dialog', () => {
  for (const file of ['AttendanceList.jsx', 'AttendanceBoard.jsx']) {
    const source = readFileSync(`frontend/src/pages/App/attendance/${file}`, 'utf8');
    assert.doesNotMatch(source, /membershipRole: 'WORKER'/);
    assert.match(source, /import \{ isAttendanceEmployeeVisibleOnDate \} from/);
  }
  const source = readFileSync('frontend/src/pages/App/attendance/AttendanceList.jsx', 'utf8');
  const handlers = source.slice(source.indexOf('  const handleImportFile ='), source.indexOf('\n  return (', source.indexOf('  const handleImportFile =')));
  assert.doesNotMatch(handlers, /window.confirm|showNotification\(/);
  assert.match(source, /<Dialog open=\{Boolean\(importError\)\}/);
});

test('empty or malformed attendance saves cannot erase a day and clearing one worker is scoped', async () => {
  const date = '2026-04-08';
  for (const change of [{}, {entries:null}, {entries:[]}, {entries:[], clearWorkerIds:[0]}, {entries:[{workerId:2}],clearWorkerIds:[2]}]) {
    assert.deepEqual(await save(date, office, change), {status:400,writes:[]});
  }
  const where = {managementExcluded:false,orgId:1,factoryId:3,workDate:date};
  assert.deepEqual((await save(date, office, {entries:[],clearWorkerIds:[2]})).writes,[{deleted:{...where,workerId:{in:[2]}}}]);
  assert.deepEqual((await save(date, office, {entries:[],deleteDay:true})).writes,[{deleted:where}]);
});

test('attendance editing sends only changed workers and never turns a cleared checkbox into a day deletion', () => {
  const saved = attendanceByWorker([{workerId:1,clockIn:'08:00',clockOut:'17:00'}, {workerId:2,workedSeconds:0}]);
  const signature = buildAttendanceEntriesSignature(saved);
  assert.deepEqual(attendanceChanges(saved,signature),{entries:[],clearWorkerIds:[]});
  saved[2].confirmedAbsent=false;
  assert.deepEqual(attendanceChanges(saved,signature),{entries:[],clearWorkerIds:[2]});
  saved[1].clockIn='12:00';
  assert.deepEqual(attendanceChanges(saved,signature),{entries:[{workerId:1,clockIn:'12:00',clockOut:'17:00',note:null}],clearWorkerIds:[2]});
  assert.throws(()=>attendanceByWorker({ok:true}),/INVALID_ATTENDANCE_RESPONSE/);
  assert.throws(()=>attendanceByWorker([{workerId:1},{workerId:1}]),/INVALID_ATTENDANCE_RESPONSE/);
});
