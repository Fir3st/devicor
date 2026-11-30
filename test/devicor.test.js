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

const staticPage = path => /^\/(apple|android-[0-3][0-9a-f])\.json$/.test(path)
  ? readFile(new URL('../catalog' + path, import.meta.url)) : null;
const safari = major => `Mozilla/5.0 (iPhone; CPU iPhone OS ${major}_6 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1`;
const phone = { userAgent: safari(18), width: 393, height: 852, dpr: 3 };
const reduced = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/132.0.0.0 Mobile Safari/537.36';

test('Safari: common screen returns one supported label without a catalog request', async t => {
  const api = await serve(t, staticPage);
  const { identify } = createDetector(api);
  const r = await identify({ ...phone, width: 852, height: 393 });
  assert.equal(r.family, 'iPhone');
  assert.equal(r.model, null);
  assert.equal(r.label, 'iPhone');
  assert.equal(r.match, 'family');
  assert.equal(r.deviceType, 'phone');
  assert.equal('candidates' in r, false);
  assert.deepEqual(api.requests, []);
});

test('even the former singleton screen+OS estimate does not become a reported model', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const old = await identify({ ...phone, userAgent: safari(16) });
  assert.equal(old.label, 'iPhone');
  assert.equal(old.model, null);
  assert.equal(old.catalogStatus, 'unused');
});

test('hardware identifier takes precedence over screen; unknown identifier stays unknown', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const explicit = await identify({ ...phone, appleIdentifier: 'iPhone15,2', width: 320 });
  assert.equal(explicit.model, 'iPhone 14 Pro');
  assert.equal(explicit.source, 'native');
  assert.equal(explicit.match, 'reported');
  assert.equal((await identify({ ...phone, userAgent: safari(18) + ' [FBDV/iPhone15,3;]' })).model, 'iPhone 14 Pro Max');
  const newer = await identify({ ...phone, appleIdentifier: 'iPhone99,1' });
  assert.equal(newer.modelCode, 'iPhone99,1');
  assert.equal(newer.label, 'iPhone99,1');
  assert.equal(newer.match, 'code');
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
