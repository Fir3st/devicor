// Offline catalog scenarios. These counts are not measured browser accuracy.
import { readFileSync } from 'node:fs';
import { estimateAppleMobile } from '../../iphone-estimate.js';
import { computerResult } from '../../desktop.js';

const args = process.argv.slice(2);
const version = args[0] ?? '27.2';
if (args.length > 1 || !/^\d{1,2}\.\d{1,2}$/.test(version)) {
  console.error('Usage: node tools/research/apple-coverage.mjs [mobile-major.minor]');
  process.exit(2);
}
const [major, minor] = version.split('.').map(Number);
const readPage = page => JSON.parse(readFileSync(new URL(`../../catalog/${page}.json`, import.meta.url), 'utf8'));
const counters = () => ({ correct: 0, unresolved: 0, wrong: 0 });
function count(tally, expected, actual) {
  tally[actual === expected ? 'correct' : actual ? 'wrong' : 'unresolved']++;
}

async function mobileCoverage(page, family) {
  const baseline = counters(), catalogCapabilities = counters(), namedChip = counters();
  const desktopStyleOSDisplay = counters();
  const removed = { gpuBc: counters(), gpuSubgroups: counters(), av1: counters(), refreshHz: counters() };
  if (family === 'iPad') removed.p3 = counters();
  const unresolvedEvenWithChip = [];
  const userAgent = `Mozilla/5.0 (${family}; CPU ${family === 'iPhone' ? 'iPhone ' : ''}OS ${major}_${minor} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${version} Mobile/15E148 Safari/604.1`;
  const desktopUA = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${version} Safari/605.1.15`;
  let eligibleModels = 0, modelDisplayModes = 0;
  for (const [model, profile] of Object.entries(page.entries)) {
    const [first, last] = profile.ios;
    if (major < first || (last != null && major > last) ||
        (major === first && minor < (profile.minIOSMinor ?? 0))) continue;
    eligibleModels++;
    const capabilities = {
      // These values model available, accepted observations, not the probing APIs.
      gpuBc: profile.bc ?? null, gpuSubgroups: profile.subgroups === true ? true : null,
      av1: profile.av1 ?? null, refreshHz: profile.fast === true ? 120 : null,
      ...(family === 'iPad' ? { p3: profile.p3 === true ? true : null } : {}),
    };
    const displays = new Map(profile.displays.map(([w, h, dpr]) => [`${w}×${h}@${dpr}`, [w, h, dpr]]));
    for (const [mode, display] of displays) {
      modelDisplayModes++;
      const estimate = async signals => (await estimateAppleMobile(page, display,
        { userAgent, ...signals }, false, [], family))?.model ?? null;
      count(baseline, model, await estimate({}));
      count(desktopStyleOSDisplay, model, await estimate({ userAgent: desktopUA }));
      count(catalogCapabilities, model, await estimate(capabilities));
      for (const [signal, tally] of Object.entries(removed)) {
        count(tally, model, await estimate({ ...capabilities, [signal]: null }));
      }
      const withChip = await estimate({ ...capabilities, chip: profile.chip });
      count(namedChip, model, withChip);
      if (withChip !== model) unresolvedEvenWithChip.push({ model, mode, chip: profile.chip, result: withChip });
    }
  }
  return { revision: page.revision, catalogModels: Object.keys(page.entries).length, eligibleModels,
    modelDisplayModes, baseline, desktopStyleOSDisplay, catalogCapabilities, withoutOneCapability: removed,
    namedChip, unresolvedEvenWithChip };
}

async function macCoverage(doc) {
  const namedChip = counters(), namedChipAndVerifiedDisplay = counters();
  const substitutedDisplay = counters();
  let firstWrongSubstitution = null;
  const unresolvedEvenWithChipAndDisplay = [];
  const result = { family: 'Mac', deviceType: 'computer', match: 'family' };
  const readMac = async () => ({ status: 'current', doc });
  const profiles = Object.entries(doc.entries);
  for (const [model, profile] of profiles) {
    const signals = { userAgent: 'Macintosh', chip: profile.chip };
    count(namedChip, model, (await computerResult(result, signals, false, readMac)).model);
    // Hypothetical integration that can verify the first catalog display mode, if any.
    const [width, height] = profile.displays[0] ?? [];
    const outcome = await computerResult(result, { ...signals, width, height, dpr: 2,
      builtInDisplay: width !== undefined }, false, readMac);
    count(namedChipAndVerifiedDisplay, model, outcome.model);
    if (outcome.model !== model) unresolvedEvenWithChipAndDisplay.push({ model, chip: profile.chip, result: outcome.model ?? null });

    // Counterfactual: a single external screen can report another same-chip Mac's mode.
    const ownModes = new Set(profile.displays.map(([w, h]) => `${w}×${h}`));
    const seen = new Set();
    for (const [, other] of profiles) {
      if (profile.chip !== other.chip) continue;
      for (const [w, h] of other.displays) {
        const mode = `${w}×${h}`;
        if (seen.has(mode) || ownModes.has(mode)) continue;
        seen.add(mode);
        const { model: actual } = await computerResult(result,
          { ...signals, width: w, height: h, dpr: 2, multipleDisplays: false }, false, readMac);
        count(substitutedDisplay, model, actual);
        if (actual && actual !== model) firstWrongSubstitution ??= { model, chip: profile.chip, mode, result: actual };
      }
    }
  }
  return { revision: doc.revision, catalogModels: Object.keys(doc.entries).length,
    namedChip, namedChipAndVerifiedDisplay, substitutedDisplay, firstWrongSubstitution, unresolvedEvenWithChipAndDisplay };
}

const apple = readPage('apple');
const prefixes = { 'Apple TV': 'appletv', 'Apple Vision': 'realitydevice', 'Apple Watch': 'watch', 'iPod touch': 'ipod' };
const identifierKeysOutsideProfileAudit = Object.fromEntries(Object.entries(prefixes).map(([family, prefix]) =>
  [family, Object.keys(apple.entries).filter(id => id.startsWith(prefix)).length]));
console.log(JSON.stringify({ mobileOS: version, iPhone: await mobileCoverage(readPage('iphone'), 'iPhone'),
  iPad: await mobileCoverage(readPage('ipad'), 'iPad'), Mac: await macCoverage(readPage('mac')),
  appleIdRevision: apple.revision, identifierKeysOutsideProfileAudit }, null, 2));
