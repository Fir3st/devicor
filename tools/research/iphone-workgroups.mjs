// Replay measured GPU curves independently of the catalog and detector. The
// model column is lab ground truth; the decision reads only four time series.
import { readFileSync } from 'node:fs';

function step(groups) {
  const keys = [16, 17, 20, 21];
  if (!keys.every(n => Array.isArray(groups?.[n]) && groups[n].length === 3 &&
      groups[n].every(t => Number.isFinite(t) && t > 0))) return null;
  const jump = r => r >= 1.6 && r <= 2.3;
  const flat = r => r >= 0.85 && r <= 1.2;
  const votes = [];
  for (let i = 0; i < 3; i++) {
    const r17 = groups[17][i] / groups[16][i], r21 = groups[21][i] / groups[20][i];
    if (jump(r17) && flat(r21)) votes.push(17);
    if (flat(r17) && jump(r21)) votes.push(21);
  }
  return votes.length >= 2 && new Set(votes).size === 1 ? votes[0] : null;
}

const captures = JSON.parse(readFileSync(new URL('./iphone-workgroups.json', import.meta.url), 'utf8'));
for (const { model, safari, role, groups, skipped } of captures) {
  console.log(`${model}\t${safari}\t${role}\t${step(groups) ?? skipped ?? 'no reproducible step'}`);
}
