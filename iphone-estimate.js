import { appleChip, boundedProbe, safariVersion, webGLRenderer } from './signals.js';
import { fpIssueProbe } from './iphone-fp.js';

const AVC = 'video/mp4; codecs="avc1.42E01E"';
const PRORES_MP4 = 'video/mp4; codecs="ap4x"';
const PRORES_MOV = 'video/quicktime; codecs="ap4x"';
const VP9 = 'video/webm; codecs="vp09.00.10.08"';
const AV1_MP4 = 'video/mp4; codecs="av01.0.04M.08"';
const AV1_WEBM = 'video/webm; codecs="av01.0.04M.08"';
const PROBE_MS = 180;
// Historic WebGL renderer names are GPU families, not unique SoC names.
const legacyIPhoneGPUs = new Map([
  ['PowerVR SGX 535', ['A4', 'Samsung S5L8920']],
  ['PowerVR SGX 543', ['A5', 'A6']],
  ['PowerVR G6430', ['A7']],
  ['PowerVR GT 7600', ['A9']],
  ['PowerVR GT7600', ['A9']],
]);
// Apple’s display compatibility table lists the A9 and earlier iPhones as sRGB.
const legacySRGB = /^(?:A[4-9]|Samsung S5L\d+)$/;
// ANGLE's Metal backend enables ASTC HDR on Apple6 (A13) and later.
const preASTCHDR = /^(?:A(?:[4-9]|1[0-2])|Samsung S5L\d+)$/;
const knownASTCHDR = /^A(?:1[3-9]|20)(?: Pro)?$/;
// Apple's Metal feature tables list 8× MSAA starting with Apple10 (A19).
const preMSAA8 = /^A1[3-8](?: Pro)?$/;
const knownMSAA8 = /^A(?:19|20)(?: Pro)?$/;

function withAppleWebGL2(measure) {
  let gl;
  try {
    const canvas = globalThis.document?.createElement('canvas');
    if (!canvas) return null;
    canvas.width = canvas.height = 2;
    gl = canvas.getContext('webgl2', { antialias: false, failIfMajorPerformanceCaveat: true });
    const debug = gl?.getExtension('WEBGL_debug_renderer_info');
    const renderer = debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL);
    if (renderer !== 'Apple GPU' && !appleChip(renderer)) return null;
    return measure(gl);
  } catch { return null; }
  finally {
    try { gl?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* Context already lost. */ }
  }
}

function webGLASTCProfile() {
  return withAppleWebGL2(gl => {
    const profiles = gl.getExtension('WEBGL_compressed_texture_astc')?.getSupportedProfiles?.();
    if (!Array.isArray(profiles) || !profiles.includes('ldr')) return null;
    return profiles.includes('hdr') ? 'hdr' : profiles.length === 1 ? 'ldr' : null;
  });
}

// Apple7 is the first Metal family with native RG32Float multisampling.
// Apple7/8 do not necessarily support resolving that format to one sample.
function webGLRG32FSamples() {
  return withAppleWebGL2(gl => {
    if (!gl.getExtension('EXT_color_buffer_float') ||
        !gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RG32F, gl.SAMPLES)?.includes(4)) return null;
    const frame = gl.createFramebuffer(), color = gl.createRenderbuffer();
    if (!frame || !color) return null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.bindRenderbuffer(gl.RENDERBUFFER, color);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.RG32F, 2, 2);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE ||
        gl.getRenderbufferParameter(gl.RENDERBUFFER, gl.RENDERBUFFER_SAMPLES) !== 4) return null;
    gl.clearBufferfv(gl.COLOR, 0, [0.25, 0.5, 0, 1]);
    gl.finish();
    return gl.getError() === gl.NO_ERROR && !gl.isContextLost() ? 4 : null;
  });
}

function colorSamples(gl) {
  const counts = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA8, gl.SAMPLES);
  if (!counts?.includes(4)) return null;
  const samples = counts.includes(8) ? 8 : 4;
  const source = gl.createFramebuffer(), sourceColor = gl.createRenderbuffer();
  const target = gl.createFramebuffer(), targetColor = gl.createRenderbuffer();
  if (!source || !sourceColor || !target || !targetColor) return null;
  for (const [frame, color, count] of [[source, sourceColor, samples], [target, targetColor, 0]]) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.bindRenderbuffer(gl.RENDERBUFFER, color);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, count, gl.RGBA8, 2, 2);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
    if (gl.getRenderbufferParameter(gl.RENDERBUFFER, gl.RENDERBUFFER_SAMPLES) !== count ||
        gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return null;
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, source);
  gl.clearColor(1, 0, 1, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target);
  gl.blitFramebuffer(0, 0, 2, 2, 0, 0, 2, 2, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  const pixel = new Uint8Array(4);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return gl.getError() === gl.NO_ERROR && pixel.every((value, i) => value === (i === 1 ? 0 : 255)) ? samples : null;
}

// Paired output observations from the same synthetic stimulus, not chip IDs.
// See tools/research/apple-methodology.md for controls.
const videoPatterns = [
  ['A14', [5855, 311, 286, 339, 265, 190, 254, 290], [
    [4097, 411, 406, 582, 2165, 300, 416, 803],
    [4097, 352, 483, 615, 2139, 292, 382, 1004],
    [4245, 520, 451, 606, 2216, 334, 450, 894],
  ]],
  ['A15', [5855, 268, 316, 359, 254, 186, 269, 318], [[4110, 268, 415, 423, 1940, 231, 448, 1049]]],
  ['A15', [5855, 268, 260, 316, 254, 232, 275, 345], [[4110, 272, 419, 427, 2098, 231, 294, 553]]],
];
const videoModels = new Set(['iPhone 12 Pro Max', 'iPhone 13 Pro Max', 'iPhone 14 Plus']);
const models390 = new Set(['iPhone 12', 'iPhone 12 Pro', 'iPhone 13', 'iPhone 13 Pro', 'iPhone 14']);
const videoChips375 = new Map([
  ['iPhone 12 mini', 'A14'], ['iPhone 12 Pro Max', 'A14'],
  ['iPhone 13 mini', 'A15'], ['iPhone 13 Pro Max', 'A15'], ['iPhone 14 Plus', 'A15'],
  ['iPhone 14 Pro Max', 'A16'], ['iPhone 15 Plus', 'A16'],
]);
let pendingVideoEncode;
let pendingJoint375;
const videoTimeout = Symbol('video encoder timeout');

const a14MiniPair = new Set(['iPhone 12 Pro Max', 'iPhone 12 mini']);
const shortAVC = [[5855, 311, 261, 291, 227], [5855, 311, 286, 339, 265]];
const shortHEVC = [4097, 352, 483, 615, 2139];
const sameSlices = (actual, expected) => Array.isArray(actual) && actual.length === expected.length &&
  expected.every((length, i) => actual[i] === length);
const shortAVCMatches = actual => shortAVC.some(expected => sameSlices(actual, expected));

function verifiedJoint375(observation) {
  if (!observation) return false;
  const { video, fp, elapsedMs } = observation;
  // Conservative inner band of the sampled A14 CPU ratios. A15/A16 can
  // also be in this band, so both full codec vectors must match as well.
  return Number.isFinite(elapsedMs) && elapsedMs > 0 && elapsedMs < PROBE_MS &&
    Number.isFinite(fp?.ratio) && fp.ratio >= 11 && fp.ratio <= 13.5 &&
    video?.hevcIdr === shortHEVC[0] && sameSlices(video.hevcSlices, shortHEVC) && shortAVCMatches(video.avcSlices);
}

function videoPattern(slices) {
  return Array.isArray(slices) && videoPatterns.find(([, avc]) => slices.length === avc.length &&
    avc.every((length, index) => slices[index] === length));
}

function fullVideoMatch(observation) {
  const pattern = videoPattern(observation?.avcSlices);
  if (!pattern || !Array.isArray(observation.hevcSlices)) return null;
  const [chip, , signatures] = pattern;
  return signatures.some(slices => observation.hevcIdr === slices[0] && observation.hevcSlices.length === slices.length &&
    slices.every((length, i) => observation.hevcSlices[i] === length)) ? chip : null;
}

