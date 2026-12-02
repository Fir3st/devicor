// Model-by-model replay. The catalog supplies synthetic hardware observations;
// the expected identity is the modeled phone, not the estimator's output.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createDetector } from '../../devicor.js';

const read = page => JSON.parse(readFileSync(new URL(`../../catalog/${page}.json`, import.meta.url), 'utf8'));
const family = process.argv[2] ?? 'iPhone';
const gate = process.argv[3];
if (!['iPhone', 'iPad'].includes(family) || (gate && !['--require-shortlist', '--require-single'].includes(gate)) || process.argv.length > 4) {
  console.error('Usage: node tools/research/iphone-audit.mjs [iPhone|iPad] [--require-shortlist|--require-single]');
  process.exit(2);
}
const part = family.toLowerCase();
const page = read(part), { entries, revision } = page;
// Exercise catalog loading and the public result contract as well as filtering.
// Only serve the mobile profiles; identifier lookup cannot answer these cases.
const server = createServer((request, response) => {
  if (request.url !== `/${part}.json`) { response.writeHead(404).end(); return; }
  response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(page));
}).listen(0, '127.0.0.1');
await once(server, 'listening');
server.unref();
const { identify } = createDetector({ catalogURL: `http://127.0.0.1:${server.address().port}/`, storage: null });
function grade(result, expected) {
  if (result.catalogRevision !== revision || result.family !== family || result.modelCode !== null) return 'wrong';
  if (result.model !== null) return result.match === 'estimated' && result.model === expected && result.label === expected ? 'exact' : 'wrong';
  const pair = result.modelDiagnostics?.candidates;
  if (pair) return result.match === 'family' && pair.length === 2 && new Set(pair).size === 2 && pair.includes(expected) &&
    pair.every(name => Object.hasOwn(entries, name)) && result.label === pair.join(' / ') ? 'pair' : 'wrong';
  return result.match === 'family' && result.label === family ? 'unresolved' : 'wrong';
}
function retailName(name) {
  if (name === family) return `${family} (1st generation)`;
  if (family === 'iPhone') return name.replace(/ \((?:GSM|CDMA|China mainland|US|Global)[^)]*\)$/, '');
  // Match the iPad profile generator's handling of radio and storage variants.
  return name.replace(/ (?:Wi-Fi(?: \+ Cellular)?|\+ 3G)(?= |$)/g, '')
    .replace(/ \((?:GSM|CDMA|MM|VZ|TD-LTE|Mid 2012|China mainland|\d ?TB|\d or \d TB)[^)]*\)/g, '');
}
const machineID = new RegExp(`^${family.toLowerCase()}\\d+,\\d+$`);
const lookupNames = new Set(Object.entries(read('apple').entries)
  .filter(([id]) => machineID.test(id)).flatMap(([, pairs]) => pairs.map(([, name]) => retailName(name))));
