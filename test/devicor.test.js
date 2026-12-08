import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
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

const staticPage = path => /^\/(apple|iphone|ipad|mac|android-[0-3][0-9a-f])\.json$/.test(path)
  ? readFile(new URL('../catalog' + path, import.meta.url)) : null;
const safari = (os, version = os) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${os}_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${version}.0 Mobile/15E148 Safari/604.1`;
const phone = { userAgent: safari(18, 26), width: 393, height: 852, dpr: 3 };

test('classic Safari uses a named renderer only on matching firmware and keeps zoomed models eligible', async () => {
  const script = await readFile(new URL('../iphone-classic.js', import.meta.url), 'utf8');
  for (const [renderer, os, w, h, expected] of [
    ['Apple A7 GPU', '10_3_3', 320, 568, 'iPhone 5s'],
    ['PowerVR SGX 543', '10_3_3', 320, 568, 'iPhone 5 / iPhone 5c'],
    ['Apple A9 GPU', '11_4_1', 320, 568, 'iPhone 6s / iPhone SE (1st generation)'],
    ['Apple A10 GPU', '11_4_1', 375, 667, 'iPhone 7'],
    ['Apple GPU', '11_4_1', 375, 667, 'iPhone'],
    ['Apple A10 GPU, or similar', '11_4_1', 375, 667, 'iPhone'],
    ['Apple A10 GPU', '12_2', 375, 667, 'iPhone'],
  ]) {
    let contexts = 0, released = 0;
    const gl = { getExtension: n => n === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 37446 } : { loseContext() { released++; } },
      getParameter: () => renderer };
    const window = { document: { createElement: () => ({ getContext() { contexts++; return gl; } }) },
      screen: { width: w, height: h }, devicePixelRatio: 2, navigator: { userAgent: safari(Number(os.split('_')[0])).replace(/OS \d+_7/, `OS ${os}`) } };
    runInNewContext(script, { window, Promise: undefined, fetch: undefined, JSON: undefined });
    const r = window.DevicorClassic.detect();
    assert.equal(r.label, expected); assert.equal(r.modelCode, null);
    assert.equal(contexts, os === '12_2' ? 0 : 1); assert.equal(released, contexts);
  }
});

test('classic Safari and the public API agree on legacy firmware, including the three-way collision', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const classic = await readFile(new URL('../iphone-classic.js', import.meta.url), 'utf8');
  const launch = 'Mozilla/5.0 (iPhone; U; CPU like Mac OS X; en) AppleWebKit/420+ (KHTML, like Gecko) Version/3.0 Mobile/1A543a Safari/419.3';
  const os3 = 'Mozilla/5.0 (iPhone; U; CPU iPhone OS 3_1_3 like Mac OS X; en-us) AppleWebKit/528.18 (KHTML, like Gecko) Version/4.0 Mobile/7E18 Safari/528.16';
  const ios4 = 'Mozilla/5.0 (iPhone; U; CPU iPhone OS 4_3_5 like Mac OS X; en-us) AppleWebKit/533.17.9 (KHTML, like Gecko) Version/5.0.2 Mobile/8L1 Safari/6533.18.5';
  const ios7 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 7_0_5 like Mac OS X) AppleWebKit/537.51.1 (KHTML, like Gecko) Version/7.0 Mobile/11B601 Safari/9537.53';
  const ios12 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 12_3_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1.1 Mobile/15E148 Safari/604.1';
  const { entries } = JSON.parse(await staticPage('/iphone.json'));
  const compatible = Object.keys(entries).filter(name => {
    const p = entries[name];
    return p.ios[0] <= 3 && (p.ios[1] == null || p.ios[1] >= 3) &&
      p.displays.some(([w,h,dpr]) => w === 320 && h === 480 && dpr === 1);
  });
  // Independent oracle: the iPhone restore product list for build 7E18.
  assert.deepEqual(compatible.sort(), ['iPhone (1st generation)', 'iPhone 3G', 'iPhone 3GS']);
  for (const [ua, w, h, dpr, expected] of [
    [launch, 320, 480, 1, 'iPhone (1st generation)'],
    [os3, 320, 480, 1, 'iPhone'], // iPhone1,1; iPhone1,2; iPhone2,1 all shipped this build.
    [ios4, 320, 480, 1, 'iPhone 3GS'],
    [ios4.replace('4_3_5', '4_2_1').replace('8L1', '8C148'), 320, 480, 1, 'iPhone 3G / iPhone 3GS'],
    [safari(6).replace('6_7', '6_1_6'), 320, 480, 1, 'iPhone 3GS'],
    [ios7.replace('7_0_5', '7_0_1').replace('11B601', '11A470a'), 320, 568, 2, 'iPhone 5c / iPhone 5s'],
    [ios7, 320, 568, 2, 'iPhone 5c / iPhone 5s'],
    [ios7.replace('7_0_5', '7_0_6').replace('11B601', '11B651'), 320, 568, 2, 'iPhone'],
    [safari(9).replace('9_7', '9_3_6'), 320, 480, 2, 'iPhone 4S'],
    [safari(10).replace('10_7', '10_3_4'), 568, 320, 2, 'iPhone 5 / iPhone 5c'],
    [safari(12).replace('12_7', '12_5_8'), 320, 568, 2, 'iPhone 5s / iPhone 6'],
    [ios12, 414, 736, 3, 'iPhone 8 Plus'],
    [ios12, 375, 667, 3, 'iPhone 8 Plus'],
    [ios12.replace('12_3_2', '12_3_1'), 414, 736, 3, 'iPhone'],
  ]) {
    const window = { navigator: { userAgent: ua }, screen: { width: w, height: h }, devicePixelRatio: dpr };
    runInNewContext(classic, { window, Promise: undefined, fetch: undefined, JSON: undefined });
    const old = window.DevicorClassic.detect();
    const modern = await identify({ userAgent: ua, width: w, height: h, dpr });
    assert.equal(old.label, expected);
    assert.equal(modern.label, expected);
    assert.equal(old.modelCode, null);
    assert.equal(old.match, modern.match);
    assert.equal(old.model, modern.model);
  }
});
const reduced = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/132.0.0.0 Mobile Safari/537.36';

test('Safari 14 can load iPhone profiles and use reported Apple IDs without Object.hasOwn', async t => {
  const responses = new Map(await Promise.all(['iphone', 'apple'].map(async part =>
    [`https://catalog.test/${part}.json`, new Response(await staticPage(`/${part}.json`))])));
  t.mock.method(globalThis, 'fetch', async url => responses.get(url));
  const { identify } = createDetector({ catalogURL: 'https://catalog.test/', storage: null });
  const hasOwn = Object.getOwnPropertyDescriptor(Object, 'hasOwn');
  Object.defineProperty(Object, 'hasOwn', { ...hasOwn, value: undefined });
  t.after(() => Object.defineProperty(Object, 'hasOwn', hasOwn));
  const userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 14_8_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/14.1.2 Mobile/15E148 Safari/604.1';
  const observed = await identify({ userAgent, width: 390, height: 844, dpr: 3 });
  assert.equal(observed.formFactor.type, 'phone');
  assert.equal(observed.catalogStatus, 'current');
  assert.equal(observed.label, 'iPhone 12 / iPhone 12 Pro');
  assert.equal((await identify({ appleIdentifier: 'iPhone13,2' })).model, 'iPhone 12');
});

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

test('a frozen iOS token never excludes a newer iPhone model', async t => {
  const { identify } = createDetector({ ...await serve(t, staticPage), iphoneOrder: ['iPhone 18 Pro'] });
  const old = await identify({ ...phone, userAgent: safari(16) });
  assert.equal(old.label, 'iPhone 14 Pro');
  assert.equal(old.match, 'estimated');
  assert.ok(old.estimate.evidence.includes('ios'));
  const modern = await identify({ ...phone, width: 402, height: 874 });
  assert.equal(modern.label, 'iPhone 18 Pro');
  assert.equal(modern.estimate.observed.iosVersion, null);
});

test('desktop-mode iPhone estimates do not convert the Safari version into an OS version', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const userAgent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Safari/605.1.15';
  const result = await identify({ userAgent, maxTouchPoints: 5, width: 393, height: 852, dpr: 3 });
  assert.equal(result.family, 'iPhone');
  assert.equal(result.model, null);
  assert.equal(result.modelDiagnostics.observed.iosVersion, null);
});

for (const [renderer, width, height, os, label, chip] of [
  ['PowerVR SGX 543', 320, 568, 10, 'iPhone 5 / iPhone 5c', null],
  ['PowerVR SGX 543', 320, 480, 7, 'iPhone 4S', null],
  ['PowerVR SGX 535', 320, 480, 7, 'iPhone 4', null],
  ['PowerVR G6430', 320, 568, 12, 'iPhone 5s', null],
  ['PowerVR GT 7600', 320, 568, 15, 'iPhone 6s / iPhone SE (1st generation)', null],
  ['PowerVR SGX 543, or similar', 320, 568, 10, 'iPhone', null],
]) {
  test(`legacy renderer ${renderer} at ${width}×${height} on iOS ${os} → ${label}`, async t => {
    const { identify } = createDetector(await serve(t, staticPage));
    const result = await identify({ userAgent: safari(os), width, height, dpr: 2, gpuRenderer: renderer });
    const diagnostics = result.estimate ?? result.modelDiagnostics;
    assert.equal(result.label, label);
    assert.equal(result.modelCode, null);
    assert.equal(diagnostics.observed.chip, chip);
    assert.equal(diagnostics.observed.legacyGpu ?? null, renderer.endsWith('similar') ? null : renderer);
  });
}

for (const [name, major, minor, width, height, dpr, observations, expected] of [
  ['iPhone 7 on its original iOS', 10, 3, 375, 667, 2, { p3: true }, 'iPhone 7'],
  ['iPhone 7 or 8 with P3', 12, 1, 375, 667, 2, { p3: true }, 'iPhone 7 / iPhone 8'],
  ['iPhone 7 Plus or 8 Plus with P3 before iOS 15.8', 15, 7, 414, 736, 3, { p3: true }, 'iPhone 7 Plus / iPhone 8 Plus'],
  ['sRGB does not identify a first-generation SE', 15, 8, 320, 568, 2, { p3: false }, 'iPhone'],
  ['A13 and later stay eligible when Safari 15.1 reports LDR only', 15, 1, 375, 667, 2, { p3: true, astcProfile: 'ldr' }, 'iPhone'],
  ['LDR alone does not distinguish an iPhone 8 on iOS 16.7', 16, 7, 375, 667, 2, { astcProfile: 'ldr' }, 'iPhone'],
  ['A11 must not match positive ASTC HDR', 16, 7, 375, 667, 2, { astcProfile: 'hdr' }, 'iPhone SE (2nd generation) / iPhone SE (3rd generation)'],
  ['iPhone 12 mini remains ambiguous among HDR-capable phones', 16, 5, 375, 812, 3, { astcProfile: 'hdr' }, 'iPhone'],
  ['positive ProRes type support narrows the iOS 15.6 mini cohort', 15, 6, 375, 812, 3,
    { astcProfile: 'hdr', proResType: true }, 'iPhone 13 Pro Max / iPhone 13 mini'],
  ['absent ProRes type support does not identify a 12 mini', 15, 6, 375, 812, 3,
    { astcProfile: 'hdr', proResType: false }, 'iPhone'],
  ['an iOS 16 observation must not inherit the 15.6 ProRes rule', 16, 6, 375, 812, 3,
    { astcProfile: 'hdr', proResType: true }, 'iPhone'],
  ['positive ProRes distinguishes the iOS 15.6 SE models', 15, 6, 375, 667, 2,
    { astcProfile: 'hdr', p3: true, proResType: true }, 'iPhone SE (3rd generation)'],
]) {
  test(`legacy iPhone capability evidence: ${name}`, async t => {
    const userAgent = safari(major).replace(`OS ${major}_7`, `OS ${major}_${minor}`).replace(`Version/${major}.0`, `Version/${major}.${minor}`);
    const { identify } = createDetector(await serve(t, staticPage));
    const result = await identify({ userAgent, width, height, dpr, ...observations });
    assert.equal(result.label, expected);
    assert.equal(result.modelCode, null);
  });
}

for (const [os, version, width, height, dpr, observations, expected] of [
  ['15_7', '15.6,2', 375, 812, 3, { astcProfile: 'hdr', proResType: true }, 'iPhone 13 Pro Max / iPhone 13 mini'],
  ['15_7_1', '15.6,2', 375, 812, 3, { astcProfile: 'hdr', proResType: true }, 'iPhone'],
  ['12_5_8', '12.1.2', 320, 568, 2, {}, 'iPhone 5s / iPhone 6'],
  ['12_4_1', '12.1.2', 320, 568, 2, {}, 'iPhone'],
  ['15_8_8', '15.6.1', 375, 667, 2, { p3: true }, 'iPhone 7'],
  ['15_8_8', '15.6.1', 414, 736, 3, { p3: true }, 'iPhone 7 Plus'],
  ['15_8_8', '15.6.1', 320, 568, 2, { p3: false, srgb: true }, 'iPhone 6s / iPhone SE (1st generation)'],
  ['15_8_8', '15.6.1', 320, 568, 2, { p3: false }, 'iPhone'],
  ['15_8_8', '15.6.1', 320, 568, 2, { p3: false, srgb: true, multipleDisplays: true }, 'iPhone'],
  ['16_7_2', '16.6', 375, 667, 2, {}, 'iPhone'],
  ['16_7_3', '16.6', 375, 667, 2, {}, 'iPhone 8'],
  ['16_7', '16.6', 375, 667, 2, {}, 'iPhone'],
]) {
  test(`maintenance iOS ${os} at ${width}×${height}: ${expected}`, async t => {
    const userAgent = safari(15).replace('OS 15_7', `OS ${os}`).replace('Version/15.0', `Version/${version}`);
    const { identify } = createDetector(await serve(t, staticPage));
    const result = await identify({ userAgent, width, height, dpr, ...observations });
    assert.equal(result.label, expected);
    assert.equal(result.modelCode, null);
  });
}

for (const [display, width, height, layout] of [
  ['outer (physical capture)', 466, 678, [382, 580]],
  ['inner, rotated (catalog replay)', 890, 626, undefined],
]) {
  test(`Duo ${display}: Safari 27.0 is a browser version, not an iOS 27.0 exclusion`, async t => {
    const { identify } = createDetector(await serve(t, staticPage));
    const input = { width, height, dpr: 3, layoutViewport: layout };
    const result = await identify({ ...input, userAgent: safari(18, 27) });
    assert.equal(result.model, 'iPhone Duo');
    assert.equal(result.match, 'estimated');
    assert.equal(result.formFactor.type, 'phone');
    assert.equal(result.estimate.observed.iosVersion, null);
    assert.equal((await identify({ ...input, userAgent: safari(18, 26) })).model, 'iPhone Duo');
    assert.equal((await identify({ ...input, userAgent: safari(18, 27).replace('18_7', '26_6') })).model, null);
  });
}

test('AV1 at 390×844 distinguishes the 16e before the 17e launch firmware', async t => {
  const { identify } = createDetector({ ...await serve(t, staticPage), iphoneOrder: ['iPhone 17e'] });
  const input = { ...phone, width: 390, height: 844, av1: true };
  const before = await identify({ ...input, userAgent: phone.userAgent.replace('OS 18_7', 'OS 26_2') });
  assert.equal(before.model, 'iPhone 16e');
  assert.equal(before.estimate.confidence, 'medium');
  assert.equal(before.estimate.observed.iosVersion, '26.2');
  assert.ok(before.estimate.evidence.includes('ios'));

  const eligible = await identify({ ...input, userAgent: phone.userAgent.replace('OS 18_7', 'OS 26_3') });
  assert.equal(eligible.model, 'iPhone 17e');
  assert.equal(eligible.estimate.confidence, 'low');
  const frozen = await identify({ ...input, userAgent: phone.userAgent.replace('Version/26.0 ', 'CriOS/148.0 ') });
  assert.equal(frozen.model, 'iPhone 17e');
  assert.equal(frozen.estimate.observed.iosVersion, null);
});

test('the 16e is incompatible with a pre-launch, unfrozen iOS 18 token', async t => {
  const { identify } = createDetector({ ...await serve(t, staticPage), iphoneOrder: ['iPhone 14'] });
  const input = { ...phone, width: 390, height: 844, userAgent: safari(18).replace('18_7', '18_2') };
  const before = await identify({ ...input, av1: true });
  assert.equal(before.model, 'iPhone 14');
  assert.equal(before.estimate.observed.iosVersion, '18.2');
  assert.ok(before.estimate.evidence.includes('signal-conflict'));
  const eligible = await identify({ ...input, userAgent: input.userAgent.replace('18_2', '18_3'), av1: true });
  assert.equal(eligible.model, 'iPhone 16e');
});