function videoCohort428(matches) {
  return matches.length === videoModels.size && matches.every(m => m.distance === 0 && m.mode === 'standard' &&
    videoModels.has(m.name) && m.profile.chip === (m.name === 'iPhone 12 Pro Max' ? 'A14' : 'A15'));
}

function codedSliceSize(chunk, hevc, key) {
  if (chunk.type !== (key ? 'key' : 'delta') || chunk.byteLength < 5 || chunk.byteLength > 16_384) return null;
  const data = new Uint8Array(chunk.byteLength);
  chunk.copyTo(data);
  const view = new DataView(data.buffer);
  let slice = null;
  for (let offset = 0; offset < data.length;) {
    if (offset + 4 >= data.length) return null;
    const length = view.getUint32(offset);
    offset += 4;
    if (length < (hevc ? 2 : 1) || offset + length > data.length) return null;
    const type = hevc ? (data[offset] >> 1) & 63 : data[offset] & 31;
    const supplemental = hevc ? type === 39 || type === 40 : type === 6;
    if (!supplemental) {
      if (slice !== null || type !== (key ? (hevc ? 20 : 5) : 1)) return null;
      slice = length;
    }
    offset += length;
  }
  return slice;
}

async function observeVideoEncode(doc, short = false) {
  const start = performance.now();
  let encoder, cancelled = false;
  function stop() {
    cancelled = true;
    if (encoder && encoder.state !== 'closed') encoder.close();
  }
  async function encode(hevc) {
    const width = 128, height = 96, frames = short ? 5 : 8;
    const timestamps = Array.from({ length: frames }, (_, i) => Math.round(i * 1e6 / 30));
    const slices = new Map();
    let header, invalid = false;
    encoder = new VideoEncoder({
      output(chunk, metadata) {
        if (cancelled || invalid) return;
        const description = metadata?.decoderConfig?.description;
        if (description) header = new Uint8Array(description);
        if (!timestamps.includes(chunk.timestamp) || slices.has(chunk.timestamp)) { invalid = true; return; }
        try { slices.set(chunk.timestamp, codedSliceSize(chunk, hevc, chunk.timestamp === 0)); }
        catch { invalid = true; }
      },
      error() { invalid = true; },
    });
    try {
      encoder.configure({ codec: hevc ? 'hvc1.1.6.L93.B0' : 'avc1.42001e', width, height, bitrate: 350_000, framerate: 30,
        latencyMode: 'realtime', hardwareAcceleration: 'prefer-hardware',
        ...(hevc ? { hevc: { format: 'hevc' } } : { avc: { format: 'avc' } }) });
      const pixels = new Uint8Array(width * height * 3 / 2).fill(128);
      for (let i = 0; i < frames; i++) {
        // Use the same input as the lab's version-1 experiment. No camera or media asset.
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) pixels[y * width + x] = 16 + ((((x + 3 * i) ^ y) * 13) % 220);
        }
        const frame = new VideoFrame(pixels, { format: 'I420', codedWidth: width, codedHeight: height, timestamp: timestamps[i] });
        try { encoder.encode(frame, { keyFrame: i === 0 }); } finally { frame.close(); }
      }
      await encoder.flush();
      if (cancelled || invalid || doc.visibilityState !== 'visible') return null;
      const lengthOffset = hevc ? 21 : 4;
      if (header?.[0] !== 1 || header.length <= lengthOffset || (header[lengthOffset] & 3) !== 3 ||
          (hevc ? (header[1] & 31) !== 1 : header[1] !== 66 || header[2] !== 192 || header[3] !== 12)) return null;
      const ordered = timestamps.map(t => slices.get(t));
      return ordered.every(Number.isFinite) ? ordered : null;
    } finally {
      if (encoder.state !== 'closed') encoder.close();
      encoder = null;
    }
  }
  doc.addEventListener('visibilitychange', stop);
  try {
    const observation = await boundedProbe(async () => {
      const avcSlices = await encode(false);
      if (cancelled) return null;
      if (performance.now() - start >= PROBE_MS) return videoTimeout;
      if (!(short ? shortAVCMatches(avcSlices) : videoPattern(avcSlices))) return null;
      const hevc = await encode(true);
      if (cancelled) return null;
      if (performance.now() - start >= PROBE_MS) return videoTimeout;
      return hevc ? { avcSlices, hevcIdr: hevc[0], hevcSlices: hevc } : null;
    }, videoTimeout);
    return observation === videoTimeout && (short || cancelled) ? null : observation;
  } finally {
    stop();
    doc.removeEventListener('visibilitychange', stop);
  }
}

function videoEncodeEvidence() {
  const doc = globalThis.document;
  if (!globalThis.VideoEncoder || !globalThis.VideoFrame || doc?.visibilityState !== 'visible' || globalThis.top !== globalThis) return null;
  pendingVideoEncode ??= (async () => {
    let observation = await observeVideoEncode(doc);
    // The previous encoder has closed. Retry a deadline, not a bad signature.
    if (observation === videoTimeout && doc.visibilityState === 'visible') observation = await observeVideoEncode(doc);
    return observation === videoTimeout ? null : observation;
  })().finally(() => { pendingVideoEncode = null; });
  return pendingVideoEncode;
}

function joint375Evidence() {
  const doc = globalThis.document;
  if (!globalThis.VideoEncoder || !globalThis.VideoFrame || !globalThis.WebAssembly?.instantiate ||
      doc?.visibilityState !== 'visible' || globalThis.top !== globalThis) return null;
  pendingJoint375 ??= (async () => {
    const started = performance.now();
    let interrupted = false;
    const interrupt = () => { interrupted = true; };
    const active = () => !interrupted && performance.now() - started < PROBE_MS;
    doc.addEventListener('visibilitychange', interrupt);
    try {
      return await boundedProbe(async () => {
        const [video, fp] = await Promise.all([observeVideoEncode(doc, true), fpIssueProbe(active)]);
        return active() && video && fp ? { video, fp, elapsedMs: performance.now() - started } : null;
      });
    } finally {
      interrupt();
      doc.removeEventListener('visibilitychange', interrupt);
    }
  })().finally(() => { pendingJoint375 = null; });
  return pendingJoint375;
}

export function phoneDisplay({ width, height, dpr }) {
  if (![width, height, dpr].every(n => Number.isFinite(n) && n > 0)) return null;
  const short = Math.min(width, height), long = Math.max(width, height);
  return short >= 250 && short <= 750 && long <= 1200 && dpr >= 1 && dpr <= 4
    ? [short, long, dpr] : null;
}

export const firstIPhoneBuild = / Mobile\/(?:1A543a|1C25|1C28|3A109a|3B48b|4A93|4A102)(?=\s|$)/;

function iPhoneOSVersion(ua) {
  const reported = /\bCPU iPhone OS (\d+)(?:[_.](\d+)(?:[_.](\d+))?)? like Mac OS X[;)]/i.exec(ua);
  if (reported) {
    const [, major, minor, patch] = reported;
    // Modern iPhone UAs can freeze at 18.6/18.7. They establish a floor, not the current OS.
    if (+major === 18 && +minor >= 6 && patch == null) return { minimumMajor: 18 };
    return { major: +major, minor: minor == null ? null : +minor, patch: patch == null ? null : +patch,
      release: reported.slice(1).filter(part => part != null).join('_') };
  }
  // The original firmware omits an OS token but exposes a handset-specific build ID.
  return /\(iPhone; (?:U; )?CPU like Mac OS X[;)]/.test(ua) && firstIPhoneBuild.test(ua) ? { major: 1 } : null;
}

function iPadOSVersion(ua) {
  const safari = safariVersion(ua);
  if (safari?.major >= 26) return safari;
  const reported = /\bCPU (?:iPad )?OS (\d+)(?:[_.](\d+))?/i.exec(ua);
  if (reported) {
    if (+reported[1] === 18 && +reported[2] >= 6 && safari?.major !== 18) return null;
    return { major: +reported[1], minor: reported[2] === undefined ? null : +reported[2] };
  }
  // This is reached only for a mobile profile. Older minor versions of Safari and the OS can differ.
  return safari?.major >= 13 && safari.major <= 18 && /\bMacintosh\b/.test(ua) ? { major: safari.major, minor: null } : null;
}

