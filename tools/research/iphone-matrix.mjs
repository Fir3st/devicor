// Exact display collisions for planning hardware tests, not a model detector.
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  bc: { type: 'string' }, av1: { type: 'string' },
} });
if (positionals.length !== 1 || !/^\d{1,2}\.\d{1,2}$/.test(positionals[0]) ||
    Object.values(values).some(value => !['yes', 'no'].includes(value))) {
  console.error('Usage: node tools/research/iphone-matrix.mjs <major.minor> [--bc=yes|no] [--av1=yes|no]');
  process.exit(2);
}
const [major, minor] = positionals[0].split('.').map(Number);
const { entries, revision } = JSON.parse(readFileSync(new URL('../../catalog/iphone.json', import.meta.url), 'utf8'));
const modes = new Map();
let eligibleProfiles = 0;
for (const [model, profile] of Object.entries(entries)) {
  const [first, last] = profile.ios;
  if (major < first || (last != null && major > last) || (major === first && minor < (profile.minIOSMinor ?? 0))) continue;
  if (Object.entries(values).some(([trait, observed]) => profile[trait] != null && profile[trait] !== (observed === 'yes'))) continue;
  eligibleProfiles++;
  for (const [width, height, dpr] of profile.displays) {
    const key = `${width}×${height}@${dpr}`;
    if (!modes.has(key)) modes.set(key, new Map());
    modes.get(key).set(model, profile.chip);
  }
}

const groups = [], chipPairs = new Map();
for (const [display, members] of modes) {
  if (members.size < 2) continue;
  groups.push({ display, models: [...members].map(([model, chip]) => ({ model, chip })) });
  const chips = [...new Set(members.values())].sort();
  // Only surface exact two-model, different-chip labs as reusable comparisons.
  if (members.size !== 2 || chips.length !== 2 || chips.some(chip => !chip)) continue;
  const key = chips.join(' / ');
  if (!chipPairs.has(key)) chipPairs.set(key, []);
  chipPairs.get(key).push(display);
}

console.log(JSON.stringify({ revision, ios: positionals[0], filters: values, eligibleProfiles, groups,
  reusableChipComparisons: [...chipPairs].map(([chips, displays]) => ({ chips, displays })),
}, null, 2));
