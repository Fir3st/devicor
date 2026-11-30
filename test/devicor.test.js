import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createDetector } from '../devicor.js';

async function serve(t, handler) {
  const requests = [];
  const server = createServer(async (req, res) => {
    requests.push(req.url);
    const body = await handler(req.url);
    res.writeHead(body === null ? 503 : 200, { 'content-type': 'application/json' });
    res.end(body);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  return { catalogURL: `http://127.0.0.1:${server.address().port}/`, requests };
}

const staticPage = path => /^\/(apple|iphone|android-[0-3][0-9a-f])\.json$/.test(path)
  ? readFile(new URL('../catalog' + path, import.meta.url)) : null;
const safari = (os, version = os) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${os}_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${version}.0 Mobile/15E148 Safari/604.1`;
const phone = { userAgent: safari(18, 26), width: 393, height: 852, dpr: 3 };
const reduced = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/132.0.0.0 Mobile Safari/537.36';

test('Safari: estimates can be disabled without a catalog request', async t => {
  const api = await serve(t, staticPage);
  const { identify } = createDetector({ ...api, estimateIPhone: false });
  const r = await identify({ ...phone, width: 852, height: 393 });
  assert.equal(r.family, 'iPhone');
  assert.equal(r.model, null);
  assert.equal(r.label, 'iPhone');
  assert.equal(r.match, 'family');
  assert.equal(r.deviceType, 'phone');
  assert.equal('candidates' in r, false);
  assert.deepEqual(api.requests, []);
});

test('iOS compatibility selects an older model and accounts for the frozen UA on new iPhones', async t => {
  const { identify } = createDetector({ ...await serve(t, staticPage), iphoneOrder: ['iPhone 18 Pro', 'iPhone 17'] });
  const old = await identify({ ...phone, userAgent: safari(16) });
  assert.equal(old.label, 'iPhone 14 Pro');
  assert.equal(old.match, 'estimated');
  assert.ok(old.estimate.evidence.includes('ios'));
  const modern = await identify({ ...phone, width: 402, height: 874 });
  assert.equal(modern.label, 'iPhone 17');
});

for (const [av1, hz, model, confidence] of [
  [false, 60, 'iPhone 15', 'low'],
  [false, 120, 'iPhone 14 Pro', 'medium'],
  [true, 120, 'iPhone 15 Pro', 'medium'],
  [true, 60, 'iPhone 16', 'low'],
  [undefined, 60, 'iPhone 15', 'low'],
]) {
  test(`shared 393×852 display, AV1 ${av1}, ${hz} Hz → one estimated ${model}`, async t => {
    const api = await serve(t, staticPage);
    const { identify } = createDetector(api);
    const r = await identify({ ...phone, width: 852, height: 393, av1, refreshHz: hz });
    assert.equal(r.label, model);
    assert.equal(r.model, model);
    assert.equal(r.modelCode, null);
    assert.equal(r.match, 'estimated');
    assert.equal(r.estimate.confidence, confidence);
    assert.equal('candidates' in r, false);
    assert.deepEqual(api.requests, ['/iphone.json']);
  });
}

test('device chip overrides the prior and display zoom still yields a model', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const exactSize = await identify({ ...phone, chip: 'A17 Pro' });
  assert.equal(exactSize.label, 'iPhone 15 Pro');
  const zoom = await identify({ ...phone, width: 320, height: 693, chip: 'A17 Pro' });
  assert.equal(zoom.model, 'iPhone 15 Pro');
  assert.ok(zoom.estimate.evidence.includes('display-zoom'));
});

test('site model ordering breaks a tie but cannot override a hardware signal', async t => {
  const { identify } = createDetector({ ...await serve(t, staticPage), iphoneOrder: ['iPhone 14 Pro'] });
  assert.equal((await identify({ ...phone, av1: false })).model, 'iPhone 14 Pro');
  assert.equal((await identify({ ...phone, av1: true })).model, 'iPhone 16');
});

test('mismatched displays and first-visit catalog failures do not fabricate a model', async t => {
  const api = await serve(t, staticPage);
  assert.equal((await createDetector(api).identify({ ...phone, width: 393, height: 810 })).match, 'family');
  const offline = await createDetector(await serve(t, () => null)).identify(phone);
  assert.equal(offline.catalogStatus, 'unavailable');
  assert.equal(offline.label, 'iPhone');
  assert.equal(offline.model, null);
});

function phoneBrowser(t, { userAgent = phone.userAgent, mp4 = '', webm = null, mediaCapabilities, gpu } = {}) {
  t.mock.getter(globalThis, 'navigator', () => ({ userAgent, mediaCapabilities, gpu }));
  let time = 0;
  let interval = 1000 / 60;
  for (const [name, value] of Object.entries({
    document: { visibilityState: 'visible', createElement: name => name === 'video' ? {
      canPlayType: mime => {
        if (mime.includes('avc1')) return 'probably';
        if (mime.includes('vp09')) return webm === null ? '' : 'probably';
        if (mime.includes('av01')) return mime.startsWith('video/webm') ? webm ?? '' : mp4;
        return '';
      },
    } : { getContext: () => null } },
    screen: { width: 393, height: 852 }, devicePixelRatio: 3,
    requestAnimationFrame: callback => { queueMicrotask(() => callback(time += interval)); return 1; },
    cancelAnimationFrame: () => {},
  })) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => { if (prev) Object.defineProperty(globalThis, name, prev); else delete globalThis[name]; });
  }
  return hz => { interval = 1000 / hz; };
}

test('detect reads Safari screen, AV1, and frame cadence without an installed bridge', async t => {
  const api = await serve(t, staticPage);
  const setCadence = phoneBrowser(t);
  const { detect } = createDetector({ ...api, storage: null });
  assert.equal((await detect()).label, 'iPhone 15');
  setCadence(120);
  const fast = await detect();
  assert.equal(fast.label, 'iPhone 14 Pro');
  assert.ok(fast.estimate.evidence.includes('av1'));
  assert.ok(fast.estimate.evidence.includes('refresh-rate'));
  assert.deepEqual(api.requests, ['/iphone.json']);
});

for (const [gpuBc, mp4, supported, expected] of [
  [false, 'probably', true, 'iPhone 15'],
  [true, '', false, 'iPhone 16'],
]) {
  test(`Safari WebGPU BC=${gpuBc} distinguishes ${expected} even when the codec report disagrees`, async t => {
    const api = await serve(t, staticPage);
    phoneBrowser(t, { mp4, mediaCapabilities: { decodingInfo: async () => ({ supported, powerEfficient: supported }) },
      gpu: { requestAdapter: async () => ({ info: { vendor: 'apple', isFallbackAdapter: false }, features: new Set([
        'texture-compression-astc', ...(gpuBc ? ['texture-compression-bc'] : []),
      ]) }) } });
    const device = await createDetector({ ...api, storage: null }).detect();
    assert.equal(device.model, expected);
    assert.ok(device.estimate.evidence.includes('gpu-bc'));
    assert.ok(device.estimate.evidence.includes('signal-conflict'));
    assert.equal(device.estimate.confidence, 'low');
    assert.equal(device.estimate.observed.gpuBc, gpuBc);
  });
}

test('a bare MP4 probably response is not hardware AV1 support', async t => {
  const api = await serve(t, staticPage);
  phoneBrowser(t, { mp4: 'probably', mediaCapabilities: { decodingInfo: async () => ({ supported: true, powerEfficient: false }) } });
  const device = await createDetector({ ...api, storage: null }).detect();
  assert.equal(device.model, 'iPhone 15');
  assert.ok(device.estimate.evidence.includes('usage-prior'));
  assert.equal(device.estimate.observed.av1, null);
});

test('WebKit AV1 in controlled WebM distinguishes the 15 Pro even if MP4 is unavailable', async t => {
  const api = await serve(t, staticPage);
  phoneBrowser(t, { webm: 'probably' })(120);
  const device = await createDetector({ ...api, storage: null }).detect();
  assert.equal(device.model, 'iPhone 15 Pro');
  assert.equal(device.estimate.observed.av1Webm, 'probably');
  assert.equal(device.estimate.observed.frameHz, 120);
});

test('an Apple fallback adapter cannot rule out BC support', async t => {
  const api = await serve(t, staticPage);
  phoneBrowser(t, { webm: 'probably', gpu: { requestAdapter: async () => ({
    info: { vendor: 'apple', isFallbackAdapter: true }, features: new Set(['texture-compression-astc']),
  }) } });
  const device = await createDetector({ ...api, storage: null }).detect();
  assert.equal(device.model, 'iPhone 16');
  assert.equal(device.estimate.observed.gpuBc, null);
  assert.ok(device.estimate.evidence.includes('av1'));
});

for (const [mode, handler, model, status] of [
  ['online', staticPage, 'iPhone 15', 'current'],
  ['offline', () => null, 'iPhone 16', 'stale'],
]) {
  test(`pre-BC browser cache: refresh on upgrade, or fall back as stale (${mode})`, async t => {
    const api = await serve(t, handler);
    const old = JSON.parse(await staticPage('/iphone.json'));
    old.salesOrder = ['iPhone 16', 'iPhone 15'];
    for (const profile of Object.values(old.entries)) delete profile.bc;
    const records = new Map([[`devicor:1:${api.catalogURL}iphone.json`, JSON.stringify({ checkedAt: Date.now(), doc: old })]]);
    const storage = { getItem: key => records.get(key), setItem: (key, value) => records.set(key, value) };
    const result = await createDetector({ ...api, storage }).identify(phone);
    assert.equal(result.model, model);
    assert.equal(result.catalogStatus, status);
    assert.deepEqual(api.requests, ['/iphone.json']);
  });
}

test('new display profiles take effect without new JS; invalid refresh retains the valid profile', async t => {
  const base = JSON.parse(await staticPage('/iphone.json'));
  let page = { ...base, revision: 1 };
  const api = await serve(t, path => path === '/iphone.json' ? JSON.stringify(page) : null);
  const { identify } = createDetector({ ...api, refreshAfterMs: 0 });
  const novel = { ...phone, width: 460, height: 980 };
  assert.equal((await identify(novel)).model, null);
  const future = { displays: [[460, 980, 3, 'standard']], released: '2026-11-30', ios: [26, null], chip: null,
    av1: null, fast: null };
  page = { ...base, revision: 2, entries: { ...base.entries, 'iPhone Catalog Test': future } };
  assert.equal((await identify(novel)).model, 'iPhone Catalog Test');
  page = { ...page, revision: 3, entries: { ...page.entries, 'iPhone Catalog Test': { ...future, displays: [[]] } } };
  const cached = await identify(novel);
  assert.equal(cached.model, 'iPhone Catalog Test');
  assert.equal(cached.catalogStatus, 'stale');
  assert.equal(cached.catalogRevision, 2);
});

test('hardware identifier takes precedence over screen; unknown identifier stays unknown', async t => {
  const api = await serve(t, staticPage);
  const { identify } = createDetector(api);
  const explicit = await identify({ ...phone, appleIdentifier: 'iPhone15,2', width: 320 });
  assert.equal(explicit.model, 'iPhone 14 Pro');
  assert.equal(explicit.source, 'native');
  assert.equal(explicit.match, 'reported');
  assert.equal((await identify({ ...phone, userAgent: safari(18) + ' [FBDV/iPhone15,3;]' })).model, 'iPhone 14 Pro Max');
  const newer = await identify({ ...phone, appleIdentifier: 'iPhone99,1' });
  assert.equal(newer.modelCode, 'iPhone99,1');
  assert.equal(newer.label, 'iPhone99,1');
  assert.equal(newer.match, 'code');
  assert.deepEqual(api.requests, ['/apple.json']);
});

test('iPad desktop mode is not inferred from dimensions alone', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const mac = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)', width: 1024, height: 1366, dpr: 2 };
  assert.equal((await identify(mac)).family, 'Mac');
  const tablet = await identify({ ...mac, maxTouchPoints: 5 });
  assert.equal(tablet.label, 'Apple');
  assert.equal(tablet.model, null);
  assert.equal((await identify({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X)' })).deviceType, 'tablet');
});

test('Android uses actual Client Hint, then legacy model field if the API refuses', async t => {
  const api = await serve(t, staticPage);
  const { detect } = createDetector(api);
  const nav = { userAgent: reduced.replace('; K)', '; en-GB; SAMSUNG SM-S918B Build/UP1A; wv)'),
    userAgentData: { platform: 'Android', getHighEntropyValues: async hints => {
      assert.ok(hints.includes('model'));
      assert.ok(hints.includes('formFactors'));
      return { platform: 'Android', model: 'Pixel 8', mobile: true, brands: [] };
    } } };
  t.mock.getter(globalThis, 'navigator', () => nav);
  const pixel = await detect();
  assert.equal(pixel.model, 'Pixel 8');
  assert.equal(pixel.brand, 'Google');
  assert.equal(pixel.source, 'client-hints');
  nav.userAgentData.getHighEntropyValues = async () => { throw new DOMException('Policy', 'NotAllowedError'); };
  const galaxy = await detect();
  assert.equal(galaxy.model, 'Galaxy S23 Ultra');
  assert.equal(galaxy.source, 'user-agent');
});

test('shared Android codes use only matching brand or Build.DEVICE; no arbitrary winner', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const shared = await identify({ userAgent: reduced, modelHint: 'M10' });
  assert.equal(shared.match, 'code');
  assert.equal(shared.model, null);
  assert.equal(shared.label, 'M10');
  const app = await identify({ userAgent: reduced + ' [FBAN/FB4A;FBBR/AOC;FBDV/M10;]' });
  assert.equal(app.label, 'AOC M10c');
  assert.equal(app.source, 'app-user-agent+brand');
  const variant = await identify({ platform: 'Android', modelHint: 'M10', androidDevice: 'M10_A06_EEA' });
  assert.equal(variant.label, 'Pritom M10_A06_EEA');
  assert.equal((await identify({ platform: 'Android', modelHint: 'M10', androidDevice: 'M10_A06_EEA', brandHint: 'AOC' })).label, 'M10');
  const future = await identify({ userAgent: reduced, modelHint: 'TEST-FUTURE-9999' });
  assert.equal(future.modelCode, 'TEST-FUTURE-9999');
  assert.equal(future.model, null);
});

test('Apple retail and machine IDs resolve through live-generated catalog; a shared number remains a code', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const eu = await identify({ appleIdentifier: 'A2890' });
  assert.equal(eu.label, 'iPhone 14 Pro');
  assert.equal(eu.deviceType, 'phone');
  assert.equal((await identify({ appleIdentifier: 'Mac14,2' })).label, 'MacBook Air (M2, 2022)');
  assert.equal((await identify({ appleIdentifier: 'A1176' })).match, 'code');
  assert.equal((await identify({ userAgent: safari(18) + ' Devicor/iPhone15,2' })).label, 'iPhone 14 Pro');
  assert.equal((await identify({ modelName: 'iPhone 15' })).label, 'iPhone 15');
  assert.equal((await identify({ modelName: 'iPhone15,4', modelNameSource: 'shortcut' })).label, 'iPhone 15');
});

test('Meta in-app browsers expose the exact Apple machine ID', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const facebook = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6_1 like Mac OS X) AppleWebKit/615.1.15 (KHTML, like Gecko) Mobile/21G93 [FBAN/FBIOS;FBAV/498.0.0.35.305;FBBV/691089697;FBDV/iPhone15,4;FBMD/iPhone;FBSN/iOS;FBSV/17.6.1;FBSS/3;FBID/phone;FBLC/en_GB;FBOP/5;FBRV/694568809;IABMV/1]';
  const instagram = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_4_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/23E254 Instagram 432.0.0.27.62 (iPhone15,4; iOS 26_4_1; en_GB; en-GB; scale=3.00; 1179x2556; IABMV/1; 983743279) NW/3 Safari/604.1';
  const threads = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/23F77 Barcelona 381.0.0.21.84 (iPhone15,4; iOS 26_5; en_US; en; scale=3.00; 1179x2556; 735594503)';
  for (const userAgent of [facebook, instagram, threads]) {
    const r = await identify({ userAgent });
    assert.equal(r.label, 'iPhone 15');
    assert.equal(r.match, 'reported');
    assert.equal(r.source, 'app-user-agent');
  }
});

test('app-specific Apple identifiers (WhatsApp Device, Gmail hw, bare machine token) resolve exactly', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const whatsapp = await identify({ userAgent: 'WhatsApp/2.26.17.76 iOS/26.4.2 Device/iPhone_12_Pro_Max' });
  assert.equal(whatsapp.label, 'iPhone 12 Pro Max');
  assert.equal(whatsapp.modelCode, null);
  assert.equal(whatsapp.source, 'app-user-agent');
  const gmail = await identify({ userAgent: 'com.google.Gmail/6.0.201115 iSL/3.3 iPhone/14.2 hw/iPhone11_8 (gzip),gzip(gfe)' });
  assert.equal(gmail.label, 'iPhone XR');
  assert.equal(gmail.modelCode, 'iPhone11,8');
  assert.equal((await identify({ userAgent: safari(18) + ' CriOS/139.0 (iPhone15,4; CPU iPhone OS 17_5)' })).label, 'iPhone 15');
});

test('Safari extension: pending bridge is awaited, then resolves exactly', async t => {
  const api = await serve(t, staticPage);
  const started = Date.now();
  const dataset = { devicorBridge: 'pending' };
  Object.defineProperty(dataset, 'devicorAppleIdentifier', {
    configurable: true,
    get: () => Date.now() - started > 10 ? 'iPhone15,4' : undefined,
  });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    documentElement: { dataset }, querySelector: () => null,
  } });
  t.after(() => { delete globalThis.document; });
  const r = await createDetector({ ...api, storage: null }).detect();
  assert.equal(r.label, 'iPhone 15');
  assert.equal(r.source, 'safari-extension');
  assert.equal(r.match, 'reported');
});

test('native bridge and explicit app identifier produce exact models in Safari', async t => {
  const api = await serve(t, staticPage);
  globalThis.__DEVICOR_APPLE_IDENTIFIER__ = 'iPhone15,4';
  t.after(() => { delete globalThis.__DEVICOR_APPLE_IDENTIFIER__; });
  const bridged = await createDetector({ ...api, storage: null }).detect();
  assert.equal(bridged.label, 'iPhone 15');
  assert.equal(bridged.source, 'native-bridge');
  assert.equal(bridged.match, 'reported');
  const explicit = await createDetector({ ...api, storage: null }).detect({ appleIdentifier: 'iPhone15,2' });
  assert.equal(explicit.label, 'iPhone 14 Pro');
  assert.equal(explicit.source, 'native');
});

test('DOM bridge attribute and server header are exact signals', async t => {
  const api = await serve(t, staticPage);
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    documentElement: { dataset: { devicorAppleIdentifier: 'iPhone15,4' } },
    querySelector: () => null,
  } });
  t.after(() => { delete globalThis.document; });
  const dom = await createDetector({ ...api, storage: null }).detect();
  assert.equal(dom.label, 'iPhone 15');
  assert.equal(dom.source, 'native-bridge');
  delete globalThis.document.documentElement.dataset.devicorAppleIdentifier;
  globalThis.document.querySelector = () => ({ content: 'iPhone15,4' });
  const meta = await createDetector({ ...api, storage: null }).detect();
  assert.equal(meta.label, 'iPhone 15');
  const header = await createDetector({ ...api, storage: null })
    .fromHeaders(new Headers({ 'X-Devicor-Apple-Identifier': 'iPhone15,4' }));
  assert.equal(header.label, 'iPhone 15');
  assert.equal(header.source, 'native-header');
});

test('HTTP client hints: model on reduced UA, specific form factor before Mobile, optional headers', async t => {
  const { fromHeaders } = createDetector(await serve(t, staticPage));
  const h = new Headers({ 'User-Agent': reduced, 'Sec-CH-UA-Platform': '"Android"',
    'Sec-CH-UA-Model': '"SM-S918B"', 'Sec-CH-UA-Form-Factors': '"Mobile"' });
  assert.equal((await fromHeaders(h)).label, 'Samsung Galaxy S23 Ultra');
  h.delete('Sec-CH-UA-Model');
  h.set('Sec-CH-UA-Form-Factors', '"Mobile", "Tablet"');
  assert.equal((await fromHeaders(h)).deviceType, 'tablet');
  assert.equal((await fromHeaders(h)).label, 'Android tablet');
  assert.equal((await fromHeaders(new Headers())).match, 'unknown');
});

test('generic Android K and unknown clients do not trigger a catalog request', async t => {
  const api = await serve(t, staticPage);
  const { identify } = createDetector(api);
  const r = await identify({ userAgent: reduced, modelHint: '' });
  assert.equal(r.family, 'Android');
  assert.equal(r.modelCode, null);
  assert.equal((await identify({})).match, 'unknown');
  assert.deepEqual(api.requests, []);
});

const revision = (rev, entries) => JSON.stringify({ schema: 1, part: 'apple', revision: rev, entries });
const first = { 'iphone15,2': [['Apple', 'iPhone 14 Pro']] };
const futureID = { appleIdentifier: 'iPhone99,8' };

test('TTL, concurrent requests and automatic adoption of a newly published identifier', async t => {
  let body = revision(1, first);
  const api = await serve(t, path => path === '/apple.json' ? body : null);
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  const { identify } = createDetector({ ...api, refreshAfterMs: 20 });
  const [r, s] = await Promise.all([identify(futureID), identify(futureID)]);
  assert.equal(r.model, null); assert.equal(s.model, null);
  body = revision(2, { ...first, 'iphone99,8': [['Apple', 'Test Phone']] });
  t.mock.timers.tick(19);
  assert.equal((await identify(futureID)).model, null);
  t.mock.timers.tick(1);
  const fresh = await identify(futureID);
  assert.equal(fresh.model, 'Test Phone');
  assert.equal(fresh.catalogRevision, 2);
  assert.deepEqual(api.requests, ['/apple.json', '/apple.json']);
});

for (const [reason, bad] of Object.entries({
  offline: null, truncated: '{', invalid: revision(4, { 'iphone15,2': ['broken'] }),
  rollback: revision(2, { 'iphone15,2': [['Bad', 'Outdated']] }),
})) {
  test(`last-known catalog survives a reload and failed refresh: ${reason}`, async t => {
    let body = revision(3, first);
    const api = await serve(t, path => path === '/apple.json' ? body : null);
    const cache = new Map();
    const storage = { getItem: k => cache.get(k) ?? null, setItem: (k,v) => cache.set(k,v) };
    const options = { ...api, storage, refreshAfterMs: 0 };
    const id = { appleIdentifier: 'iPhone15,2' };
    await createDetector(options).identify(id);
    body = bad;
    const { identify } = createDetector(options);
    const r = await identify(id);
    assert.equal(r.catalogStatus, 'stale');
    assert.equal(r.catalogRevision, 3);
    assert.equal(r.model, 'iPhone 14 Pro');
    assert.equal((await identify(id)).model, r.model);
    assert.equal(api.requests.length, 2);
  });
}

test('first visit with no catalog preserves the family and raw model signal', async t => {
  const { identify } = createDetector(await serve(t, () => null));
  const r = await identify({ platform: 'Android', modelHint: 'SM-S918B' });
  assert.equal(r.catalogStatus, 'unavailable');
  assert.equal(r.modelCode, 'SM-S918B');
  assert.equal(r.family, 'Android');
  assert.equal(r.model, null);
});