const profileOnly = Object.keys(entries).filter(name => !lookupNames.has(name));
const lookupOnly = [...lookupNames].filter(name => !entries[name]);
const cohorts = [...Array.from({ length: 18 }, (_, i) => i + 1), 26, 27];
const minors = [2, 2, 2, 3, 1, 1, 1, 4, 3, 3, 4, 4, 7, 8, 7, 7, 7, 7, 6, 2];
// Latest legacy iPhone-only branches. Use Apple's device list, not the
// estimator, to determine which firmware scenarios actually exist.
const maintenance = {
  12: [5, 8, '12.1.2', new Set(['iPhone 5s', 'iPhone 6', 'iPhone 6 Plus'])],
  15: [8, 8, '15.6.1', new Set(['iPhone 6s', 'iPhone 6s Plus', 'iPhone SE (1st generation)', 'iPhone 7', 'iPhone 7 Plus'])],
  16: [7, 16, '16.6', new Set(['iPhone 8', 'iPhone 8 Plus', 'iPhone X'])],
  18: [7, 3, '18.7.3', new Set(['iPhone XR', 'iPhone XS', 'iPhone XS Max'])],
};
// Latest shipping versions for retired iPhones. For instance, 3.2 and 4.3
// were never iPhone OS releases for the first iPhone and the 3G respectively.
const lastLegacyRelease = new Map([
  ['iPhone (1st generation)', [1, 3, '4.0']], ['iPhone 3G', [2, 1, '5.0.2']],
  ['iPhone 3GS', [1, 6, '6.0']], ['iPhone 4', [1, 2, '7.0']], ['iPhone 4S', [3, 6, '9.0']],
  ['iPhone 5', [3, 4, '10.0']], ['iPhone 5c', [3, 3, '10.0']],
]);
const legacyRenderer = new Map([
  ['Samsung S5L8920', 'PowerVR SGX 535'], ['A4', 'PowerVR SGX 535'], ['A5', 'PowerVR SGX 543'],
  ['A6', 'PowerVR SGX 543'], ['A7', 'PowerVR G6430'], ['A9', 'PowerVR GT 7600'],
]);
// Modeled, accepted render observations: Apple10+ can complete 8× MSAA.
function renderObservation(chip, major) {
  if (major < 26) return null;
  if (!['A19', 'A19 Pro', 'A20 Pro'].includes(chip)) return null;
  return { samples: 8 };
}
const videoCaptures = new Map([
  ['iPhone 12 Pro Max', ['18.5', [5855, 311, 286, 339, 265, 190, 254, 290], 4097]],
  ['iPhone 13 Pro Max', ['27.0.1', [5855, 268, 316, 359, 254, 186, 269, 318], 4110]],
  ['iPhone 14 Plus', ['26.5', [5855, 268, 316, 359, 254, 186, 269, 318], 4110]],
]);
const totals = { exact: 0, pair: 0, unresolved: 0, wrong: 0 };
const wrong = [];
const browserDifferences = [];
async function replay(input) {
  const result = await identify(input);
  if (family === 'iPhone') {
    for (const browser of ['CriOS/149.0.0.0', 'FxiOS/155.0']) {
      const variant = await identify({ ...input, userAgent: input.userAgent.replace(/\bVersion\/[^ ]+/, browser) });
      if (variant.label !== result.label || variant.match !== result.match || variant.model !== result.model) {
        browserDifferences.push({ browser, input, expected: result.label, actual: variant.label });
      }
    }
  }
  return result;
}
const latestStandard = [];
const failures = [], neverNarrowed = [];
const live = family === 'iPhone' ? JSON.parse(readFileSync(new URL('./iphone-live-labels.json', import.meta.url), 'utf8')) : null;

