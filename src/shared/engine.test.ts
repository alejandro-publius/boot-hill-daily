import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bestEvaluationByTossCount,
  buildDailyShootout,
  evaluateRoundPlay,
  formatShareReceipt,
  indicesToMask,
  maskToIndices,
  previewRail,
  solveDeal,
} from './daily.ts';
import {
  chooseDiscards,
  compareHands,
  decideShowdown,
  evaluateHand,
  makeDeck,
  newDeal,
  nextDeal,
  normalizeSeed,
  playPokerDuel,
  replayDeal,
  shuffleDeck,
  submitDraw,
  toggleDiscard,
  viewState,
} from './engine.ts';

test('deck has 52 unique cards and shuffles deterministically matching Cowboys vs. Wizards', () => {
  const full = new Set(makeDeck());
  assert.equal(full.size, 52);
  const deck = shuffleDeck(17);
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck).size, 52);
  assert.ok(deck.every((card) => full.has(card)));
  assert.deepEqual(shuffleDeck(17), deck);
  assert.deepEqual(shuffleDeck('17'), deck);
  assert.notDeepEqual(shuffleDeck(18), deck);
});

test('deal alternates from first seat and preserves all 52 unique cards after draw', () => {
  const deck = shuffleDeck(normalizeSeed(5));
  const dealt = newDeal({ seed: 5, first: 'cowboy' });
  assert.deepEqual(
    dealt.hands.cowboy,
    [0, 2, 4, 6, 8].map((i) => deck[i]),
  );
  assert.deepEqual(
    dealt.hands.wizard,
    [1, 3, 5, 7, 9].map((i) => deck[i]),
  );
  assert.deepEqual(dealt.deck, deck.slice(10));

  const after = submitDraw(dealt, [0, 1, 2, 3, 4]);
  const all = [...after.hands.cowboy, ...after.hands.wizard, ...after.deck, ...after.muck];
  assert.equal(all.length, 52);
  assert.equal(new Set(all).size, 52);
});

test('hand categories rank in strict poker order including wheel straight and kickers', () => {
  const ladder = [
    ['AS', 'QD', '9C', '5H', '3S'],
    ['2S', '2D', '7C', '8H', '9S'],
    ['3S', '3D', '4C', '4H', '9S'],
    ['5S', '5D', '5C', '8H', '9S'],
    ['AS', '2D', '3C', '4H', '5S'],
    ['2S', '3D', '4C', '5H', '6S'],
    ['TS', 'JD', 'QC', 'KH', 'AS'],
    ['2H', '5H', '7H', '9H', 'JH'],
    ['3S', '3D', '3C', '2H', '2S'],
    ['4S', '4D', '4C', '4H', '2S'],
    ['AC', '2C', '3C', '4C', '5C'],
    ['TD', 'JD', 'QD', 'KD', 'AD'],
  ];
  const categories = ladder.map((hand) => evaluateHand(hand).category);
  assert.deepEqual(categories, [0, 1, 2, 3, 4, 4, 4, 5, 6, 7, 8, 8]);
  for (let i = 0; i < ladder.length; i++) {
    for (let j = i + 1; j < ladder.length; j++) {
      assert.equal(compareHands(ladder[j]!, ladder[i]!), 1);
      assert.equal(compareHands(ladder[i]!, ladder[j]!), -1);
    }
  }
  assert.equal(evaluateHand(['QS', 'KD', 'AC', '2H', '3S']).category, 0);

  const kicker = decideShowdown({
    cowboy: ['KS', 'KD', 'AH', '7C', '3S'],
    wizard: ['KH', 'KC', 'QD', '7S', '3D'],
  });
  assert.equal(kicker.winner, 'cowboy');
  assert.match(kicker.reason, /Ace kicker beats the Queen/);
});

test('interactive toggleDiscard, submitDraw, replayDeal, nextDeal, viewState and playPokerDuel', () => {
  const start = newDeal({ seed: 17 });
  const marked = toggleDiscard(toggleDiscard(toggleDiscard(start, 0), 3), 3);
  assert.deepEqual(marked.marked.cowboy, [0]);
  const done = submitDraw(marked);
  assert.equal(done.phase, 'showdown');
  assert.deepEqual(replayDeal(done), start);
  assert.equal(nextDeal(done).dealNumber, 2);

  const hidden = viewState(newDeal({ seed: 17, first: 'wizard' }), 'cowboy');
  assert.deepEqual(hidden.opponentHand, [null, null, null, null, null]);

  assert.deepEqual(chooseDiscards(['KS', 'KD', '7C', '4H', '2S']), [2, 3, 4]);
  const duel = playPokerDuel(17, 'cowboy');
  assert.equal(duel.endTurn, 2);
});