const a16Pair = ['iPhone 14 Pro', 'iPhone 15'];
const av1Pair = ['iPhone 15 Pro', 'iPhone 16'];

for (const [av1, hz, model, confidence, candidates] of [
  [false, 60, null, null, a16Pair],
  [false, 120, 'iPhone 14 Pro', 'medium'],
  [true, 120, 'iPhone 15 Pro', 'medium'],
  [true, 60, null, null, av1Pair],
  [undefined, 60, null, null],
]) {
  test(`shared 393×852 display, AV1 ${av1}, ${hz} Hz → ${model ?? candidates?.join(' / ') ?? 'unresolved model'}`, async t => {
    const api = await serve(t, staticPage);
    const { identify } = createDetector(api);
    const r = await identify({ ...phone, width: 852, height: 393, av1, refreshHz: hz });
    assert.equal(r.label, model ?? candidates?.join(' / ') ?? 'iPhone');
    assert.equal(r.model, model);
    assert.equal(r.modelCode, null);
    assert.equal(r.match, model ? 'estimated' : 'family');
    assert.equal(r.estimate?.confidence ?? null, confidence);
    assert.equal(r.modelDiagnostics?.reason, model ? undefined : 'ambiguous');
    assert.deepEqual(r.modelDiagnostics?.candidates, candidates);
    assert.deepEqual(api.requests, ['/iphone.json']);
  });
}

for (const [scenario, input] of [
  ['only near display modes match', { width: 394, av1: false }],
  ['BC and AV1 disagree', { gpuBc: false, av1: true }],
]) {
  test(`an ambiguous iPhone stays at the family label when ${scenario}`, async t => {
    const { identify } = createDetector(await serve(t, staticPage));
    const result = await identify({ ...phone, ...input });
    assert.equal(result.label, 'iPhone');
    assert.equal(result.model, null);
    assert.equal(result.modelDiagnostics.reason, 'ambiguous');
    assert.equal(result.modelDiagnostics.candidates, undefined);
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
  const optedIn = await identify({ ...phone, av1: false });
  assert.equal(optedIn.model, 'iPhone 14 Pro');
  assert.equal(optedIn.estimate.confidence, 'low');
  assert.ok(optedIn.estimate.evidence.includes('site-prior'));
  assert.equal((await identify({ ...phone, av1: true })).model, null);
});

test('mismatched displays and first-visit catalog failures do not fabricate a model', async t => {
  const api = await serve(t, staticPage);
  assert.equal((await createDetector(api).identify({ ...phone, width: 393, height: 810 })).match, 'family');
  const offline = await createDetector(await serve(t, () => null)).identify(phone);
  assert.equal(offline.catalogStatus, 'unavailable');
  assert.equal(offline.label, 'iPhone');
  assert.equal(offline.model, null);
});

function phoneBrowser(t, { userAgent = phone.userAgent, mp4 = '', webm = null, mediaCapabilities, gpu,
  screen = { width: 393, height: 852 }, dpr = 3, layout, reducedMotion = false } = {}) {
  t.mock.getter(globalThis, 'navigator', () => ({ userAgent, mediaCapabilities, gpu }));
  let time = 0;
  let interval = 1000 / 60;
  for (const [name, value] of Object.entries({
    document: { visibilityState: 'visible', querySelectorAll: () => layout ? [{ content: layout.meta }] : [],
      documentElement: { clientWidth: layout?.clientWidth ?? layout?.width }, createElement: name => name === 'video' ? {
      canPlayType: mime => {
        if (mime.includes('avc1')) return 'probably';
        if (mime.includes('vp09')) return webm === null ? '' : 'probably';
        if (mime.includes('av01')) return mime.startsWith('video/webm') ? webm ?? '' : mp4;
        return '';
      },
    } : { getContext: () => null } },
    screen, devicePixelRatio: dpr, matchMedia: query => ({ matches: query === '(prefers-reduced-motion: reduce)' && reducedMotion }),
    ...(layout ? { top: layout.embedded ? {} : globalThis, innerWidth: layout.width, innerHeight: layout.height,
      visualViewport: { width: layout.visualWidth ?? layout.width, scale: layout.scale ?? 1 } } : {}),
    requestAnimationFrame: callback => { queueMicrotask(() => callback(time += interval)); return 1; },
    cancelAnimationFrame: () => {},
  })) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => { if (prev) Object.defineProperty(globalThis, name, prev); else delete globalThis[name]; });
  }
  return hz => { interval = 1000 / hz; };
}

const graphicsCollision = [402, 874];
for (const [os, browserMajor, width, height, expected] of [
  ['14_2_1', 14, 375, 812, 'iPhone 12 Pro Max / iPhone 12 mini'],
  ['16_0_1', 16, 390, 844, 'iPhone 14'],
  ['16_0_1', 16, 375, 812, 'iPhone 14 Plus / iPhone 14 Pro Max'],
  ['14_2', 14, 375, 812, 'iPhone'],
  ['16_0_2', 16, 390, 844, 'iPhone'],
  ['16_0_1_7', 16, 390, 844, 'iPhone'],
  ['16_0_1', 26, 390, 844, 'iPhone 14'],
]) {
  test(`firmware distribution: OS ${os}, Safari ${browserMajor}, ${width}px`, async t => {
    const userAgent = safari(18, browserMajor).replace('OS 18_7', `OS ${os}`);
    const { identify } = createDetector(await serve(t, staticPage));
    const r = await identify({ userAgent, width, height, dpr: 3 });
    assert.equal(r.label, expected);
    assert.equal(r.modelCode, null);
    if (expected !== 'iPhone') {
      assert.equal(r.match, expected.includes(' / ') ? 'family' : 'estimated');
      assert.ok((r.estimate ?? r.modelDiagnostics).evidence.includes('ios-distribution'));
    }
  });
}

for (const [os, browser, expected] of [
  ['18_7_3', '18.7.3', 'iPhone XS / iPhone XS Max'],
  ['18_7_12', '18.7.12', 'iPhone XS / iPhone XS Max'],
  ['18_7_2', '18.7.2', 'iPhone'],
  ['18_7_7', '18.7.7', 'iPhone'],
  ['18_7_8', '18.7.8', 'iPhone'],
  ['18_7_13', '18.7.13', 'iPhone'],
  ['18_7', '18.7.3', 'iPhone'],
  ['18_7_3', '26.0', 'iPhone XS / iPhone XS Max'],
]) {
  test(`A12 firmware distribution: OS ${os}, Safari ${browser} → ${expected}`, async t => {
    const userAgent = safari(18, 18).replace('OS 18_7', `OS ${os}`).replace('Version/18.0', `Version/${browser}`);
    const { identify } = createDetector(await serve(t, staticPage));
    const result = await identify({ userAgent, width: 375, height: 812, dpr: 3 });
    assert.equal(result.label, expected);
    assert.equal(result.model, null);
    assert.equal(result.modelCode, null);
    assert.equal(result.modelDiagnostics.evidence.includes('ios-distribution'), expected !== 'iPhone');
  });
}
const pair17 = 'iPhone 17 / iPhone 17 Pro';
for (const [scenario, browser, screen, webGLRender, expected, os = '18_7'] of [
  ['4× alone does not exclude Apple10', '26.4', graphicsCollision, { samples: 4 }, 'iPhone'],
  ['working 8× rendering with a reported iOS 26 token', '27.2', graphicsCollision, { samples: 8 }, pair17, '26_4'],
  ['FP32 flush cannot exclude A20 Pro even on the measured Safari release', '27.2', [414, 896], { samples: 8, fp32Subnormals: 'flushed' }, 'iPhone'],
  ['FP32 preservation alone cannot identify A20 Pro', '27.2', graphicsCollision, { samples: 8, fp32Subnormals: 'preserved' }, 'iPhone'],
  ['8× but no valid FP32 readback', '27.2', graphicsCollision, { samples: 8 }, 'iPhone'],
  ['unverified Safari build can hide preservation', '27.3', graphicsCollision, { samples: 8, fp32Subnormals: 'flushed' }, 'iPhone'],
  ['an untested Safari patch is not the measured FP32 build', '27.2.1', graphicsCollision, { samples: 8, fp32Subnormals: 'flushed' }, 'iPhone'],
  ['FP32 result without the baseline render', '27.2', graphicsCollision, { fp32Subnormals: 'flushed' }, 'iPhone'],
  ['8× distinguishes the later e-model from other 390px phones', '27.2', [390, 844], { samples: 8 }, 'iPhone 17e'],
]) {
  test(`Safari hardware operations: ${scenario}`, async t => {
    const { identify } = createDetector(await serve(t, staticPage));
    const [width, height] = screen;
    const userAgent = safari(18, 27).replace('OS 18_7', `OS ${os}`).replace('Version/27.0', `Version/${browser}`);
    const result = await identify({ userAgent, width, height, dpr: 3,
      layoutViewport: [width === 414 ? 402 : width, 714], layoutAtUnitScale: true, webGLRender });
    assert.equal(result.label, expected);
    assert.equal(result.modelCode, null);
    if (expected === pair17) assert.deepEqual(result.modelDiagnostics.candidates, ['iPhone 17', 'iPhone 17 Pro']);
  });
}

test('a rounded screen with unqualified layout does not use a graphics challenge', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const result = await identify({ userAgent: safari(18, 27).replace('27.0', '27.2'), width: 414, height: 896, dpr: 3,
    layoutViewport: [402, 714], layoutAtUnitScale: false, webGLRender: { samples: 8, fp32Subnormals: 'flushed' } });
  assert.equal(result.label, 'iPhone');
  assert.equal(result.modelDiagnostics.observed.webGLRender, undefined);
});

const firefoxIPhone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/155 Mobile/15E148 Version/26.4';
const chromeIPhone = firefoxIPhone.replace('FxiOS/155 Mobile/15E148 Version/26.4', 'CriOS/149.0.0.0 Mobile/15E148 Safari/604.1');

test('changing only the browser token does not change a verified 390px encoder/GPU result', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const captures = JSON.parse(await readFile(new URL('../tools/research/iphone-workgroups.json', import.meta.url)));
  const { avcSlices, hevcSlices, groups } = captures.find(row => row.model === 'iPhone 12 Pro' && row.safari === '26.6.1');
  for (const userAgent of [safari(18, 26).replace('26.0', '26.6.1'), safari(18, 27), chromeIPhone, firefoxIPhone]) {
    const r = await identify({ userAgent, width: 390, height: 844, dpr: 3, layoutViewport: [390, 699], layoutAtUnitScale: true,
      gpuBc: false, workgroupTimes: groups, videoEncode: { avcSlices, hevcSlices, hevcIdr: hevcSlices[0] } });
    assert.equal(r.label, 'iPhone 12 / iPhone 12 Pro', userAgent);
    assert.equal(r.model, null);
  }
});

test('a rounded iPhone screen uses the same layout and GPU evidence in different browsers', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  for (const userAgent of [safari(18, 26), chromeIPhone, firefoxIPhone]) {
    const r = await identify({ userAgent, width: 414, height: 896, dpr: 3, layoutViewport: [393, 695], layoutAtUnitScale: true, gpuBc: false });
    assert.equal(r.label, 'iPhone 14 Pro / iPhone 15', userAgent);
  }
});

const firefoxSE = { userAgent: firefoxIPhone, width: 375, height: 667, dpr: 2,
  layoutViewport: [375, 548], layoutAtUnitScale: true };
for (const [scenario, evidence, expected] of [
  ['screenshot without more evidence', { layoutViewport: undefined, layoutAtUnitScale: undefined }, 'iPhone'],
  ['Apple6-compatible ASTC does not exclude a zoomed iPhone 11', { astcProfile: 'hdr' }, 'iPhone'],
  ['Apple7 float rendering without WebGPU', { webGLRender: { rg32fSamples: 4 } }, 'iPhone SE (3rd generation)'],
  ['positive subgroups', { gpuSubgroups: true }, 'iPhone SE (3rd generation)'],
  ['missing layout with positive subgroups', { layoutViewport: undefined, layoutAtUnitScale: false, gpuSubgroups: true }, 'iPhone'],
  ['unqualified layout with float rendering', { layoutAtUnitScale: false, webGLRender: { rg32fSamples: 4 } }, 'iPhone'],
  ['multiple displays with positive subgroups', { multipleDisplays: true, gpuSubgroups: true }, 'iPhone'],
  ['single-sample float target', { webGLRender: { rg32fSamples: 0 } }, 'iPhone'],
]) {
  test(`Firefox iOS SE geometry: ${scenario}`, async t => {
    const { identify } = createDetector(await serve(t, staticPage));
    const result = await identify({ ...firefoxSE, ...evidence });
    assert.equal(result.label, expected);
    assert.equal(result.modelCode, null);
    const diagnostics = result.estimate ?? result.modelDiagnostics;
    assert.ok(diagnostics.evidence.includes('screen-bucket'));
  });
}

for (const [actualSamples, expected] of [[4, 'iPhone SE (3rd generation)'], [0, 'iPhone']]) {
  test(`live SE float probe requires a real 4× target, not its advertised sample count (${actualSamples})`, async t => {
    phoneBrowser(t, { userAgent: firefoxIPhone, screen: { width: 375, height: 667, orientation: { type: 'portrait-primary' } },
      layout: { width: 375, height: 548, meta: 'width=device-width, initial-scale=1' }, dpr: 2 });
    const gl = {
      RENDERBUFFER: 0x8d41, RG32F: 0x8230, SAMPLES: 0x80a9, RENDERBUFFER_SAMPLES: 0x8cab,
      FRAMEBUFFER: 0x8d40, COLOR_ATTACHMENT0: 0x8ce0, FRAMEBUFFER_COMPLETE: 0x8cd5,
      COLOR: 0x1800, NO_ERROR: 0,
      getExtension(name) {
        if (name === 'EXT_color_buffer_float') return {};
        if (name === 'WEBGL_debug_renderer_info') return { UNMASKED_RENDERER_WEBGL: 0x9246 };
        return null;
      },
      getParameter: () => 'Apple GPU',
      getInternalformatParameter: () => new Int32Array([4, 2]),
      createFramebuffer: () => ({}), createRenderbuffer: () => ({}),
      bindFramebuffer() {}, bindRenderbuffer() {}, renderbufferStorageMultisample() {}, framebufferRenderbuffer() {},
      checkFramebufferStatus: () => 0x8cd5, getRenderbufferParameter: () => actualSamples,
      clearBufferfv() {}, finish() {}, getError: () => 0, isContextLost: () => false,
    };
    const createElement = document.createElement;
    t.mock.method(document, 'createElement', name => name === 'canvas' ? { getContext: type => type === 'webgl2' ? gl : null } : createElement(name));
    const result = await createDetector(await serve(t, staticPage)).detect();
    assert.equal(result.label, expected);
    assert.equal((result.estimate ?? result.modelDiagnostics).observed.webGLRender?.rg32fSamples, actualSamples || undefined);
  });
}

const proMaxPair = 'iPhone 17 Pro Max / iPhone 18 Pro Max';
for (const [scenario, overrides, expected] of [
  ['reported signals alone', {}, 'iPhone'],
  ['verified 8×', { webGLRender: { samples: 8 } }, proMaxPair],
  ['verified 4×', { webGLRender: { samples: 4 } }, 'iPhone'],
  ['unqualified layout', { layoutAtUnitScale: false, webGLRender: { samples: 8 } }, 'iPhone'],
  ['different engine with verified Apple rendering', { userAgent: firefoxIPhone.replace('AppleWebKit/605.1.15', 'Gecko/155'),
    webGLRender: { samples: 8 } }, proMaxPair],
  ['FP32 matching a Safari result', { userAgent: firefoxIPhone.replace('Version/26.4', 'Version/27.2 Safari/604.1'),
    webGLRender: { samples: 8, fp32Subnormals: 'preserved' } }, proMaxPair],
]) {
  test(`Firefox iOS Pro Max geometry: ${scenario}`, async t => {
    const { identify } = createDetector(await serve(t, staticPage));
    const result = await identify({ userAgent: firefoxIPhone, width: 440, height: 956, dpr: 3, gpuBc: true,
      layoutViewport: [440, 780], layoutAtUnitScale: true, ...overrides });
    assert.equal(result.label, expected);
    assert.equal(result.model, null);
    assert.equal(result.modelCode, null);
    assert.equal(result.modelDiagnostics.observed.ios, null);
    assert.equal(result.modelDiagnostics.observed.webGLRender?.fp32Subnormals, undefined);
  });
}

