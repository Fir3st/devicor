import { appleChip, boundedProbe, safariVersion, webGLRenderer } from './signals.js';

const AVC = 'video/mp4; codecs="avc1.42E01E"';
const VP9 = 'video/webm; codecs="vp09.00.10.08"';
const AV1_MP4 = 'video/mp4; codecs="av01.0.04M.08"';
const AV1_WEBM = 'video/webm; codecs="av01.0.04M.08"';
const PROBE_MS = 180;
// Historic WebGL renderer names are GPU families, not unique SoC names.
const legacyIPhoneGPUs = new Map([
  ['PowerVR SGX 535', ['A4', 'Samsung S5L8920']],
  ['PowerVR SGX 543', ['A5', 'A6']],
]);

export function phoneDisplay({ width, height, dpr }) {
  if (![width, height, dpr].every(n => Number.isFinite(n) && n > 0)) return null;
  const short = Math.min(width, height), long = Math.max(width, height);
  return short >= 250 && short <= 750 && long <= 1200 && dpr >= 1 && dpr <= 4
    ? [short, long, dpr] : null;
}

function iosVersion(ua, family) {
  const safari = safariVersion(ua);
  // Stock Safari can report Version/27.0 on the iPhone Duo, which shipped
  // with iOS 27.1. That browser token establishes the major, not the minor.
  if (family === 'iPhone' && safari?.major === 27 && safari.minor === 0) {
    return { major: 27, minor: null, safariVersion: '27.0' };
  }
  if (safari?.major >= 26) return safari;
  const reported = (family === 'iPad' ? /\bCPU (?:iPad )?OS (\d+)(?:[_.](\d+))?/i
    : /\bCPU iPhone OS (\d+)(?:[_.](\d+))?/i).exec(ua);
  if (reported) {
    if (+reported[1] === 18 && +reported[2] >= 6 && safari?.major !== 18) return null;
    return { major: +reported[1], minor: reported[2] === undefined ? null : +reported[2] };
  }
  // This is reached only for a mobile profile. Older minor versions of Safari and the OS can differ.
  return safari?.major >= 13 && safari.major <= 18 && /\bMacintosh\b/.test(ua) ? { major: safari.major, minor: null } : null;
}

