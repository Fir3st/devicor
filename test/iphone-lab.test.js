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
