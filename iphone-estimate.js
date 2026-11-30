const AVC = 'video/mp4; codecs="avc1.42E01E"';
const VP9 = 'video/webm; codecs="vp09.00.10.08"';
const AV1_MP4 = 'video/mp4; codecs="av01.0.04M.08"';
const AV1_WEBM = 'video/webm; codecs="av01.0.04M.08"';
const PROBE_MS = 180;

export function phoneDisplay({ width, height, dpr }) {
  if (![width, height, dpr].every(n => Number.isFinite(n) && n > 0)) return null;
  const short = Math.min(width, height), long = Math.max(width, height);
  return short >= 250 && short <= 750 && long <= 1200 && dpr >= 1 && dpr <= 4
    ? [short, long, dpr] : null;
}

function safariMajor(ua) {
  // Other iOS browsers can append Safari/... without being Mobile Safari.
  return Number(/AppleWebKit\/[\d.]+ \(KHTML, like Gecko\) Version\/(\d+)(?:\.\d+)*(?: Mobile\/\w+)? Safari\/[\d.]+\s*$/i.exec(ua)?.[1]);
}

function iosMajor(ua) {
  const safari = safariMajor(ua);
  if (safari >= 26) return safari; // WebKit freezes the CPU iPhone OS token at 18.x in Safari 26+.
  const reported = /\bCPU iPhone OS (\d+)(?:[_.](\d+))?/i.exec(ua);
  if (!reported || (+reported[1] === 18 && +reported[2] >= 6 && safari !== 18)) return null;
  return +reported[1];
}

async function boundedProbe(run) {
  let timeout;
  try {
    return await Promise.race([
      run(),
      new Promise(resolve => { timeout = setTimeout(resolve, PROBE_MS, null); }),
    ]);
  } catch { return null; }
  finally { clearTimeout(timeout); }
}

function gpuBlockCompression() {
  const gpu = globalThis.navigator?.gpu;
  if (!gpu?.requestAdapter) return null;
  return boundedProbe(async () => {
    const adapter = await gpu.requestAdapter();
    // Ask only for capabilities, not a GPUDevice. A redacted or fallback
    // adapter can't reliably establish that the hardware lacks BC support.
    if (adapter?.info?.vendor !== 'apple' || adapter.info.isFallbackAdapter || adapter.isFallbackAdapter ||
        !adapter.features?.has('texture-compression-astc')) return null;
    return adapter.features.has('texture-compression-bc');
  });
}

async function av1Support() {
  try {
    const video = globalThis.document?.createElement('video');
    const av1Mp4 = video?.canPlayType(AVC) === 'probably' ? video.canPlayType(AV1_MP4) : null;
    const av1Webm = video?.canPlayType(VP9) === 'probably' ? video.canPlayType(AV1_WEBM) : null;
    const playback = { av1Mp4, av1Webm };
    // WebKit's WebM path checks AV1 hardware availability. Require a working
    // control for each container so missing container support isn't a codec result.
    if (av1Webm === 'probably') return { ...playback, av1: true };
    if (av1Mp4 === '') return { ...playback, av1: false };
    const media = globalThis.navigator?.mediaCapabilities;
    const info = (av1Mp4 === 'probably' || av1Mp4 === 'maybe') && media?.decodingInfo
      ? await boundedProbe(() => media.decodingInfo({ type: 'file', video: {
        contentType: AV1_MP4, width: 640, height: 360, bitrate: 800_000, framerate: 30,
      } })) : null;
    const efficient = info?.supported === true && info.powerEfficient === true;
    const conflict = efficient && av1Webm === '';
    const av1Media = info?.supported === false ? 'unsupported' : info?.supported === true
      ? efficient ? 'power-efficient' : 'not-power-efficient' : null;
    // An MP4 playback claim on its own is not hardware evidence.
    const av1 = conflict ? null : efficient ? true : av1Webm === '' ? false : null;
    return { ...playback, av1, av1Media, conflict };
  } catch { return null; }
}

