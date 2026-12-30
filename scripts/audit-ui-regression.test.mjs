import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('employee and work list filters use the shared search panel', async () => {
  const [employee, work] = await Promise.all([
    read('frontend/src/pages/App/employee/EmployeeBoard.jsx'),
    read('frontend/src/pages/App/work/WorkList.jsx'),
  ]);
  assert.match(employee, /toolbar=\{\(\s*<SearchPanel/);
  assert.match(employee, /search=\{<SearchInput/);
  assert.match(work, /<SearchPanel[\s\S]*search=\{<SearchInput/);
  assert.doesNotMatch(work, /import LastUpdaterLabel/);
});

test('process-version screens expose Korean, English and Vietnamese copy', async () => {
  const versions = await read('frontend/src/pages/App/style/styleDetail/ProcessVersionManager.jsx');
  assert.match(versions, /\bko:\s*\{/);
  assert.match(versions, /\ben:\s*\{/);
  assert.match(versions, /\bvi:\s*\{/);
  assert.match(versions, /const copy = COPY\[languageCode\] \|\| COPY\.en/);
  assert.doesNotMatch(versions, /<DialogTitle>공정 버전 관리<\/DialogTitle>/);
});

test('capacity actions use theme primitives instead of audit hard-coded colors', async () => {
  const capacity = await read('frontend/src/pages/App/assign/components/FactoryMonthCapacityBoard.jsx');
  assert.match(capacity, /LABEL_PALETTE/);
  assert.doesNotMatch(capacity, /#15803D|#B45309|#B91C1C|#2563EB/);
});