console.log(`# ${family} results by model — catalog ${revision}\n`);
if (live) {
  const groups = { exact: [], pair: [], failed: [], untested: [] };
  const mixed = [], wrongLive = [];
  const models = Object.keys(entries).sort((a, b) => entries[a].released.localeCompare(entries[b].released) || a.localeCompare(b));
  for (const model of models) {
    const observations = live[model] ?? [];
    const outcomes = observations.map(([, , label]) => {
      if (label === model) return 'exact';
      if (label === 'iPhone') return 'unresolved';
      const pair = label.split(' / ');
      return pair.length === 2 && pair[0] !== pair[1] && pair.includes(model) && pair.every(name => Object.hasOwn(entries, name)) ? 'pair' : 'wrong';
    });
    const best = outcomes.includes('exact') ? 'exact' : outcomes.includes('pair') ? 'pair' : outcomes.length ? 'failed' : 'untested';
    groups[best].push(model);
    if (outcomes.includes('wrong')) wrongLive.push(model);
    if ((best === 'exact' || best === 'pair') && (outcomes.includes('unresolved') || outcomes.includes('wrong'))) mixed.push(model);
  }
  console.log('## Physical Safari observations\n');
  console.log('The groups below describe retained device runs on the stated demo revisions, not guarantees across Safari versions or Display Zoom. A model is counted once by its best observed label; failures on other runs are kept separately.\n');
  for (const [key, title] of [['exact', 'Exact label at least once'], ['pair', 'Correct pair, no exact label'],
    ['failed', 'Tested, never resolved correctly'], ['untested', 'No retained physical demo run']]) {
    console.log(`- **${title} (${groups[key].length}):** ${groups[key].join(', ') || 'none'}.`);
  }
  console.log(`- **Both success and failure across runs (${mixed.length}):** ${mixed.join(', ') || 'none'}.`);
  console.log(`- **Wrong labels on any retained run (${wrongLive.length}):** ${wrongLive.join(', ') || 'none'}.`);
  console.log('\nThe [physical ledger](iphone-live-labels.json) records browser tokens, demo revisions, labels and retained Signals excerpts.\n');
  console.log('## Synthetic replay\n');
}
console.log('Synthetic test of the estimator, not physical measurements. Counts are model/display/iOS/signal scenarios.');
console.log('Each eligible iOS major contributes two cohorts: the catalog minimum (or .0) and a later minor.');
console.log('Each mode is tested with missing probes, modeled browser capabilities at 60 fps, and positive fast cadence if supported.');
console.log(family === 'iPhone' ? 'iOS 26+ also tests modeled successful render probes and WebKit fixed-size reports with a comparable portrait layout. Older cases include selective maintenance releases, modeled gamut and ASTC, and exact legacy WebGL renderers where applicable.'
  : 'The iPad run also tests a desktop-style Safari user agent.');