// Some legacy releases were distributed only to phones that could not
// upgrade. These are OS builds, not the unrelated Safari Version token.
function maintenanceChips(version) {
  if (version?.major === 12 && version.minor === 5) return ['A7', 'A8']; // Apple 103049
  if (version?.major === 15 && version.minor === 8) return ['A9', 'A10']; // Apple 109032
  if (version?.major === 16 && version.minor === 7 && version.patch >= 3) return ['A11']; // Apple 120301
  return null;
}

// Retail iPhone restore/OTA cohorts. Match the complete OS token: an
// adjacent public release can support many more phones (see apple-methodology.md).
const ios43Models = new Set(['iPhone 3GS', 'iPhone 4']);
const ios70Models = new Set(['iPhone 5c', 'iPhone 5s']);
const ios187A12Models = new Set(['iPhone XR', 'iPhone XS', 'iPhone XS Max']);
const distributionModels = new Map([
  ...['4_3', '4_3_1', '4_3_2', '4_3_3', '4_3_4', '4_3_5'].map(release => [release, ios43Models]),
  ['6_1_6', new Set(['iPhone 3GS'])],
  ['7_0_1', ios70Models],
  ['7_0_5', ios70Models],
  ['9_3_6', new Set(['iPhone 4S'])],
  // Apple's 14G61 restore image lists both GSM/CDMA variants of 5 and 5c;
  // the OTA list alone is narrower. Retain the whole restore cohort.
  ['10_3_4', new Set(['iPhone 5', 'iPhone 5c'])],
  ['12_3_2', new Set(['iPhone 8 Plus'])],
  ['14_2_1', new Set(['iPhone 12 mini', 'iPhone 12', 'iPhone 12 Pro', 'iPhone 12 Pro Max'])],
  ['16_0_1', new Set(['iPhone 14', 'iPhone 14 Plus', 'iPhone 14 Pro', 'iPhone 14 Pro Max'])],
  // Apple expanded 18.7.7 and 18.7.8 to newer iPhones. Their version
  // alone cannot establish the A12 cohort, nor can a future patch.
  ...[3, 4, 5, 6, 9, 10, 11, 12].map(patch => [`18_7_${patch}`, ios187A12Models]),
]);
export const iPhoneFirmwareReleases = [...distributionModels.keys()];

function mobileGPU() {
  const gpu = globalThis.navigator?.gpu;
  if (!gpu?.requestAdapter) return null;
  return boundedProbe(async () => {
    const adapter = await gpu.requestAdapter();
    // A redacted or fallback adapter can't reliably establish that the
    // hardware lacks BC support. Only verified hardware can be timed.
    if (adapter?.info?.vendor !== 'apple' || adapter.info.isFallbackAdapter || adapter.isFallbackAdapter ||
        !adapter.features?.has('texture-compression-astc')) return null;
    const hardware = adapter.info.isFallbackAdapter === false || adapter.isFallbackAdapter === false;
    return { bc: adapter.features.has('texture-compression-bc'),
      subgroups: hardware && adapter.features.has('subgroups'), hardwareAdapter: hardware ? adapter : null };
  });
}

const memoryProbeBytes = 32 * 1024 * 1024;
const memoryProbeBudgetMs = 350;
const memoryProbeBatchSize = 16;
const proLayoutChips = new Set(['A18 Pro', 'A19', 'A19 Pro', 'A20 Pro']);
let pendingMemoryProbe;

async function measureMemoryBatches(adapter, keepDevice, active) {
  const { GPUBufferUsage: usage, GPUMapMode: mode } = globalThis;
  const device = await adapter.requestDevice();
  if (!keepDevice(device)) return null;
  const filters = ['validation', 'out-of-memory', 'internal'];
  for (const filter of filters) device.pushErrorScope(filter);
  const source = device.createBuffer({ size: memoryProbeBytes, usage: usage.STORAGE, mappedAtCreation: true });
  const target = device.createBuffer({ size: memoryProbeBytes, usage: usage.STORAGE | usage.COPY_SRC });
  const readback = device.createBuffer({ size: 4, usage: usage.COPY_DST | usage.MAP_READ });
  const input = new Uint32Array(source.getMappedRange());
  for (let i = 0; i < input.length; i++) input[i] = Math.imul(i + 1, 2654435761);
  source.unmap();
  if (!active()) return null;

  const module = device.createShaderModule({ code: `
    @group(0) @binding(0) var<storage, read> src: array<vec4u>;
    @group(0) @binding(1) var<storage, read_write> dst: array<vec4u>;
    @compute @workgroup_size(128) fn main(@builtin(global_invocation_id) id: vec3u) {
      dst[id.x] = src[id.x] ^ vec4u(id.x);
    }` });
  const pipeline = await device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'main' } });
  if (!active()) return null;
  const bind = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
    { binding: 0, resource: { buffer: source } }, { binding: 1, resource: { buffer: target } },
  ] });
  const vectors = memoryProbeBytes / 16; // vec4<u32>, 16 bytes each.
  function batch(count) {
    const commands = device.createCommandEncoder();
    for (let i = 0; i < count; i++) {
      const pass = commands.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bind);
      pass.dispatchWorkgroups(vectors / 128);
      pass.end();
    }
    return commands.finish();
  }

  const queue = device.queue;
  queue.submit([batch(memoryProbeBatchSize)]); // Discard the first, cold batch.
  await queue.onSubmittedWorkDone();
  const samples = [];
  for (let i = 0; i < 3; i++) {
    if (!active()) return null;
    queue.submit([batch(3)]);
    await queue.onSubmittedWorkDone();
    if (!active()) return null;
    const work = batch(memoryProbeBatchSize);
    if (!active()) return null;
    const start = performance.now();
    queue.submit([work]);
    await queue.onSubmittedWorkDone();
    samples.push(performance.now() - start);
  }
  if (!active()) return null;

  // Verify a full-sized write, rather than accepting a failed or empty pass.
  const last = vectors - 1;
  const read = device.createCommandEncoder();
  read.copyBufferToBuffer(target, last * 16, readback, 0, 4);
  queue.submit([read.finish()]);
  await readback.mapAsync(mode.READ);
  if (!active()) return null;
  const value = new Uint32Array(readback.getMappedRange())[0];
  readback.unmap();
  const errors = await Promise.all(filters.map(() => device.popErrorScope()));
  if (errors.some(Boolean) || value !== ((Math.imul(last * 4 + 1, 2654435761) ^ last) >>> 0) ||
      !samples.every(ms => Number.isFinite(ms) && ms > 0) || !active()) return null;
  return samples;
}

async function boundedGPUWork(adapter, doc, measure, budget) {
  let device, timeout, stopped = false, stop;
  const deadline = performance.now() + budget;
  const active = () => !stopped && doc.visibilityState === 'visible' && performance.now() < deadline;
  const keepDevice = candidate => {
    if (!active()) { candidate.destroy(); return false; }
    device = candidate;
    return true;
  };
  const cancel = new Promise(resolve => {
    stop = () => { stopped = true; resolve(null); };
    timeout = setTimeout(stop, budget);
    doc.addEventListener('visibilitychange', stop);
  });
  try { return await Promise.race([cancel, measure(adapter, keepDevice, active)]); }
  catch { return null; }
  finally {
    stopped = true;
    clearTimeout(timeout);
    doc.removeEventListener('visibilitychange', stop);
    device?.destroy();
  }
}

function gpuMemorySamples(adapter) {
  const doc = globalThis.document;
  if (!adapter?.requestDevice || !globalThis.GPUBufferUsage || !globalThis.GPUMapMode ||
      doc?.visibilityState !== 'visible' || globalThis.top !== globalThis) return null;
  // Two callers must not benchmark the same memory bus at once.
  pendingMemoryProbe ??= boundedGPUWork(adapter, doc, measureMemoryBatches, memoryProbeBudgetMs).finally(() => { pendingMemoryProbe = null; });
  return pendingMemoryProbe;
}