const a15Encode = { avcSlices: [5855, 268, 316, 359, 254, 186, 269, 318], hevcIdr: 4110 };
const noGPUVideoCaptures = {
  a14: { avcSlices: [5855, 311, 286, 339, 265, 190, 254, 290], hevcIdr: 4097, hevcSlices: [4097, 352, 483, 615, 2139, 292, 382, 1004] },
  a15: { avcSlices: [5855, 268, 260, 316, 254, 232, 275, 345], hevcIdr: 4110, hevcSlices: [4110, 272, 419, 427, 2098, 231, 294, 553] },
};

test('physical 428px encoder captures narrow without GPU timing or a Safari token', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const layout = { width: 428, height: 926, dpr: 3, layoutViewport: [428, 745], layoutAtUnitScale: true };
  for (const [videoEncode, label, model, observedUA] of [
    [noGPUVideoCaptures.a14, 'iPhone 12 Pro Max', 'iPhone 12 Pro Max', safari(18).replace('Version/18.0', 'Version/18.5')],
    [noGPUVideoCaptures.a15, 'iPhone 13 Pro Max / iPhone 14 Plus', null, safari(17).replace('Version/17.0', 'Version/17.6')],
  ]) {
    for (const userAgent of [observedUA, chromeIPhone, firefoxIPhone]) {
      const result = await identify({ ...layout, userAgent, videoEncode });
      assert.equal(result.label, label);
      assert.equal(result.model, model);
      assert.equal(result.modelCode, null);
      assert.ok((result.estimate ?? result.modelDiagnostics).evidence.includes('video-encode'));
    }
  }
});

test('the 428px fallback does not weaken the full signature, layout or GPU vetoes', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const input = { userAgent: firefoxIPhone, width: 428, height: 926, dpr: 3,
    layoutViewport: [428, 745], layoutAtUnitScale: true, videoEncode: noGPUVideoCaptures.a15 };
  for (const overrides of [
    { layoutViewport: [428, 745], layoutAtUnitScale: false }, { multipleDisplays: true },
    { width: 375, height: 812, layoutViewport: [375, 640] },
    { width: 414, height: 896 }, { gpuBc: true }, { workgroupTimes: {} },
    { videoEncode: { ...input.videoEncode, hevcSlices: noGPUVideoCaptures.a14.hevcSlices } },
    { videoEncode: { ...input.videoEncode, hevcSlices: input.videoEncode.hevcSlices.slice(0, -1) } },
    { videoEncode: { ...input.videoEncode, avcSlices: [...input.videoEncode.avcSlices.slice(0, -1), 346] } },
  ]) {
    const result = await identify({ ...input, ...overrides });
    assert.equal(result.label, 'iPhone');
    assert.ok(!result.modelDiagnostics?.evidence.includes('video-encode'));
  }
});

for (const [model, userAgent, videoEncode] of [
  ['11', safari(18).replace('OS 18_7', 'OS 18_4').replace('Version/18.0', 'Version/18.4'), {
    avcSlices: noGPUVideoCaptures.a14.avcSlices, hevcIdr: 4097, hevcSlices: [4097, 407, 527, 650, 2185, 266, 370, 836],
  }],
  ['15', safari(17).replace('OS 17_7', 'OS 17_6_1').replace('Version/17.0', 'Version/17.6'), {
    avcSlices: noGPUVideoCaptures.a15.avcSlices, hevcIdr: 4110, hevcSlices: [4110, 272, 419, 425, 2095, 224, 283, 414],
  }],
]) {
  test(`physical iPhone ${model} codec collision must not trigger the 428px fallback`, async t => {
    const { identify } = createDetector(await serve(t, staticPage));
    // Deliberately substitute the target screen; only the encoder output was observed on this phone.
    const result = await identify({ userAgent, videoEncode, width: 428, height: 926, dpr: 3,
      layoutViewport: [428, 745], layoutAtUnitScale: true });
    assert.equal(result.label, 'iPhone');
    assert.ok(!result.modelDiagnostics.evidence.includes('video-encode'));
  });
}

test('428px needs the complete A15 codec observation and the 21-workgroup step', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const captures = JSON.parse(await readFile(new URL('../tools/research/iphone-workgroups.json', import.meta.url)));
  const { groups, avcSlices, hevcSlices } = captures.find(row => row.role === '428px joint capture');
  const input = { userAgent: safari(18, 26).replace('Version/26.0', 'Version/26.6.1'), width: 428, height: 926, dpr: 3,
    layoutViewport: [428, 781], layoutAtUnitScale: true, gpuBc: false,
    videoEncode: { avcSlices, hevcIdr: hevcSlices[0], hevcSlices }, workgroupTimes: groups };
  const result = await identify(input);
  assert.equal(result.label, 'iPhone 13 Pro Max / iPhone 14 Plus');
  assert.equal(result.model, null);
  assert.equal(result.modelCode, null);
  assert.ok(result.modelDiagnostics.evidence.includes('gpu-workgroups'));
  for (const change of [ { workgroupTimes: undefined }, { videoEncode: a15Encode }, { gpuBc: undefined },
    { layoutAtUnitScale: false }, { width: 414, height: 896, layoutViewport: [425, 781] },
    { workgroupTimes: captures.find(row => row.model === 'iPhone 12 Pro').groups } ]) {
    assert.equal((await identify({ ...input, ...change })).label, 'iPhone');
  }
});
test('428px A14 estimate requires the full vectors and 17-workgroup step', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const captures = JSON.parse(await readFile(new URL('../tools/research/iphone-workgroups.json', import.meta.url)));
  // The actual 12 Pro control has a 390px panel. Deliberately replay its A14
  // measurements in the 428px cohort; this is not a physical 12 Pro Max run.
  const control = captures.find(row => row.role === 'same-build A14 control for 428px');
  const { avcSlices, hevcSlices, groups } = control;
  const userAgent = safari(18, 26).replace('Version/26.0', 'Version/26.6.1');
  const videoEncode = { avcSlices, hevcSlices, hevcIdr: hevcSlices[0] };
  const input = { userAgent, width: 428, height: 926, dpr: 3, layoutViewport: [428, 781], layoutAtUnitScale: true,
    gpuBc: false, videoEncode, workgroupTimes: groups };
  const result = await identify(input);
  assert.equal(result.label, 'iPhone 12 Pro Max');
  assert.equal(result.match, 'estimated');
  assert.equal(result.modelCode, null);
  assert.equal(result.estimate.confidence, 'low');
  assert.equal(result.estimate.observed.workgroupBoundary, 17);
  for (const change of [
    { workgroupTimes: captures.find(row => row.role === '428px joint capture').groups },
    { workgroupTimes: undefined }, { gpuBc: undefined },
    { videoEncode: { avcSlices, hevcIdr: hevcSlices[0] } },
    { videoEncode: { ...videoEncode, hevcSlices: [...hevcSlices.slice(0, -1), 804] } },
    { width: 414, height: 896, layoutViewport: [425, 781] }, { layoutAtUnitScale: false },
  ]) {
    assert.equal((await identify({ ...input, ...change })).label, 'iPhone');
  }
});
test('390px A15 cohort requires agreement between full codec output and the measured GPU step', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const captures = JSON.parse(await readFile(new URL('../tools/research/iphone-workgroups.json', import.meta.url)));
  const input = { userAgent: safari(18, 26).replace('Version/26.0', 'Version/26.6.1'), width: 390, height: 844,
    dpr: 3, layoutViewport: [390, 699], layoutAtUnitScale: true, gpuBc: false,
    videoEncode: { ...a15Encode, hevcSlices: [4110,268,415,423,1940,231,448,1049] } };
  const groups = name => captures.find(row => row.model === name).groups;
  for (const [changes, expected] of [
    [{ workgroupTimes: groups('iPhone 13') }, 'iPhone 13 / iPhone 13 Pro'],
    [{ workgroupTimes: groups('iPhone 14') }, 'iPhone 13 Pro / iPhone 14'],
    [{ workgroupTimes: groups('iPhone 14'), userAgent: input.userAgent.replace('26.6.1', '26.5') }, 'iPhone 13 Pro / iPhone 14'],
    [{ workgroupTimes: groups('iPhone 13'), userAgent: input.userAgent.replace('26.6.1', '26.5') }, 'iPhone 13 / iPhone 13 Pro'],
    [{ workgroupTimes: groups('iPhone 14 Pro Max') }, 'iPhone'],
    [{ workgroupTimes: {16:[300,300,300],17:[570,570,300],20:[570,570,300],21:[570,570,570]} }, 'iPhone'],
    [{ workgroupTimes: { ...groups('iPhone 13'), 16:[0,300,300] } }, 'iPhone'],
    [{ workgroupTimes: groups('iPhone 13'), videoEncode: { ...input.videoEncode, hevcSlices: [4110,268,415,423,1940,228,435,1076] } }, 'iPhone'],
    [{ workgroupTimes: groups('iPhone 12 Pro'), videoEncode: { ...input.videoEncode, hevcSlices: [4245,520,451,606,2216,334,450,894] } }, 'iPhone'],
    [{ workgroupTimes: groups('iPhone 13'), videoEncode: a15Encode }, 'iPhone'],
    [{ workgroupTimes: groups('iPhone 13'), layoutAtUnitScale: false }, 'iPhone'],
    [{ workgroupTimes: groups('iPhone 13'), gpuBc: undefined }, 'iPhone'],
    [{ workgroupTimes: groups('iPhone 13'), userAgent: chromeIPhone }, 'iPhone 13 / iPhone 13 Pro'],
  ]) {
    const r = await identify({ ...input, ...changes });
    assert.equal(r.label, expected);
    assert.equal(r.model, null);
    assert.equal(r.modelCode, null);
  }
});
for (const version of ['26.6.1', '27.0.1']) {
  test(`390px A14 capture from Safari ${version} requires the entire codec result and GPU step`, async t => {
    const { identify } = createDetector(await serve(t, staticPage));
    const captures = JSON.parse(await readFile(new URL('../tools/research/iphone-workgroups.json', import.meta.url)));
    const control = captures.find(row => row.model === 'iPhone 12 Pro' && row.safari === version);
    const { avcSlices, hevcSlices, groups, gpuBc, screen: [width, height, dpr] } = control;
    const userAgent = safari(18, 26).replace('Version/26.0', `Version/${version}`);
    const videoEncode = { avcSlices, hevcSlices, hevcIdr: hevcSlices[0] };
    const input = { userAgent, width, height, dpr, layoutViewport: [390, null], layoutAtUnitScale: true,
      gpuBc, videoEncode, workgroupTimes: groups };
    const result = await identify(input);
    assert.equal(result.label, 'iPhone 12 / iPhone 12 Pro');
    assert.equal(result.match, 'family');
    assert.equal(result.model, null);
    assert.equal(result.modelCode, null);
    assert.deepEqual(result.modelDiagnostics.candidates, ['iPhone 12', 'iPhone 12 Pro']);
    assert.ok(result.modelDiagnostics.evidence.includes('gpu-workgroups'));
    assert.equal(result.modelDiagnostics.observed.workgroupBoundary, 17);
    for (const change of [
      { videoEncode: { ...videoEncode, hevcSlices: [...hevcSlices.slice(0, -1), 0] } },
      { workgroupTimes: captures.find(row => row.role === '428px joint capture').groups },
      { workgroupTimes: undefined }, { gpuBc: undefined }, { layoutAtUnitScale: false },
    ]) {
      assert.equal((await identify({ ...input, ...change })).label, 'iPhone');
    }
  });
}
test('375px joint video and GPU evidence keeps the mini and zoomed Pro Max eligible', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const captures = JSON.parse(await readFile(new URL('../tools/research/iphone-workgroups.json', import.meta.url)));
  const { avcSlices, hevcSlices, groups, viewport } = captures.find(row => row.role === 'bucketed mini control, not a rule');
  // The rounded geometry/encode/timing capture and the RG32F control were separate runs.
  const input = { userAgent: firefoxIPhone, width: 375, height: 667, dpr: 3, layoutViewport: viewport, layoutAtUnitScale: true,
    gpuBc: false, av1: false, webGLRender: { rg32fSamples: 4 }, workgroupTimes: groups, videoEncode: { avcSlices, hevcSlices, hevcIdr: hevcSlices[0] } };
  const r = await identify(input);
  assert.deepEqual(r.modelDiagnostics.candidates, ['iPhone 13 Pro Max', 'iPhone 13 mini']);
  assert.equal(r.model, null);
  const max = await identify({ ...input, workgroupTimes: captures.find(row => row.role === '428px joint capture').groups });
  assert.deepEqual(max.modelDiagnostics.candidates, ['iPhone 13 Pro Max', 'iPhone 14 Plus']);
  for (const change of [{ webGLRender: { rg32fSamples: 0 } }, { layoutAtUnitScale: false }, { gpuBc: null }, { av1: null },
    { workgroupTimes: null }, { layoutViewport: [390, 664] },
    { videoEncode: { ...input.videoEncode, hevcSlices: [4110,268,415,423,1940,228,435,1076] } }]) {
    assert.ok(!(await identify({ ...input, ...change })).modelDiagnostics?.evidence.includes('video-encode'));
  }
});

test('375px A14 encoder evidence needs positive Apple7+ hardware corroboration', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const captures = JSON.parse(await readFile(new URL('../tools/research/iphone-workgroups.json', import.meta.url)));
  const { avcSlices, hevcSlices, groups } = captures.find(row => row.role === '390px A14 control');
  // Use the recorded A14 result with the 12 mini / zoomed 12 Pro Max geometry.
  const input = { userAgent: chromeIPhone, width: 375, height: 812, dpr: 3, layoutViewport: [375, 640], layoutAtUnitScale: true,
    gpuBc: false, av1: false, gpuSubgroups: true, workgroupTimes: groups, videoEncode: { avcSlices, hevcSlices, hevcIdr: hevcSlices[0] } };
  const r = await identify(input);
  assert.deepEqual(r.modelDiagnostics.candidates, ['iPhone 12 Pro Max', 'iPhone 12 mini']);
  assert.equal(r.model, null);
  assert.equal((await identify({ ...input, gpuSubgroups: undefined })).label, 'iPhone');
});

test('workgroup consensus tolerates two noisy rounds, not an opposite step or incomplete readback', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const captures = JSON.parse(await readFile(new URL('../tools/research/iphone-workgroups.json', import.meta.url)));
  const { avcSlices, hevcSlices, viewport } = captures.find(row => row.role === 'same-session 375px joint capture');
  const input = { userAgent: firefoxIPhone, width: 375, height: 812, dpr: 3, layoutViewport: viewport, layoutAtUnitScale: true,
    gpuBc: false, av1: false, webGLRender: { rg32fSamples: 4 }, videoEncode: { avcSlices, hevcSlices, hevcIdr: hevcSlices[0] } };
  // Physical 13 mini, five-round capture: only the third round of the
  // three-round prefix agreed. The fourth and fifth recovered the consensus.
  const groups = {
    16: [753.5, 753.083, 753.333, 762.125, 755.25], 17: [1438.916, 1436.334, 1434.333, 1437.084, 1436.625],
    20: [2452.875, 1268.458, 1439.25, 1438.875, 666.167], 21: [782.583, 777.209, 1439.417, 1439.416, 603.666],
  };
  const original = Object.fromEntries(Object.entries(groups).map(([n, samples]) => [n, samples.slice(0, 3)]));
  assert.equal((await identify({ ...input, workgroupTimes: original })).label, 'iPhone');
  assert.equal((await identify({ ...input, workgroupTimes: groups })).label, 'iPhone 13 Pro Max / iPhone 13 mini');
  assert.equal((await identify({ ...input, workgroupTimes: { ...groups, 16: [753.5, 753.083, 753.333, 762.125, 1436.625] } })).label, 'iPhone');
  assert.equal((await identify({ ...input, workgroupTimes: { ...groups, 17: [754, 1436.334, 1434.333, 1437.084, 1436.625],
    21: [4660, 777.209, 1439.417, 1439.416, 603.666] } })).label, 'iPhone');
  assert.equal((await identify({ ...input, workgroupTimes: { ...groups, 20: groups[20].slice(0, 4) } })).label, 'iPhone');
});

