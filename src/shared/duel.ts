// Boot Hill Daily — VS Redditor Async Duel Engine, Unlockable Cowboy/Wizard
// Archetypes, Wanted Titles, Elo Bounty Rating, and Signature Showdown Attacks.
// Zero gambling/betting mechanics: pure hand-rank showdown, Hearts HP, and Elo RP.

import {
  type DealSolution,
  indicesToMask,
  type MaskEvaluation,
  maskToIndices,
  RAIL_VISIBLE_COUNT,
  type RoundId,
  type RoundPlayResult,
  scoreDealOutcome,
  selectTellIndices,
} from './daily.ts';
import {
  chooseDiscards,
  compareHands,
  decideShowdown,
  HAND_SIZE,
  normalizeSeed,
  shuffleDeck,
  type Winner,
} from './engine.ts';
import type { Faction } from './types.ts';

export type ChallengerSeat = 'even' | 'odd';

export type AttackVfx = 'bullet' | 'blast' | 'barrage' | 'spark' | 'beam' | 'meteor';

export interface SignatureAttack {
  id: string;
  name: string;
  faction: Faction;
  tier: 1 | 2 | 3;
  vfx: AttackVfx;
  isCrit: boolean;
}

export interface ArchetypeDef {
  id: string;
  faction: Faction;
  name: string;
  weapon: string;
  crest: 'revolver' | 'compass' | 'star' | 'crosshair' | 'wand' | 'wave' | 'rune' | 'lantern';
  unlockHint: string;
  tagline: string;
}

export interface PlayerProgressionInput {
  totalMatches: number;
  vsWins: number;
  vsLosses: number;
  totalGoldenCuts: number;
  rating: number;
  bestStreak: number;
  stolenTitle?: string | null;
}

export interface VsGauntletStored {
  code: string;
  challengerUsername: string;
  challengerUserId: string | null;
  faction: Faction;
  archetypeId: string;
  title: string;
  rating: number;
  snoovatarUrl: string | null;
  seeds: [number, number, number];
  challengerSeat: ChallengerSeat;
  challengerMasks: [number, number, number];
  taunt: string;
  wins: number;
  losses: number;
  isStarter: boolean;
  createdAt: number;
}

export interface VsGauntletPublic {
  code: string;
  challengerUsername: string;
  faction: Faction;
  archetypeId: string;
  title: string;
  rating: number;
  snoovatarUrl: string | null;
  seeds: [number, number, number];
  challengerSeat: ChallengerSeat;
  // Challenger masks are needed client-side so the 8-card Saloon Rail can show
  // "Rival tosses K after you" and animate the exact turn-by-turn sequence;
  // server still replays from Redis by `code` so clients cannot spoof scores.
  challengerMasks: [number, number, number];
  taunt: string;
  wins: number;
  losses: number;
  isStarter: boolean;
  createdAt: number;
}

export interface VsRoundOutcome extends RoundPlayResult {
  attack: SignatureAttack | null;
  foeDiscardIndices: number[];
}

export interface VsMatchEvaluation {
  winner: 'you' | 'foe' | 'draw';
  youWins: number;
  foeWins: number;
  draws: number;
  youHeartsLeft: number;
  foeHeartsLeft: number;
  totalScore: number;
  goldenCuts: number;
  rounds: [VsRoundOutcome, VsRoundOutcome, VsRoundOutcome];
}

export const STARTING_ELO = 1000;
export const MIN_ELO = 800;

