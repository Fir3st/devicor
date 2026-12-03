import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const html = await readFile(new URL('../tools/research/iphone-lab.html', import.meta.url), 'utf8');
// Run the actual scoring code from the standalone lab without a browser or codecs.
const verifyVideoLuma = runInNewContext(html.slice(html.indexOf('  const coarseLuma'),
  html.indexOf('  async function videoLuma')) + '\nverifyVideoLuma');

for (const { name, values, depth, range, tenBitInput, coarse, fine } of [
  { name: '8-bit control preserves the test bars', values: [32, 80, 144, 208], depth: 8, range: false, coarse: true, fine: false },
  { name: 'full-range NV12 codes are valid coarse readback', values: [19, 75, 149, 224], depth: 8, range: true, coarse: true, fine: false },
  { name: 'fractional averages of 8-bit output do not prove fine precision', values: [18.5, 74.5, 149, 223.5, 55.75, 56.75, 149, 149.75],
    depth: 8, range: true, tenBitInput: true, coarse: true, fine: false },
  { name: 'full-range metadata cannot certify unchanged limited-range codes', values: [32, 80, 144, 208],
    depth: 8, range: true, coarse: false, fine: false },
  { name: '10-bit output retains both within-bin pairs', values: [128, 320, 576, 832, 256, 259, 576, 579],
    depth: 10, range: false, tenBitInput: true, coarse: true, fine: true },
  { name: '10-bit container does not rescue missing low bits', values: [128, 320, 576, 832, 256, 256, 576, 576],
    depth: 10, range: false, tenBitInput: true, coarse: true, fine: false },
  { name: 'range conversion is not proof of fine fidelity', values: [75, 299, 598, 897, 256, 259, 576, 579],
    depth: 10, range: true, tenBitInput: true, coarse: true, fine: false },
  { name: 'unreported luma range does not qualify', values: [32, 80, 144, 208], depth: 8, range: null, coarse: false, fine: false },
]) {
  test(`video precision lab: ${name}`, () => {
    const result = verifyVideoLuma(values, depth, range, tenBitInput);
    assert.equal(result.coarseVerified, coarse);
    assert.equal(result.fineVerified, fine);
  });
}

const verifyPlaybackPixels = runInNewContext(html.slice(html.indexOf('  function verifyPlaybackPixels'),
  html.indexOf('  async function playbackDecode')) + '\nverifyPlaybackPixels');
const proResPixels = [[30, 32, 30, 255], [220, 220, 220, 255], [109, 109, 109, 255], [251, 251, 251, 255]];

test('playback verification accepts decoded colors from the physical 13 mini', () => {
  assert.equal(verifyPlaybackPixels(proResPixels), true);
});

test('playback verification rejects a transparent image even if the RGB channels match', () => {
  assert.equal(verifyPlaybackPixels(proResPixels.map(([r, g, b]) => [r, g, b, 0])), false);
});

test('playback verification rejects a misplaced quadrant or an incomplete frame', () => {
  const [a, b, c, d] = proResPixels;
  assert.equal(verifyPlaybackPixels([a, c, b, d]), false);
  assert.equal(verifyPlaybackPixels([a, b, c]), false);
});

const shortWork = html.slice(html.indexOf('  function bounded('), html.indexOf('  async function cutoutGeometry')) +
  html.slice(html.indexOf('  async function encoderWork('), html.indexOf('  // Four wide bars')) + '\nencoderWork';

async function shortVideo({ flushMs = 30, unexpectedNAL = false, hevcOnly = false } = {}) {
  let now = 0;
  const stages = [];
  const measure = runInNewContext(shortWork, {
    document: { hidden: false }, performance: { now: () => now }, setTimeout: () => 1, clearTimeout() {},
    VideoFrame: class {
      constructor(_data, { timestamp }) { this.timestamp = timestamp; }
      close() {}
    },
    VideoEncoder: class {
      constructor({ output }) { this.output = output; this.state = 'unconfigured'; this.frames = []; }
      configure(options) { this.options = options; this.state = 'configured'; }
      encode(frame, { keyFrame }) { this.frames.push([frame.timestamp, keyFrame]); }
      async flush() {
        now += flushMs;
        stages.push([this.options.codec, this.options.latencyMode, this.frames.length]);
        const hevc = this.options.codec.startsWith('hvc1');
        const description = new Uint8Array(hevc ? 22 : 5);
        description.set(hevc ? [1, 1] : [1, 66, 192, 12]);
        description[description.length - 1] = 3;
        for (const [timestamp, isKey] of this.frames) {
          const nal = hevc ? [isKey ? 40 : unexpectedNAL ? 4 : 2, 1] : [isKey ? 5 : 1, 4];
          this.output({ timestamp, type: isKey ? 'key' : 'delta', byteLength: 6,
            copyTo: output => output.set([0, 0, 0, 2, ...nal]) }, { decoderConfig: { description } });
        }
      }
      close() { this.state = 'closed'; }
    },
  });
  return { stages, report: JSON.parse(JSON.stringify(await measure(hevcOnly ? 'hevc-only' : 'short'))) };
}

test('five-frame lab reports both complete realtime sequences', async () => {
  const { stages, report } = await shortVideo();
  assert.deepEqual(stages, [['avc1.42001e', 'realtime', 5], ['hvc1.1.6.L93.B0', 'realtime', 5]]);
  assert.deepEqual(report.rows.map(row => row.units), [
    [[[5, 2]], [[1, 2]], [[1, 2]], [[1, 2]], [[1, 2]]],
    [[[20, 2]], [[1, 2]], [[1, 2]], [[1, 2]], [[1, 2]]],
  ]);
});

test('HEVC-only lab runs five frames and does not start the H.264 stage', async () => {
  const { stages, report } = await shortVideo({ hevcOnly: true });
  assert.deepEqual(stages, [['hvc1.1.6.L93.B0', 'realtime', 5]]);
  assert.deepEqual(report.rows.map(row => row.units), [[[[20, 2]], [[1, 2]], [[1, 2]], [[1, 2]], [[1, 2]]]]);
});

test('five-frame lab rejects a completed encode beyond the shared deadline', async () => {
  const { report } = await shortVideo({ flushMs: 91 });
  assert.equal(report.rows[0].units.length, 5);
  assert.equal(report.rows[1].error, 'timeout');
  assert.equal(report.rows[1].units, undefined);
});

test('five-frame lab rejects a different HEVC delta NAL type', async () => {
  const { report } = await shortVideo({ unexpectedNAL: true });
  assert.equal(report.rows[1].error, 'unexpected profile or coded frame');
  assert.equal(report.rows[1].units, undefined);
});