test('only an otherwise valid split with one usable round can retry for a 3-of-5 consensus', async () => {
  const source = await readFile(new URL('../iphone-estimate.js', import.meta.url), 'utf8');
  const consensus = runInNewContext(
    source.slice(source.indexOf('const workgroupCounts'), source.indexOf('const pressureCounts')) +
    source.slice(source.indexOf('function workgroupConsensus'), source.indexOf('function pressureBoundary')) +
    '\nworkgroupConsensus');
  const sample = (a, b) => ({ 16: [10, 10, 10], 17: a, 20: [10, 10, 10], 21: b });
  assert.equal(consensus(sample([19, 13, 13], [10, 10, 10])).retry, true);
  assert.equal(consensus(sample([13, 10, 13], [10, 19, 10])).retry, true);
  assert.equal(consensus(sample([19, 19, 13], [10, 10, 10])).retry, false);
  assert.equal(consensus(sample([13, 13, 13], [10, 10, 10])).retry, false);
  assert.equal(consensus(sample([19, 13, 10], [10, 10, 19])).retry, false);
  assert.equal(consensus(sample([19, 13, NaN], [10, 10, 10])), null);
});

test('375px on a physical 12 mini capture stays unresolved on both Safari and Firefox without corroboration', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const userAgent = safari(17).replace('OS 17_7', 'OS 17_6_1').replace('Version/17.0', 'Version/17.6');
  const input = { userAgent, width: 375, height: 812, dpr: 3, layoutViewport: [375, 628], layoutAtUnitScale: true,
    astcProfile: 'hdr', av1: false, refreshHz: 60 };
  const result = await identify(input);
  const firefox = await identify({ ...input, userAgent: userAgent.replace('Version/17.6', 'FxiOS/141.0') });
  assert.equal(result.label, 'iPhone');
  assert.equal(firefox.label, 'iPhone');
});

const shortA14Observation = {
  video: { avcSlices: [5855, 311, 261, 291, 227], hevcSlices: [4097, 352, 483, 615, 2139], hevcIdr: 4097 },
  fp: { ratio: 12.8 }, elapsedMs: 95,
};
const miniLayout = { userAgent: firefoxIPhone, width: 375, height: 812, dpr: 3,
  layoutViewport: [375, 628], layoutAtUnitScale: true };

test('375px short AVC/HEVC plus independent Wasm evidence returns only the A14 pair', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const result = await identify({ ...miniLayout, joint375: shortA14Observation });
  assert.deepEqual(result.modelDiagnostics.candidates, ['iPhone 12 Pro Max', 'iPhone 12 mini']);
  assert.equal(result.model, null);
  assert.ok(result.modelDiagnostics.evidence.includes('wasm-fp'));
});

for (const [label, change, observation = shortA14Observation] of [
  ['shared AVC and HEVC IDR from A13', {}, { ...shortA14Observation, video: {
    ...shortA14Observation.video, hevcSlices: [4097, 407, 527, 650, 2185],
  } }],
  ['overlapping FP and complete A15 codec capture', {}, { ...shortA14Observation, video: {
    avcSlices: [5855, 268, 260, 316, 254], hevcSlices: [4110, 272, 419, 427, 2098], hevcIdr: 4110,
  } }],
  ['AVC mismatch despite complete HEVC', {}, { ...shortA14Observation, video: {
    ...shortA14Observation.video, avcSlices: [5855, 311, 261, 291, 228],
  } }],
  ['truncated HEVC', {}, { ...shortA14Observation, video: { ...shortA14Observation.video, hevcSlices: [4097, 352] } }],
  ['missing Wasm result', {}, { ...shortA14Observation, fp: null }],
  ['overlapping FP region', {}, { ...shortA14Observation, fp: { ratio: 10.4 } }],
  ['deadline', {}, { ...shortA14Observation, elapsedMs: 180 }],
  ['no qualified layout', { layoutAtUnitScale: false }],
  ['rounded screen', { height: 667 }],
  ['conflicting fast cadence', { refreshHz: 120 }],
  ['conflicting BC', { gpuBc: true }],
  ['contradictory AV1', { av1: true }],
]) {
  test(`375px short joint fallback ignores ${label}`, async t => {
    const { identify } = createDetector(await serve(t, staticPage));
    const result = await identify({ ...miniLayout, ...change, joint375: observation });
    assert.ok(!(result.estimate ?? result.modelDiagnostics)?.evidence.includes('wasm-fp'));
    assert.notEqual(result.label, 'iPhone 12 Pro Max / iPhone 12 mini');
  });
}

test('a masked 14 Plus can use the 428px encoder cohort only with a corroborated, unscaled layout', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const captures = JSON.parse(await readFile(new URL('../tools/research/iphone-workgroups.json', import.meta.url)));
  const { groups, hevcSlices } = captures.find(row => row.role === '428px joint capture');
  const input = { userAgent: chromeIPhone, width: 414, height: 896, dpr: 3, layoutViewport: [428, 781],
    layoutAtUnitScale: true, gpuBc: false, videoEncode: { ...a15Encode, hevcSlices }, workgroupTimes: groups };
  const r = await identify(input);
  assert.deepEqual(r.modelDiagnostics.candidates, ['iPhone 13 Pro Max', 'iPhone 14 Plus']);
  assert.deepEqual(r.modelDiagnostics.observed.screen, [414, 896, 3]);
  for (const change of [{ gpuBc: null }, { gpuBc: true }, { layoutAtUnitScale: false }, { multipleDisplays: true },
    { layoutViewport: [430, 781] }, { videoEncode: a15Encode }]) {
    const control = await identify({ ...input, ...change });
    assert.ok(!(control.estimate ?? control.modelDiagnostics)?.evidence.includes('video-encode'));
  }
});
for (const [scenario, version, observation, expected] of [
  ['A14 partial encode', '18.5', { avcSlices: [5855, 311, 286, 339, 265, 190, 254, 290], hevcIdr: 4097 }, 'iPhone'],
  ['A15 partial encode', '26.5', a15Encode, 'iPhone'],
  ['mixed encode', '26.5', { ...a15Encode, hevcIdr: 4097 }, 'iPhone'],
  ['changed AVC output', '27.0.1', { ...a15Encode, avcSlices: [5855, 268, 316, 359, 254, 186, 269, 319] }, 'iPhone'],
]) {
  test(`428px encoder cohort with ${scenario} on Safari ${version}`, async t => {
    const { identify } = createDetector(await serve(t, staticPage));
    const userAgent = safari(18, 27).replace('Version/27.0', `Version/${version}`).replace('OS 18_7', 'OS 18_5');
    const result = await identify({ userAgent, width: 428, height: 926, dpr: 3,
      layoutViewport: [428, 745], layoutAtUnitScale: true, videoEncode: observation });
    assert.equal(result.label, expected);
    assert.equal(result.modelCode, null);
    assert.equal(result.estimate, undefined);
  });
}

for (const [scenario, expected, codecs] of [
  ['recovers after one timeout', 'iPhone 13 Pro Max / iPhone 14 Plus', ['avc1.42001e', 'avc1.42001e', 'hvc1.1.6.L93.B0']],
  ['times out twice', 'iPhone', ['avc1.42001e', 'avc1.42001e']],
  ['does not retry a signature mismatch', 'iPhone', ['avc1.42001e']],
]) test(`live 428px encoder ${scenario}`, async t => {
  phoneBrowser(t, { userAgent: firefoxIPhone,
    screen: { width: 428, height: 926, orientation: { type: 'portrait-primary' } },
    layout: { width: 428, height: 781, meta: 'width=device-width, initial-scale=1' } });
  document.addEventListener = () => {};
  document.removeEventListener = () => {};
  let release, armed = false, finishFrame = 0;
  const pending = new Promise(resolve => { release = resolve; });
  const configurations = [];
  const instances = [];
  class Encoder {
    state = 'unconfigured';
    constructor({ output }) { this.output = output; instances.push(this); }
    configure(config) { this.hevc = config.codec.startsWith('hvc1'); configurations.push(config.codec); this.state = 'configured'; }
    encode(frame) {
      const { timestamp } = frame;
      const index = Math.round(timestamp * 30 / 1e6);
      const length = this.hevc ? [4110, 268, 415, 423, 1940, 231, 448, 1049][index]
        : a15Encode.avcSlices[index] + Number(scenario === 'does not retry a signature mismatch');
      this.output({ timestamp, type: index === 0 ? 'key' : 'delta', byteLength: length + 4,
        copyTo: bytes => { new DataView(bytes.buffer).setUint32(0, length); bytes[4] = this.hevc ? (index === 0 ? 40 : 2) : (index === 0 ? 5 : 1); } },
      { decoderConfig: { description: this.hevc ? Uint8Array.of(1, 1, ...Array(19).fill(0), 3).buffer : Uint8Array.of(1, 66, 192, 12, 255).buffer } });
    }
    flush() {
      armed = scenario === 'times out twice' || (scenario === 'recovers after one timeout' && instances.length === 1);
      return armed ? pending : Promise.resolve();
    }
    close() { this.state = 'closed'; }
  }
  const VideoFrame = class {
    constructor(pixels, { timestamp }) { this.timestamp = timestamp; }
    close() { finishFrame++; }
  };
  for (const [name, value] of Object.entries({ VideoEncoder: Encoder, VideoFrame })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => previous ? Object.defineProperty(globalThis, name, previous) : delete globalThis[name]);
  }
  const timeout = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (callback, ms, ...args) => {
    if (ms === 180 && armed) { armed = false; queueMicrotask(() => callback(...args)); return 0; }
    return timeout(callback, ms, ...args);
  });
  const result = await createDetector(await serve(t, staticPage)).detect();
  assert.equal(result.label, expected);
  assert.equal(result.modelDiagnostics.observed.videoEncode?.hevcIdr, expected === 'iPhone' ? undefined : 4110);
  assert.deepEqual(instances.map(encoder => encoder.state), codecs.map(() => 'closed'));
  assert.equal(finishFrame, 8 * codecs.length);
  release();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(configurations, codecs, 'a late AVC completion must not start HEVC');
});

for (const [renderer, profiles, expected] of [
  ['Apple GPU', ['ldr'], 'iPhone'],
  ['Apple GPU', [], 'iPhone'],
  ['Unverified adapter', ['ldr'], 'iPhone'],
]) {
  test(`Safari 16.6 WebGL reports ${renderer} / ${JSON.stringify(profiles)} → ${expected}`, async t => {
    phoneBrowser(t, { userAgent: safari(16).replace('16_7', '16_6').replace('Version/16.0', 'Version/16.6'),
      screen: { width: 375, height: 667 }, dpr: 2 });
    const createElement = document.createElement;
    document.createElement = name => name === 'canvas' ? {
      getContext: type => type === 'webgl2' ? {
        getParameter: () => renderer,
        getExtension: extension => extension === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 37446 }
          : extension === 'WEBGL_compressed_texture_astc' ? { getSupportedProfiles: () => profiles } : null,
      } : null,
    } : createElement(name);
    const { detect } = createDetector(await serve(t, staticPage));
    const result = await detect();
    assert.equal(result.label, expected);
    assert.equal((result.estimate ?? result.modelDiagnostics).observed.astcProfile, renderer === 'Apple GPU' && profiles.includes('ldr') ? 'ldr' : undefined);
  });
}

function gpuMemoryBrowser(t, samples, { fallback = false, waitForWarmup, ...browser } = {}) {
  const passes = [], buffers = [];
  let time = 0, devices = 0, destroyed = 0, queued = null, sample = 0;
  const device = {
    createBuffer(options) {
      buffers.push(options.size);
      const bytes = options.mappedAtCreation ? new ArrayBuffer(16) : new Uint32Array([0xfdc66d12]).buffer;
      return { getMappedRange: () => bytes, mapAsync: async () => {}, unmap() {} };
    },
    createShaderModule: () => ({}),
    createComputePipelineAsync: async () => ({ getBindGroupLayout: () => ({}) }),
    createBindGroup: () => ({}),
    createCommandEncoder() {
      let count = 0;
      return { beginComputePass: () => ({ setPipeline() {}, setBindGroup() {}, dispatchWorkgroups() { count++; }, end() {} }),
        copyBufferToBuffer() {}, finish: () => count };
    },
    queue: {
      submit([count]) {
        assert.equal(queued, null, 'only one batch may be in flight');
        queued = count;
        passes.push(count);
      },
      async onSubmittedWorkDone() {
        if (passes.length === 1 && waitForWarmup) await waitForWarmup();
        if (queued === 16 && passes.length > 1) time += samples[sample++];
        queued = null;
      },
    },
    pushErrorScope() {}, popErrorScope: async () => null,
    destroy() { destroyed++; },
  };
  phoneBrowser(t, { userAgent: safari(18, 27), screen: { width: 402, height: 874, orientation: { type: 'portrait-primary' } },
    layout: { width: 402, height: 700, meta: 'width=device-width, initial-scale=1' },
    gpu: { requestAdapter: async () => ({ info: { vendor: 'apple', isFallbackAdapter: fallback },
      features: new Set(['texture-compression-astc', 'texture-compression-bc']),
      requestDevice: async () => { devices++; return device; } }) }, ...browser });
  document.addEventListener = () => {};
  document.removeEventListener = () => {};
  t.mock.method(performance, 'now', () => time);
  for (const [name, value] of Object.entries({ GPUBufferUsage: { STORAGE: 128, COPY_SRC: 4, COPY_DST: 8, MAP_READ: 1 },
    GPUMapMode: { READ: 1 } })) {
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => { delete globalThis[name]; });
  }
  return { passes, buffers, devices: () => devices, destroyed: () => destroyed };
}

for (const [screenWidth, screenHeight, samples, label, mean] of [
  [402, 874, [11, 12, 12], 'iPhone 18 Pro', 11.7],
  [440, 956, [10, 11, 10], 'iPhone 18 Pro Max', 10.3],
  [440, 956, [15, 16, 15], 'iPhone', 15.3],
  [402, 874, [11, 12, 14], 'iPhone', 12.3],
  [402, 874, [10, 10, 13], 'iPhone', 11],
  [402, 874, [13, 13, 13], 'iPhone', 13],
]) {
  test(`Safari's ${screenWidth}px GPU memory samples ${samples} produce ${label}`, async t => {
    const observed = gpuMemoryBrowser(t, samples, {
      screen: { width: screenWidth, height: screenHeight, orientation: { type: 'portrait-primary' } },
      layout: { width: screenWidth, height: 700, meta: 'width=device-width, initial-scale=1' },
    });
    const result = await createDetector({ ...await serve(t, staticPage), storage: null }).detect();
    assert.equal(result.label, label);
    assert.equal(result.modelCode, null);
    const basis = result.estimate ?? result.modelDiagnostics;
    assert.deepEqual(basis.observed.gpuMemoryTiming, { samplesMs: samples, averageMs: mean });
    assert.equal(basis.evidence.includes('gpu-memory-timing'), label !== 'iPhone');
    assert.equal(result.estimate?.confidence ?? null, label === 'iPhone' ? null : 'low');
    assert.deepEqual(observed.passes, [16, 3, 16, 3, 16, 3, 16, 0]);
    assert.deepEqual(observed.buffers, [33554432, 33554432, 4]);
    assert.equal(observed.destroyed(), 1);
  });
}

const pressureCaptures = JSON.parse(await readFile(new URL('../tools/research/iphone-gpu-pressure.json', import.meta.url)));
const pressureScreen = { width: 402, height: 874, dpr: 3, layoutViewport: [402, 714], layoutAtUnitScale: true, gpuBc: true };

for (const { model, safari: version, os, boundary, groupsUs } of pressureCaptures) {
  test(`paired GPU pressure measurements on a physical ${model} resolve the exact 402px model`, async t => {
    const { identify } = createDetector(await serve(t, staticPage));
    const userAgent = safari(18, 27).replace('18_7', os).replace('Version/27.0', `Version/${version}`);
    for (const ua of [userAgent, chromeIPhone, firefoxIPhone]) {
      const result = await identify({ ...pressureScreen, userAgent: ua, gpuWorkgroupPressure: groupsUs });
      assert.equal(result.model, model);
      assert.equal(result.modelCode, null);
      assert.equal(result.estimate.confidence, 'low');
      assert.equal(result.estimate.observed.gpuWorkgroupBoundary, boundary);
    }
  });
}

test('GPU pressure does not identify a model when the control also jumps, trials disagree or display evidence is unqualified', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const early = pressureCaptures[0].groupsUs;
  const a19 = pressureCaptures[1].groupsUs;
  const input = { ...pressureScreen, userAgent: firefoxIPhone, gpuWorkgroupPressure: a19 };
  for (const change of [
    { layoutAtUnitScale: false }, { multipleDisplays: true }, { gpuBc: null },
    { gpuWorkgroupPressure: [a19[0], a19[0], a19[3], a19[3]] },
    { gpuWorkgroupPressure: [early[0], a19[1], a19[2], a19[3]] },
    { gpuWorkgroupPressure: a19.slice(0, 3) }, { gpuWorkgroupPressure: [null, a19[1], a19[2], a19[3]] },
  ]) {
    const result = await identify({ ...input, ...change });
    assert.equal(result.model, null);
  }
  const contradicting = await identify({ ...input, userAgent: safari(18, 26).replace('18_7', '26_4'),
    gpuWorkgroupPressure: early, webGLRender: { samples: 8 } });
  assert.equal(contradicting.model, null);
});

