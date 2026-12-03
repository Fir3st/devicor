import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const source = (await readFile(new URL('../iphone-fp.js', import.meta.url), 'utf8'))
  .replace('export async function', 'async function') + '\nfpIssueProbe';

function probeWithClock(stepMs) {
  let time = 0;
  return runInNewContext(source, {
    performance: { now: () => (time += stepMs) },
    setTimeout: queueMicrotask,
  })();
}

test('FP probe runs both real Wasm arithmetic kernels and normalizes unequal work', async () => {
  const result = await probeWithClock(4);
  assert.equal(result?.ratio, 8);
  assert.equal(result.pairs.length, 4);
});

test('FP probe discards unmeasurable pairs and expired work', async () => {
  assert.equal(await probeWithClock(0), null);
  assert.equal(await probeWithClock(5), null);
});