export const ARCHETYPES: readonly ArchetypeDef[] = Object.freeze([
  {
    id: 'billy',
    faction: 'cowboy',
    name: 'Outlaw Billy',
    weapon: 'Six-Shooter',
    crest: 'revolver',
    unlockHint: 'Starter Cowboy',
    tagline: 'Quick on the brass rail.',
  },
  {
    id: 'mesa_scout',
    faction: 'cowboy',
    name: 'Mesa Scout',
    weapon: 'Trail Carbine',
    crest: 'compass',
    unlockHint: 'Finish 1 Daily or VS Shootout',
    tagline: 'Spots every Tell across Sundown Mesa.',
  },
  {
    id: 'sheriff',
    faction: 'cowboy',
    name: 'High Noon Sheriff',
    weapon: 'Lawman Peacemaker',
    crest: 'star',
    unlockHint: 'Land 1 Golden Cut or win 2 VS Duels',
    tagline: 'Pins Wanted Posters to the saloon door.',
  },
  {
    id: 'deadeye',
    faction: 'cowboy',
    name: 'Deadeye Gunslinger',
    weapon: 'Twin Gatling',
    crest: 'crosshair',
    unlockHint: 'Reach 1,040+ RP or a 3-day streak',
    tagline: 'Never leaves an Ace on the rail.',
  },
  {
    id: 'apprentice',
    faction: 'wizard',
    name: 'Saloon Hexer',
    weapon: 'Charred Wand',
    crest: 'wand',
    unlockHint: 'Starter Wizard',
    tagline: 'Bends the bottom of the shoe.',
  },
  {
    id: 'tidecaller',
    faction: 'wizard',
    name: 'Veiled Tidecaller',
    weapon: 'Tempest Staff',
    crest: 'wave',
    unlockHint: 'Finish 1 Daily or VS Shootout',
    tagline: 'Pulls river outs out of thin air.',
  },
  {
    id: 'rune_mage',
    faction: 'wizard',
    name: 'Rune Cannonier',
    weapon: 'Rune Cannon',
    crest: 'rune',
    unlockHint: 'Land 1 Golden Cut or win 2 VS Duels',
    tagline: 'Shatters pairs with arcane geometry.',
  },
  {
    id: 'lantern_wraith',
    faction: 'wizard',
    name: 'Lantern Wraith',
    weapon: 'Soul Lantern',
    crest: 'lantern',
    unlockHint: 'Reach 1,040+ RP or a 3-day streak',
    tagline: 'Haunts Boot Hill past Midnight.',
  },
]);

export function getArchetype(id: string | null | undefined, fallbackFaction: Faction = 'cowboy'): ArchetypeDef {
  const found = ARCHETYPES.find((a) => a.id === id);
  if (found) return found;
  return fallbackFaction === 'wizard' ? ARCHETYPES[4]! : ARCHETYPES[0]!;
}

export function computeUnlockedArchetypes(input: PlayerProgressionInput): string[] {
  const unlocked = new Set<string>(['billy', 'apprentice']);
  if (input.totalMatches >= 1) {
    unlocked.add('mesa_scout');
    unlocked.add('tidecaller');
  }
  if (input.totalGoldenCuts >= 1 || input.vsWins >= 2) {
    unlocked.add('sheriff');
    unlocked.add('rune_mage');
  }
  if (input.rating >= 1040 || input.bestStreak >= 3 || input.vsWins >= 4) {
    unlocked.add('deadeye');
    unlocked.add('lantern_wraith');
  }
  return ARCHETYPES.filter((a) => unlocked.has(a.id)).map((a) => a.id);
}

const RAW_TITLE_LADDER: Array<{ title: string; check: (p: PlayerProgressionInput) => boolean }> = [
  { title: 'Dusty Tenderfoot', check: () => true },
  { title: 'Rail Cutter', check: (p: PlayerProgressionInput) => p.totalMatches >= 1 },
  {
    title: 'Saloon Card Sharp',
    check: (p: PlayerProgressionInput) => p.totalGoldenCuts >= 1 || p.vsWins >= 1,
  },
  { title: 'Wanted Bounty Hunter', check: (p: PlayerProgressionInput) => p.vsWins >= 2 },
  {
    title: 'Rune Breaker',
    check: (p: PlayerProgressionInput) => p.rating >= 1030 || p.vsWins >= 3,
  },
  {
    title: 'High Noon Legend',
    check: (p: PlayerProgressionInput) =>
      p.rating >= 1080 || p.vsWins >= 5 || p.bestStreak >= 3,
  },
];