test('a rounded 17 Pro screen can use GPU pressure with an independently qualified 402px viewport', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const input = { ...pressureScreen, width: 414, height: 896, userAgent: firefoxIPhone, gpuWorkgroupPressure: pressureCaptures[2].groupsUs };
  const device = await identify(input);
  assert.equal(device.model, 'iPhone 17 Pro');
  assert.deepEqual(device.estimate.observed.screen, [414, 896, 3]);
  for (const change of [{ layoutViewport: [414, 714] }, { layoutAtUnitScale: false }, { gpuBc: null }]) {
    assert.equal((await identify({ ...input, ...change })).model, null);
  }
});

test('captured 18 Pro GPU timings are replayable only with a qualified matching layout and BC', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const input = { userAgent: chromeIPhone, width: 402, height: 874, dpr: 3, layoutViewport: [402, 714], layoutAtUnitScale: true,
    gpuBc: true, gpuMemoryTiming: { samplesMs: [11, 10, 11] } };
  const result = await identify(input);
  assert.equal(result.model, 'iPhone 18 Pro');
  assert.equal(result.estimate.confidence, 'low');
  assert.deepEqual(result.estimate.observed.gpuMemoryTiming, { samplesMs: [11, 10, 11], averageMs: 10.7 });
  for (const change of [{ gpuBc: null }, { layoutAtUnitScale: false }, { multipleDisplays: true },
    { gpuMemoryTiming: { samplesMs: [16, 15, 15], averageMs: 10 } }, { gpuMemoryTiming: { samplesMs: [11, 11] } },
    { gpuMemoryTiming: { samplesMs: [11, NaN, 11] } }]) {
    assert.equal((await identify({ ...input, ...change })).model, null);
  }
});

test('a fallback adapter never runs GPU memory timing', async t => {
  const observed = gpuMemoryBrowser(t, [11, 11, 11], { fallback: true });
  const result = await createDetector(await serve(t, staticPage)).detect();
  assert.equal(result.label, 'iPhone');
  assert.equal(observed.devices(), 0);
});

test('Chrome iOS GPU timing can estimate an 18 Pro Max only with a qualified 440px layout', async t => {
  const layout = { width: 440, height: 796, meta: 'width=device-width, initial-scale=1' };
  const observed = gpuMemoryBrowser(t, [11, 11, 11], {
    userAgent: chromeIPhone, screen: { width: 414, height: 896, orientation: { type: 'portrait-primary' } }, layout, webm: 'probably',
  });
  const { detect } = createDetector(await serve(t, staticPage));
  const result = await detect();
  assert.equal(result.label, 'iPhone 18 Pro Max');
  assert.deepEqual(result.estimate.observed.screen, [414, 896, 3]);
  assert.deepEqual(result.estimate.observed.layoutViewport, [440, 796]);
  assert.ok(result.estimate.evidence.includes('gpu-memory-timing'));
  assert.ok(result.estimate.evidence.includes('layout-width'));
  globalThis.visualViewport.scale = 1.1;
  const unqualified = await detect();
  assert.equal(unqualified.label, 'iPhone');
  assert.equal(unqualified.modelDiagnostics.observed.gpuMemoryTiming, undefined);
  assert.equal(observed.devices(), 1);
});

test('a GPU memory timeout destroys the device and stops work after a late queue completion', async t => {
  let release, entered, expire;
  const warmup = new Promise(resolve => { release = resolve; });
  const began = new Promise(resolve => { entered = resolve; });
  const observed = gpuMemoryBrowser(t, [11, 11, 11], { waitForWarmup: () => { entered(); return warmup; } });
  const realTimeout = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (fn, delay, ...args) => {
    if (delay === 350) { expire = fn; return 0; }
    return realTimeout(fn, delay, ...args);
  });
  const { detect } = createDetector(await serve(t, staticPage));
  const checked = detect();
  await Promise.race([began, checked]);
  assert.equal(typeof expire, 'function');
  expire();
  const result = await checked;
  assert.equal(result.label, 'iPhone');
  assert.equal(result.modelDiagnostics.observed.gpuMemoryTiming, undefined);
  assert.equal(observed.destroyed(), 1);
  release();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(observed.passes, [16]);
});

test('overlapping detections share one WebGPU device and one sampling run', async t => {
  const observed = gpuMemoryBrowser(t, [11, 12, 12]);
  const { detect } = createDetector(await serve(t, staticPage));
  const [a, b] = await Promise.all([detect(), detect()]);
  assert.equal(a.label, 'iPhone 18 Pro');
  assert.equal(b.label, 'iPhone 18 Pro');
  assert.deepEqual(observed.passes, [16, 3, 16, 3, 16, 3, 16, 0]);
  assert.equal(observed.devices(), 1);
  assert.equal(observed.destroyed(), 1);
});

const scrollTrace13Pro = [25, 34, 43, 51, 60, 65, 73, 86, 91, 99, 108, 117, 126, 134, 143, 152, 156, 165, 174, 182, 191, 199, 208, 217];
const scrollTrace13 = [73, 89, 105, 130, 146, 162, 177, 194, 210, 225, 241, 257, 274, 289, 305, 330, 346, 362, 378];

const scrollMax17 = { width: 428, height: 926, userAgent: safari(17).replace('OS 17_7', 'OS 17_6_1').replace('Version/17.0', 'Version/17.6') };
for (const [scenario, trace, expected, reducedMotion = false, max] of [
  ['13 Pro fast scroll', scrollTrace13Pro, 'iPhone 13 Pro'],
  ['13 slow scroll', scrollTrace13, null],
  ['batched scroll updates', [20, 24, 37, 41, 54, 58, 71, 75, 88, 92, 105, 109, 122, 126, 139, 143], null],
  ['reduced motion skips the probe', [], null, true],
  ['13 Pro Max fast scroll on Safari 17.6', scrollTrace13Pro, 'iPhone 13 Pro Max', false, scrollMax17],
  ['428px slow scroll on Safari 17.6', scrollTrace13, null, false, scrollMax17],
]) {
  test(`Native scroll evidence: ${scenario}`, async t => {
    const api = await serve(t, staticPage);
    const { width, height, userAgent } = max ?? { width: 390, height: 844, userAgent: safari(18, 26).replace('26.0', '26.2') };
    phoneBrowser(t, { userAgent, reducedMotion,
      screen: { width, height, orientation: { type: 'portrait-primary' } },
      layout: { width, height: 680, meta: 'width=device-width, initial-scale=1' } });
    const doc = globalThis.document;
    const createElement = doc.createElement;
    let ms = 0, pos = 0, inserted = 0, removed = 0, cancelled = 0;
    doc.createElement = name => name === 'div' ? {
      style: {}, append() {}, setAttribute() {}, scrollTo() {}, get scrollTop() { return pos; },
      animate: () => ({ cancel() { cancelled++; } }), remove() { removed++; },
    } : createElement(name);
    doc.body = { append() { inserted++; } };
    doc.addEventListener = () => {};
    doc.removeEventListener = () => {};
    const before = performance.now.bind(performance);
    let sample, finish;
    let sampling;
    const started = new Promise(resolve => { sampling = resolve; });
    t.mock.method(performance, 'now', () => sample ? ms : before());
    t.mock.method(globalThis, 'setInterval', fn => { sample = fn; sampling(); return 1; });
    t.mock.method(globalThis, 'clearInterval', () => {});
    const setTimeout = globalThis.setTimeout;
    t.mock.method(globalThis, 'setTimeout', (fn, delay, ...args) => {
      if (delay === 460) { finish = fn; return 1; }
      return setTimeout(fn, delay, ...args);
    });
    const requestFrame = globalThis.requestAnimationFrame;
    Object.defineProperty(globalThis, 'requestAnimationFrame', { configurable: true, value: fn => sample ? 1 : requestFrame(fn) });
    const checked = createDetector({ ...api, storage: null }).detect();
    await Promise.race([started, checked]);
    for (const time of trace) { ms = time; pos++; sample?.(); }
    finish?.();
    const result = await checked;
    assert.equal(result.model, expected);
    assert.equal(result.modelCode, null);
    const diagnostics = result.estimate ?? result.modelDiagnostics;
    assert.equal(diagnostics.evidence.includes('scroll-cadence'), expected !== null);
    assert.deepEqual([inserted, removed, cancelled], reducedMotion ? [0, 0, 0] : [1, 1, 1]);
  });
}

test('Safari 26.6.1 on iPhone 15 keeps both A16 models when the screen reports a shared bucket', async t => {
  phoneBrowser(t, {
    userAgent: phone.userAgent.replace('Version/26.0', 'Version/26.6.1'),
    screen: { width: 414, height: 896, orientation: { type: 'portrait-primary' } },
    layout: { width: 393, height: 695, meta: 'width=device-width, initial-scale=1' },
    webm: '', gpu: { requestAdapter: async () => ({ info: { vendor: 'apple', isFallbackAdapter: false },
      features: new Set(['texture-compression-astc']) }) },
  });
  const { detect } = createDetector({ ...await serve(t, staticPage), iphoneOrder: ['iPhone 11 Pro Max'] });
  const device = await detect();
  assert.equal(device.label, 'iPhone 14 Pro / iPhone 15');
  assert.equal(device.family, 'iPhone');
  assert.equal(device.formFactor.type, 'phone');
  assert.equal(device.model, null);
  assert.equal(device.modelCode, null);
  assert.equal(device.match, 'family');
  assert.equal(device.modelDiagnostics.reason, 'screen-bucket');
  assert.equal(device.modelDiagnostics.observed.gpuBc, false);
  assert.deepEqual(device.modelDiagnostics.candidates, ['iPhone 14 Pro', 'iPhone 15']);
  assert.ok(device.modelDiagnostics.evidence.includes('layout-width'));
  assert.deepEqual(device.modelDiagnostics.observed.screen, [414, 896, 3]);
  assert.deepEqual(device.modelDiagnostics.observed.layoutViewport, [393, 695]);
  assert.equal((await detect({ appleIdentifier: 'A3090' })).label, 'iPhone 15');
});

for (const [scenario, scale, clientWidth, visualWidth] of [
  ['pinch zoom', 1.15, 393, 342],
  ['layout overflow', 1, 393, 410],
  ['disagreeing document width', 1, 390, 393],
]) {
  test(`a screen bucket cannot resolve an iPhone pair using ${scenario}`, async t => {
    phoneBrowser(t, { screen: { width: 414, height: 896, orientation: { type: 'portrait-primary' } },
      layout: { width: 393, height: 695, scale, clientWidth, visualWidth, meta: 'width=device-width, initial-scale=1' },
      gpu: { requestAdapter: async () => ({ info: { vendor: 'apple' }, features: new Set(['texture-compression-astc']) }) } });
    const result = await createDetector(await serve(t, staticPage)).detect();
    assert.equal(result.model, null);
    assert.equal(result.modelDiagnostics.reason, 'screen-bucket');
    assert.equal(result.modelDiagnostics.candidates, undefined);
  });
}

for (const [layoutWidth, version, hardware, expected] of [
  [393, 26, { av1: false }, null],
  [393, 26, { gpuBc: true }, 'iPhone 15 Pro / iPhone 16'],
  [430, 27, { gpuBc: true, av1: true, refreshHz: 67 }, 'iPhone 15 Pro Max / iPhone 16 Plus'],
  [428, 26, { gpuBc: false }, null], // Three compatible phones, not a truncated pair.
  [411, 26, { gpuBc: false }, null], // No exact layout mode.
]) {
  test(`shared Safari screen bucket at ${layoutWidth}px with ${JSON.stringify(hardware)} → ${expected ?? 'unresolved model'}`, async t => {
    const { identify } = createDetector({ ...await serve(t, staticPage), iphoneOrder: ['iPhone 14 Plus'] });
    const result = await identify({ ...phone, userAgent: safari(18, version), width: 414, height: 896,
      layoutViewport: [layoutWidth, 700], layoutAtUnitScale: true, ...hardware });
    assert.equal(result.label, expected ?? 'iPhone');
    assert.equal(result.model, null);
    assert.deepEqual(result.modelDiagnostics.candidates, expected?.split(' / '));
  });
}

test('a same-width Safari bucket cannot mislabel a zoomed iPhone 11 as an SE', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const result = await identify({ ...phone, width: 375, height: 667, dpr: 2, layoutViewport: [375, 640],
    layoutAtUnitScale: true, gpuBc: false, av1: false });
  assert.equal(result.model, null);
  assert.equal(result.modelDiagnostics.reason, 'screen-bucket');
  assert.equal(result.modelDiagnostics.candidates, undefined);
});

test('a folded iPhone Duo remains identifiable when Safari rounds its screen size', async t => {
  phoneBrowser(t, { userAgent: safari(18, 27), screen: { width: 414, height: 896, orientation: { type: 'portrait-primary' } },
    layout: { width: 382, height: 580, meta: 'width=device-width, initial-scale=1' },
    mp4: 'probably', webm: 'probably',
    gpu: { requestAdapter: async () => ({ info: { vendor: 'apple', isFallbackAdapter: false },
      features: new Set(['texture-compression-astc', 'texture-compression-bc']) }) } });
  const result = await createDetector(await serve(t, staticPage)).detect();
  assert.equal(result.model, 'iPhone Duo');
  assert.equal(result.modelCode, null);
  assert.equal(result.estimate.confidence, 'low');
  assert.ok(result.estimate.evidence.includes('gpu-bc'));
  assert.deepEqual(result.estimate.observed.screen, [414, 896, 3]);
  assert.deepEqual(result.estimate.observed.layoutViewport, [382, 580]);
});

for (const [height, aligned, bc, os = '18_7'] of [[640, true, true], [580, false, true],
  [580, true, false], [580, true, true, '26_6']]) {
  test(`Duo cover layout alone is inconclusive (height ${height}, scale qualified ${aligned}, BC ${bc}, OS token ${os})`, async t => {
    const { identify } = createDetector(await serve(t, staticPage));
    const result = await identify({ ...phone, userAgent: chromeIPhone.replace('OS 18_7', `OS ${os}`), width: 414, height: 896,
      layoutViewport: [382, height], layoutAtUnitScale: aligned, gpuBc: bc });
    assert.equal(result.model, null);
    assert.equal(result.modelDiagnostics.candidates, undefined);
  });
}

test('a fast panel plus BC and a 430px layout can estimate a 15 Pro Max from a shared Safari screen report', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const result = await identify({ ...phone, width: 414, height: 896, layoutViewport: [430, 700], layoutAtUnitScale: true,
    gpuBc: true, av1: true, refreshHz: 120 });
  assert.equal(result.model, 'iPhone 15 Pro Max');
  assert.equal(result.match, 'estimated');
  assert.equal(result.modelCode, null);
  assert.equal(result.estimate.confidence, 'low');
  assert.ok(result.estimate.evidence.includes('layout-width'));
});

for (const [scenario, orientation, width, height, embedded, meta] of [
  ['native 414px layout', 'portrait-primary', 414, 700, false, 'width=device-width, initial-scale=1'],
  ['narrow iframe', 'portrait-primary', 393, 700, true, 'width=device-width, initial-scale=1'],
  ['landscape with side insets', 'landscape-primary', 808, 300, false, 'width=device-width, initial-scale=1'],
  ['fixed-width layout', 'portrait-primary', 393, 700, false, 'width=393, initial-scale=1'],
]) {
  test(`a genuine 414×896 display is not demoted by ${scenario}`, async t => {
    phoneBrowser(t, { userAgent: chromeIPhone.replace('OS 18_7', 'OS 26_6'), screen: { width: 414, height: 896, orientation: { type: orientation } },
      layout: { width, height, embedded, meta } });
    const result = await createDetector(await serve(t, staticPage)).detect();
    assert.equal(result.model, 'iPhone 11 Pro Max');
    assert.equal(result.modelDiagnostics, undefined);
  });
}

