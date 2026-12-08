// Boot Hill Daily: Dead Man's Cut — 3-deal UTC shootout generator,
// exact 32-mask solver, live Saloon Rail preview, and counterfactual analysis.

import {
  chooseDiscards,
  compareHands,
  evaluateHand,
  HAND_SIZE,
  newDeal,
  normalizeSeed,
  rankValue,
  submitDraw,
  type Winner,
} from './engine.ts';

export type RoundId = 1 | 2 | 3;
export type RailOwner = 'you' | 'foe' | 'deck';

export interface RailSlot {
  index: number;
  card: string;
  owner: RailOwner;
  stolenFromFoe?: boolean;
  isKeySteal?: boolean;
}

export interface MaskEvaluation {
  mask: number;
  indices: number[];
  winner: Winner;
  score: number;
  youHand: string[];
  youCategory: number;
  youLabel: string;
  foeHand: string[];
  foeCategory: number;
  foeLabel: string;
  foeDrewCards: string[];
  youDrewCards: string[];
  reason: string;
}

export interface DealSolution {
  seed: number;
  youInitial: string[];
  foeInitial: string[];
  railCards: string[];
  foeDiscardIndices: number[];
  foeTossCount: number;
  tellIndices: number[];
  naiveMask: number;
  naiveOutcome: Winner;
  naiveScore: number;
  parScore: number;
  parMask: number;
  goldenMasks: number[];
  winMaskCount: number;
  drawMaskCount: number;
  evaluations: MaskEvaluation[];
}

export interface RoundSpec {
  round: RoundId;
  title: 'Sundown' | 'Midnight' | 'High Noon';
  subtitle: string;
  seed: number;
  tellCount: 1 | 2;
  parScore: number;
  winMaskCount: number;
  isBossRound: boolean;
}

export interface DailyShootout {
  dateUtc: string;
  editionNumber: number;
  dayOfWeekUtc: number;
  difficultyLabel: string;
  rounds: [RoundSpec, RoundSpec, RoundSpec];
  totalParScore: number;
}

export interface RoundPlayResult {
  round: RoundId;
  mask: number;
  indices: number[];
  winner: Winner;
  score: number;
  parScore: number;
  isGoldenCut: boolean;
  youInitial: string[];
  youFinal: string[];
  youLabel: string;
  foeInitial: string[];
  foeFinal: string[];
  foeLabel: string;
  railCards: string[];
  foeTossCount: number;
  reason: string;
  cutStory: string;
}

export const EPOCH_DATE_UTC = '2026-12-01';
export const RAIL_VISIBLE_COUNT = 8;

const DAY_DIFFICULTY_LABELS: readonly string[] = Object.freeze([
  'Sunday Archmage Showdown',
  'Monday Warmup',
  'Tuesday Cut',
  'Wednesday Standoff',
  'Thursday Crossfire',
  'Friday Deadfall',
  'Saturday Ambush',
]);

export function todayUtcString(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function isValidDateUtc(dateUtc: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateUtc)) return false;
  const ms = Date.parse(`${dateUtc}T00:00:00Z`);
  return Number.isFinite(ms);
}

export function editionNumberForDate(dateUtc: string): number {
  const target = Date.parse(`${dateUtc}T00:00:00Z`);
  const epoch = Date.parse(`${EPOCH_DATE_UTC}T00:00:00Z`);
  const diffDays = Math.floor((target - epoch) / 86_400_000);
  return Math.max(1, diffDays + 1);
}

export function indicesToMask(indices: readonly number[]): number {
  let mask = 0;
  for (const idx of indices) {
    if (Number.isInteger(idx) && idx >= 0 && idx < HAND_SIZE) {
      mask |= 1 << idx;
    }
  }
  return mask;
}

export function maskToIndices(mask: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < HAND_SIZE; i++) {
    if ((mask & (1 << i)) !== 0) out.push(i);
  }
  return out;
}

/**
 * Deterministic score for a single resolved deal (0..380).
 * Rewards winning first, then final hand category, category margin over the foe,
 * and surgical card-toss economy when tied on hand strength.
 */
