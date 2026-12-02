// Compile exact display/firmware and named-renderer matches for pre-module Safari.
import { readFileSync, writeFileSync } from 'node:fs';
import { estimateAppleMobile, firstIPhoneBuild, iPhoneFirmwareReleases } from '../iphone-estimate.js';

const profiles = JSON.parse(readFileSync(new URL('../catalog/iphone.json', import.meta.url)));
const modes = new Set(Object.values(profiles.entries).filter(p => p.ios[0] <= 12)
  .flatMap(p => p.displays.map(d => d.slice(0, 3).join('x'))));
const rows = {}, labels = ['iPhone'];
const renderers = ['Apple A7 GPU', 'Apple A8 GPU', 'Apple A9 GPU', 'Apple A10 GPU', 'Apple A11 GPU', 'Apple A12 GPU',
  'PowerVR SGX 543', 'PowerVR G6430', 'PowerVR GT 7600', 'PowerVR GT7600'];
const graphics = {};
function labelIndex(r) {
  const label = r?.model ?? r?.candidates?.join(' / ');
  if (!label) return 0;
  if (!labels.includes(label)) labels.push(label);
  return labels.indexOf(label);
}
const firmware = iPhoneFirmwareReleases.filter(release => Number(release.split('_')[0]) <= 12);
for (const os of [...Array.from({ length: 12 }, (_, i) => String(i + 1)), ...firmware, '12_5']) {
  const major = Number(os.split('_')[0]);
  const browser = major === 4 && os.startsWith('4_3') ? 5 : major;
  const userAgent = `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${browser}.0 Mobile/15E148 Safari/604.1`;
  const row = rows[os] = {};
  for (const key of modes) {
    const display = key.split('x').map(Number);
    const r = await estimateAppleMobile(profiles, display, { userAgent }, false, [], 'iPhone');
    const base = labelIndex(r);
    if (base) row[key] = base;
    if (major < 8 || os === '12_5' || r?.reason !== 'ambiguous') continue;
    const byRenderer = {};
    for (const [i, gpuRenderer] of renderers.entries()) {
      const withGpu = await estimateAppleMobile(profiles, display, { userAgent, gpuRenderer }, false, [], 'iPhone');
      const match = labelIndex(withGpu);
      if (match !== base) byRenderer[i] = match;
    }
    if (Object.keys(byRenderer).length) graphics[os + ':' + key] = byRenderer;
  }
}

// This function is serialized into the classic asset: keep to ES3 syntax and APIs.
function install(rows, labels, firstBuild, graphics, renderers) {
  function namedRenderer() {
    var gl, ext, canvas, cleanup;
    try {
      canvas = window.document.createElement('canvas');
      canvas.width = canvas.height = 1;
      gl = canvas.getContext('webgl', { antialias: false, failIfMajorPerformanceCaveat: true });
      ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
    } catch (e) { return null; }
    finally {
      try { cleanup = gl && gl.getExtension('WEBGL_lose_context'); if (cleanup) cleanup.loseContext(); } catch (e) { }
    }
  }
  function detect() {
    var ua = window.navigator.userAgent, screen = window.screen, dpr = window.devicePixelRatio;
    var browser = /AppleWebKit\/[\d.]+\+? \(KHTML, like Gecko\) Version\/(\d+)[\d.]* Mobile\/\w+ Safari\/[\d.]+$/.exec(ua);
    if (!browser || +browser[1] > 12 || !/\(iPhone;/.test(ua)) return null;
    var os = /\bCPU iPhone OS (\d+(?:_\d+){0,2}) like Mac OS X[;)]/.exec(ua);
    var original = !os && +browser[1] === 3 && /\bCPU like Mac OS X[;)]/.test(ua) && firstBuild.test(ua);
    if (!os && !original) return null;
    var release = original ? '1' : os[1], major = release.split('_')[0];
    if (!rows[major] || +major < 1 || +major > 12) return null;
    var sameOS = +browser[1] === +major || (+major === 4 && +browser[1] === 5);
    var cohort = sameOS && rows[release] ? release : major;
    if (/^12_5(?:_|$)/.test(release)) cohort = '12_5';
    // Missing DPR can only be supplied for a firmware build confined to one handset.
    if (original && typeof dpr === 'undefined') dpr = 1;
    var key = Math.min(screen.width, screen.height) + 'x' + Math.max(screen.width, screen.height) + 'x' + dpr;
    var index = rows[cohort][key] || 0, byRenderer = graphics[cohort + ':' + key], renderer, i, used = null;
    if (byRenderer && (+major < 12 || /^12_[01](?:_|$)/.test(release))) {
      renderer = namedRenderer();
      for (i = 0; i < renderers.length; i++) {
        if (renderer === renderers[i] && typeof byRenderer[i] === 'number') { index = byRenderer[i]; used = renderer; break; }
      }
    }
    var label = labels[index], pair = label.split(' / ');
    var model = label !== 'iPhone' && pair.length === 1 ? label : null;
    return { label: label, family: 'iPhone', brand: 'Apple', deviceType: 'phone', model: model, modelCode: null,
      formFactor: { type: 'phone', source: 'user-agent', confidence: 'high' },
      match: model ? 'estimated' : 'family', estimate: model ? { confidence: 'low' } : null,
      modelDiagnostics: pair.length === 2 ? { reason: 'ambiguous', candidates: pair } : null,
      gpuRenderer: used };
  }
  window.DevicorClassic = { detect: detect };
  if (typeof window.devicorShowClassic === 'function') window.devicorShowClassic(detect());
}

const args = [JSON.stringify(rows), JSON.stringify(labels), firstIPhoneBuild.toString(), JSON.stringify(graphics), JSON.stringify(renderers)];
const source = `// Generated by tools/build-iphone-classic.mjs from catalog/iphone.json; see THIRD-PARTY-NOTICES.md.\n(${install.toString()})(${args.join(',')});\n`;
const target = new URL('../iphone-classic.js', import.meta.url);
if (process.argv.includes('--check')) {
  if (readFileSync(target, 'utf8') !== source) throw Error('Run node tools/build-iphone-classic.mjs');
} else writeFileSync(target, source);