test('conflicting hardware and codec signals do not produce a pair under a screen bucket', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const result = await identify({ ...phone, userAgent: chromeIPhone.replace('OS 18_7', 'OS 26_6'),
    width: 414, height: 896, layoutViewport: [393, 695], layoutAtUnitScale: true, gpuBc: false, av1: true });
  assert.equal(result.modelDiagnostics.candidates, undefined);
  assert.equal(result.model, null);
  assert.ok(result.modelDiagnostics.evidence.includes('signal-conflict'));
});

test('positive WebGPU subgroups separate the two modern iPhone SE models', async t => {
  let features = new Set(['texture-compression-astc', 'subgroups']);
  let fallback = false, requests = 0;
  phoneBrowser(t, { userAgent: chromeIPhone, screen: { width: 375, height: 667, orientation: { type: 'portrait-primary' } },
    layout: { width: 375, height: 548, meta: 'width=device-width, initial-scale=1' }, dpr: 2, gpu: { requestAdapter: async () => {
    requests++;
    return { info: { vendor: 'apple', isFallbackAdapter: fallback }, features };
  } } });
  const api = await serve(t, staticPage);
  const { detect } = createDetector({ ...api, storage: null, iphoneOrder: ['iPhone SE (2nd generation)'] });
  const supported = await detect();
  assert.equal(supported.model, 'iPhone SE (3rd generation)');
  assert.equal(supported.estimate.confidence, 'low');
  assert.ok(supported.estimate.evidence.includes('gpu-subgroups'));
  assert.equal(supported.estimate.observed.gpuSubgroups, true);
  assert.equal(requests, 1);

  fallback = true;
  assert.equal((await detect()).model, null);
  fallback = false;
  features = new Set(['texture-compression-astc', 'primitive-index']); // Early WebKit exposed this unconditionally.
  const absent = await detect();
  assert.equal(absent.model, null);
  assert.equal(absent.modelDiagnostics.observed.gpuSubgroups, null);
});

test('detect reads Safari screen, AV1, and frame cadence without an installed bridge', async t => {
  const api = await serve(t, staticPage);
  const setCadence = phoneBrowser(t, { userAgent: safari(18, 27).replace('Version/27.0', 'Version/27.2') });
  const { detect } = createDetector({ ...api, storage: null });
  const ambiguous = await detect();
  assert.equal(ambiguous.label, 'iPhone 14 Pro / iPhone 15');
  assert.equal(ambiguous.model, null);
  setCadence(120);
  const fast = await detect();
  assert.equal(fast.label, 'iPhone 14 Pro');
  assert.ok(fast.estimate.evidence.includes('av1'));
  assert.ok(fast.estimate.evidence.includes('refresh-rate'));
  assert.deepEqual(api.requests, ['/iphone.json']);
});

for (const [gpuBc, mp4, supported, expected] of [
  [false, 'probably', true, 'iPhone 14 Pro'],
  [true, '', false, 'iPhone 15 Pro'],
]) {
  test(`Safari WebGPU BC=${gpuBc} and fast cadence distinguish ${expected} even when the codec report disagrees`, async t => {
    const api = await serve(t, staticPage);
    phoneBrowser(t, { mp4, mediaCapabilities: { decodingInfo: async () => ({ supported, powerEfficient: supported }) },
      gpu: { requestAdapter: async () => ({ info: { vendor: 'apple', isFallbackAdapter: false }, features: new Set([
        'texture-compression-astc', ...(gpuBc ? ['texture-compression-bc'] : []),
      ]) }) } })(120);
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
  assert.equal(device.model, null);
  assert.equal(device.modelDiagnostics.observed.av1, null);
});

test('a failed MP4 hardware query and negative WebM do not mislabel an iPad mini', async t => {
  const api = await serve(t, staticPage);
  const userAgent = safari(18).replace('(iPhone; CPU iPhone OS', '(iPad; CPU OS');
  phoneBrowser(t, { userAgent, screen: { width: 744, height: 1133 }, dpr: 2, mp4: 'probably', webm: '',
    mediaCapabilities: { decodingInfo: async () => { throw new TypeError('Capability unavailable'); } } });
  const device = await createDetector({ ...api, storage: null }).detect();
  assert.equal(device.label, 'iPad');
  assert.equal(device.model, null);
  assert.equal(device.formFactor.type, 'tablet');
  assert.equal(device.modelDiagnostics.observed.av1, null);
  assert.equal(device.modelDiagnostics.observed.av1Webm, '');
});

test('Safari 17.6 on 15 Pro Max can report hardware AV1 in MP4 without AV1 playback in WebM', async t => {
  const api = await serve(t, staticPage);
  const userAgent = safari(17).replace('17_7', '17_6_1').replace('Version/17.0', 'Version/17.6');
  phoneBrowser(t, { userAgent, screen: { width: 430, height: 932 }, mp4: 'probably', webm: '',
    mediaCapabilities: { decodingInfo: async () => ({ supported: true, powerEfficient: true }) } });
  const device = await createDetector({ ...api, storage: null }).detect();
  assert.equal(device.model, 'iPhone 15 Pro Max');
  assert.ok(device.estimate.evidence.includes('av1'));
  assert.equal(device.estimate.observed.av1Webm, '');
  assert.equal(device.estimate.observed.av1Media, 'power-efficient');
});

test('WebKit AV1 in controlled WebM distinguishes the 15 Pro even if MP4 is unavailable', async t => {
  const api = await serve(t, staticPage);
  phoneBrowser(t, { webm: 'probably' })(120);
  const device = await createDetector({ ...api, storage: null }).detect();
  assert.equal(device.model, 'iPhone 15 Pro');
  assert.equal(device.estimate.observed.av1Webm, 'probably');
  assert.equal(device.estimate.observed.frameHz, 120);
});

const largeIPhone = { ...phone, width: 430, height: 932,
  userAgent: safari(18, 27).replace('Version/27.0', 'Version/27.2') };

test('Safari at 430×932 with BC, AV1, and 67 fps shows both compatible phones without selecting one', async t => {
  const { userAgent, width, height, dpr } = largeIPhone;
  const setCadence = phoneBrowser(t, { userAgent, screen: { width, height }, dpr, mp4: 'probably', webm: 'probably',
    gpu: { requestAdapter: async () => ({ info: { vendor: 'apple', isFallbackAdapter: false },
      features: new Set(['texture-compression-astc', 'texture-compression-bc']),
    }) } });
  setCadence(67);
  const device = await createDetector({ ...await serve(t, staticPage), storage: null }).detect();
  assert.equal(device.label, 'iPhone 15 Pro Max / iPhone 16 Plus');
  assert.equal(device.model, null);
  assert.equal(device.match, 'family');
  assert.equal(device.modelCode, null);
  assert.equal(device.formFactor.type, 'phone');
  assert.equal(device.estimate, undefined);
  assert.equal(device.modelDiagnostics.reason, 'ambiguous');
  assert.deepEqual(device.modelDiagnostics.candidates, ['iPhone 15 Pro Max', 'iPhone 16 Plus']);
  assert.ok(device.modelDiagnostics.evidence.includes('gpu-bc'));
  assert.ok(!device.modelDiagnostics.evidence.includes('refresh-rate'));
  assert.equal(device.modelDiagnostics.observed.frameHz, 67);
  assert.equal(device.modelDiagnostics.observed.av1, true);
});

for (const [signal, evidence, model] of [
  [{ refreshHz: 120 }, 'refresh-rate', 'iPhone 15 Pro Max'],
  [{ chip: 'A18', refreshHz: 60 }, 'gpu', 'iPhone 16 Plus'],
]) {
  test(`shared 430×932 display: ${evidence} narrows the estimate to ${model} without a prior`, async t => {
    const { identify } = createDetector(await serve(t, staticPage));
    const device = await identify({ ...largeIPhone, gpuBc: true, av1: true, ...signal });
    assert.equal(device.model, model);
    assert.equal(device.estimate.confidence, 'medium');
    assert.ok(device.estimate.evidence.includes(evidence));
    assert.equal(device.modelDiagnostics, undefined);
  });
}

test('an Apple fallback adapter cannot rule out BC support', async t => {
  const api = await serve(t, staticPage);
  phoneBrowser(t, { webm: 'probably', gpu: { requestAdapter: async () => ({
    info: { vendor: 'apple', isFallbackAdapter: true }, features: new Set(['texture-compression-astc']),
  }) } });
  const device = await createDetector({ ...api, storage: null }).detect();
  assert.equal(device.model, null);
  assert.equal(device.modelDiagnostics.observed.gpuBc, null);
  assert.ok(device.modelDiagnostics.evidence.includes('av1'));
});

for (const [mode, handler, model, status] of [
  ['online', staticPage, 'iPhone 15 Pro', 'current'],
  ['offline', () => null, null, 'stale'],
]) {
  test(`pre-BC browser cache: refresh on upgrade, or fall back as stale (${mode})`, async t => {
    const api = await serve(t, handler);
    const old = JSON.parse(await staticPage('/iphone.json'));
    for (const profile of Object.values(old.entries)) delete profile.bc;
    const records = new Map([[`devicor:1:${api.catalogURL}iphone.json`, JSON.stringify({ checkedAt: Date.now(), doc: old })]]);
    const storage = { getItem: key => records.get(key), setItem: (key, value) => records.set(key, value) };
    const result = await createDetector({ ...api, storage }).identify({ ...phone, gpuBc: true, refreshHz: 120 });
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
  assert.equal(tablet.family, 'iPad');
  assert.equal(tablet.deviceType, 'tablet');
  assert.equal((await identify({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X)' })).deviceType, 'tablet');
});

const macUA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15';
const windowsUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36';
const ipad = { userAgent: macUA, maxTouchPoints: 5, width: 1180, height: 820, dpr: 2 };

test('ambiguous desktop-mode iPhone profiles still narrow the physical form factor', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const result = await identify({ ...phone, userAgent: macUA, maxTouchPoints: 5, gpuBc: true });
  assert.equal(result.label, 'iPhone 15 Pro / iPhone 16');
  assert.equal(result.family, 'iPhone');
  assert.equal(result.match, 'family');
  assert.equal(result.model, null);
  assert.deepEqual(result.formFactor, { type: 'phone', source: 'desktop-ua+touch', confidence: 'medium' });
});

test('iPad desktop mode combines an explicit chip with orientation-independent display modes', async t => {
  const api = await serve(t, staticPage);
  const result = await createDetector(api).identify({ ...ipad, chip: 'M3' });
  assert.equal(result.model, 'iPad Air 11-inch (M3)');
  assert.equal(result.modelCode, null);
  assert.equal(result.match, 'estimated');
  assert.ok(result.estimate.evidence.includes('gpu'));
  assert.deepEqual(api.requests, ['/ipad.json']);
});

test('iPad estimates preserve reported IDs and can be disabled independently', async t => {
  const api = await serve(t, staticPage);
  const detector = createDetector({ ...api, estimateIPad: false });
  const unreported = await detector.identify(ipad);
  assert.equal(unreported.label, 'iPad');
  assert.equal(unreported.match, 'family');
  assert.deepEqual(api.requests, []);
  const reported = await detector.identify({ ...ipad, appleIdentifier: 'iPad16,3' });
  assert.match(reported.model, /iPad Pro 11-inch \(M4\)/);
  assert.equal(reported.match, 'reported');
  assert.deepEqual(api.requests, ['/apple.json']);
});

test('iPad mini with a shared display can be distinguished by BC', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const result = await identify({ ...ipad, width: 744, height: 1133, gpuBc: false });
  assert.equal(result.model, 'iPad mini (6th generation)');
  assert.ok(result.estimate.evidence.includes('gpu-bc'));
});

test('positive BC on iPadOS does not exclude Apple7/8 chips with unspecified support', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const result = await identify({ ...ipad, chip: 'M1', gpuBc: true });
  assert.equal(result.model, 'iPad Air (5th generation)');
  assert.equal(result.estimate.confidence, 'medium');
  assert.ok(!result.estimate.evidence.includes('signal-conflict'));
});

test('iPadOS minor compatibility separates the 11-inch M3 and M4 Air before the M4 launch', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const input = { ...ipad, av1: true };
  const before = await identify({ ...input, userAgent: ipad.userAgent.replace(/Version\/[\d.]+/, 'Version/26.2') });
  assert.equal(before.model, 'iPad Air 11-inch (M3)');
  assert.equal(before.estimate.confidence, 'medium');
  const eligible = await identify({ ...input, userAgent: ipad.userAgent.replace(/Version\/[\d.]+/, 'Version/26.3') });
  assert.equal(eligible.model, null);
  assert.equal(eligible.modelDiagnostics.reason, 'ambiguous');
});

test('iPadOS compatibility rules out unreleased and unsupported iPad generations', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const size = { width: 810, height: 1080, dpr: 2 };
  const ua = os => `Mozilla/5.0 (iPad; CPU OS ${os}_0 like Mac OS X) AppleWebKit/605.1.15`;
  assert.equal((await identify({ ...size, userAgent: ua(13) })).model, 'iPad (7th generation)');
  assert.equal((await identify({ ...size, userAgent: ua(26), chip: 'A10' })).model, null);
});

test('shared iPad display without distinguishing hardware stays at family level', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const result = await identify(ipad);
  assert.equal(result.label, 'iPad');
  assert.equal(result.model, null);
  assert.equal(result.match, 'family');
  assert.equal(result.formFactor.type, 'tablet');
  assert.equal(result.modelDiagnostics.reason, 'ambiguous');
});

test('a standard mode does not disambiguate another model’s matching Display Zoom mode', async t => {
  const page = JSON.parse(await staticPage('/iphone.json'));
  const profile = page.entries['iPhone 15'];
  page.entries = {
    'Standard profile': { ...profile, displays: [[393, 852, 3, 'standard']] },
    'Zoomed profile': { ...profile, displays: [[393, 852, 3, 'scaled']] },
  };
  page.salesOrder = ['Standard profile'];
  const api = await serve(t, path => path === '/iphone.json' ? JSON.stringify(page) : null);
  const result = await createDetector(api).identify(phone);
  assert.equal(result.match, 'family');
  assert.equal(result.model, null);
  assert.equal(result.modelDiagnostics.reason, 'ambiguous');
});

test('positive Display P3 support distinguishes iPad Air from an sRGB iPad with the same screen size', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const result = await identify({ ...ipad, p3: true });
  assert.equal(result.model, null); // Several Air generations still match.
  assert.ok(result.modelDiagnostics.evidence.includes('display-p3'));
  assert.equal((await identify({ ...ipad, p3: true, chip: 'A16' })).model, 'iPad (A16)');
});

test('fast iPad cadence narrows compatibility without picking the standard-size Pro over a zoomed Pro', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const display = { ...ipad, width: 1024, height: 1366, chip: 'M2' };
  const fast = await identify({ ...display, refreshHz: 120 });
  assert.equal(fast.model, null);
  assert.ok(fast.modelDiagnostics.evidence.includes('refresh-rate'));
  const slow = await identify({ ...display, refreshHz: 60 });
  assert.equal(slow.model, null);
  assert.ok(!slow.modelDiagnostics.evidence.includes('refresh-rate'));
  assert.equal((await identify({ ...display, multipleDisplays: true })).label, 'iPad');
});

test('a verified built-in panel plus chip separates Mac models without trusting Intel in the UA', async t => {
  const api = await serve(t, staticPage);
  const { identify } = createDetector(api);
  const result = await identify({ userAgent: macUA, gpuRenderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)',
    width: 1470, height: 956, dpr: 2, builtInDisplay: true });
  assert.equal(result.model, 'MacBook Air (13-inch, M4, 2025)');
  assert.equal(result.match, 'estimated');
  assert.equal(result.estimate.confidence, 'low');
  assert.equal(result.hardware.chassis, 'laptop');
  assert.deepEqual(result.estimate.evidence, ['gpu', 'screen']);
  assert.deepEqual(api.requests, ['/mac.json']);
});

test('Mac with a shared chip and an external display does not assume the laptop panel', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const input = { userAgent: macUA, chip: 'M4', width: 1470, height: 956, dpr: 2, multipleDisplays: true };
  const external = await identify(input);
  assert.equal(external.model, null);
  assert.equal(external.hardware.chip, 'M4');
  assert.equal(external.hardware.chassis, null);
  const battery = await identify({ ...input, hasBattery: true });
  assert.equal(battery.model, null);
  assert.equal(battery.hardware.chassis, 'laptop');
});

test('one visible display does not identify a same-chip MacBook instead of a Mac Studio', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const input = { userAgent: macUA, chip: 'M1 Max', width: 1024, height: 665, dpr: 2, multipleDisplays: false };
  const result = await identify(input);
  assert.equal(result.model, null);
  assert.equal(result.hardware.chassis, null);
  assert.equal(result.label, 'Mac (M1 Max)');
});