export function scoreDealOutcome(
  winner: Winner,
  youCategory: number,
  foeCategory: number,
  tossCount: number,
): number {
  const base = winner === 'cowboy' ? 200 : winner === 'draw' ? 90 : 15;
  const handBonus = youCategory * 16;
  const marginBonus = Math.max(-2, Math.min(4, youCategory - foeCategory)) * 6;
  const surgicalBonus = Math.max(0, HAND_SIZE - tossCount) * 2;
  return Math.max(0, base + handBonus + marginBonus + surgicalBonus);
}

/**
 * Picks which opponent card indices are shown face-up as "The Tell".
 * Prioritizes cards the opponent keeps (pairs/trips/high card) so the Tell
 * communicates genuine tactical intent without revealing the full hand.
 */
export function selectTellIndices(
  foeCards: readonly string[],
  foeDiscardIndices: readonly number[],
  tellCount: 1 | 2,
): number[] {
  const discardSet = new Set(foeDiscardIndices);
  const keptIndices = [0, 1, 2, 3, 4]
    .filter((i) => !discardSet.has(i))
    .sort((a, b) => rankValue(foeCards[b]!) - rankValue(foeCards[a]!));
  const fallback = [0, 1, 2, 3, 4]
    .filter((i) => discardSet.has(i))
    .sort((a, b) => rankValue(foeCards[b]!) - rankValue(foeCards[a]!));
  return [...keptIndices, ...fallback].slice(0, tellCount).sort((a, b) => a - b);
}

/**
 * Computes live Saloon Rail ownership badges for a given player discard count.
 * Because the player acts on Turn 1 and the opponent acts on Turn 2 from the
 * exact same shoe, tossing `youTossCount` cards gives the player `rail[0..m-1]`
 * and shifts the opponent onto `rail[m..m+k-1]`.
 */
export function previewRail(
  railCards: readonly string[],
  youTossCount: number,
  foeTossCount: number,
  highlightRanks?: readonly number[],
): RailSlot[] {
  const m = Math.max(0, Math.min(HAND_SIZE, youTossCount));
  const k = Math.max(0, Math.min(HAND_SIZE, foeTossCount));
  const rankSet = highlightRanks ? new Set(highlightRanks) : null;

  // Detect natural pairs sitting inside the rival's initial draw window or player's draw window
  const windowLen = Math.max(m, k);
  const windowCounts = new Map<number, number>();
  for (let i = 0; i < Math.min(windowLen, railCards.length); i++) {
    const r = rankValue(railCards[i]!);
    windowCounts.set(r, (windowCounts.get(r) ?? 0) + 1);
  }
  const railPairRanks = new Set<number>();
  for (const [r, count] of windowCounts) {
    if (count >= 2) railPairRanks.add(r);
  }

  return railCards.map((card, index) => {
    let owner: RailOwner = 'deck';
    if (index < m) owner = 'you';
    else if (index < m + k) owner = 'foe';
    const stolenFromFoe = index < m && index < k;
    const rv = rankValue(card);
    const isKeySteal =
      stolenFromFoe &&
      (rv >= 11 || railPairRanks.has(rv) || (rankSet !== null && rankSet.has(rv)));
    return { index, card, owner, stolenFromFoe, isKeySteal };
  });
}

