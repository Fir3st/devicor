// Instruction timing is corroboration, not a standalone chip ID.
const additions = 48;
const parallelLanes = 12;
const parallelFactor = 8;

function sized(bytes) {
  const length = [];
  for (let n = bytes.length; ; n >>>= 7) {
    length.push((n & 127) | (n > 127 ? 128 : 0));
    if (n <= 127) return [...length, ...bytes];
  }
}

// (iterations: i32, increment: f64) → f64. Exactly 48 additions per
// iteration in both kernels; only the number of independent chains changes.
function kernel(lanes) {
  const code = [1, lanes, 0x7c]; // One local declaration: lanes × f64.
  const get = index => [0x20, index];
  const set = index => [0x21, index];
  for (let i = 0; i < lanes; i++) code.push(0x41, i + 1, 0xb7, ...set(i + 2)); // seed = f64(i+1)
  code.push(0x03, 0x40); // loop (empty block signature)
  for (let i = 0; i < additions; i++) {
    const lane = 2 + i % lanes;
    code.push(...get(lane), ...get(1), 0xa0, ...set(lane)); // lane += increment
  }
  code.push(...get(0), 0x41, 1, 0x6b, 0x22, 0, 0x0d, 0, 0x0b); // if (--iterations) continue
  code.push(...get(2));
  for (let i = 1; i < lanes; i++) code.push(...get(i + 2), 0xa0);
  return sized([...code, 0x0b]);
}

export async function fpIssueProbe(shouldContinue = () => true) {
  if (typeof globalThis.WebAssembly?.instantiate !== 'function' || globalThis.document?.hidden) return null;
  const started = performance.now();
  const elapsed = () => performance.now() - started;
  const active = () => shouldContinue() && !globalThis.document?.hidden && elapsed() < 180;
  const section = (type, bytes) => [type, ...sized(bytes)];
  try {
    const { instance } = await WebAssembly.instantiate(Uint8Array.from([
      0, 97, 115, 109, 1, 0, 0, 0,
      ...section(1, [1, 0x60, 2, 0x7f, 0x7c, 1, 0x7c]), // One signature.
      ...section(3, [2, 0, 0]), // Two functions of that signature.
      ...section(7, [2, 1, 115, 0, 0, 1, 112, 0, 1]), // Exports s (serial) and p (parallel).
      ...section(10, [2, ...kernel(1), ...kernel(parallelLanes)]),
    ]));
    const { s, p } = instance.exports;
    function measure(fn, lanes, n, increment) {
      if (!active()) throw Error('Interrupted');
      const expected = lanes * (lanes + 1) / 2 + additions * n * increment;
      const start = performance.now();
      const actual = fn(n, increment);
      const ms = performance.now() - start;
      if (actual !== expected || !active()) throw Error('Invalid sample');
      return ms;
    }
    const count = 160_000;
    measure(s, 1, count, -0.125);
    measure(p, parallelLanes, count * parallelFactor, -0.125);

    const pairs = [];
    for (let i = 0; i < 4; i++) {
      const serialFirst = i % 2 === 0 ? measure(s, 1, count, 0.125) : null;
      const parallelMs = measure(p, parallelLanes, count * parallelFactor, 0.125);
      const serialMs = serialFirst ?? measure(s, 1, count, 0.125);
      if (serialMs < 3 || parallelMs < 3) return null; // Reject coarse/zero reading pairs.
      pairs.push({ serialMs, parallelMs });
      if (i < 3) await new Promise(resolve => setTimeout(resolve, 0));
    }
    const ratio = parallelFactor * pairs.reduce((sum, p) => sum + p.serialMs, 0) /
      pairs.reduce((sum, p) => sum + p.parallelMs, 0);
    return active() ? { ratio, pairs, elapsedMs: elapsed() } : null;
  } catch { return null; }
}