function gpuChip() {
  let gl;
  try {
    const canvas = globalThis.document?.createElement('canvas');
    if (!canvas) return null;
    canvas.width = canvas.height = 1;
    gl = canvas.getContext('webgl', { antialias: false, failIfMajorPerformanceCaveat: true });
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
    // Generic “Apple GPU”, fingerprints and driver strings aren't chip identifiers.
    return /\bApple (A\d{1,2}[XZ]?(?: Pro)?)\b/i.exec(renderer)?.[1] ?? null;
  } catch { return null; }
  finally {
    try { gl?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* Context already lost. */ }
  }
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

function screenMatches(entries, [w, h, dpr]) {
  const matches = [];
  for (const [name, profile] of Object.entries(entries)) {
    let best;
    for (const [width, height, scale, mode] of profile.displays) {
      const dx = Math.abs(w - width), dy = Math.abs(h - height), ds = Math.abs(dpr - scale);
      if (dx > 1 || dy > 1 || ds > 0.05) continue;
      const distance = dx + dy;
      if (!best || distance < best.distance || (distance === best.distance && mode === 'standard')) {
        best = { name, profile, mode, distance };
      }
    }
    if (best) matches.push(best);
  }
  return matches;
}

export async function estimatePhone(doc, display, signals, probe, iphoneOrder) {
  let matches = screenMatches(doc.entries, display);
  if (!matches.length) return null;
  const evidence = ['screen'];
  let conflict = false;

  function narrow(reason, compatible, strict = false) {
    const next = matches.filter(({ profile }) => compatible(profile));
    if (!next.length && !strict) { conflict = true; return; }
    if (next.length < matches.length) evidence.push(reason);
    matches = next;
  }

  const ua = signals.userAgent;
  const ios = iosMajor(ua);
  if (ios) narrow('ios', p => ios >= p.ios[0] && (!p.ios[1] || ios <= p.ios[1]), true);
  if (!matches.length) return null;

  let chip = typeof signals.chip === 'string' && signals.chip.trim();
  if (!chip && probe && new Set(matches.map(m => m.profile.chip)).size > 1) chip = gpuChip();
  if (chip) narrow('gpu', p => !p.chip || p.chip.toLowerCase() === chip.toLowerCase(), true);
  if (!matches.length) return null;

  const varies = trait => matches.some(m => m.profile[trait] === true) && matches.some(m => m.profile[trait] === false);
  // A frozen iPhone OS token still establishes a lower bound for probing in a WebView.
  const modernWebKit = /\bAppleWebKit\/\d/i.test(ua) &&
    (ios ?? Number(/\bCPU iPhone OS (\d+)/i.exec(ua)?.[1])) >= 17;
  const bc = typeof signals.gpuBc === 'boolean' ? signals.gpuBc
    : probe && modernWebKit && varies('bc') ? gpuBlockCompression() : null;
  const video = typeof signals.av1 === 'boolean' ? { av1: signals.av1 }
    : probe && modernWebKit && varies('av1') ? av1Support() : null;
  // A fast cadence is evidence; 60 Hz or a slow/hidden tab says nothing about the panel.
  const frames = Number.isFinite(signals.refreshHz) && signals.refreshHz > 0
    ? { frameHz: signals.refreshHz, fast: isFast(signals.refreshHz) }
    : probe && varies('fast') ? frameCadence() : null;
  const [gpuBc, codec, cadence] = await Promise.all([bc, video, frames]);
  const av1 = codec?.av1 ?? null;
  // Prefer Metal's capability and positive frame evidence over browser playback
  // policy. Contradictory weaker observations reduce confidence, not the match set.
  if (gpuBc !== null) narrow('gpu-bc', p => p.bc == null || p.bc === gpuBc);
  if (cadence?.fast) narrow('refresh-rate', p => p.fast !== false);
  if (av1 !== null) narrow('av1', p => p.av1 === null || p.av1 === av1);
  if (conflict || codec?.conflict) {
    conflict = true;
    evidence.push('signal-conflict');
  }

  const certainWithinCatalog = matches.length === 1 && !conflict && matches[0].distance === 0;
  if (matches.length > 1) {
    const distance = Math.min(...matches.map(m => m.distance));
    matches = matches.filter(m => m.distance === distance);
  }
  if (matches.length > 1 && matches.some(m => m.mode === 'standard')) {
    const standard = matches.filter(m => m.mode === 'standard');
    if (standard.length < matches.length) evidence.push('standard-display');
    matches = standard;
  }
  let best = matches[0];
  if (matches.length > 1) {
    const byName = new Map(matches.map(match => [match.name, match]));
    const site = byName.get(iphoneOrder.find(name => byName.has(name)));
    const usage = byName.get(doc.salesOrder.find(name => byName.has(name)));
    evidence.push(site ? 'site-prior' : usage ? 'usage-prior' : 'release-prior');
    best = site ?? usage ?? matches.sort((a, b) => b.profile.released.localeCompare(a.profile.released) ||
      a.name.localeCompare(b.name, 'en'))[0];
  }
  if (best.mode !== 'standard') evidence.push('display-zoom');
  if (best.distance !== 0) evidence.push('nearby-size');
  const observed = { ios, chip: chip || null, gpuBc, av1, av1Mp4: codec?.av1Mp4 ?? null,
    av1Webm: codec?.av1Webm ?? null, av1Media: codec?.av1Media ?? null, frameHz: cadence?.frameHz ?? null };
  return { model: best.name, confidence: certainWithinCatalog ? 'medium' : 'low', evidence, observed };
}