export function shiftDateUtc(dateUtc: string, deltaDays: number): string {
  const base = isValidDateUtc(dateUtc) ? dateUtc : todayUtcString();
  const ms = Date.parse(`${base}T00:00:00Z`) + deltaDays * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Exhaustively evaluates all 32 discard masks for a seeded deal in < 1ms.
 */
export function solveDeal(seed: number | string, tellCount: 1 | 2 = 1): DealSolution {
  const base = newDeal({ seed, first: 'cowboy', human: 'cowboy', strategy: 'standard' });
  const foeInitial = [...base.hands.wizard];
  const youInitial = [...base.hands.cowboy];
  const railCards = base.deck.slice(0, RAIL_VISIBLE_COUNT);
  const foeDiscardIndices = chooseDiscards(foeInitial, 'standard');
  const foeTossCount = foeDiscardIndices.length;
  const tellIndices = selectTellIndices(foeInitial, foeDiscardIndices, tellCount);

  const naiveIndices = chooseDiscards(youInitial, 'standard');
  const naiveMask = indicesToMask(naiveIndices);

  const evaluations: MaskEvaluation[] = [];
  let parScore = -1;
  let parMask = 0;
  let winMaskCount = 0;
  let drawMaskCount = 0;

  for (let mask = 0; mask < 32; mask++) {
    const indices = maskToIndices(mask);
    const m = indices.length;
    const done = submitDraw(base, indices);
    const res = done.result!;
    const youSummary = res.hands.cowboy;
    const foeSummary = res.hands.wizard;
    const score = scoreDealOutcome(res.winner, youSummary.category, foeSummary.category, m);

    if (res.winner === 'cowboy') winMaskCount += 1;
    else if (res.winner === 'draw') drawMaskCount += 1;

    const evalEntry: MaskEvaluation = {
      mask,
      indices,
      winner: res.winner,
      score,
      youHand: [...youSummary.cards],
      youCategory: youSummary.category,
      youLabel: youSummary.label,
      foeHand: [...foeSummary.cards],
      foeCategory: foeSummary.category,
      foeLabel: foeSummary.label,
      youDrewCards: base.deck.slice(0, m),
      foeDrewCards: base.deck.slice(m, m + foeTossCount),
      reason: res.reason,
    };
    evaluations.push(evalEntry);

    if (
      score > parScore ||
      (score === parScore &&
        compareHands(youSummary.cards, evaluations[parMask]!.youHand) > 0)
    ) {
      parScore = score;
      parMask = mask;
    }
  }

  const goldenMasks = evaluations.filter((e) => e.score === parScore).map((e) => e.mask);
  const naiveEval = evaluations[naiveMask]!;

  return {
    seed: base.seed,
    youInitial,
    foeInitial,
    railCards,
    foeDiscardIndices,
    foeTossCount,
    tellIndices,
    naiveMask,
    naiveOutcome: naiveEval.winner,
    naiveScore: naiveEval.score,
    parScore,
    parMask,
    goldenMasks,
    winMaskCount,
    drawMaskCount,
    evaluations,
  };
}

/**
 * Deterministically selects a seed for a given round so that:
 * - Round 1 (Sundown): approachable warmup (8..22 winning masks, foe tosses >= 1 card)
 * - Round 2 (Midnight): true rail-cut puzzle (3..10 winning masks AND blind naive play does NOT win!)
 * - Round 3 (High Noon Boss): tight boss puzzle (1..5 winning masks AND blind naive play LOSES!)
 */
export function selectRoundSeed(
  dateUtc: string,
  round: RoundId,
  dayOfWeekUtc: number,
): { seed: number; solution: DealSolution } {
  const tellCount: 1 | 2 = round === 1 ? 2 : 1;
  const isSunday = dayOfWeekUtc === 0;
  let bestFallback: { seed: number; solution: DealSolution } | null = null;

  for (let attempt = 0; attempt < 600; attempt++) {
    const candidateSeed = normalizeSeed(`boot-hill:${dateUtc}:r${round}:v${attempt}`);
    const sol = solveDeal(candidateSeed, tellCount);
    if (sol.winMaskCount >= 1 && !bestFallback) {
      bestFallback = { seed: candidateSeed, solution: sol };
    }
    // Opponent must draw at least 1 card so the Saloon Rail shift actually steers their hand!
    if (sol.foeTossCount === 0) continue;

    if (round === 1) {
      if (sol.winMaskCount >= 8 && sol.winMaskCount <= 22) {
        return { seed: candidateSeed, solution: sol };
      }
    } else if (round === 2) {
      if (
        sol.winMaskCount >= 3 &&
        sol.winMaskCount <= 10 &&
        sol.naiveOutcome !== 'cowboy'
      ) {
        return { seed: candidateSeed, solution: sol };
      }
    } else {
      const maxWins = isSunday ? 3 : 5;
      if (
        sol.winMaskCount >= 1 &&
        sol.winMaskCount <= maxWins &&
        sol.naiveOutcome === 'wizard'
      ) {
        return { seed: candidateSeed, solution: sol };
      }
    }
  }

  return bestFallback ?? {
    seed: normalizeSeed(`boot-hill:${dateUtc}:r${round}:fallback`),
    solution: solveDeal(normalizeSeed(`boot-hill:${dateUtc}:r${round}:fallback`), tellCount),
  };
}

/**
 * Generates the complete 3-Deal Daily Shootout for any UTC date (`YYYY-MM-DD`).
 */
export function buildDailyShootout(dateUtc: string = todayUtcString()): DailyShootout {
  const safeDate = isValidDateUtc(dateUtc) ? dateUtc : todayUtcString();
  const dayOfWeekUtc = new Date(`${safeDate}T00:00:00Z`).getUTCDay();
  const editionNumber = editionNumberForDate(safeDate);

  const r1 = selectRoundSeed(safeDate, 1, dayOfWeekUtc);
  const r2 = selectRoundSeed(safeDate, 2, dayOfWeekUtc);
  const r3 = selectRoundSeed(safeDate, 3, dayOfWeekUtc);

  const rounds: [RoundSpec, RoundSpec, RoundSpec] = [
    {
      round: 1,
      title: 'Sundown',
      subtitle: 'Two Tell cards showing — read the brass rail.',
      seed: r1.seed,
      tellCount: 2,
      parScore: r1.solution.parScore,
      winMaskCount: r1.solution.winMaskCount,
      isBossRound: false,
    },
    {
      round: 2,
      title: 'Midnight',
      subtitle: 'Blind play loses here — cut the Wizard off his draw.',
      seed: r2.seed,
      tellCount: 1,
      parScore: r2.solution.parScore,
      winMaskCount: r2.solution.winMaskCount,
      isBossRound: false,
    },
    {
      round: 3,
      title: 'High Noon',
      subtitle:
        dayOfWeekUtc === 0
          ? 'Sunday Archmage Deal — razor-thin rail window.'
          : 'Wanted Boss Deal — one clean cut takes the bounty.',
      seed: r3.seed,
      tellCount: 1,
      parScore: r3.solution.parScore,
      winMaskCount: r3.solution.winMaskCount,
      isBossRound: true,
    },
  ];

  return {
    dateUtc: safeDate,
    editionNumber,
    dayOfWeekUtc,
    difficultyLabel: DAY_DIFFICULTY_LABELS[dayOfWeekUtc] ?? 'Daily Standoff',
    rounds,
    totalParScore: rounds[0].parScore + rounds[1].parScore + rounds[2].parScore,
  };
}

/**
 * Returns the highest-scoring evaluation for each discard count (0..5),
 * powering counterfactual "What-If" showdown analysis across all 6 toss counts.
 */
export function bestEvaluationByTossCount(sol: DealSolution): MaskEvaluation[] {
  const out: MaskEvaluation[] = [];
  for (let tossCount = 0; tossCount <= HAND_SIZE; tossCount++) {
    const candidates = sol.evaluations.filter((e) => e.indices.length === tossCount);
    let best = candidates[0]!;
    for (let i = 1; i < candidates.length; i++) {
      const cur = candidates[i]!;
      if (
        cur.score > best.score ||
        (cur.score === best.score && compareHands(cur.youHand, best.youHand) > 0) ||
        (cur.score === best.score &&
          compareHands(cur.youHand, best.youHand) === 0 &&
          compareHands(best.foeHand, cur.foeHand) > 0)
      ) {
        best = cur;
      }
    }
    out.push(best);
  }
  return out;
}

/**
 * Evaluates a player's submitted discard choice on one round and produces a
 * counterfactual "Cut Story" explaining how their toss shifted the shoe.
 */
export function evaluateRoundPlay(
  spec: RoundSpec,
  discardIndices: readonly number[],
): RoundPlayResult {
  const sol = solveDeal(spec.seed, spec.tellCount);
  const mask = indicesToMask(discardIndices);
  const chosen = sol.evaluations[mask]!;
  const naive = sol.evaluations[sol.naiveMask]!;
  const par = sol.evaluations[sol.parMask]!;

  let cutStory: string;
  if (chosen.winner === 'cowboy' && naive.winner !== 'cowboy') {
    const downgradedFoeLabel =
      compareHands(naive.foeHand, chosen.foeHand) > 0 && naive.foeLabel !== chosen.foeLabel;
    const upgradedYouLabel =
      compareHands(chosen.youHand, naive.youHand) > 0 && chosen.youLabel !== naive.youLabel;
    if (downgradedFoeLabel) {
      cutStory = `Dead Man's Cut! Blind draw (${naive.indices.length} tossed) fed the foe ${naive.foeLabel}; your ${chosen.indices.length}-card cut held them to ${chosen.foeLabel}.`;
    } else if (upgradedYouLabel) {
      cutStory = `Sharp Cut! Blind draw (${naive.indices.length} tossed) missed with ${naive.youLabel}; your ${chosen.indices.length}-card cut pulled ${chosen.youLabel} off the rail!`;
    } else {
      cutStory = `Dead Man's Cut! Blind draw (${naive.indices.length} tossed) lost on kickers; your ${chosen.indices.length}-card cut shifted the shoe to win with ${chosen.youLabel}.`;
    }
  } else if (chosen.score === sol.parScore) {
    cutStory = `Golden Cut! You found the ${sol.goldenMasks.length === 1 ? 'only' : 'optimal'} ${sol.parScore}-pt line (${sol.winMaskCount}/32 lines win this deal).`;
  } else if (chosen.winner === 'cowboy') {
    cutStory = `Clean win (${chosen.score}/${sol.parScore} pts). Optimal cut (${par.indices.length} tossed) reaches ${par.youLabel}.`;
  } else {
    cutStory = `Ambushed! Tossing ${par.indices.length} (${par.indices.map((i) => sol.youInitial[i]).join(' ') || 'stand pat'}) cuts the shoe to win with ${par.youLabel} vs ${par.foeLabel}.`;
  }

  return {
    round: spec.round,
    mask,
    indices: chosen.indices,
    winner: chosen.winner,
    score: chosen.score,
    parScore: sol.parScore,
    isGoldenCut: chosen.score === sol.parScore,
    youInitial: sol.youInitial,
    youFinal: chosen.youHand,
    youLabel: chosen.youLabel,
    foeInitial: sol.foeInitial,
    foeFinal: chosen.foeHand,
    foeLabel: chosen.foeLabel,
    railCards: sol.railCards,
    foeTossCount: sol.foeTossCount,
    reason: chosen.reason,
    cutStory,
  };
}

/**
 * Generates a spoiler-free shareable receipt comment for the Reddit post thread.
 */
export function formatShareReceipt(params: {
  editionNumber: number;
  dateUtc: string;
  faction: 'cowboy' | 'wizard';
  rounds: readonly RoundPlayResult[];
  streak: number;
}): string {
  const { editionNumber, faction, rounds, streak } = params;
  const badge = faction === 'cowboy' ? '🤠 Posse' : '🧙 Coven';
  const totalScore = rounds.reduce((acc, r) => acc + r.score, 0);
  const totalPar = rounds.reduce((acc, r) => acc + r.parScore, 0);
  const wins = rounds.filter((r) => r.winner === 'cowboy').length;
  const pips = rounds
    .map((r) => (r.isGoldenCut ? '🟨' : r.winner === 'cowboy' ? '🟩' : r.winner === 'draw' ? '⬜' : '🟥'))
    .join('');
  const streakPart = streak > 1 ? ` · 🔥 ${streak}d` : '';
  return `Boot Hill Daily #${String(editionNumber).padStart(3, '0')} · ${badge}\n${pips} ${wins}/3 Deals · ${totalScore}/${totalPar} pts${streakPart}`;
}