console.log('Historical browser JavaScript support is not modeled.\n');
console.log('| Model | iOS major span | Modes | Exact | Correct pair | Unresolved | Wrong |' + (live ? ' Recorded physical demo labels (Safari; historical demo revision) |' : ''));
console.log('| --- | --- | ---: | ---: | ---: | ---: | ---: |' + (live ? ' --- |' : ''));
for (const [model, profile] of Object.entries(entries).sort((a, b) => a[1].released.localeCompare(b[1].released) || a[0].localeCompare(b[0]))) {
  const [first, last] = profile.ios;
  const latest = last ?? cohorts[cohorts.length - 1];
  const counts = { exact: 0, pair: 0, unresolved: 0, wrong: 0 };
  const modes = new Map(profile.displays.map(([w, h, dpr]) => [`${w}×${h}@${dpr}`, [w, h, dpr]]));
  const standardModes = new Set(profile.displays.filter(row => row[3] === 'standard').map(([w, h, dpr]) => `${w}×${h}@${dpr}`));
  for (const [index, major] of cohorts.entries()) {
    if (major < first || major > (last ?? 27)) continue;
    const min = major === first ? profile.minIOSMinor ?? 0 : 0;
    const later = Math.max(min, minors[index]);
    const releases = [...new Set([min, later])].map(minor => [minor, null, major >= 26 ? `${major}.${minor}` : `${major}.0`]);
    const retired = family === 'iPhone' && major === latest && lastLegacyRelease.get(model);
    if (retired) releases[releases.length - 1] = retired;
    const branch = family === 'iPhone' && maintenance[major];
    if (branch?.[3]?.has(model)) releases.push(branch.slice(0, 3));
    for (const [minor, patch, safariVersion] of releases) {
      const uaOS = major >= 26 ? '18_7' : `${major}_${minor}${patch === null ? '' : `_${patch}`}`;
      const userAgent = `Mozilla/5.0 (${family}; CPU ${family === 'iPhone' ? 'iPhone ' : ''}OS ${uaOS} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${safariVersion} Mobile/15E148 Safari/604.1`;
      for (const [mode, [width, height, dpr]] of modes) {
        const layout = { layoutViewport: [width, null], layoutAtUnitScale: true };
        const caps = { ...(major >= 26 ? { gpuBc: profile.bc ?? null, gpuSubgroups: profile.subgroups || null } : {}),
          ...(major >= 17 ? { av1: profile.av1 ?? null } : {}),
          ...(family === 'iPad' && profile.p3 === true ? { p3: true } : {}),
          ...(family === 'iPhone' && major >= 10 && major <= 16 ? { p3: /^A(?:1\d|20)(?: Pro)?$/.test(profile.chip), srgb: true } : {}),
          ...(family === 'iPhone' && major >= 16 ? { astcProfile: /^A(?:1[3-9]|20)(?: Pro)?$/.test(profile.chip) ? 'hdr' : 'ldr' } : {}),
          refreshHz: 60 };
        const webGLRender = family === 'iPhone' && model !== 'iPhone Duo' && renderObservation(profile.chip, major);
        if (webGLRender) caps.webGLRender = webGLRender;
        const scenarios = [['no-probes', [width, height, dpr], {}], ['capabilities', [width, height, dpr], caps]];
        if (profile.fast) scenarios.push(['fast-cadence', [width, height, dpr], { ...caps, refreshHz: 120 }]);
        if (family === 'iPad' && major >= 13) {
          const desktopUA = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${safariVersion} Safari/605.1.15`;
          scenarios.push(['desktop-ua', [width, height, dpr], { ...caps, userAgent: desktopUA, maxTouchPoints: 5 }]);
        }
        if (family === 'iPhone' && legacyRenderer.has(profile.chip) && major <= 12 && !(major === 12 && minor >= 2)) {
          scenarios.push(['reported-legacy-renderer', [width, height, dpr], { gpuRenderer: legacyRenderer.get(profile.chip) }]);
        }
        if (family === 'iPhone' && major >= 26) {
          const [w, h] = width <= 320 ? [320, 568] : width <= 375 ? [375, 667] : width <= 390 ? [390, 844] : [414, 896];
          if (width !== w || height !== h) scenarios.push(['screen-bucket', [w, h, dpr], caps]);
        }
        for (const [scenario, screen, signals] of scenarios) {
          const input = { width: screen[0], height: screen[1], dpr: screen[2], userAgent, ...layout, ...signals };
          const result = await replay(input);
          const kind = grade(result, model);
          if (gate && (kind === 'wrong' || kind === 'unresolved' || (gate === '--require-single' && kind === 'pair')) &&
              failures.at(-1)?.model !== model) failures.push({ model, scenario, input, label: result.label, kind });
          counts[kind]++;
          const releaseLabel = `${major}.${minor}${patch === null ? '' : `.${patch}`}`;
          const latestRelease = retired || branch?.[3]?.has(model) ? patch !== null : minor === later;
          if (major === latest && latestRelease && standardModes.has(mode) && scenario === 'capabilities') {
            latestStandard.push([model, releaseLabel, mode, result.label]);
          }
          if (kind === 'wrong') wrong.push({ model, mode, ios: releaseLabel, scenario, label: result.label });
        }
      }
    }
  }
  for (const kind of Object.keys(totals)) totals[kind] += counts[kind];
  if (!counts.exact && !counts.pair) neverNarrowed.push(model);
  const observations = live?.[model]?.map(([browser, build, label]) => `${label} (${browser}; ${build})`).join('; ');
  console.log(`| ${model} | ${first}–${last ?? '27+'} | ${modes.size} | ${counts.exact} | ${counts.pair} | ${counts.unresolved} | ${counts.wrong} |` +
    (live ? ` ${observations || 'No retained live label'} |` : ''));
}
console.log(`| **Total (${Object.keys(entries).length} models)** | | | ${totals.exact} | ${totals.pair} | ${totals.unresolved} | ${totals.wrong} |` +
  (live ? ` ${Object.keys(live).length} models with retained labels |` : ''));
console.log(`\nIdentifier names after grouping variants: ${lookupNames.size}; lookup-only: ${lookupOnly.join(', ') || 'none'}; profile-only: ${profileOnly.join(', ') || 'none'}.`);
if (family === 'iPhone') {
  console.log(`\nReplaying with Chrome and Firefox iOS user agents produced ${browserDifferences.length} model or label differences in the synthetic scenarios.`);
  console.log('\n## Partial codec observations (expected to abstain)\n');
  for (const [model, [safariVersion, avcSlices, hevcIdr]] of videoCaptures) {
    const os = safariVersion === '18.5' ? '18_5' : '18_7';
    const userAgent = `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${safariVersion} Mobile/15E148 Safari/604.1`;
    const input = { userAgent, width: 428, height: 926, dpr: 3, layoutViewport: [428, null], layoutAtUnitScale: true, videoEncode: { avcSlices, hevcIdr } };
    const result = await replay(input), kind = grade(result, model);
    console.log(`- ${model}, Safari ${safariVersion}: ${result.label}`);
    if (kind !== 'unresolved') wrong.push({ model, scenario: 'partial codec replay', safariVersion, label: result.label });
  }
  console.log('\n## Captured joint codec and GPU observations replayed separately\n');
  console.log('The iPhone 12 Pro replays supply a qualified layout at the recorded 390 px width.\n');
  const captures = JSON.parse(readFileSync(new URL('./iphone-workgroups.json', import.meta.url), 'utf8'));
  const jointRoles = new Set(['390px joint capture', '428px joint capture', 'same-build A14 control for 428px', '390px A14 control']);
  for (const { model, safari, groups, avcSlices, hevcSlices, screen = [390, 844, 3], viewport = [screen[0], null], gpuBc = false }
    of captures.filter(row => jointRoles.has(row.role))) {
    const userAgent = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${safari} Mobile/15E148 Safari/604.1`;
    const [width, height, dpr] = screen;
    const input = { userAgent, width, height, dpr, layoutViewport: viewport, layoutAtUnitScale: true,
      gpuBc, workgroupTimes: groups, videoEncode: { avcSlices, hevcSlices, hevcIdr: hevcSlices[0] } };
    const result = await replay(input), kind = grade(result, model);
    console.log(`- ${model}, Safari ${safari}: ${result.label}`);
    if (kind !== 'exact' && kind !== 'pair') wrong.push({ model, scenario: 'joint replay', safari, label: result.label });
    if (gate === '--require-single' && kind === 'pair' && !failures.some(f => f.model === model)) failures.push({ model, scenario: 'joint replay', input, label: result.label, kind });
  }

  console.log('\n## Follow-up on the nine models without a synthetic shortlist\n');
  console.log('The 13, 14 and 14 Plus already have successful recorded joint replays above. The following cases do not count toward the fixed synthetic matrix.\n');
  const phoneUA = os => `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1`;
  const joint = capture => ({ workgroupTimes: capture.groups,
    videoEncode: { avcSlices: capture.avcSlices, hevcSlices: capture.hevcSlices, hevcIdr: capture.hevcSlices[0] } });
  const mini = captures.find(row => row.role === 'bucketed mini control, not a rule');
  const miniLive = captures.find(row => row.role === 'same-session 375px joint capture');
  const a14 = captures.find(row => row.role === '390px A14 control');
  const pro = { width: 402, height: 874, dpr: 3, layoutViewport: [402, 714], layoutAtUnitScale: true };
  const cases = [
    ['iPhone 11 Pro', 'shared 375 px mode without a distinctive signal (modeled baseline)',
      { userAgent: phoneUA('18_7'), width: 375, height: 812, dpr: 3, av1: false, gpuBc: false }, 'iPhone'],
    ['iPhone 12 mini', 'separate A14 control projected to 375 px with modeled Apple7 corroboration',
      { userAgent: phoneUA('18_7'), width: 375, height: 812, dpr: 3, layoutViewport: [375, 640], layoutAtUnitScale: true,
        av1: false, gpuBc: false, gpuSubgroups: true, ...joint(a14) }, 'iPhone 12 Pro Max / iPhone 12 mini'],
    ['iPhone 13 mini', 'rounded 375 px codec/timing capture combined with separate 4× RG32F control and AV1 absent',
      { userAgent: phoneUA('18_7'), width: mini.screen[0], height: mini.screen[1], dpr: mini.screen[2], layoutViewport: mini.viewport,
        layoutAtUnitScale: true, gpuBc: false, av1: false, webGLRender: { rg32fSamples: 4 }, ...joint(mini) }, 'iPhone 13 Pro Max / iPhone 13 mini'],
    ['iPhone 13 mini', 'same physical Safari 27.0.1 session: native geometry, full codecs, step 17 and verified 4× RG32F',
      { userAgent: phoneUA('18_7').replace('Version/27.0', 'Version/27.0.1'), width: miniLive.screen[0], height: miniLive.screen[1],
        dpr: miniLive.screen[2], layoutViewport: miniLive.viewport, layoutAtUnitScale: true, gpuBc: miniLive.gpuBc,
        av1: miniLive.av1, webGLRender: miniLive.webGLRender, ...joint(miniLive) }, 'iPhone 13 Pro Max / iPhone 13 mini'],
    ...['iPhone 17', 'iPhone 17 Pro'].flatMap(model => [
      [model, 'verified 8× and a modeled explicit iOS 26.4 token',
        { ...pro, userAgent: phoneUA('26_4'), webGLRender: { samples: 8 } }, 'iPhone 17 / iPhone 17 Pro'],
      [model, 'same GPU operation and frozen iOS token',
        { ...pro, userAgent: phoneUA('18_7'), webGLRender: { samples: 8 } }, 'iPhone'],
    ]),
    ['iPhone 18 Pro', 'recorded 11/10/11 ms workload with qualified layout and positive BC',
      { ...pro, userAgent: phoneUA('18_7'), gpuBc: true, gpuMemoryTiming: { samplesMs: [11, 10, 11] } }, 'iPhone 18 Pro'],
  ];
  for (const [model, scenario, input, expected] of cases) {
    const result = await replay(input);
    console.log(`- ${model} — ${scenario}: ${result.label}`);
    if (result.label !== expected || grade(result, model) === 'wrong') wrong.push({ model, scenario, expected, label: result.label });
  }

  console.log('\n## Captured 402 px GPU pressure replays\n');
  const pressure = JSON.parse(readFileSync(new URL('./iphone-gpu-pressure.json', import.meta.url), 'utf8'));
  for (const { model, safari, os, groupsUs, boundary } of pressure) {
    const userAgent = phoneUA(os).replace('Version/27.0', `Version/${safari}`);
    const result = await replay({ ...pro, userAgent, gpuBc: true, gpuWorkgroupPressure: groupsUs });
    console.log(`- ${model}, Safari ${safari}, observed step ${boundary}: ${result.label}`);
    if (grade(result, model) !== 'exact' || result.estimate?.observed.gpuWorkgroupBoundary !== boundary) {
      wrong.push({ model, scenario: '402 px pressure replay', boundary, label: result.label });
    }
  }
}
console.log('\n## Latest modeled iOS, standard mode and 60 fps\n\n| Device | Modeled iOS | Screen | Estimated model or pair |\n| --- | --- | --- | --- |');
for (const row of latestStandard) console.log(`| ${row.join(' | ')} |`);
if (wrong.length) console.log('\nWrong shortlists:\n\n```json\n' + JSON.stringify(wrong, null, 2) + '\n```');
if (browserDifferences.length) console.log('\nBrowser differences:\n\n```json\n' + JSON.stringify(browserDifferences, null, 2) + '\n```');
console.log(`\nNo correct single or pair in the synthetic scenarios: ${neverNarrowed.join(', ') || 'none'}.`);
if (gate) {
  console.log(`\n${gate}: ${failures.length} models with at least one failing scenario. First counterexample per failing model:`);
  for (const failure of failures) console.log(JSON.stringify(failure));
}
server.close();
if (failures.length || wrong.length || browserDifferences.length || lookupOnly.length || profileOnly.length) process.exitCode = 1;
