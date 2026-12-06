import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDailyShootout, evaluateRoundPlay, maskToIndices, solveDeal } from './daily.ts';
import { pickShowdownTaunt } from './taunts.ts';

test('pickShowdownTaunt distinguishes golden cuts, pat wins, and boss rounds', () => {
  const sh = buildDailyShootout('2026-12-05');
  const bossSpec = sh.rounds[2];
  const sol = solveDeal(bossSpec.seed, bossSpec.tellCount);

  const golden = evaluateRoundPlay(bossSpec, maskToIndices(sol.parMask));
  assert.match(pickShowdownTaunt(golden, true), /Wanted Boss:.*counted the brass rail/);

  const loss = evaluateRoundPlay(bossSpec, maskToIndices(sol.naiveMask));
  assert.match(pickShowdownTaunt(loss, true), /Wanted Boss:/);
});