const workgroupCounts = [16, 17, 20, 21];
const pressureCounts = [16, 24, 28, 32, 36, 40, 44, 48, 56, 64];
const pressureModels = new Map([
  [32, ['iPhone 16 Pro', 'A18 Pro']], [36, ['iPhone 17', 'A19']],
  [44, ['iPhone 17 Pro', 'A19 Pro']], [56, ['iPhone 18 Pro', 'A20 Pro']],
]);
const pressureProfiles = new Map(pressureModels.values());
let pendingWorkgroups;
let pendingPressure;

function workgroupConsensus(us) {
  const rounds = us?.[workgroupCounts[0]]?.length;
  if ((rounds !== 3 && rounds !== 5) || !workgroupCounts.every(n => Array.isArray(us[n]) && us[n].length === rounds)) return null;
  const jump = r => r >= 1.6 && r <= 2.3, flat = r => r >= .85 && r <= 1.2;
  let at17 = 0, at21 = 0;
  for (let i = 0; i < rounds; i++) {
    if (!workgroupCounts.every(n => Number.isFinite(us[n][i]) && us[n][i] > 0)) return null;
    const r17 = us[17][i] / us[16][i], r21 = us[21][i] / us[20][i];
    if (jump(r17) && flat(r21)) at17++;
    if (flat(r17) && jump(r21)) at21++;
  }
  const majority = Math.floor(rounds / 2) + 1;
  return {
    step: at17 >= majority && !at21 ? 17 : at21 >= majority && !at17 ? 21 : null,
    // Both extra rounds must agree with the lone usable round to make 3/5.
    retry: rounds === 3 && at17 + at21 === 1,
  };
}

function pressureBoundary(trials) {
  if (!Array.isArray(trials) || trials.length !== 4) return null;
  for (const trial of trials) {
    if (!Array.isArray(trial) || trial.length !== pressureCounts.length) return null;
    for (const row of trial) {
      if (!Array.isArray(row) || row.length !== 3 || ![0, 1, 2].every(i => Number.isFinite(row[i]) && row[i] > 0)) return null;
    }
  }
  // The A18 Pro can have later steps too. Use the first step of both heavy sweeps,
  // not whichever step happens to agree with a candidate.
  const ratios = (trial, i) => trial[i].map((time, j) => time / trial[i - 1][j]);
  const firstStep = trial => pressureCounts.findIndex((_, i) => i > 0 && ratios(trial, i).filter(r => r >= 1.6).length >= 2);
  const i = firstStep(trials[0]);
  if (i < 1 || i !== firstStep(trials[3]) || !pressureModels.has(pressureCounts[i])) return null;
  const heavy = trial => ratios(trial, i).filter(r => r >= 1.6 && r <= 2.3).length >= 2;
  const light = trial => ratios(trial, i).filter(r => r >= .85 && r <= 1.25).length >= 2;
  return heavy(trials[0]) && heavy(trials[3]) && light(trials[1]) && light(trials[2]) ? pressureCounts[i] : null;
}

async function sweepWorkgroups(gpu, active, counts, words, retryNoisy = false) {
  const reversed = counts.slice().reverse(), order = [...counts, ...reversed, ...counts];
  const width = 64, largest = counts[counts.length - 1], stride = (largest * width + 1) * 4, bytes = order.length * 16;
  const shift = 32 - Math.log2(words);
  const queries = gpu.createQuerySet({ type: 'timestamp', count: 2 * order.length });
  const usage = globalThis.GPUBufferUsage;
  const times = gpu.createBuffer({ size: bytes, usage: usage.QUERY_RESOLVE | usage.COPY_SRC });
  const output = gpu.createBuffer({ size: stride, usage: usage.STORAGE | usage.COPY_DST | usage.COPY_SRC });
  const read = gpu.createBuffer({ size: bytes + order.length * stride, usage: usage.MAP_READ | usage.COPY_DST });
  try {
    const module = gpu.createShaderModule({ code: `
    var<workgroup> table: array<u32, ${words}>;
    @group(0) @binding(0) var<storage, read_write> out: array<u32>;
    @compute @workgroup_size(64) fn main(@builtin(local_invocation_index) lane: u32,
        @builtin(global_invocation_id) id: vec3u) {
      for (var j = lane; j < ${words}u; j += 64u) { table[j] = j ^ id.y ^ 1337u; }
      workgroupBarrier();
      var x = id.x + 1u;
      for (var k = 0u; k < 1024u; k++) { x = x * 1664525u + table[x >> ${shift}u]; }
      out[id.x] = x;
    }` });
    const pipeline = await gpu.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'main' } });
    if (!active()) return null;
    const bind = gpu.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: output } }] });
    function dispatch(commands, n, index) {
      const pass = commands.beginComputePass(index === undefined ? {} : { timestampWrites: {
        querySet: queries, beginningOfPassWriteIndex: index * 2, endOfPassWriteIndex: index * 2 + 1 } });
      pass.setPipeline(pipeline); pass.setBindGroup(0, bind); pass.dispatchWorkgroups(n); pass.end();
    }
    const warm = gpu.createCommandEncoder();
    dispatch(warm, largest);
    gpu.queue.submit([warm.finish()]);
    await gpu.queue.onSubmittedWorkDone();
    if (!active()) return null;
    const expected = new Map();
    async function measure(batch) {
      const commands = gpu.createCommandEncoder();
      for (const [i, n] of batch.entries()) {
        commands.clearBuffer(output);
        dispatch(commands, n, i);
        commands.copyBufferToBuffer(output, 0, read, bytes + i * stride, stride);
      }
      commands.resolveQuerySet(queries, 0, 2 * batch.length, times, 0);
      commands.copyBufferToBuffer(times, 0, read, 0, batch.length * 16);
      gpu.queue.submit([commands.finish()]);
      await read.mapAsync(globalThis.GPUMapMode.READ);
      try {
        if (!active()) return null;
        const data = read.getMappedRange(), stamps = new BigUint64Array(data, 0, 2 * batch.length);
        const us = Object.fromEntries(counts.map(n => [n, []]));
        for (const [i, n] of batch.entries()) {
          const values = new Uint32Array(data, bytes + i * stride, stride / 4);
          for (const lane of [0, n * width - 1]) {
            if (!expected.has(lane)) {
              let x = lane + 1;
              for (let k = 0; k < 1024; k++) x = (Math.imul(x, 1664525) + ((x >>> shift) ^ 1337)) >>> 0;
              expected.set(lane, x);
            }
            if (values[lane] !== expected.get(lane)) return null;
          }
          if (values[n * width] !== 0 || stamps[2 * i + 1] <= stamps[2 * i]) return null;
          us[n].push(Number(stamps[2 * i + 1] - stamps[2 * i]) / 1000);
        }
        return active() ? us : null;
      } finally {
        read.unmap();
      }
    }
    const first = await measure(order);
    if (!retryNoisy || !workgroupConsensus(first)?.retry || !active()) return first;
    const rest = await measure([...reversed, ...counts]);
    return rest && Object.fromEntries(counts.map(n => [n, [...first[n], ...rest[n]]]));
  } finally {
    read.destroy(); output.destroy(); times.destroy(); queries.destroy();
  }
}

function workgroupTimes(adapter) {
  const doc = globalThis.document;
  if (!adapter?.features.has('timestamp-query') || doc?.visibilityState !== 'visible' || globalThis.top !== globalThis) return null;
  pendingWorkgroups ??= boundedGPUWork(adapter, doc, async (adapter, keepDevice, active) => {
    const gpu = await adapter.requestDevice({ requiredFeatures: ['timestamp-query'] });
    return keepDevice(gpu) ? sweepWorkgroups(gpu, active, workgroupCounts, 4096, true) : null;
  }, 180).finally(() => { pendingWorkgroups = null; });
  return pendingWorkgroups;
}