export const TITLE_LADDER: ReadonlyArray<{
  title: string;
  check: (p: PlayerProgressionInput) => boolean;
}> = Object.freeze(RAW_TITLE_LADDER);

export function computeHighestTitle(input: PlayerProgressionInput): string {
  if (input.stolenTitle) {
    const stolenIdx = TITLE_LADDER.findIndex((t) => t.title === input.stolenTitle);
    let earnedIdx = 0;
    TITLE_LADDER.forEach((t, idx) => {
      if (t.check(input)) earnedIdx = idx;
    });
    if (stolenIdx > earnedIdx) return input.stolenTitle;
  }
  let current = TITLE_LADDER[0]!.title;
  for (const tier of TITLE_LADDER) {
    if (tier.check(input)) current = tier.title;
  }
  return current;
}

export function titleRankIndex(title: string): number {
  const idx = TITLE_LADDER.findIndex((t) => t.title === title);
  return idx >= 0 ? idx : 0;
}

/**
 * Resolves the Cowboy vs. Wizard signature attack animation for a completed hand,
 * honoring Application 1 of Cowboys vs. Wizards (Quickdraw, Powder Blast,
 * Gatling Sweep, Arcane Bolt, Rune Cannon, Hellfire Volley).
 */
export function resolveShowdownAttack(
  attackerFaction: Faction,
  winningCategory: number,
  isCrit: boolean,
): SignatureAttack {
  const tier: 1 | 2 | 3 =
    winningCategory >= 4 || isCrit ? 3 : winningCategory >= 2 ? 2 : 1;

  if (attackerFaction === 'cowboy') {
    if (tier === 3) {
      return {
        id: 'gatling_sweep',
        name: isCrit ? 'Golden Gatling Sweep!' : 'Gatling Sweep',
        faction: 'cowboy',
        tier: 3,
        vfx: 'barrage',
        isCrit,
      };
    }
    if (tier === 2) {
      return {
        id: 'powder_blast',
        name: 'Powder Blast',
        faction: 'cowboy',
        tier: 2,
        vfx: 'blast',
        isCrit: false,
      };
    }
    return {
      id: 'quickdraw',
      name: 'Six-Shooter Quickdraw',
      faction: 'cowboy',
      tier: 1,
      vfx: 'bullet',
      isCrit: false,
    };
  }

  if (tier === 3) {
    return {
      id: 'hellfire',
      name: isCrit ? 'Arcane Hellfire!' : 'Hellfire Volley',
      faction: 'wizard',
      tier: 3,
      vfx: 'meteor',
      isCrit,
    };
  }
  if (tier === 2) {
    return {
      id: 'rune_cannon',
      name: 'Rune Cannon',
      faction: 'wizard',
      tier: 2,
      vfx: 'beam',
      isCrit: false,
    };
  }
  return {
    id: 'arcane_spark',
    name: 'Arcane Bolt',
    faction: 'wizard',
    tier: 1,
    vfx: 'spark',
    isCrit: false,
  };
}

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateGauntletCode(seedInput: string): string {
  let h = normalizeSeed(seedInput);
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += CODE_ALPHABET[h % CODE_ALPHABET.length];
    h = Math.floor(h / CODE_ALPHABET.length) ^ (h >>> 3);
  }
  return out;
}

