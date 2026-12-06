import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ARCHETYPES,
  buildStarterGauntlets,
  computeEloDelta,
  computeHighestTitle,
  computeUnlockedArchetypes,
  evaluateVsMatch,
  formatGauntletChallengeComment,
  generateGauntletCode,
  normalizeGauntletCode,
  resolveShowdownAttack,
  solveVsDeal,
  splitGauntletDeck,
  STARTING_ELO,
} from './duel.ts';

test('splitGauntletDeck preserves all 52 unique cards and flips seats on identical shoe', () => {
  const evenSplit = splitGauntletDeck(4242, 'even');
  const oddSplit = splitGauntletDeck(4242, 'odd');

  assert.deepEqual(evenSplit.foeInitial, oddSplit.youInitial);
  assert.deepEqual(evenSplit.youInitial, oddSplit.foeInitial);
  assert.deepEqual(evenSplit.shoe, oddSplit.shoe);

  const all = [...evenSplit.youInitial, ...evenSplit.foeInitial, ...evenSplit.shoe];
  assert.equal(all.length, 52);
  assert.equal(new Set(all).size, 52);
});

test('solveVsDeal and evaluateVsMatch resolve recorded Challenger masks cleanly with Hearts & Par', () => {
  const starters = buildStarterGauntlets();
  assert.equal(starters.length, 4);
  const g = starters[0]!;

  const r1Sol = solveVsDeal(g.seeds[0], g.challengerSeat, g.challengerMasks[0], 2);
  assert.equal(r1Sol.evaluations.length, 32);
  for (const ev of r1Sol.evaluations) {
    const combined = [...ev.youHand, ...ev.foeHand];
    assert.equal(combined.length, 10);
    assert.equal(new Set(combined).size, 10);
  }

  const optimalMasks: [number, number, number] = [
    solveVsDeal(g.seeds[0], g.challengerSeat, g.challengerMasks[0], 2).parMask,
    solveVsDeal(g.seeds[1], g.challengerSeat, g.challengerMasks[1], 1).parMask,
    solveVsDeal(g.seeds[2], g.challengerSeat, g.challengerMasks[2], 1).parMask,
  ];

  const match = evaluateVsMatch({
    gauntlet: g,
    youFaction: 'cowboy',
    masks: optimalMasks,
  });
  assert.equal(match.rounds.length, 3);
  assert.ok(match.youWins >= 1);
  assert.equal(match.foeHeartsLeft, Math.max(0, 3 - match.youWins));
  assert.equal(match.youHeartsLeft, Math.max(0, 3 - match.foeWins));
});

test('resolveShowdownAttack maps Cowboy vs. Wizards signature attacks across all 3 tiers', () => {
  assert.equal(resolveShowdownAttack('cowboy', 1, false).id, 'quickdraw');
  assert.equal(resolveShowdownAttack('cowboy', 2, false).id, 'powder_blast');
  assert.equal(resolveShowdownAttack('cowboy', 5, false).id, 'gatling_sweep');
  assert.equal(resolveShowdownAttack('cowboy', 1, true).id, 'gatling_sweep');

  assert.equal(resolveShowdownAttack('wizard', 0, false).id, 'arcane_spark');
  assert.equal(resolveShowdownAttack('wizard', 3, false).id, 'rune_cannon');
  assert.equal(resolveShowdownAttack('wizard', 6, false).id, 'hellfire');
});

test('progression unlocks archetypes, steals higher titles, and computes Elo deltas cleanly', () => {
  assert.equal(ARCHETYPES.length, 8);
  const starterUnlocked = computeUnlockedArchetypes({
    totalMatches: 0,
    vsWins: 0,
    vsLosses: 0,
    totalGoldenCuts: 0,
    rating: STARTING_ELO,
    bestStreak: 0,
  });
  assert.deepEqual(starterUnlocked, ['billy', 'apprentice']);

  const vetUnlocked = computeUnlockedArchetypes({
    totalMatches: 4,
    vsWins: 3,
    vsLosses: 1,
    totalGoldenCuts: 2,
    rating: 1055,
    bestStreak: 2,
  });
  assert.equal(vetUnlocked.length, 8);

  const stolen = computeHighestTitle({
    totalMatches: 1,
    vsWins: 1,
    vsLosses: 0,
    totalGoldenCuts: 0,
    rating: 1020,
    bestStreak: 1,
    stolenTitle: 'High Noon Legend',
  });
  assert.equal(stolen, 'High Noon Legend');

  assert.ok(computeEloDelta(1000, 1080, 'you') > computeEloDelta(1080, 1000, 'you'));
  assert.ok(computeEloDelta(805, 1000, 'foe') >= -5);

  const code = generateGauntletCode('alex:test:1');
  assert.equal(code.length, 4);
  assert.equal(normalizeGauntletCode(` #${code.toLowerCase()} `), code);

  const comment = formatGauntletChallengeComment({
    code,
    faction: 'cowboy',
    archetypeName: 'Deadeye Gunslinger',
    rating: 1048,
    wins: 4,
    losses: 1,
  });
  assert.match(comment, new RegExp(`#${code}`));
  assert.equal(/https?:\/\//.test(comment), false);
});