function gpuPressureTimes(adapter) {
  const doc = globalThis.document;
  if (!adapter?.features.has('timestamp-query') || !globalThis.GPUBufferUsage || !globalThis.GPUMapMode ||
      doc?.visibilityState !== 'visible' || globalThis.top !== globalThis) return null;
  pendingPressure ??= boundedGPUWork(adapter, doc, async (adapter, keepDevice, active) => {
    const gpu = await adapter.requestDevice({ requiredFeatures: ['timestamp-query'] });
    if (!keepDevice(gpu)) return null;
    const trials = [];
    for (const words of [4096, 2048, 2048, 4096]) {
      if (!active()) return null;
      const us = await sweepWorkgroups(gpu, active, pressureCounts, words);
      if (!us) return null;
      trials.push(pressureCounts.map(n => us[n]));
    }
    return trials;
  }, 350).finally(() => { pendingPressure = null; });
  return pendingPressure;
}

async function av1Support(webkit) {
  try {
    const video = globalThis.document?.createElement('video');
    const av1Mp4 = video?.canPlayType(AVC) === 'probably' ? video.canPlayType(AV1_MP4) : null;
    const av1Webm = video?.canPlayType(VP9) === 'probably' ? video.canPlayType(AV1_WEBM) : null;
    const playback = { av1Mp4, av1Webm };
    // WebKit's WebM path checks AV1 hardware availability. Require a working
    // control for each container so missing container support isn't a codec result.
    if (webkit && av1Webm === 'probably') return { ...playback, av1: true };
    if (webkit && av1Mp4 === '') return { ...playback, av1: false };
    const media = globalThis.navigator?.mediaCapabilities;
    const info = (av1Mp4 === 'probably' || av1Mp4 === 'maybe') && media?.decodingInfo
      ? await boundedProbe(() => media.decodingInfo({ type: 'file', video: {
        contentType: AV1_MP4, width: 640, height: 360, bitrate: 800_000, framerate: 30,
      } })) : null;
    const efficient = info?.supported === true && info.powerEfficient === true;
    const av1Media = info?.supported === false ? 'unsupported' : info?.supported === true
      ? efficient ? 'power-efficient' : 'not-power-efficient' : null;
    // WebKit's AV1 capability check uses VideoToolbox's hardware-accelerated
    // profile flag. A WebM rejection doesn't settle an inconclusive MP4 check.
    return { ...playback, av1: efficient ? true : null, av1Media };
  } catch { return null; }
}

function frameCadence() {
  if (globalThis.document?.visibilityState !== 'visible' || !globalThis.requestAnimationFrame ||
      !globalThis.cancelAnimationFrame) return null;
  return new Promise(resolve => {
    let frame, previous, intervals = 0, quick = 0, elapsed = 0;
    const done = value => {
      clearTimeout(timeout);
      globalThis.cancelAnimationFrame(frame);
      resolve(value);
    };
    const timeout = setTimeout(() => done(null), PROBE_MS);
    function sample(now) {
      if (globalThis.document.visibilityState !== 'visible') return done(null);
      if (previous !== undefined) {
        const delta = now - previous;
        if (delta >= 6 && delta <= 12) quick++;
        elapsed += delta;
        if (++intervals === 8) {
          const frameHz = elapsed > 0 ? Math.round(intervals * 1000 / elapsed) : null;
          return done({ frameHz, fast: quick >= 7 && isFast(frameHz) });
        }
      }
      previous = now;
      frame = globalThis.requestAnimationFrame(sample);
    }
    frame = globalThis.requestAnimationFrame(sample);
  });
}

const isFast = hz => hz >= 85 && hz <= 125;