test('a chip unique to one Mac model does not need screen evidence', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const result = await identify({ userAgent: macUA, chip: 'M1 Ultra', multipleDisplays: true });
  assert.equal(result.model, 'Mac Studio (M1 Ultra)');
  assert.equal(result.hardware.chassis, 'desktop');
  assert.equal(result.estimate.confidence, 'medium');
});

test('a Mac with a redacted GPU never receives a generation from screen dimensions alone', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const result = await identify({ userAgent: macUA, gpuRenderer: 'Apple GPU', width: 1512, height: 982, dpr: 2, builtInDisplay: true });
  assert.equal(result.label, 'MacBook Pro');
  assert.equal(result.match, 'family');
  assert.equal(result.model, null);
});

const firefoxMac = {
  userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:160.0) Gecko/20100101 Firefox/160.0',
  gpuRenderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1), or similar',
  width: 3440, height: 1440, dpr: 1,
};
const m5Firefox = { ...firefoxMac, logicalProcessors: 18, webgpuTexture2D: 32767, av1PowerEfficient: true };

test('desktop-like Safari can recognize the Apple Vision family without opening an XR session', async t => {
  const userAgent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15';
  let ua = userAgent;
  let available = async () => true;
  const checkedModes = [];
  const xr = { isSessionSupported: async mode => { checkedModes.push(mode); return available(); },
    requestSession: () => assert.fail('Detection must not start a session') };
  t.mock.getter(globalThis, 'navigator', () => ({ userAgent: ua, maxTouchPoints: 0, xr }));
  const api = await serve(t, staticPage);
  const { detect } = createDetector(api);
  const headset = await detect();
  assert.equal(headset.family, 'Apple Vision');
  assert.equal(headset.model, null);
  assert.deepEqual(headset.formFactor, { type: 'xr', source: 'safari-immersive-vr', confidence: 'medium' });
  assert.deepEqual(checkedModes, ['immersive-vr']);
  assert.deepEqual(api.requests, []);

  available = async () => { throw new DOMException('XR blocked', 'SecurityError'); };
  assert.equal((await detect()).family, 'Mac');
  ua = userAgent.replace('Version/27.2 Safari/605.1.15', 'Chrome/142.0.0.0 Safari/605.1.15');
  assert.equal((await detect()).family, 'Mac');
  assert.deepEqual(checkedModes, ['immersive-vr', 'immersive-vr']);
});

test('real Firefox observations on the ultrawide narrow to the M5 series, not a specific chip or chassis', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const result = await identify(m5Firefox);
  assert.equal(result.label, 'Mac (M5 series)');
  assert.equal(result.match, 'family');
  assert.equal(result.hardware.macProfile.generation, 'M5');
  assert.ok(result.hardware.macProfile.evidence.includes('webgpu-texture'));
  assert.ok(result.hardware.macProfile.evidence.includes('cpu-capacity'));
  assert.equal(result.hardware.chip, null);
  assert.equal(result.hardware.chassis, null);
  assert.equal(result.model, null);
  assert.equal(result.formFactor.source, 'mac-laptop-prior');
});

test('four reported processors leave the Firefox Mac ambiguous until a built-in display is established', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const input = { ...m5Firefox, logicalProcessors: 4 };
  const external = await identify(input);
  assert.equal(external.label, 'Mac (Apple silicon)');
  assert.equal(external.hardware.logicalProcessors, 4);
  assert.equal(external.hardware.macProfile.generation, null);
  assert.deepEqual(external.hardware.macProfile.evidence, ['webgpu-texture']);
  assert.equal(external.hardware.chassis, null);
  assert.equal(external.formFactor.source, 'mac-laptop-prior');

  const panel = await identify({ ...input, width: 1800, height: 1169, dpr: 2, builtInDisplay: true });
  assert.equal(panel.label, 'MacBook Pro (M5 series)');
  assert.equal(panel.match, 'family');
  assert.equal(panel.model, null);
  assert.equal(panel.hardware.chip, null);
  assert.deepEqual(panel.formFactor, { type: 'laptop', source: 'mac-screen', confidence: 'low' });

  const sharedMode = await identify({ ...input, width: 1512, height: 982, dpr: 2, builtInDisplay: true });
  assert.equal(sharedMode.label, 'MacBook Pro (Apple silicon)');
  assert.equal(sharedMode.hardware.macProfile.generation, null);
});

test('a verified 14-inch panel adds notebook evidence without guessing the standard chip tier', async t => {
  const api = await serve(t, staticPage);
  const { identify } = createDetector(api);
  await identify(m5Firefox);
  const panel = { ...m5Firefox, width: 1800, height: 1169, dpr: 2, builtInDisplay: true };
  const result = await identify(panel);
  assert.equal(result.model, null);
  assert.equal(result.label, 'MacBook Pro (M5 series)');
  assert.equal(result.match, 'family');
  assert.equal(result.modelCode, null);
  assert.ok(result.hardware.macProfile.evidence.includes('screen'));
  assert.deepEqual(result.formFactor, { type: 'laptop', source: 'mac-screen', confidence: 'low' });
  assert.equal(result.hardware.chip, null);
  const extended = await identify({ ...panel, multipleDisplays: true });
  assert.equal(extended.model, null);
  assert.equal(extended.hardware.chassis, null);
  assert.deepEqual(api.requests, ['/mac.json']);
});

test('a lower texture report and CPU cap cannot identify an older Apple generation or exclude faster Macs', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const lowerTexture = await identify({ ...m5Firefox, webgpuTexture2D: 16384 });
  assert.equal(lowerTexture.hardware.macProfile.generation, null); // M3 Ultra still fits 18 reported threads.
  assert.ok(!lowerTexture.hardware.macProfile.evidence.includes('webgpu-texture'));
  const capped = await identify({ ...m5Firefox, logicalProcessors: 8 });
  assert.equal(capped.hardware.macProfile.generation, null); // M6 and M5 can both report 8.
  assert.equal(capped.model, null);
  assert.equal(capped.hardware.chassis, null);
});

test('unsupported AV1 is not negative chip evidence; impossible CPU and GPU combinations do not pick a profile', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const missingDecoder = await identify({ ...m5Firefox, av1PowerEfficient: false });
  assert.equal(missingDecoder.hardware.macProfile.generation, 'M5');
  const conflict = await identify({ ...m5Firefox, logicalProcessors: 64 });
  assert.equal(conflict.hardware.macProfile?.generation ?? null, null);
  assert.equal(conflict.model, null);
  assert.equal(conflict.hardware.chassis, null);
});

test('a future Mac without verified specs is not excluded by the capability filter', async t => {
  const doc = JSON.parse(await staticPage('/mac.json'));
  doc.entries['Future MacBook Pro'] = { chip: 'M7 Pro', line: 'MacBook Pro', chassis: 'laptop', displays: [] };
  const api = await serve(t, p => p === '/mac.json' ? JSON.stringify(doc) : null);
  const result = await createDetector(api).identify(m5Firefox);
  assert.equal(result.hardware.macProfile.generation, null);
  assert.equal(result.model, null);
});

for (const [fallback, expected] of [[false, 'Mac Studio (M1 Ultra)'], [true, null]]) {
  test(`only a hardware WebGPU adapter can identify a named chip without WebGL (fallback: ${fallback})`, async t => {
    t.mock.getter(globalThis, 'navigator', () => ({ userAgent: firefoxMac.userAgent, gpu: { requestAdapter: async () => ({
      info: { description: 'Apple M1 Ultra', isFallbackAdapter: fallback }, limits: { maxTextureDimension2D: 16384 },
    }) } }));
    const result = await createDetector(await serve(t, staticPage)).detect();
    assert.equal(result.model, expected);
    assert.equal(result.hardware.chip, fallback ? null : 'M1 Ultra');
    assert.equal(result.hardware.macProfile.webgpuTexture2D, fallback ? null : 16384);
    assert.deepEqual(result.estimate?.evidence ?? [], fallback ? [] : ['webgpu-adapter']);
  });
}

test('a fresh browser cache from before Mac capability profiles is revalidated once', async t => {
  const api = await serve(t, staticPage);
  const old = JSON.parse(await staticPage('/mac.json'));
  for (const profile of Object.values(old.entries)) {
    delete profile.cpuMax;
    delete profile.metal;
    delete profile.av1;
  }
  const records = new Map([[`devicor:1:${api.catalogURL}mac.json`, JSON.stringify({ checkedAt: Date.now(), doc: old })]]);
  const storage = { getItem: key => records.get(key), setItem: (key, value) => records.set(key, value) };
  assert.equal((await createDetector({ ...api, storage }).identify(m5Firefox)).label, 'Mac (M5 series)');
  assert.equal((await createDetector({ ...api, storage }).identify(m5Firefox)).label, 'Mac (M5 series)');
  assert.deepEqual(api.requests, ['/mac.json']);
});

test('Firefox approximate Apple M1 renderer is not a chip identifier', async t => {
  const api = await serve(t, staticPage);
  const { identify } = createDetector(api);
  const result = await identify(firefoxMac);
  assert.equal(result.label, 'Mac (Apple silicon)');
  assert.equal(result.match, 'family');
  assert.equal(result.model, null);
  assert.equal(result.hardware.chip, null);
  assert.equal(result.hardware.gpu, firefoxMac.gpuRenderer);
  assert.equal(result.hardware.gpuApproximate, true);
  assert.deepEqual(api.requests, []);
});

test('Firefox Mac with 18 logical processors returns a laptop estimate without claiming a chassis or chip', async t => {
  const api = await serve(t, staticPage);
  const { identify } = createDetector(api);
  const result = await identify({ ...firefoxMac, logicalProcessors: 18 });
  assert.deepEqual(result.formFactor, { type: 'laptop', source: 'mac-laptop-prior', confidence: 'low' });
  assert.equal(result.label, 'Mac (Apple silicon)');
  assert.equal(result.model, null);
  assert.equal(result.hardware.chip, null);
  assert.equal(result.hardware.chassis, null);
  assert.equal(result.deviceType, 'computer');
  assert.deepEqual(api.requests, ['/mac.json']);
});

test('a masked 28-core Apple silicon Mac outranks the laptop default without guessing a model', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const result = await identify({ ...firefoxMac, logicalProcessors: 28 });
  assert.deepEqual(result.formFactor, { type: 'desktop', source: 'mac-cpu-ceilings', confidence: 'medium' });
  assert.equal(result.model, null);
  assert.equal(result.hardware.chip, null);
  const contradictory = await identify({ ...firefoxMac, logicalProcessors: 28, hasBattery: true });
  assert.equal(contradictory.formFactor.source, 'battery');
  assert.equal(contradictory.model, null);
});

test('cannot rule out a laptop with stale catalog CPU ceilings', async t => {
  let online = true;
  const api = await serve(t, path => online ? staticPage(path) : null);
  const { identify } = createDetector({ ...api, refreshAfterMs: 0 });
  const signals = { ...firefoxMac, logicalProcessors: 24 };
  await identify(signals);
  online = false;
  const result = await identify(signals);
  assert.equal(result.catalogStatus, 'stale');
  assert.notEqual(result.formFactor.source, 'mac-cpu-ceilings');
  const staleGeneration = await identify(m5Firefox);
  assert.equal(staleGeneration.hardware.macProfile?.generation ?? null, null);
});

test('a reported Mac mini in Firefox is a desktop before any laptop prior', async t => {
  const api = await serve(t, staticPage);
  const result = await createDetector(api).identify({ ...m5Firefox, appleIdentifier: 'Macmini9,1' });
  assert.deepEqual(result.formFactor, { type: 'desktop', source: 'reported-model', confidence: 'high' });
  assert.equal(result.match, 'reported');
  assert.deepEqual(api.requests, ['/apple.json']);
});

test('macOS platform hint or a desktop Gecko UA keeps a multitouch Mac out of iPad estimation', async t => {
  const api = await serve(t, staticPage);
  const { identify } = createDetector(api);
  const touch = { maxTouchPoints: 10, width: 834, height: 1210, dpr: 2 };
  const mac = await identify({ ...touch, userAgent: macUA, platform: 'macOS' });
  assert.equal(mac.family, 'Mac');
  assert.deepEqual(mac.formFactor, { type: 'laptop', source: 'mac-laptop-prior', confidence: 'low' });
  const firefox = await identify({ ...touch, userAgent: firefoxMac.userAgent });
  assert.equal(firefox.family, 'Mac');
  const ipadResult = await identify({ ...ipad, chip: 'M3' });
  assert.deepEqual(ipadResult.formFactor, { type: 'tablet', source: 'desktop-ua+touch', confidence: 'medium' });
  assert.deepEqual(api.requests, ['/ipad.json']); // Unverified Mac screen dimensions do not request profiles.
});

test('an approximate renderer cannot override iPhone hardware evidence', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const result = await identify({ ...phone, gpuRenderer: 'Apple A17 Pro, or similar', gpuBc: false, refreshHz: 120 });
  assert.equal(result.model, 'iPhone 14 Pro');
  assert.equal(result.estimate.observed.chip, null);
});

test('a reported Mac identity takes precedence and disabling estimates does not fetch a profile', async t => {
  const api = await serve(t, staticPage);
  const { identify } = createDetector({ ...api, estimateMac: false });
  const external = { userAgent: macUA, chip: 'M1 Ultra' };
  assert.equal((await identify(external)).model, null);
  assert.deepEqual(api.requests, []);
  const reported = await identify({ ...external, appleIdentifier: 'Mac14,2' });
  assert.equal(reported.model, 'MacBook Air (M2, 2022)');
  assert.equal(reported.match, 'reported');
  assert.equal(reported.hardware.chassis, 'laptop');
  assert.deepEqual(api.requests, ['/apple.json']);
});

test('a new Mac chip profile takes effect without changing JS; malformed refresh is rejected', async t => {
  let doc = { schema: 1, part: 'mac', revision: 1, entries: {
    'Mac Studio (M6 Ultra)': { chip: 'M6 Ultra', chassis: 'desktop', line: 'Mac Studio', displays: [] },
  } };
  const api = await serve(t, path => path === '/mac.json' ? JSON.stringify(doc) : null);
  const { identify } = createDetector({ ...api, refreshAfterMs: 0 });
  const signals = { userAgent: macUA, chip: 'M7 Ultra' };
  assert.equal((await identify(signals)).model, null);
  const profile = { chip: 'M7 Ultra', line: 'Mac Studio', chassis: 'desktop', displays: [] };
  doc = { ...doc, revision: 2, entries: { ...doc.entries, 'Mac Studio (M7 Ultra)': profile } };
  assert.equal((await identify(signals)).model, 'Mac Studio (M7 Ultra)');
  doc = { ...doc, revision: 3, entries: { ...doc.entries, 'Mac Studio (M7 Ultra)': { ...profile, displays: [[1512]] } } };
  const stale = await identify(signals);
  assert.equal(stale.model, 'Mac Studio (M7 Ultra)');
  assert.equal(stale.catalogRevision, 2);
  assert.equal(stale.catalogStatus, 'stale');
});

test('Windows client hints distinguish Windows 11 without asserting an OEM or treating touch as a tablet', async t => {
  const api = await serve(t, staticPage);
  const { identify } = createDetector(api);
  const result = await identify({ userAgent: windowsUA, platformVersion: '13.0.0', architecture: 'arm', bitness: '64',
    maxTouchPoints: 10, formFactors: ['Desktop'], gpuRenderer: 'Qualcomm Adreno X1-85' });
  assert.equal(result.label, 'Windows 11 PC');
  assert.equal(result.deviceType, 'computer');
  assert.equal(result.hardware.touch, true);
  assert.equal(result.hardware.architecture, 'ARM64');
  assert.equal(result.hardware.chassis, null);
  assert.equal(result.model, null);
  assert.equal(result.brand, null);
  assert.deepEqual(api.requests, []);
});

test('explicit laptop GPU and Tablet form factor outrank generic PC heuristics', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const input = { userAgent: windowsUA, gpuRenderer: 'NVIDIA GeForce RTX 4060 Laptop GPU' };
  const laptop = await identify(input);
  assert.equal(laptop.label, 'Windows laptop');
  assert.deepEqual(laptop.formFactor, { type: 'laptop', source: 'laptop-gpu', confidence: 'medium' });
  const masked = await identify({ ...input, gpuRenderer: input.gpuRenderer + ', or similar' });
  assert.equal(masked.label, 'Windows PC');
  assert.deepEqual(masked.formFactor, { type: 'laptop', source: 'pc-laptop-prior', confidence: 'low' });
  const tablet = await identify({ ...input, formFactors: ['Desktop', 'Tablet'] });
  assert.equal(tablet.label, 'Windows tablet');
  assert.equal(tablet.hardware.chassis, 'tablet');
  assert.deepEqual(tablet.formFactor, { type: 'tablet', source: 'client-hints', confidence: 'high' });
});

