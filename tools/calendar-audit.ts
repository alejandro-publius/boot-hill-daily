// Prints and verifies the 14-day Daily Shootout schedule covering Dec 5 – Dec 18, 2026
// (entire submission + Reddit judging period Dec 9 – Dec 16).

import { buildDailyShootout, solveDeal } from '../src/shared/daily.ts';

const startMs = Date.parse('2026-12-05T00:00:00Z');
console.log('Date (UTC)  | Ed.  | Schedule Tier            | R1 Wins | R2 Wins | R3 Wins | Total Par');
console.log('------------+------+--------------------------+---------+---------+---------+----------');

for (let d = 0; d < 14; d++) {
  const dateUtc = new Date(startMs + d * 86_400_000).toISOString().slice(0, 10);
  const sh = buildDailyShootout(dateUtc);
  const s1 = solveDeal(sh.rounds[0].seed, sh.rounds[0].tellCount);
  const s2 = solveDeal(sh.rounds[1].seed, sh.rounds[1].tellCount);
  const s3 = solveDeal(sh.rounds[2].seed, sh.rounds[2].tellCount);
  console.log(
    `${dateUtc}  | #${String(sh.editionNumber).padStart(3, '0')} | ${sh.difficultyLabel.padEnd(24)} | ${String(s1.winMaskCount).padStart(2)}/32   | ${String(s2.winMaskCount).padStart(2)}/32   | ${String(s3.winMaskCount).padStart(2)}/32   | ${sh.totalParScore} pts`,
  );
}
