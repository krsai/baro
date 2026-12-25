import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { createSuiteExecutor, runSuites, selectSuites } from './run-regression.mjs';

test('failures and launch errors do not hide later suites and return a failing exit', async () => {
  const visited = [], reports = [];
  const code = await runSuites(['first', 'broken', 'last'], async (name) => {
    visited.push(name);
    if (name === 'broken') throw new Error('launch failed');
    return name === 'first' ? 1 : 0;
  }, (message) => reports.push(message));
  assert.deepEqual(visited, ['first', 'broken', 'last']);
  assert.equal(code, 1);
  assert.ok(reports.some((message) => message.includes('1/3 suites passed')));
  assert.equal(await runSuites(['ok'], async () => 0, () => {}), 0);
});

test('all registered suites are included except the aggregate and nested line check', () => {
  const { scripts } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url)));
  const selected = selectSuites(scripts);
  for (const name of ['at-shared-prior', 'attendance-import', 'month-selector', 'order-item-identity', 'relationship-bucket-integration', 'salary-system']) {
    assert.ok(selected.includes(`test:${name}`), name);
  }
  assert.ok(!selected.includes('test:regression'));
  assert.ok(!selected.includes('test:line-removal-transition'));
  assert.match(scripts['test:factory-domain'], /line-removal-transition-regression\.test\.mjs/);
});

test('aggregate runs reuse a single backend build, preserve step order and leave complex npm scripts intact', async () => {
  const prefix='npm --prefix backend run build && ';
  const scripts={a:prefix+'node --test scripts/a.test.mjs && node scripts/b.mjs --flag', b:prefix+'node scripts/c.mjs',
    c:prefix+'node scripts/d.mjs "a b"', d:'node scripts/e.mjs', preaHook:'echo setup', aHook:prefix+'node scripts/f.mjs'};
  const calls=[];
  const run=createSuiteExecutor(scripts,'npm-cli',async args=>{calls.push(args);return 0;});
  for(const suite of ['a','b','c','d','aHook'])assert.equal(await run(suite),0);
  assert.deepEqual(calls,[['npm-cli','--prefix','backend','run','build'],['--test','scripts/a.test.mjs'],
    ['scripts/b.mjs','--flag'],['scripts/c.mjs'],['npm-cli','run','c'],['npm-cli','run','d'],['npm-cli','run','aHook']]);
  const failed=[];
  const fail=createSuiteExecutor(scripts,'npm-cli',async args=>{failed.push(args);return 1;});
  assert.equal(await fail('a'),1);assert.equal(await fail('b'),1);
  assert.equal(failed.length,1);
  assert.equal(await fail('d'),1);assert.equal(failed.length,2);
});