// Core Animation can advance a native scroll while page rAF is capped at 60.
// Count distinct positions over a sustained interval, not timer wakeups.
function scrollCadence() {
  const doc = globalThis.document;
  if (!doc?.body || doc.visibilityState !== 'visible' || globalThis.top !== globalThis ||
      !globalThis.requestAnimationFrame || !globalThis.cancelAnimationFrame ||
      globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return null;
  const scroller = doc.createElement('div');
  if (!scroller.animate || !scroller.scrollTo) return null;
  scroller.style.cssText = 'position:fixed;top:10px;left:10px;width:16px;height:16px;z-index:9999;' +
    'overflow:auto;transform:translateZ(0);overscroll-behavior:contain;pointer-events:none;opacity:.015';
  scroller.setAttribute('aria-hidden', 'true');
  const content = doc.createElement('div');
  content.style.cssText = 'height:2600px;background:repeating-linear-gradient(#6778b9 0 15px,#fcfcfc 15px 35px)';
  scroller.append(content);

  return new Promise(resolve => {
    const times = [];
    let position = 0, animation, frame, sampler, timeout, peak = null, done = false;
    const onVisibilityChange = () => finish(null);
    function finish(rate) {
      if (done) return;
      done = true;
      clearInterval(sampler);
      clearTimeout(timeout);
      globalThis.cancelAnimationFrame(frame);
      doc.removeEventListener('visibilitychange', onVisibilityChange);
      animation?.cancel();
      scroller.remove();
      resolve(rate);
    }
    function queueRenderingUpdate() { frame = globalThis.requestAnimationFrame(queueRenderingUpdate); }
    try {
      doc.body.append(scroller);
      doc.addEventListener('visibilitychange', onVisibilityChange);
      animation = scroller.animate([{ opacity: .015 }, { opacity: .025 }],
        { duration: 280, iterations: Infinity, direction: 'alternate' });
      queueRenderingUpdate();
      scroller.scrollTo({ top: 2000, behavior: 'smooth' });
      sampler = setInterval(() => {
        const next = scroller.scrollTop;
        if (next <= position) return;
        position = next;
        times.push(performance.now());
        if (times.length < 13) return;
        const span = times[12] - times[0];
        const rate = Math.round(12000 / span);
        peak = Math.max(peak ?? 0, rate);
        const quick = times.slice(1).filter((time, i) => time - times[i] >= 6 && time - times[i] <= 12).length;
        if (rate >= 90 && rate <= 125 && quick >= 9) finish({ rate, fast: true });
        times.shift();
      }, 2);
      timeout = setTimeout(() => finish({ rate: peak, fast: false }), 460);
    } catch { finish(null); }
  });
}

// WebKit's iOS WebPage::screenSizeForFingerprintingProtections returns the first
// fixed size whose width is at least the portrait width, or the largest bucket.
// Match the public grouping independently of the current CSS layout width.
const seScreenBucket = [375, 667];
const screenBuckets = [[320, 568], seScreenBucket, [390, 844], [414, 896]];

function screenBucket(entries, [w, h, dpr], layoutWidth, compatibleOS) {
  if (!Number.isFinite(layoutWidth) || layoutWidth <= 0) return null;
  const bucket = screenBuckets.find(([width, height]) => w === width && h === height);
  if (!bucket) return null;
  if (Math.abs(w - layoutWidth) > 1) return bucket;
  // Width can agree even when WebKit rounded the height, e.g. 375 × 812 @ 2
  // and 375 × 667 @ 2 both report 375 × 667 under the fixed-size mapping.
  const heightCollision = Object.values(entries).some(p => compatibleOS(p) && p.displays.some(([width, height, scale]) =>
    width === w && height !== h && Math.abs(dpr - scale) <= 0.05));
  return heightCollision ? bucket : null;
}

function screenMatches(entries, [w, h, dpr], bucket, layoutWidth) {
  const matches = [];
  for (const [name, profile] of Object.entries(entries)) {
    let best;
    for (const [width, height, scale, mode] of profile.displays) {
      if (Math.abs(dpr - scale) > 0.05) continue;
      if (bucket) {
        const group = screenBuckets.find(([upper]) => width <= upper) ?? screenBuckets.at(-1);
        if (group !== bucket) continue;
        const layoutMatch = width === layoutWidth;
        best = { name, profile, mode, distance: 0, layoutMatch };
        if (layoutMatch) break;
        continue;
      }
      const dx = Math.abs(w - width), dy = Math.abs(h - height);
      if (dx > 1 || dy > 1) continue;
      const distance = dx + dy;
      if (!best || distance < best.distance || (distance === best.distance && mode === 'standard')) {
        best = { name, profile, mode, distance };
      }
    }
    if (best) matches.push(best);
  }
  return matches;
}

export async function estimateAppleMobile(doc, display, signals, probe, order, family) {
  const ua = signals.userAgent;
  const iphone = family === 'iPhone';
  const webkit = /\bAppleWebKit\/[\d.]+/i.test(ua);
  const layout = Array.isArray(signals.layoutViewport) ? signals.layoutViewport : [];
  const [layoutWidth, layoutHeight] = layout;
  const version = iphone ? iPhoneOSVersion(ua) : iPadOSVersion(ua);
  const ios = version?.major ?? null;
  const maintenance = iphone ? maintenanceChips(version) : null;
  const distribution = iphone && distributionModels.get(version?.release);
  const compatibleOS = p => (!p.ios[1] || (ios ?? version?.minimumMajor ?? 0) <= p.ios[1]) &&
    (!ios || (ios >= p.ios[0] && (ios > p.ios[0] || p.minIOSMinor == null || version.minor == null || version.minor >= p.minIOSMinor)));
  const [width, height, dpr] = display;
  const qualifiedLayout = signals.layoutAtUnitScale === true && signals.multipleDisplays !== true;
  const mayRoundScreen = iphone && webkit && (ios == null || ios >= 26);
  // A zoomed iPhone 11 can report the same dimensions and width as an SE.
  const possibleSEBucket = mayRoundScreen && width === 375 && height === 667 && dpr === 2 &&
    Object.values(doc.entries).some(p => compatibleOS(p) && p.displays.some(([w, h, scale]) => w === width && h !== height && scale === dpr));
  const bucket = possibleSEBucket ? seScreenBucket : mayRoundScreen ? screenBucket(doc.entries, display, layoutWidth, compatibleOS) : null;
  let matches = screenMatches(doc.entries, display, bucket, layoutWidth);
  const evidence = [bucket ? 'screen-bucket' : 'screen'];
  let conflict = false;
  const versionLabel = version?.minor == null ? ios?.toString() ?? null
    : `${ios}.${version.minor}${(maintenance || distribution) && version.patch != null ? `.${version.patch}` : ''}`;
  const osObserved = { ios, iosVersion: versionLabel };
  const geometry = bucket ? { screen: display, layoutViewport: [layoutWidth, layoutHeight ?? null] } : {};
  const noMatch = bucket ? { model: null, reason: 'screen-bucket', evidence, observed: { ...osObserved, ...geometry } } : null;
  if (!matches.length) return noMatch;

  function narrow(reason, compatible, strict = false) {
    const next = matches.filter(({ profile, name }) => compatible(profile, name));
    if (!next.length && !strict) { conflict = true; return; }
    if (next.length < matches.length) evidence.push(reason);
    matches = next;
  }

  if (ios || version?.minimumMajor) narrow('ios', compatibleOS, true);
  if (distribution) narrow('ios-distribution', (_, name) => distribution.has(name), true);
  if (maintenance) narrow('ios-maintenance', p => maintenance.includes(p.chip), true);
  if (!matches.length) return noMatch;

  let chip = typeof signals.chip === 'string' && signals.chip.trim();
  let legacyGpu;
  if (!chip && new Set(matches.map(m => m.profile.chip)).size > 1) {
    const renderer = signals.gpuRenderer ?? (probe ? webGLRenderer() : null);
    chip = appleChip(renderer);
    if (!chip && family === 'iPhone' && legacyIPhoneGPUs.has(renderer)) legacyGpu = renderer;
  }
  if (chip) narrow('gpu', p => !p.chip || p.chip.toLowerCase() === chip.toLowerCase(), true);
  if (legacyGpu) narrow('legacy-gpu', p => !p.chip || legacyIPhoneGPUs.get(legacyGpu).includes(p.chip), true);
  if (!matches.length) return noMatch;

  const legacyGamut = iphone && !bucket &&
    signals.multipleDisplays !== true && matches.some(({ profile }) => legacySRGB.test(profile.chip)) &&
    matches.some(({ profile }) => !legacySRGB.test(profile.chip));
  const phoneP3 = legacyGamut ? signals.p3 ?? (probe ? globalThis.matchMedia?.('(color-gamut: p3)')?.matches : null) : null;
  if (phoneP3 === true) narrow('display-p3', p => !legacySRGB.test(p.chip));
  // The iOS 15 branch reads the primary screen's gamut. Require both a
  // working sRGB query and an explicit P3 negative, not an absent media API.
  const phoneSRGB = phoneP3 === false && maintenance && ios === 15 && webkit &&
    (signals.srgb ?? (probe ? globalThis.matchMedia?.('(color-gamut: srgb)')?.matches : null)) === true;
  if (phoneSRGB) narrow('display-srgb', p => legacySRGB.test(p.chip));

  const compareASTC = iphone &&
    matches.some(({ profile }) => preASTCHDR.test(profile.chip)) && matches.some(({ profile }) => knownASTCHDR.test(profile.chip));
  const astcProfile = compareASTC && (signals.astcProfile ?? (probe ? webGLASTCProfile() : null));
  if (astcProfile === 'hdr') narrow('astc-hdr', p => !preASTCHDR.test(p.chip));
  // LDR alone reflects browser support, not the absence of HDR in the GPU.
  // Positive ProRes type support corroborates ASTC HDR in these iOS 15 cohorts.
  const proResOS = ios === 15 && (version.minor === 6 || (version.minor === 7 && (version.patch ?? 0) === 0));
  const proResCohort = iphone && webkit && proResOS && !conflict && !chip && astcProfile === 'hdr' &&
    width === 375 && ((height === 812 && dpr === 3) || (height === 667 && dpr === 2)) &&
    matches.some(({ profile }) => profile.chip === 'A15') &&
    matches.some(({ profile }) => profile.chip !== 'A15');
  let proResType = false;
  if (proResCohort) {
    proResType = signals.proResType === true;
    if (signals.proResType == null && probe) {
      try {
        const video = globalThis.document?.createElement('video');
        proResType = [AVC, PRORES_MP4, PRORES_MOV].every(type => video?.canPlayType?.(type) === 'probably');
      } catch { /* No verified type support. */ }
    }
    if (proResType) narrow('prores-type', p => p.chip !== 'A13' && p.chip !== 'A14');
  }

  const varies = trait => matches.some(m => m.profile[trait] === true) && matches.some(m => m.profile[trait] === false);
  const probeBc = signals.gpuBc == null && new Set(matches.map(({ profile }) => profile.bc ?? null)).size > 1;
  // WebKit exposes subgroups only on Metal 3; its absence can just mean an older browser.
  const probeSubgroups = signals.gpuSubgroups == null && matches.some(({ profile }) => profile.subgroups === false) &&
    matches.some(({ profile }) => profile.subgroups !== false);
  const proLayout = bucket ? bucket[0] === 414 && (layoutWidth === 402 || layoutWidth === 440)
    : layoutWidth === display[0] && ((display[0] === 402 && display[1] === 874) || (display[0] === 440 && display[1] === 956));
  const pressureGeometry = iphone && dpr === 3 && layoutWidth === 402 && qualifiedLayout && !chip &&
    (bucket ? bucket[0] === 414 : width === 402 && height === 874);
  const pressureMatches = bucket ? matches.filter(match => match.layoutMatch) : matches;
  const canCheckPressure = pressureGeometry && pressureMatches.length > 1 && pressureMatches.every(({ name, profile, distance, mode }) =>
    distance === 0 && mode === 'standard' && pressureProfiles.get(name) === profile.chip);
  const canTimeMemory = (probe || signals.gpuMemoryTiming != null) && iphone && proLayout && dpr === 3 && qualifiedLayout && !chip &&
    matches.some(({ profile }) => profile.chip === 'A20 Pro');
  const videoLayout = iphone && qualifiedLayout && dpr === 3 && !chip && !conflict;
  const exact390 = videoLayout && !bucket && width === 390 && height === 844 && layoutWidth === width;
  const exact428 = videoLayout && !bucket && width === 428 && height === 926 && layoutWidth === width;
  const rounded428 = videoLayout && bucket?.[0] === 414 && layoutWidth === 428;
  const miniGeometry = videoLayout && layoutWidth === 375 && width === 375 && (bucket === seScreenBucket || height === 812);
  const canCheckVideo = (exact390 || exact428 || rounded428 || miniGeometry) && matches.some(m => m.profile.chip === 'A14') &&
    matches.some(m => m.profile.chip === 'A15') && (signals.videoEncode ||
    (probe && globalThis.VideoEncoder && globalThis.VideoFrame));
  const canProbeMedia = iphone || (webkit && (ios ?? Number(/\bCPU (?:iPhone |iPad )?OS (\d+)/i.exec(ua)?.[1])) >= 17);
  const graphics = probe && canProbeMedia && (probeBc || probeSubgroups || canTimeMemory || canCheckVideo || canCheckPressure) ? mobileGPU() : null;
  const video = typeof signals.av1 === 'boolean' ? { av1: signals.av1 }
    : probe && canProbeMedia && varies('av1') ? av1Support(webkit) : null;
  // A fast cadence is evidence; 60 Hz or a slow/hidden tab says nothing about the panel.
  const frames = Number.isFinite(signals.refreshHz) && signals.refreshHz > 0
    ? { frameHz: signals.refreshHz, fast: isFast(signals.refreshHz) }
    : probe && varies('fast') ? frameCadence() : null;
  const [adapter, codec, cadence] = await Promise.all([graphics, video, frames]);
  const gpuBc = typeof signals.gpuBc === 'boolean' ? signals.gpuBc
    : probeBc || canCheckVideo || canTimeMemory || canCheckPressure ? adapter?.bc ?? null : null;
  const gpuSubgroups = signals.gpuSubgroups === true || (probeSubgroups && adapter?.subgroups === true);
  const av1 = codec?.av1 ?? null;
  // Prefer Metal's capability and positive frame evidence over browser playback
  // policy. Contradictory weaker observations reduce confidence, not the match set.
  if (gpuBc !== null) narrow('gpu-bc', p => p.bc == null || p.bc === gpuBc);
  if (gpuSubgroups) narrow('gpu-subgroups', p => p.subgroups !== false);
  if (cadence?.fast) narrow('refresh-rate', p => p.fast !== false);
  if (av1 !== null) narrow('av1', p => p.av1 === null || p.av1 === av1);
  // No WebGPU is common on older WebKit. Try one small WebGL target only
  // when the observed width still fits both pre-Apple7 and Apple7+ phones.
  const preFloatMSAA = p => p.chip === 'A13' || preASTCHDR.test(p.chip);
  const hasWorkgroups = signals.workgroupTimes || (probe && adapter?.hardwareAdapter?.features.has('timestamp-query'));
  const miniVideo = miniGeometry && canCheckVideo && hasWorkgroups && gpuBc === false && !conflict;
  const floatMatches = bucket ? matches.filter(m => m.layoutMatch) : matches;
  const checkFloatMSAA = !chip && !conflict && layoutWidth === 375 && qualifiedLayout &&
    ((possibleSEBucket && floatMatches.some(m => m.profile.chip === 'A15')) || miniVideo) &&
    floatMatches.some(m => preFloatMSAA(m.profile));
  const rg32fSamples = checkFloatMSAA ? signals.webGLRender?.rg32fSamples ??
    (probe && globalThis.document?.visibilityState === 'visible' && globalThis.top === globalThis ? webGLRG32FSamples() : null) : null;
  if (rg32fSamples === 4) narrow('gpu-render-rg32f', p => !preFloatMSAA(p));
  const p3 = family === 'iPad' && (signals.p3 === true || (probe && signals.p3 == null &&
    varies('p3') && globalThis.matchMedia?.('(color-gamut: p3)').matches));
  // A negative may mean the browser or current output doesn't expose P3.
  if (p3) narrow('display-p3', p => p.p3 !== false);
  const certainWithinCatalog = matches.length === 1 && !conflict && matches[0].distance === 0;
  if (matches.length > 1) {
    const distance = Math.min(...matches.map(m => m.distance));
    matches = matches.filter(m => m.distance === distance);
  }
  const graphicsMatches = bucket ? matches.filter(match => match.layoutMatch) : matches;
  const comparableRender = iphone && !chip && !conflict && dpr === 3 && qualifiedLayout &&
    (bucket || layoutWidth === display[0]) && graphicsMatches.length > 1 && graphicsMatches.every(m => m.distance === 0);
  const afterMSAA8 = graphicsMatches.filter(m => !preMSAA8.test(m.profile.chip));
  const tryPressure = canCheckPressure && !conflict && gpuBc === true &&
    (signals.gpuWorkgroupPressure != null || (probe && adapter?.hardwareAdapter?.features.has('timestamp-query')));
  const checkRender = comparableRender && (afterMSAA8.length <= 2 || tryPressure) && afterMSAA8.length < graphicsMatches.length &&
    afterMSAA8.some(m => knownMSAA8.test(m.profile.chip));
  const samples = checkRender ? (signals.webGLRender != null ? signals.webGLRender.samples
    : probe && globalThis.document?.visibilityState === 'visible' && globalThis.top === globalThis
      ? withAppleWebGL2(colorSamples) : null) : null;
  // Apple10 introduced 8× MSAA. A 4× report is not evidence against Apple10.
  if (samples === 8) narrow('gpu-render-msaa', p => !preMSAA8.test(p.chip));

  let scroll;
  async function narrowByScrolling() {
    if (conflict || signals.refreshHz != null || cadence?.fast || matches.length < 2 ||
        !matches.every(m => m.distance === 0) || matches.filter(m => m.profile.fast !== false).length !== 1) return;
    scroll = await scrollCadence();
    if (scroll?.fast) narrow('scroll-cadence', p => p.fast !== false);
  }
  // Fast scrolling can settle the 390px cohort before running the encoder.
  if (probe && exact390 && matches.some(m => m.name === 'iPhone 13 Pro')) await narrowByScrolling();

  let videoEncode;
  let workgroupBoundary;
  // A rounded screen can use the 428px cohort only with an independent BC observation.
  const videoMatches = bucket ? matches.filter(m => m.layoutMatch) : matches;
  const cohort428 = (exact428 || (rounded428 && evidence.includes('gpu-bc'))) && videoCohort428(videoMatches);
  const cohort390 = exact390 && matches.length === models390.size &&
    matches.every(m => m.distance === 0 && m.mode === 'standard' && models390.has(m.name) &&
      m.profile.chip === (m.name === 'iPhone 12' || m.name === 'iPhone 12 Pro' ? 'A14' : 'A15'));
  // The mini/Max overlap also fits A13 and A16. Require independent Apple7+
  // evidence, and only interpret the joint workload against the known cohort.
  const cohort375 = miniVideo && (gpuSubgroups || rg32fSamples === 4) &&
    videoMatches.some(m => m.profile.chip === 'A14') && videoMatches.some(m => m.profile.chip === 'A15') &&
    videoMatches.every(m => m.distance === 0 && videoChips375.get(m.name) === m.profile.chip);
  const jointVideo = (cohort428 || cohort390 || cohort375) && gpuBc === false && hasWorkgroups;
  // Only this exact catalog cohort has no third chip family to exclude. A
  // missing adapter doesn't identify anything; both encoders must still match.
  const videoOnly = canCheckVideo && exact428 && cohort428 && !conflict && gpuBc === null && !hasWorkgroups;
  // Measure in parallel, but keep the exact ProMotion result when available.
  // The encoder has its own deadline and never waits on the scroll sampler.
  const fallbackVideo = videoOnly && probe && signals.videoEncode == null ? videoEncodeEvidence() : null;
  if (videoOnly && probe) await narrowByScrolling();
  if (!conflict && (jointVideo || (videoOnly && matches.length > 2))) {
    const observation = signals.videoEncode ?? (videoOnly ? await fallbackVideo : probe ? await videoEncodeEvidence() : null);
    const encodedChip = fullVideoMatch(observation);
    if (encodedChip) {
      const step = jointVideo ? workgroupConsensus(signals.workgroupTimes ?? (probe ? await workgroupTimes(adapter?.hardwareAdapter) : null))?.step ?? null : null;
      const corroborated = encodedChip === 'A14' ? step === 17 : step === 21 || ((cohort390 || cohort375) && step === 17);
      if (corroborated || videoOnly) {
        workgroupBoundary = step;
        videoEncode = { avcSlices: observation.avcSlices.slice(), hevcIdr: observation.hevcIdr, hevcSlices: observation.hevcSlices.slice() };
        narrow('video-encode', (p, name) => p.chip === encodedChip || (rounded428 && !videoModels.has(name)) ||
          (cohort375 && bucket && !videoChips375.has(name)));
        if (cohort390 && encodedChip === 'A15') {
          // Neither outcome excludes the 13 Pro.
          narrow('gpu-workgroups', (_, name) => name !== (step === 17 ? 'iPhone 14' : 'iPhone 13'));
        } else if (cohort375 && encodedChip === 'A15') {
          // Don't exclude a zoomed Pro Max: the timing controls used standard mode.
          narrow('gpu-workgroups', (_, name) => name !== (step === 17 ? 'iPhone 14 Plus' : 'iPhone 13 mini'));
        } else if (corroborated) evidence.push('gpu-workgroups');
      }
    }
  }

  if (probe && !videoOnly && exact428 && videoCohort428(matches) && matches.some(m => m.name === 'iPhone 13 Pro Max' && m.profile.fast === true)) {
    await narrowByScrolling();
  }
  // Try the short joint operation only after stronger paths. Require the
  // exact unbucketed mode and retain both A14 products; resolution isn't
  // evidence that Display Zoom is on or off.
  let wasmFP;
  if (miniGeometry && !bucket && !conflict && !jointVideo && gpuBc !== true && av1 !== true && !cadence?.fast &&
      matches.length > 2 && matches.every(m => m.distance === 0) &&
      [...a14MiniPair].every(name => matches.some(m => m.name === name && m.profile.chip === 'A14'))) {
    const observation = signals.joint375 ?? (probe ? await joint375Evidence() : null);
    if (verifiedJoint375(observation)) {
      const { video, fp, elapsedMs } = observation;
      videoEncode = { avcSlices: video.avcSlices.slice(), hevcIdr: video.hevcIdr, hevcSlices: video.hevcSlices.slice() };
      wasmFP = { ratio: fp.ratio, elapsedMs };
      narrow('video-encode', (_, name) => a14MiniPair.has(name));
      evidence.push('wasm-fp');
    }
  }
  let gpuWorkgroupBoundary;
  if (tryPressure && matches.length > 1) {
    const trials = signals.gpuWorkgroupPressure ?? (probe ? await gpuPressureTimes(adapter?.hardwareAdapter) : null);
    const boundary = pressureBoundary(trials);
    const named = pressureModels.get(boundary)?.[0];
    if (matches.some(match => match.name === named && (!bucket || match.layoutMatch))) {
      narrow('gpu-workgroup-pressure', (_, name) => name === named);
      gpuWorkgroupBoundary = boundary;
    }
  }
  let gpuMemoryTiming;
  const timingMatches = canTimeMemory && !conflict && gpuBc === true
    ? bucket ? matches.filter(match => match.layoutMatch) : matches : [];
  // An 8× result can make a pair without resolving A20 Pro.
  if (graphicsMatches.length > 2 && timingMatches.length > 1 && timingMatches.every(({ mode, distance, profile }) =>
      mode === 'standard' && distance === 0 && proLayoutChips.has(profile.chip)) &&
      timingMatches.filter(({ profile }) => profile.chip === 'A20 Pro').length === 1) {
    const samples = signals.gpuMemoryTiming != null ? signals.gpuMemoryTiming.samplesMs
      : probe ? await gpuMemorySamples(adapter?.hardwareAdapter) : null;
    if (Array.isArray(samples) && samples.length === 3 && [0, 1, 2].every(i => Number.isFinite(samples[i]))) {
      const average = samples.reduce((sum, ms) => sum + ms, 0) / samples.length;
      const min = Math.min(...samples), max = Math.max(...samples);
      const round = ms => Math.round(ms * 10) / 10;
      gpuMemoryTiming = { samplesMs: samples.map(round), averageMs: round(average) };
      // Conservative positive-only cutoff for the 32 MiB workload, not a
      // hardware spec. A slow run could be a throttled A20 Pro.
      if (average <= 12.5 && min >= 8 && max <= 13 && max - min <= 2) {
        narrow('gpu-memory-timing', p => p.chip === 'A20 Pro');
      }
    }
  }
  if (conflict) evidence.push('signal-conflict');
  const observed = { ...osObserved, ...(legacyGpu && { legacyGpu }),
    ...(astcProfile === 'hdr' || astcProfile === 'ldr' ? { astcProfile } : {}),
    ...(proResType && { proResType }),
    ...(phoneP3 === true && { p3: true }), ...(phoneSRGB && { srgb: true }),
    chip: chip || null, gpuBc, gpuSubgroups: gpuSubgroups ? true : null, av1, av1Mp4: codec?.av1Mp4 ?? null,
    av1Webm: codec?.av1Webm ?? null, av1Media: codec?.av1Media ?? null, frameHz: cadence?.frameHz ?? null,
    ...(scroll && { scrollHz: scroll.rate }), ...((samples === 4 || samples === 8) && { webGLRender: { samples } }),
    ...(rg32fSamples === 4 && { webGLRender: { rg32fSamples } }),
    ...(videoEncode && { videoEncode }), ...(wasmFP && { wasmFP }), ...(workgroupBoundary && { workgroupBoundary }),
    ...(gpuWorkgroupBoundary && { gpuWorkgroupBoundary }), ...(gpuMemoryTiming && { gpuMemoryTiming }), ...geometry };
  if (family === 'iPad') observed.p3 = p3 ? true : null;
  if (bucket) {
    const diagnostics = { model: null, reason: 'screen-bucket', evidence, observed };
    // The width can distinguish catalog layout modes, but not supply a screen
    // height or resolve a bucket by itself. Require separate hardware evidence.
    const corroborated = chip || evidence.some(key => ['gpu-bc', 'gpu-subgroups', 'refresh-rate',
      'gpu-render-msaa', 'gpu-render-rg32f', 'gpu-workgroup-pressure', 'gpu-memory-timing'].includes(key));
    if (!conflict && qualifiedLayout && corroborated) {
      // On the Duo cover the browser keeps controls beside the page, so the
      // qualified viewport is narrower than the 466px screen. This is a
      // published Safari viewport range, not a reconstruction of screen size.
      // https://webkit.org/blog/18486/webkit-features-for-safari-27-1/#viewport-sizes
      const duoCoverLayout = bucket[0] === 414 && gpuBc === true && layoutWidth === 382 &&
        layoutHeight >= 580 && layoutHeight <= 618;
      const compatible = matches.filter(match => match.layoutMatch || (duoCoverLayout && match.name === 'iPhone Duo'));
      if (compatible.length > 0 && compatible.length <= 2) {
        evidence.push('layout-width');
        if (compatible.length === 1) return { model: compatible[0].name, confidence: 'low', evidence, observed };
        diagnostics.candidates = compatible.map(({ name }) => name).sort();
      }
    }
    return diagnostics;
  }

  // The browser reports dimensions, not whether Display Zoom is on. Neither
  // that setting nor a model's popularity or release date resolves a tie.
  let best = matches[0];
  if (matches.length > 1) {
    const byName = new Map(matches.map(match => [match.name, match]));
    best = byName.get(order.find(name => byName.has(name)));
    if (!best) {
      const diagnostics = { model: null, reason: 'ambiguous', evidence, observed };
      // Show a pair only when neither a near display match nor conflicting evidence is involved.
      if (family === 'iPhone' && matches.length === 2 && matches[0].distance === 0 && !conflict) {
        diagnostics.candidates = matches.map(({ name }) => name).sort();
      }
      return diagnostics;
    }
    evidence.push('site-prior');
  }
  if (best.mode !== 'standard') evidence.push('display-zoom');
  if (best.distance !== 0) evidence.push('nearby-size');
  return { model: best.name, confidence: certainWithinCatalog ? 'medium' : 'low', evidence, observed };
}