test('solveDeal evaluates all 32 masks and previewRail shifts foe cards accurately', () => {
  for (let mask = 0; mask < 32; mask++) {
    assert.equal(indicesToMask(maskToIndices(mask)), mask);
  }
  const sol = solveDeal('boot-hill:2026-12-05:r2:v0', 1);
  assert.equal(sol.evaluations.length, 32);
  assert.ok(sol.parScore >= sol.naiveScore);
  assert.equal(sol.tellIndices.length, 1);

  const slots = previewRail(['AS', 'KH', 'QD', 'JC', 'TS', '9H', '8D', '7C'], 2, 3, [10]);
  assert.deepEqual(
    slots.map((s) => s.owner),
    ['you', 'you', 'foe', 'foe', 'foe', 'deck', 'deck', 'deck'],
  );
  assert.equal(slots[0]?.stolenFromFoe, true);
  assert.equal(slots[0]?.isKeySteal, true);
  assert.equal(slots[2]?.stolenFromFoe, false);
});

test('buildDailyShootout calibrates 30 consecutive UTC days so Midnight & High Noon require real rail cuts', () => {
  const startMs = Date.parse('2026-12-05T00:00:00Z');
  for (let dayOffset = 0; dayOffset < 30; dayOffset++) {
    const dateUtc = new Date(startMs + dayOffset * 86_400_000).toISOString().slice(0, 10);
    const shootout = buildDailyShootout(dateUtc);
    assert.equal(shootout.rounds.length, 3);
    assert.equal(
      shootout.totalParScore,
      shootout.rounds[0].parScore + shootout.rounds[1].parScore + shootout.rounds[2].parScore,
    );

    for (const r of shootout.rounds) {
      const sol = solveDeal(r.seed, r.tellCount);
      assert.ok(sol.winMaskCount >= 1, `${dateUtc} R${r.round} must have >=1 winning mask`);
      assert.ok(sol.foeTossCount >= 1, `${dateUtc} R${r.round} foe must draw >=1 card`);
      if (r.round === 2) {
        assert.notEqual(sol.naiveOutcome, 'cowboy', `${dateUtc} R2 naive blind play must not win`);
      }
      if (r.round === 3) {
        assert.equal(sol.naiveOutcome, 'wizard', `${dateUtc} R3 naive blind play must lose`);
      }

      const goldenPlay = evaluateRoundPlay(r, maskToIndices(sol.parMask));
      assert.equal(goldenPlay.winner, 'cowboy');
      assert.equal(goldenPlay.isGoldenCut, true);
      assert.equal(goldenPlay.score, r.parScore);
      // Cut story should never claim foe was "held to X" when blind foe also had X
      const sameLabelTrap = /fed the foe ([^;]+); your \d+-card cut held them to \1\./;
      assert.equal(sameLabelTrap.test(goldenPlay.cutStory), false);

      const byToss = bestEvaluationByTossCount(sol);
      assert.equal(byToss.length, 6);
      assert.deepEqual(
        byToss.map((e) => e.indices.length),
        [0, 1, 2, 3, 4, 5],
      );
      assert.equal(Math.max(...byToss.map((e) => e.score)), sol.parScore);
    }

    const samplePlays = shootout.rounds.map((r) => {
      const sol = solveDeal(r.seed, r.tellCount);
      return evaluateRoundPlay(r, maskToIndices(sol.parMask));
    });
    const receipt = formatShareReceipt({
      editionNumber: shootout.editionNumber,
      dateUtc,
      faction: 'cowboy',
      rounds: samplePlays,
      streak: 3,
    });
    assert.match(receipt, /Boot Hill Daily #/);
    assert.match(receipt, /🟨🟨🟨 3\/3 Deals/);
    // Ensure receipt is spoiler-free (no card codes like AS, KH leaked!)
    assert.equal(/\b[2-9TJQKA][SHDC]\b/.test(receipt), false);
  }
});
