// Model-by-model replay. The catalog supplies synthetic hardware observations;
// the expected identity is the modeled phone, not the estimator's output.
import { readFileSync } from 'node:fs';
import { estimateAppleMobile } from '../../iphone-estimate.js';

const read = page => JSON.parse(readFileSync(new URL(`../../catalog/${page}.json`, import.meta.url), 'utf8'));
const family = process.argv[2] ?? 'iPhone';
if (family !== 'iPhone' && family !== 'iPad') {
  console.error('Usage: node tools/research/iphone-audit.mjs [iPhone|iPad]');
  process.exit(2);
}
const { entries, revision } = read(family.toLowerCase());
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
const minors = [2, 2, 2, 3, 1, 1, 1, 4, 3, 3, 4, 5, 7, 8, 8, 7, 7, 7, 6, 2];
const totals = { exact: 0, pair: 0, unresolved: 0, wrong: 0 };
const wrong = [];
const latestStandard = [];

console.log(`# ${family} replay by model — catalog ${revision}\n`);
console.log('Synthetic test of the estimator, not physical measurements. Counts are model/display/iOS/signal scenarios.');
console.log('Each eligible iOS major contributes two cohorts: the catalog minimum (or .0) and a later minor.');
console.log('Each mode is tested with missing probes, modeled browser capabilities at 60 fps, and positive fast cadence if supported.');
console.log(family === 'iPhone' ? 'iOS 26+ also tests WebKit fixed-size reports with a comparable portrait layout. Some older cases include exact legacy WebGL renderer reports.'
  : 'The iPad run also tests a desktop-style Safari user agent.');
console.log('Historical browser JavaScript support is not modeled.\n');
console.log('| Model | iOS major span | Modes | Exact | Correct pair | Unresolved | Wrong |');
console.log('| --- | --- | ---: | ---: | ---: | ---: | ---: |');
for (const [model, profile] of Object.entries(entries).sort((a, b) => a[1].released.localeCompare(b[1].released) || a[0].localeCompare(b[0]))) {
  const [first, last] = profile.ios;
  const latest = last ?? cohorts[cohorts.length - 1];
  const counts = { exact: 0, pair: 0, unresolved: 0, wrong: 0 };
  const modes = new Map(profile.displays.map(([w, h, dpr]) => [`${w}×${h}@${dpr}`, [w, h, dpr]]));
  const standardModes = new Set(profile.displays.filter(row => row[3] === 'standard').map(([w, h, dpr]) => `${w}×${h}@${dpr}`));
  for (const [index, major] of cohorts.entries()) {
    if (major < first || major > (last ?? 27)) continue;
    const min = major === first ? profile.minIOSMinor ?? 0 : 0;
    for (const minor of new Set([min, Math.max(min, minors[index])])) {
      const uaOS = major >= 26 ? '18_7' : `${major}_${minor}`;
      const safariVersion = major >= 26 ? `${major}.${minor}` : `${major}.0`;
      const userAgent = `Mozilla/5.0 (${family}; CPU ${family === 'iPhone' ? 'iPhone ' : ''}OS ${uaOS} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${safariVersion} Mobile/15E148 Safari/604.1`;
      for (const [mode, [width, height, dpr]] of modes) {
        const layout = { layoutViewport: [width, null], layoutAtUnitScale: true };
        const caps = { ...(major >= 26 ? { gpuBc: profile.bc ?? null, gpuSubgroups: profile.subgroups || null } : {}),
          ...(major >= 17 ? { av1: profile.av1 ?? null } : {}),
          ...(family === 'iPad' && profile.p3 === true ? { p3: true } : {}), refreshHz: 60 };
        const scenarios = [['no-probes', [width, height, dpr], {}], ['capabilities', [width, height, dpr], caps]];
        if (profile.fast) scenarios.push(['fast-cadence', [width, height, dpr], { ...caps, refreshHz: 120 }]);
        if (family === 'iPad' && major >= 13) {
          const desktopUA = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${safariVersion} Safari/605.1.15`;
          scenarios.push(['desktop-ua', [width, height, dpr], { ...caps, userAgent: desktopUA }]);
        }
        if (family === 'iPhone' && ['A4', 'A5', 'A6', 'Samsung S5L8920'].includes(profile.chip)) {
          const gpuRenderer = ['A5', 'A6'].includes(profile.chip) ? 'PowerVR SGX 543' : 'PowerVR SGX 535';
          scenarios.push(['reported-legacy-renderer', [width, height, dpr], { gpuRenderer }]);
        }
        if (family === 'iPhone' && major >= 26) {
          const [w, h] = width <= 320 ? [320, 568] : width <= 375 ? [375, 667] : width <= 390 ? [390, 844] : [414, 896];
          if (width !== w || height !== h) scenarios.push(['screen-bucket', [w, h, dpr], caps]);
        }
        for (const [scenario, screen, signals] of scenarios) {
          const result = await estimateAppleMobile({ entries }, screen, { userAgent, ...layout, ...signals }, false, [], family);
          const kind = result?.model ? result.model === model ? 'exact' : 'wrong'
            : result?.candidates ? result.candidates.includes(model) ? 'pair' : 'wrong' : 'unresolved';
          counts[kind]++;
          if (major === latest && minor === Math.max(min, minors[index]) && standardModes.has(mode) && scenario === 'capabilities') {
            latestStandard.push([model, `${major}.${minor}`, mode, result?.model ?? result?.candidates?.join(' / ') ?? 'Unresolved']);
          }
          if (kind === 'wrong') wrong.push({ model, mode, ios: `${major}.${minor}`, scenario, label: result.model ?? result.candidates });
        }
      }
    }
  }
  for (const kind of Object.keys(totals)) totals[kind] += counts[kind];
  console.log(`| ${model} | ${first}–${last ?? '27+'} | ${modes.size} | ${counts.exact} | ${counts.pair} | ${counts.unresolved} | ${counts.wrong} |`);
}
console.log(`| **Total (${Object.keys(entries).length} models)** | | | ${totals.exact} | ${totals.pair} | ${totals.unresolved} | ${totals.wrong} |`);
console.log(`\nIdentifier names after grouping variants: ${lookupNames.size}; lookup-only: ${lookupOnly.join(', ') || 'none'}; profile-only: ${profileOnly.join(', ') || 'none'}.`);
console.log('\n## Latest modeled iOS, standard mode and 60 fps\n\n| Device | Modeled iOS | Screen | Estimated model or pair |\n| --- | --- | --- | --- |');
for (const row of latestStandard) console.log(`| ${row.join(' | ')} |`);
if (wrong.length) console.log('\nWrong shortlists:\n\n```json\n' + JSON.stringify(wrong, null, 2) + '\n```');
if (wrong.length || lookupOnly.length || profileOnly.length) process.exitCode = 1;
