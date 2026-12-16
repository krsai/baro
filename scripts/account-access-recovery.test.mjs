import assert from 'node:assert/strict';
import test from 'node:test';
import { loadAccountAccess } from '../frontend/src/utils/loadAccountAccess.mjs';

test('transient failure recovers, but denied access is never retried', async () => {
  for (const status of [0, 500, 503, 401, 403]) {
    let calls = 0;
    const read = async () => {
      if (++calls === 1) throw Object.assign(new Error('failure'), { status });
      return 'profile';
    };
    if (status === 401 || status === 403) {
      await assert.rejects(loadAccountAccess(read));
      assert.equal(calls, 1);
    } else {
      assert.equal(await loadAccountAccess(read), 'profile');
      assert.equal(calls, 2);
    }
  }
});

test('timeout retries with a fresh signal; company switch cancels without retry', async () => {
  let calls = 0;
  assert.equal(await loadAccountAccess(async signal => {
    if (++calls === 2) { assert.equal(signal.aborted, false); return 'recovered'; }
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  }, { timeoutMs: 5 }), 'recovered');
  const controller = new AbortController();
  calls = 0;
  await assert.rejects(loadAccountAccess(async () => {
    calls++;
    controller.abort();
    throw controller.signal.reason;
  }, { signal: controller.signal }));
  assert.equal(calls, 1);
});
