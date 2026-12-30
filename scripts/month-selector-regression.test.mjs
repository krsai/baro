import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

const monthSelector = read('frontend/src/components/MonthSelector.jsx');

test('global month selector owns the preferred month input and stacked shift controls', () => {
  assert.match(monthSelector, /type="month"/);
  assert.match(monthSelector, />\s*M\+\s*<\/Button>/);
  assert.match(monthSelector, />\s*M-\s*<\/Button>/);
  assert.match(monthSelector, /min: minMonth \|\| undefined/);
  assert.match(monthSelector, /max: maxMonth \|\| undefined/);
});

test('query and settlement screens reuse the global date range selector', () => {
  const screens = [
    'frontend/src/pages/App/attendance/AttendanceList.jsx',
    'frontend/src/pages/App/ShipmentReview.jsx',
    'frontend/src/pages/App/work/WorkList.jsx',
  ];

  screens.forEach((screen) => {
    const source = read(screen);
    assert.match(source, /import DateRangeSelector from/);
    assert.match(source, /<DateRangeSelector/);
    assert.doesNotMatch(source, /type="month"/);
  });
});

test('work history sends the independently selected start and end dates', () => {
  const workList = read('frontend/src/pages/App/work/WorkList.jsx');
  assert.match(workList, /onStartChange=\{changeFilterDate\(setDateFilterStart\)\}/);
  assert.match(workList, /onEndChange=\{changeFilterDate\(setDateFilterEnd\)\}/);
  assert.match(workList, /dateFrom,/);assert.match(workList, /dateTo,/);
  assert.doesNotMatch(workList, /handleFilterMonthChange/);
});

test('assignment queue has no date filter or outside-period diagnostic', () => {
  const board = read('frontend/src/pages/App/assign/AssignBoard.jsx');
  assert.doesNotMatch(board, /DateRangeSelector|changeViewDate|setViewEnd/);
  assert.doesNotMatch(read('frontend/src/pages/App/assign/components/FactoryMonthCapacityBoard.jsx'), /reviewAssignmentOutsidePeriod/);
});

test('unfinished assignments stay in the queue across capacity months', async () => {
  const { buildFactoryMonthCapacityBoardRows } = await import('../frontend/src/pages/App/assign/utils/factoryMonthCapacity.js');
  const dates = ['2026-11-01', '2026-12-01', '2027-01-01'];
  const [row] = buildFactoryMonthCapacityBoardRows({
    factoryScopes: [{ id: '1' }],
    assignments: dates.map(date => ({
      id: date, factoryId: '1', startDateKey: date, endDateKey: date,
      quantity: 10, scheduleStatus: 'IN_PROGRESS', isCompleted: false,
    })),
    planningMonthKeys: ['2026-12'], visibleMonthKeys: ['2026-12'],
    holidaySet: new Set(), backendRows: [], todayDateKey: '2026-12-30',
  });
  assert.deepEqual(row.queuedAssignments.map(item => item.id).sort(), dates);
});