function mobileGPU() {
  const gpu = globalThis.navigator?.gpu;
  if (!gpu?.requestAdapter) return null;
  return boundedProbe(async () => {
    const adapter = await gpu.requestAdapter();
    // Ask only for capabilities, not a GPUDevice. A redacted or fallback
    // adapter can't reliably establish that the hardware lacks BC support.
    if (adapter?.info?.vendor !== 'apple' || adapter.info.isFallbackAdapter || adapter.isFallbackAdapter ||
        !adapter.features?.has('texture-compression-astc')) return null;
    const hardware = adapter.info.isFallbackAdapter === false || adapter.isFallbackAdapter === false;
    return { bc: adapter.features.has('texture-compression-bc'),
      subgroups: hardware && adapter.features.has('subgroups') };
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
const screenBuckets = [[320, 568], [375, 667], [390, 844], [414, 896]];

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
        best = { name, profile, distance: 0, layoutMatch };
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
  const safari = safariVersion(ua);
  const layout = Array.isArray(signals.layoutViewport) ? signals.layoutViewport : [];
  const [layoutWidth, layoutHeight] = layout;
  const version = iosVersion(ua, family);
  const ios = version?.major ?? null;
  const compatibleOS = p => !ios || (ios >= p.ios[0] && (!p.ios[1] || ios <= p.ios[1]) &&
    (ios > p.ios[0] || p.minIOSMinor == null || version.minor == null || version.minor >= p.minIOSMinor));
  const bucket = family === 'iPhone' && safari?.major >= 26 ? screenBucket(doc.entries, display, layoutWidth, compatibleOS) : null;
  let matches = screenMatches(doc.entries, display, bucket, layoutWidth);
  const evidence = [bucket ? 'screen-bucket' : 'screen'];
  let conflict = false;
  const versionLabel = version?.minor == null ? ios?.toString() ?? null : `${ios}.${version.minor}`;
  const osObserved = { ios, iosVersion: versionLabel, ...(version?.safariVersion && { safariVersion: version.safariVersion }) };
  const geometry = bucket ? { screen: display, layoutViewport: [layoutWidth, layoutHeight ?? null] } : {};
  const noMatch = bucket ? { model: null, reason: 'screen-bucket', evidence, observed: { ...osObserved, ...geometry } } : null;
  if (!matches.length) return noMatch;

  function narrow(reason, compatible, strict = false) {
    const next = matches.filter(({ profile }) => compatible(profile));
    if (!next.length && !strict) { conflict = true; return; }
    if (next.length < matches.length) evidence.push(reason);
    matches = next;
  }

  if (ios) narrow('ios', compatibleOS, true);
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

  const varies = trait => matches.some(m => m.profile[trait] === true) && matches.some(m => m.profile[trait] === false);
  // A frozen iPhone OS token still establishes a lower bound for probing in a WebView.
  const modernWebKit = /\bAppleWebKit\/\d/i.test(ua) && (ios ??
    Number(/\bCPU (?:iPhone |iPad )?OS (\d+)/i.exec(ua)?.[1])) >= 17;
  const probeBc = signals.gpuBc == null && new Set(matches.map(({ profile }) => profile.bc ?? null)).size > 1;
  // WebKit exposes subgroups only on Metal 3; its absence can just mean an older browser.
  const probeSubgroups = signals.gpuSubgroups == null && matches.some(({ profile }) => profile.subgroups === false) &&
    matches.some(({ profile }) => profile.subgroups !== false);
  const graphics = probe && modernWebKit && (probeBc || probeSubgroups) ? mobileGPU() : null;
  const video = typeof signals.av1 === 'boolean' ? { av1: signals.av1 }
    : probe && modernWebKit && varies('av1') ? av1Support() : null;
  // A fast cadence is evidence; 60 Hz or a slow/hidden tab says nothing about the panel.
  const frames = Number.isFinite(signals.refreshHz) && signals.refreshHz > 0
    ? { frameHz: signals.refreshHz, fast: isFast(signals.refreshHz) }
    : probe && varies('fast') ? frameCadence() : null;
  const [adapter, codec, cadence] = await Promise.all([graphics, video, frames]);
  const gpuBc = typeof signals.gpuBc === 'boolean' ? signals.gpuBc : probeBc ? adapter?.bc ?? null : null;
  const gpuSubgroups = signals.gpuSubgroups === true || (probeSubgroups && adapter?.subgroups === true);
  const av1 = codec?.av1 ?? null;
  // Prefer Metal's capability and positive frame evidence over browser playback
  // policy. Contradictory weaker observations reduce confidence, not the match set.
  if (gpuBc !== null) narrow('gpu-bc', p => p.bc == null || p.bc === gpuBc);
  if (gpuSubgroups) narrow('gpu-subgroups', p => p.subgroups !== false);
  if (cadence?.fast) narrow('refresh-rate', p => p.fast !== false);
  if (av1 !== null) narrow('av1', p => p.av1 === null || p.av1 === av1);
  const p3 = family === 'iPad' && (signals.p3 === true || (probe && signals.p3 == null &&
    varies('p3') && globalThis.matchMedia?.('(color-gamut: p3)').matches));
  // A negative may mean the browser or current output doesn't expose P3.
  if (p3) narrow('display-p3', p => p.p3 !== false);
  if (conflict) evidence.push('signal-conflict');

  const certainWithinCatalog = matches.length === 1 && !conflict && matches[0].distance === 0;
  if (matches.length > 1) {
    const distance = Math.min(...matches.map(m => m.distance));
    matches = matches.filter(m => m.distance === distance);
  }
  // Only probe the observed 390×844 A-series collision, after cheaper
  // signals. Keep different display cohorts unchanged until measured.
  let scroll;
  if (probe && family === 'iPhone' && /\biPhone\b/.test(ua) && safari?.major >= 26 && !bucket && !conflict &&
      display[0] === 390 && display[1] === 844 && display[2] === 3 &&
      signals.layoutAtUnitScale === true && layoutWidth === display[0] &&
      signals.multipleDisplays !== true && signals.refreshHz == null && !cadence?.fast &&
      matches.length > 2 && matches.every(m => m.distance === 0) &&
      matches.filter(m => m.profile.fast !== false).length === 1 &&
      matches.some(m => m.name === 'iPhone 13 Pro')) {
    scroll = await scrollCadence();
    if (scroll?.fast) narrow('scroll-cadence', p => p.fast !== false);
  }
  const observed = { ...osObserved, ...(legacyGpu && { legacyGpu }),
    chip: chip || null, gpuBc, gpuSubgroups: gpuSubgroups ? true : null, av1, av1Mp4: codec?.av1Mp4 ?? null,
    av1Webm: codec?.av1Webm ?? null, av1Media: codec?.av1Media ?? null, frameHz: cadence?.frameHz ?? null,
    ...(scroll && { scrollHz: scroll.rate }), ...geometry };
  if (family === 'iPad') observed.p3 = p3 ? true : null;
  if (bucket) {
    const diagnostics = { model: null, reason: 'screen-bucket', evidence, observed };
    // The width can distinguish catalog layout modes, but not supply a screen
    // height or resolve a bucket by itself. Require separate hardware evidence.
    const corroborated = chip || evidence.some(key => ['gpu-bc', 'gpu-subgroups', 'refresh-rate'].includes(key));
    if (!conflict && signals.layoutAtUnitScale === true && corroborated) {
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