export function normalizeGauntletCode(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/^#/, '')
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

export function createGauntletSeeds(seedKey: string): [number, number, number] {
  return [
    normalizeSeed(`vs-gauntlet:${seedKey}:r1`),
    normalizeSeed(`vs-gauntlet:${seedKey}:r2`),
    normalizeSeed(`vs-gauntlet:${seedKey}:r3`),
  ];
}

/**
 * Splits a deterministic 52-card shuffle into `even` (indices 0,2,4,6,8),
 * `odd` (indices 1,3,5,7,9), and the 42-card `shoe` (`deck[10..51]`).
 * This guarantees a Challenger's recorded discard mask ALWAYS applies to the
 * exact 5 cards they held while the Contender draws first from the identical rail.
 */
export function splitGauntletDeck(
  seed: number | string,
  challengerSeat: ChallengerSeat,
): {
  youInitial: string[];
  foeInitial: string[];
  shoe: string[];
} {
  const deck = shuffleDeck(normalizeSeed(seed));
  const even = [deck[0]!, deck[2]!, deck[4]!, deck[6]!, deck[8]!];
  const odd = [deck[1]!, deck[3]!, deck[5]!, deck[7]!, deck[9]!];
  const shoe = deck.slice(10);
  if (challengerSeat === 'even') {
    return { youInitial: odd, foeInitial: even, shoe };
  }
  return { youInitial: even, foeInitial: odd, shoe };
}

/**
 * Exhaustively solves all 32 contender discard masks against a real Challenger's
 * recorded discard mask (`challengerMask`) on a shared Saloon Rail!
 */
export function solveVsDeal(
  seed: number | string,
  challengerSeat: ChallengerSeat,
  challengerMask: number,
  tellCount: 1 | 2 = 1,
): DealSolution {
  const normalizedSeed = normalizeSeed(seed);
  const { youInitial, foeInitial, shoe } = splitGauntletDeck(normalizedSeed, challengerSeat);
  const railCards = shoe.slice(0, RAIL_VISIBLE_COUNT);
  const safeFoeMask = Math.max(0, Math.min(31, Math.trunc(challengerMask)));
  const foeDiscardIndices = maskToIndices(safeFoeMask);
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
    const youFinal = [...youInitial];
    for (let k = 0; k < m; k++) {
      youFinal[indices[k]!] = shoe[k]!;
    }
    const foeFinal = [...foeInitial];
    for (let k = 0; k < foeTossCount; k++) {
      foeFinal[foeDiscardIndices[k]!] = shoe[m + k]!;
    }

    // `cowboy` represents `you` (the active contender), `wizard` represents `foe` (the challenger)
    const decision = decideShowdown({ cowboy: youFinal, wizard: foeFinal });
    const youSummary = decision.hands.cowboy;
    const foeSummary = decision.hands.wizard;
    const score = scoreDealOutcome(decision.winner, youSummary.category, foeSummary.category, m);

    if (decision.winner === 'cowboy') winMaskCount += 1;
    else if (decision.winner === 'draw') drawMaskCount += 1;

    const evalEntry: MaskEvaluation = {
      mask,
      indices,
      winner: decision.winner,
      score,
      youHand: [...youSummary.cards],
      youCategory: youSummary.category,
      youLabel: youSummary.label,
      foeHand: [...foeSummary.cards],
      foeCategory: foeSummary.category,
      foeLabel: foeSummary.label,
      youDrewCards: shoe.slice(0, m),
      foeDrewCards: shoe.slice(m, m + foeTossCount),
      reason: decision.reason,
    };
    evaluations.push(evalEntry);

    if (
      score > parScore ||
      (score === parScore && compareHands(youSummary.cards, evaluations[parMask]!.youHand) > 0)
    ) {
      parScore = score;
      parMask = mask;
    }
  }

  const goldenMasks = evaluations.filter((e) => e.score === parScore).map((e) => e.mask);
  const naiveEval = evaluations[naiveMask]!;

  return {
    seed: normalizedSeed,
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

export function evaluateVsRound(params: {
  round: RoundId;
  seed: number;
  challengerSeat: ChallengerSeat;
  challengerMask: number;
  challengerName: string;
  youFaction: Faction;
  foeFaction: Faction;
  discardIndices: readonly number[];
}): VsRoundOutcome {
  const tellCount: 1 | 2 = params.round === 1 ? 2 : 1;
  const sol = solveVsDeal(params.seed, params.challengerSeat, params.challengerMask, tellCount);
  const mask = indicesToMask(params.discardIndices);
  const chosen = sol.evaluations[mask]!;
  const par = sol.evaluations[sol.parMask]!;
  const isGoldenCut = chosen.score === sol.parScore && chosen.winner === 'cowboy';

  let cutStory: string;
  if (isGoldenCut) {
    cutStory = `Dead-Eye Cut! You found the ${sol.parScore}-pt optimal line against ${params.challengerName}'s ${sol.foeTossCount}-card draw.`;
  } else if (chosen.winner === 'cowboy') {
    cutStory = `Out-cut ${params.challengerName}! ${chosen.youLabel} beats ${chosen.foeLabel}.`;
  } else if (chosen.winner === 'draw') {
    cutStory = ` Mexican Standoff! Both hands tied on ${chosen.youLabel}.`.trim();
  } else if (sol.winMaskCount > 0) {
    cutStory = `${params.challengerName} took the hand (${chosen.foeLabel}). Tossing ${par.indices.length} reaches ${par.youLabel} to win!`;
  } else {
    cutStory = `${params.challengerName} locked a monster ${chosen.foeLabel} from the deal!`;
  }

  let attack: SignatureAttack | null = null;
  if (chosen.winner === 'cowboy') {
    attack = resolveShowdownAttack(params.youFaction, chosen.youCategory, isGoldenCut);
  } else if (chosen.winner === 'wizard') {
    attack = resolveShowdownAttack(params.foeFaction, chosen.foeCategory, chosen.foeCategory >= 4);
  }

  return {
    round: params.round,
    mask,
    indices: chosen.indices,
    winner: chosen.winner,
    score: chosen.score,
    parScore: sol.parScore,
    isGoldenCut,
    youInitial: sol.youInitial,
    youFinal: chosen.youHand,
    youLabel: chosen.youLabel,
    foeInitial: sol.foeInitial,
    foeFinal: chosen.foeHand,
    foeLabel: chosen.foeLabel,
    railCards: sol.railCards,
    foeTossCount: sol.foeTossCount,
    foeDiscardIndices: sol.foeDiscardIndices,
    reason: chosen.reason,
    cutStory,
    attack,
  };
}

export function evaluateVsMatch(params: {
  gauntlet: Pick<
    VsGauntletPublic,
    'seeds' | 'challengerSeat' | 'challengerMasks' | 'challengerUsername' | 'faction'
  >;
  youFaction: Faction;
  masks: [number, number, number];
}): VsMatchEvaluation {
  const rounds = ([1, 2, 3] as const).map((r, i) =>
    evaluateVsRound({
      round: r,
      seed: params.gauntlet.seeds[i]!,
      challengerSeat: params.gauntlet.challengerSeat,
      challengerMask: params.gauntlet.challengerMasks[i]!,
      challengerName: params.gauntlet.challengerUsername,
      youFaction: params.youFaction,
      foeFaction: params.gauntlet.faction,
      discardIndices: maskToIndices(params.masks[i]!),
    }),
  ) as [VsRoundOutcome, VsRoundOutcome, VsRoundOutcome];

  const youWins = rounds.filter((r) => r.winner === 'cowboy').length;
  const foeWins = rounds.filter((r) => r.winner === 'wizard').length;
  const draws = rounds.filter((r) => r.winner === 'draw').length;
  const totalScore = rounds[0].score + rounds[1].score + rounds[2].score;
  const goldenCuts = rounds.filter((r) => r.isGoldenCut).length;

  let winner: 'you' | 'foe' | 'draw' = 'draw';
  if (youWins > foeWins) winner = 'you';
  else if (foeWins > youWins) winner = 'foe';

  return {
    winner,
    youWins,
    foeWins,
    draws,
    youHeartsLeft: Math.max(0, 3 - foeWins),
    foeHeartsLeft: Math.max(0, 3 - youWins),
    totalScore,
    goldenCuts,
    rounds,
  };
}

/**
 * Friendly Elo rating adjustment (K=32 on win, softened loss penalty so human
 * players feel rewarded for experimenting & rematching).
 */
export function computeEloDelta(
  yourRating: number,
  foeRating: number,
  outcome: 'you' | 'foe' | 'draw',
): number {
  const expected = 1 / (1 + Math.pow(10, (foeRating - yourRating) / 400));
  if (outcome === 'you') {
    return Math.max(12, Math.round(32 * (1 - expected)));
  }
  if (outcome === 'draw') {
    return Math.max(2, Math.round(8 * (0.5 - expected) + 3));
  }
  const rawLoss = -Math.max(8, Math.round(20 * expected));
  return Math.max(MIN_ELO - yourRating, rawLoss);
}

/**
 * Builds 4 starter Saloon Challengers so a brand-new subreddit has instant
 * opponents at 4 rating tiers with zero queue wait before Redditors post gauntlets.
 */
export function buildStarterGauntlets(): VsGauntletStored[] {
  const presets: Array<{
    code: string;
    username: string;
    faction: Faction;
    archetypeId: string;
    title: string;
    rating: number;
    taunt: string;
  }> = [
    {
      code: 'B1LY',
      username: 'Billy_The_Kid',
      faction: 'cowboy',
      archetypeId: 'billy',
      title: 'Rail Cutter',
      rating: 980,
      taunt: 'Draw fast or eat Sundown dust!',
    },
    {
      code: 'HEX7',
      username: 'Hex_Weaver',
      faction: 'wizard',
      archetypeId: 'tidecaller',
      title: 'Saloon Card Sharp',
      rating: 1015,
      taunt: 'Every card you toss feeds my spell.',
    },
    {
      code: 'STR9',
      username: 'Sheriff_Vance',
      faction: 'cowboy',
      archetypeId: 'sheriff',
      title: 'Wanted Bounty Hunter',
      rating: 1050,
      taunt: 'Let us see if you can cut around Lawman steel.',
    },
    {
      code: 'WRTH',
      username: 'Lantern_Morrow',
      faction: 'wizard',
      archetypeId: 'lantern_wraith',
      title: 'Rune Breaker',
      rating: 1095,
      taunt: 'Midnight belongs to the Coven.',
    },
  ];

  return presets.map((p, idx) => {
    const seeds = createGauntletSeeds(`starter:${p.code}`);
    const masks = seeds.map((s) => {
      const { foeInitial } = splitGauntletDeck(s, 'even');
      return indicesToMask(chooseDiscards(foeInitial, 'standard'));
    }) as [number, number, number];

    return {
      code: p.code,
      challengerUsername: p.username,
      challengerUserId: null,
      faction: p.faction,
      archetypeId: p.archetypeId,
      title: p.title,
      rating: p.rating,
      snoovatarUrl: null,
      seeds,
      challengerSeat: 'even',
      challengerMasks: masks,
      taunt: p.taunt,
      wins: 3 + idx * 2,
      losses: 2 + idx,
      isStarter: true,
      createdAt: 1764900000000 + idx * 1000,
    };
  });
}

export function toPublicGauntlet(g: VsGauntletStored): VsGauntletPublic {
  return {
    code: g.code,
    challengerUsername: g.challengerUsername,
    faction: g.faction,
    archetypeId: g.archetypeId,
    title: g.title,
    rating: g.rating,
    snoovatarUrl: g.snoovatarUrl,
    seeds: g.seeds,
    challengerSeat: g.challengerSeat,
    challengerMasks: g.challengerMasks,
    taunt: g.taunt,
    wins: g.wins,
    losses: g.losses,
    isStarter: g.isStarter,
    createdAt: g.createdAt,
  };
}

export function formatGauntletChallengeComment(params: {
  code: string;
  faction: Faction;
  archetypeName: string;
  rating: number;
  wins: number;
  losses: number;
}): string {
  const icon = params.faction === 'cowboy' ? '🤠' : '🧙';
  return `⚔️ Saloon Gauntlet #${params.code} · ${icon} ${params.archetypeName} (${params.rating} RP · ${params.wins}W-${params.losses}L)\nOpen VS Mode & enter code ${params.code} to duel my recorded 3-hand cut!`;
}

// Keep Winner referenced for type completeness
export type { Winner };