test('ChromeOS does not assert a Chromebook chassis, while trusted integrations can supply an exact PC name', async t => {
  const api = await serve(t, staticPage);
  const detector = createDetector(api);
  const chrome = await detector.identify({ userAgent: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) Chrome/143.0.0.0' });
  assert.equal(chrome.label, 'ChromeOS computer');
  assert.equal(chrome.hardware.chassis, null);
  assert.deepEqual(chrome.formFactor, { type: 'laptop', source: 'chromeos-laptop-prior', confidence: 'low' });
  const declared = await detector.fromHeaders(new Headers({ 'user-agent': windowsUA, 'x-devicor-model': 'ThinkPad T14 Gen 5',
    'x-devicor-brand': 'Lenovo', 'sec-ch-ua-platform-version': '"10.0.0"' }));
  assert.equal(declared.label, 'Lenovo ThinkPad T14 Gen 5');
  assert.equal(declared.match, 'reported');
  assert.equal(declared.hardware.os, 'Windows 10');
  assert.deepEqual(declared.formFactor, { type: 'laptop', source: 'reported-model', confidence: 'high' });
  assert.deepEqual(api.requests, []);
});

test('Facebook Windows app model metadata helps, but an opaque code or an untagged UA cannot name a PC', async t => {
  const api = await serve(t, staticPage);
  const { identify } = createDetector(api);
  const app = `${windowsUA} [FBAN/FBW;FBDV/WindowsDevice;FBMD/ThinkPad T14 Gen 5;FBID/desktop]`;
  const laptop = await identify({ userAgent: app });
  assert.equal(laptop.model, 'ThinkPad T14 Gen 5');
  assert.equal(laptop.match, 'reported');
  assert.equal(laptop.source, 'app-user-agent');
  assert.deepEqual(laptop.formFactor, { type: 'laptop', source: 'reported-model', confidence: 'high' });
  const desktop = await identify({ userAgent: app.replace('ThinkPad T14 Gen 5', 'ThinkCentre M90q') });
  assert.equal(desktop.model, 'ThinkCentre M90q');
  assert.equal(desktop.formFactor.type, 'desktop');
  const mapped = await identify({ userAgent: app.replace('ThinkPad T14 Gen 5', '80VR') });
  assert.equal(mapped.label, 'Lenovo Legion Y720-15IKB');
  assert.equal(mapped.modelCode, '80VR');
  assert.equal(mapped.formFactor.type, 'laptop');
  const opaque = await identify({ userAgent: app.replace('ThinkPad T14 Gen 5', 'ZZ99') });
  assert.equal(opaque.modelCode, 'ZZ99');
  assert.equal(opaque.match, 'code');
  assert.equal(opaque.model, null);
  const conflictingBrand = await identify({ userAgent: app.replace('ThinkPad T14 Gen 5', '80VR;FBBR/Dell') });
  assert.equal(conflictingBrand.model, null);
  const untagged = await identify({ userAgent: app.replace('FBAN/FBW;', '') });
  assert.equal(untagged.model, null);
  assert.equal(untagged.hardware.chassis, null);
  assert.deepEqual(api.requests, []);
});

test('a reported detachable PC line identifies a tablet without using touch or a browser hint', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const result = await identify({ userAgent: windowsUA, modelName: 'Surface Pro 11th Edition' });
  assert.equal(result.deviceType, 'tablet');
  assert.deepEqual(result.formFactor, { type: 'tablet', source: 'reported-model', confidence: 'high' });
});

test('Android classifies tablet UA syntax and uses the existing hardware identifier catalog', async t => {
  const api = await serve(t, staticPage);
  const { identify } = createDetector(api);
  const tablet = await identify({ userAgent: reduced.replace(' Mobile', ''), modelHint: 'SM-X710' });
  assert.equal(tablet.label, 'Samsung Galaxy Tab S9');
  assert.equal(tablet.match, 'reported');
  assert.equal(tablet.deviceType, 'tablet');
  assert.deepEqual(tablet.formFactor, { type: 'tablet', source: 'android-model-catalog', confidence: 'high' });
  assert.equal((await identify({ userAgent: reduced })).deviceType, 'mobile');
  const desktop = { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/143.0.0.0 Safari/537.36', maxTouchPoints: 10 };
  assert.equal((await identify({ ...desktop, platform: 'Android', modelHint: 'SM-X710' })).deviceType, 'tablet');
  const linux = await identify({ ...desktop, platform: 'Linux' });
  assert.equal(linux.family, 'Linux');
  assert.deepEqual(linux.formFactor, { type: 'computer', source: null, confidence: null });
});

test('a verified MediaPad model outweighs Mobile in both Android headers', async t => {
  const api = await serve(t, staticPage);
  const { fromHeaders } = createDetector(api);
  const result = await fromHeaders(new Headers({ 'user-agent': reduced, 'sec-ch-ua-platform': '"Android"',
    'sec-ch-ua-model': '"AGS2-L09"', 'sec-ch-ua-form-factors': '"Mobile"' }));
  assert.equal(result.label, 'Huawei MediaPad T5');
  assert.equal(result.match, 'reported');
  assert.equal(result.source, 'client-hints');
  assert.equal(result.deviceType, 'tablet');
  assert.deepEqual(result.formFactor, { type: 'tablet', source: 'android-model-catalog', confidence: 'high' });
  assert.deepEqual(api.requests, ['/android-2a.json']);
});

test('the Walton model in a mobile-format Android UA is identified as a tablet', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const result = await identify({ userAgent: reduced.replace('Android 10; K', 'Android 11; WALPAD_8G') });
  assert.equal(result.label, 'Walton WALPAD 8G');
  assert.equal(result.deviceType, 'tablet');
  assert.equal(result.formFactor.source, 'android-model-catalog');
});

test('shared Android codes refine type only after variant filtering or when all matching models agree', async t => {
  const base = { userAgent: reduced, modelHint: 'M10' };
  const first = ['Example', 'Boreal'];
  const second = ['Example', 'Cirrus'];
  const untyped = ['Other', 'Aster'];
  const page = { schema: 1, part: 'android-01', revision: 1,
    entries: { m10: [first, second, untyped], 'm10\0slate': [second] },
    modelTypes: { 'Example\0Boreal': 'tablet', 'Example\0Cirrus': 'tablet' } };
  const { identify } = createDetector(await serve(t, path => path === '/android-01.json' ? JSON.stringify(page) : null));
  const unresolved = await identify(base);
  assert.equal(unresolved.deviceType, 'mobile');
  assert.equal(unresolved.model, null);
  const agreed = await identify({ ...base, brandHint: 'Example' });
  assert.equal(agreed.match, 'code');
  assert.equal(agreed.model, null);
  assert.equal(agreed.deviceType, 'tablet');
  assert.equal(agreed.formFactor.source, 'android-model-catalog');
  const variant = await identify({ ...base, androidDevice: 'slate' });
  assert.equal(variant.model, 'Cirrus');
  assert.equal(variant.deviceType, 'tablet');
  const conflicting = await identify({ ...base, androidDevice: 'slate', brandHint: 'Other' });
  assert.equal(conflicting.model, null);
  assert.equal(conflicting.deviceType, 'mobile');
});

test('a pre-type Android cache refreshes once and still works as an offline fallback', async t => {
  let online = false;
  const api = await serve(t, path => online ? staticPage(path) : null);
  const old = JSON.parse(await staticPage('/android-2a.json'));
  delete old.modelTypes;
  const records = new Map([[`devicor:1:${api.catalogURL}android-2a.json`, JSON.stringify({ checkedAt: Date.now(), doc: old })]]);
  const storage = { getItem: key => records.get(key), setItem: (key, value) => records.set(key, value) };
  const signals = { userAgent: reduced, modelHint: 'AGS2-L09' };
  const offline = await createDetector({ ...api, storage }).identify(signals);
  assert.equal(offline.catalogStatus, 'stale');
  assert.equal(offline.label, 'Huawei MediaPad T5');
  assert.equal(offline.deviceType, 'mobile');
  online = true;
  const updated = await createDetector({ ...api, storage }).identify(signals);
  assert.equal(updated.deviceType, 'tablet');
  assert.equal(updated.catalogStatus, 'current');
  assert.equal((await createDetector({ ...api, storage }).identify(signals)).deviceType, 'tablet');
  assert.deepEqual(api.requests, ['/android-2a.json', '/android-2a.json']);
});

test('malformed Android type metadata cannot replace the last valid catalog', async t => {
  let page = JSON.parse(await staticPage('/android-2a.json'));
  const api = await serve(t, path => path === '/android-2a.json' ? JSON.stringify(page) : null);
  const { identify } = createDetector({ ...api, refreshAfterMs: 0 });
  const input = { userAgent: reduced, modelHint: 'AGS2-L09' };
  const first = await identify(input);
  page = { ...page, revision: page.revision + 1, modelTypes: { 'Huawei\0Huawei MediaPad T5': 'arbitrary' } };
  const result = await identify(input);
  assert.equal(result.catalogStatus, 'stale');
  assert.equal(result.catalogRevision, first.catalogRevision);
  assert.equal(result.deviceType, 'tablet');
});

const questUA = 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/39.2 Chrome/136.0 VR Safari/537.36';
const picoUA = 'Mozilla/5.0 (X11; Linux x86_64; PICO 4 OS5.4.0 like Quest) AppleWebKit/537.36 (KHTML, like Gecko) PicoBrowser/3.3.22 Chrome/105.0 VR Safari/537.36 OculusBrowser/7.0';
const lgTvUA = 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/38.0 Safari/537.36 HbbTV/1.2.1 (+DRM; LGE; 55UJ6307-ZA; WEBOS3.5 04.70.45; W3_K3LP;)';

test('the Quest 3 UA identifies XR but leaves the shared 3/3S code unresolved', async t => {
  const api = await serve(t, staticPage);
  const { fromHeaders } = createDetector(api);
  const result = await fromHeaders(new Headers({ 'user-agent': questUA, 'sec-ch-ua-form-factors': '"Desktop"' }));
  assert.equal(result.label, 'Meta Quest 3 series');
  assert.equal(result.brand, 'Meta');
  assert.equal(result.model, null);
  assert.equal(result.modelCode, 'Quest 3');
  assert.equal(result.match, 'code');
  assert.deepEqual(result.formFactor, { type: 'xr', source: 'xr-user-agent', confidence: 'high' });
  assert.deepEqual(api.requests, []);
});

test('Pico compatibility markers do not override the headset model in the system comment', async t => {
  const api = await serve(t, staticPage);
  const { identify } = createDetector(api);
  const pico = await identify({ userAgent: picoUA });
  assert.equal(pico.label, 'PICO 4');
  assert.equal(pico.deviceType, 'xr');
  assert.equal(pico.brand, 'PICO');
  assert.equal(pico.match, 'reported');
  const quest = await identify({ userAgent: questUA.replace('Quest 3)', 'Quest 2)').replace('X11; Linux x86_64', 'Linux; Android 10') });
  assert.equal(quest.label, 'Meta Quest 2');
  assert.equal(quest.deviceType, 'xr');
  assert.equal(quest.match, 'reported');
  const generic = await identify({ userAgent: questUA.replace('; Quest 3', '') });
  assert.equal(generic.deviceType, 'xr');
  assert.equal(generic.model, null);
  const ordinary = await identify({ userAgent: questUA.replace('; Quest 3', '').replace(' OculusBrowser/39.2', '') });
  assert.equal(ordinary.deviceType, 'computer');
  assert.deepEqual(api.requests, []);
});

test('HbbTV optional metadata reports a terminal model without a catalog lookup', async t => {
  const api = await serve(t, staticPage);
  const { identify } = createDetector(api);
  const tv = await identify({ userAgent: lgTvUA });
  assert.equal(tv.label, 'LG 55UJ6307-ZA');
  assert.equal(tv.model, '55UJ6307-ZA');
  assert.equal(tv.match, 'reported');
  assert.deepEqual(tv.formFactor, { type: 'tv', source: 'hbbtv-user-agent', confidence: 'high' });
  const androidTv = await identify({ userAgent: lgTvUA.replace('Web0S; Linux/SmartTV', 'Linux; Android 12; K'),
    formFactors: ['Mobile'] });
  assert.equal(androidTv.label, 'LG 55UJ6307-ZA');
  assert.equal(androidTv.deviceType, 'tv');
  assert.deepEqual(api.requests, []);
});

for (const comment of ['(+DRM; LGE; ; WEBOS3.5;)', '(; ; 55UJ6307-ZA; 01.23;)', '(; LGE; Unknown; 01.23;)', '(; LGE; 55UJ6307-ZA']) {
  test(`HbbTV remains a TV terminal without usable model fields: ${comment}`, async t => {
    const api = await serve(t, staticPage);
    const { identify } = createDetector(api);
    const result = await identify({ userAgent: lgTvUA.replace(/\(\+DRM.*$/, comment) });
    assert.equal(result.deviceType, 'tv');
    assert.equal(result.match, 'family');
    assert.equal(result.model, null);
    assert.deepEqual(api.requests, []);
  });
}

test('live Windows detection uses real browser fields and treats a default battery report as unknown', async t => {
  const nav = { userAgent: windowsUA, hardwareConcurrency: 12, deviceMemory: 8, userAgentData: { platform: 'Windows', mobile: false,
    getHighEntropyValues: async keys => {
      assert.ok(keys.includes('platformVersion') && keys.includes('architecture') && keys.includes('bitness'));
      return { platformVersion: '13.0.0', architecture: 'x86', bitness: '64' };
    } }, getBattery: async () => ({ charging: true, level: 1 }) };
  t.mock.getter(globalThis, 'navigator', () => nav);
  const { detect } = createDetector(await serve(t, staticPage));
  const plugged = await detect();
  assert.equal(plugged.label, 'Windows 11 PC');
  assert.equal(plugged.hardware.architecture, 'x86-64');
  assert.equal(plugged.hardware.logicalProcessors, 12);
  assert.equal(plugged.hardware.memoryGiB, 8);
  assert.equal(plugged.hardware.battery, null);
  nav.getBattery = async () => ({ charging: false, level: 0.8 });
  const portable = await detect();
  assert.equal(portable.hardware.chassis, 'portable');
  assert.equal(portable.hardware.chassisSource, 'battery');
  assert.equal(portable.match, 'family');
});

test('an unanswered client-hint request does not block a Windows result', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.getter(globalThis, 'navigator', () => ({ userAgent: windowsUA,
    userAgentData: { platform: 'Windows', getHighEntropyValues: () => new Promise(() => {}) } }));
  const pending = createDetector({ storage: null }).detect();
  t.mock.timers.tick(180);
  const result = await pending;
  assert.equal(result.label, 'Windows PC');
  assert.equal(result.hardware.architecture, null);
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

test('a generic reported iPhone name is family evidence, not the original iPhone model', async t => {
  const api = await serve(t, staticPage);
  const detector = createDetector({ ...api, storage: null });
  const generic = await detector.fromHeaders(new Headers({ 'x-devicor-model': 'iPhone' }));
  assert.equal(generic.label, 'iPhone');
  assert.equal(generic.match, 'family');
  assert.equal(generic.model, null);
  assert.equal(generic.source, 'header');
  assert.deepEqual(api.requests, []);
  const original = await detector.identify({ appleIdentifier: 'iPhone1,1', modelName: 'iPhone' });
  assert.equal(original.match, 'reported');
  assert.equal(original.modelCode, 'iPhone1,1');
});

test('a generic iPhone name leaves the profile estimator and exact app identifiers eligible', async t => {
  const { identify } = createDetector(await serve(t, staticPage));
  const screen = { userAgent: safari(18).replace('OS 18_7', 'OS 18_1'), width: 402, height: 874, dpr: 3 };
  const estimated = await identify({ ...screen, modelName: 'iphone' });
  assert.equal(estimated.model, 'iPhone 16 Pro');
  assert.equal(estimated.match, 'estimated');
  const reported = await identify({ userAgent: 'WhatsApp/2.26.17.76 Device/iPhone (iPhone15,4; iOS 26.4.2)' });
  assert.equal(reported.model, 'iPhone 15');
  assert.equal(reported.match, 'reported');
  const app = await identify({ userAgent: 'WhatsApp/2.26.17.76 iOS/26.4.2 Device/iPhone' });
  assert.equal(app.match, 'family');
  assert.equal(app.source, 'app-user-agent');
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
