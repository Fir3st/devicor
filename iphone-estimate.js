const AVC = 'video/mp4; codecs="avc1.42E01E"';
const AV1 = 'video/mp4; codecs="av01.0.05M.08"';

export function phoneDisplay({ width, height, dpr }) {
  if (![width, height, dpr].every(n => Number.isFinite(n) && n > 0)) return null;
  const short = Math.min(width, height), long = Math.max(width, height);
  return short >= 250 && short <= 750 && long <= 1200 && dpr >= 1 && dpr <= 4
    ? [short, long, dpr] : null;
}

function safariMajor(ua) {
  // Other iOS browsers can append Safari/... without being Mobile Safari.
  return Number(/AppleWebKit\/[\d.]+ \(KHTML, like Gecko\) Version\/(\d+)(?:\.\d+)* Mobile\/\w+ Safari\/[\d.]+$/i.exec(ua)?.[1]);
}

function iosMajor(ua) {
  const safari = safariMajor(ua);
  if (safari >= 26) return safari; // WebKit freezes the CPU iPhone OS token at 18.x in Safari 26+.
  const reported = /\bCPU iPhone OS (\d+)(?:[_.](\d+))?/i.exec(ua);
  if (!reported || (+reported[1] === 18 && +reported[2] >= 6 && safari !== 18)) return null;
  return +reported[1];
}

async function av1Support(ua) {
  // A negative means something only for a Safari version with hardware-dependent AV1.
  if (!(safariMajor(ua) >= 17)) return null;
  let timeout;
  try {
    const video = globalThis.document?.createElement('video');
    if (!video?.canPlayType(AVC)) return null;
    const support = video.canPlayType(AV1);
    if (support === 'probably') return true;
    if (support === '') return false;
    const media = globalThis.navigator?.mediaCapabilities;
    if (!media?.decodingInfo) return null;
    const info = await Promise.race([
      media.decodingInfo({ type: 'file', video: { contentType: AV1, width: 640, height: 360, bitrate: 800_000, framerate: 30 } }),
      new Promise(resolve => { timeout = setTimeout(resolve, 175); }),
    ]);
    if (info?.supported === false) return false;
    return info?.supported === true && info.powerEfficient === true ? true : null;
  } catch { return null; }
  finally { clearTimeout(timeout); }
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
  finally { gl?.getExtension('WEBGL_lose_context')?.loseContext(); }
}

function highRefresh() {
  if (globalThis.document?.visibilityState !== 'visible' || !globalThis.requestAnimationFrame ||
      !globalThis.cancelAnimationFrame) return null;
  return new Promise(resolve => {
    let frame, previous, intervals = 0, quick = 0, elapsed = 0;
    const done = value => {
      clearTimeout(timeout);
      globalThis.cancelAnimationFrame(frame);
      resolve(value);
    };
    const timeout = setTimeout(() => done(null), 180);
    function sample(now) {
      if (globalThis.document.visibilityState !== 'visible') return done(null);
      if (previous !== undefined) {
        const delta = now - previous;
        if (delta >= 6 && delta <= 12) quick++;
        elapsed += delta;
        if (++intervals === 8) return done(quick >= 7 && elapsed <= 96 ? true : null);
      }
      previous = now;
      frame = globalThis.requestAnimationFrame(sample);
    }
    frame = globalThis.requestAnimationFrame(sample);
  });
}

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

  const ios = iosMajor(signals.userAgent);
  if (ios) narrow('ios', p => ios >= p.ios[0] && (!p.ios[1] || ios <= p.ios[1]), true);
  if (!matches.length) return null;

  let chip = typeof signals.chip === 'string' && signals.chip.trim();
  if (!chip && probe && new Set(matches.map(m => m.profile.chip)).size > 1) chip = gpuChip();
  if (chip) narrow('gpu', p => !p.chip || p.chip.toLowerCase() === chip.toLowerCase(), true);
  if (!matches.length) return null;

  const differs = trait => matches.some(m => m.profile[trait] === true) && matches.some(m => m.profile[trait] === false);
  const video = typeof signals.av1 === 'boolean' ? signals.av1
    : probe && differs('av1') ? av1Support(signals.userAgent) : null;
  // A fast cadence is evidence; 60 Hz or a slow/hidden tab says nothing about the panel.
  const frames = Number.isFinite(signals.refreshHz) ? signals.refreshHz >= 85 && signals.refreshHz <= 125
    : probe && differs('fast') ? highRefresh() : null;
  const [av1, fast] = await Promise.all([video, frames]);
  if (av1 !== null) narrow('av1', p => p.av1 === null || p.av1 === av1);
  if (fast) narrow('refresh-rate', p => p.fast !== false);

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
    const sales = byName.get(doc.salesOrder.find(name => byName.has(name)));
    evidence.push(site ? 'site-prior' : sales ? 'sales-prior' : 'release-prior');
    best = site ?? sales ?? matches.sort((a, b) => b.profile.released.localeCompare(a.profile.released) ||
      a.name.localeCompare(b.name, 'en'))[0];
  }
  if (best.mode !== 'standard') evidence.push('display-zoom');
  if (best.distance !== 0) evidence.push('nearby-size');
  return { model: best.name, confidence: certainWithinCatalog ? 'medium' : 'low', evidence };
}
