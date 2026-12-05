// Boot Hill five-card draw rules engine (TypeScript port of Cowboys vs. Wizards
// apps/boot-hill-poker/engine.js at commit 43dd8179).
// Pure deterministic rules only: zero DOM, Node, or network dependencies.
// No betting, chips, or wagering — pure hand-rank showdown.

import { mulberry32, normalizeSeed } from './rng.ts';

export { normalizeSeed };

export type Seat = 'cowboy' | 'wizard';
export type StrategyName = 'standard' | 'pat';
export type Winner = Seat | 'draw';

export interface StrategyConfig {
  cowboy: StrategyName;
  wizard: StrategyName;
}

export interface HandEvaluation {
  category: number;
  name: string;
  ranks: number[];
  wheel: boolean;
  label: string;
  cards: string[];
}

export interface HandSummary {
  cards: string[];
  category: number;
  name: string;
  label: string;
}

export interface ShowdownDecision {
  winner: Winner;
  reason: string;
  hands: Record<Seat, HandSummary>;
}

export interface ShowdownResult extends ShowdownDecision {
  endTurn: number;
}

export interface DealState {
  seed: number;
  dealNumber: number;
  first: Seat;
  human: Seat | null;
  strategy: StrategyName | Partial<StrategyConfig>;
  strategies: StrategyConfig;
  order: [Seat, Seat];
  deck: string[];
  muck: string[];
  hands: Record<Seat, string[]>;
  marked: Record<Seat, number[]>;
  drew: Record<Seat, number | null>;
  turn: number;
  phase: 'draw' | 'showdown';
  toAct: Seat | null;
  log: string[];
  result: ShowdownResult | null;
}

export interface SeatView {
  seed: number;
  dealNumber: number;
  first: Seat;
  turn: number;
  phase: 'draw' | 'showdown';
  toAct: Seat | null;
  you: Seat;
  opponent: Seat;
  canAct: boolean;
  hand: string[];
  handLabel: string;
  marked: number[];
  youDrew: number | null;
  opponentHand: Array<string | null>;
  opponentLabel: string | null;
  opponentDrew: number | null;
  deckCount: number;
  log: string[];
  result: ShowdownResult | null;
}

export const SEATS: readonly Seat[] = Object.freeze(['cowboy', 'wizard']);
export const SEAT_NAMES: Readonly<Record<Seat, string>> = Object.freeze({
  cowboy: 'Cowboy',
  wizard: 'Wizard',
});
export const RANKS = '23456789TJQKA';
export const SUITS = 'SHDC';
export const HAND_SIZE = 5;
export const STRATEGIES: readonly StrategyName[] = Object.freeze(['standard', 'pat']);
export const CATEGORY_NAMES: readonly string[] = Object.freeze([
  'High Card',
  'One Pair',
  'Two Pair',
  'Three of a Kind',
  'Straight',
  'Flush',
  'Full House',
  'Four of a Kind',
  'Straight Flush',
]);

const RANK_WORDS = [
  '',
  'Ace',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Jack',
  'Queen',
  'King',
  'Ace',
];
const RANK_PLURALS = [
  '',
  'Aces',
  'Twos',
  'Threes',
  'Fours',
  'Fives',
  'Sixes',
  'Sevens',
  'Eights',
  'Nines',
  'Tens',
  'Jacks',
  'Queens',
  'Kings',
  'Aces',
];
const SUIT_WORDS: Readonly<Record<string, string>> = Object.freeze({
  S: 'Spades',
  H: 'Hearts',
  D: 'Diamonds',
  C: 'Clubs',
});
const CARD_PATTERN = /^[2-9TJQKA][SHDC]$/;

export function createRng(seed: number | string): () => number {
  return mulberry32(normalizeSeed(seed));
}

export function makeDeck(): string[] {
  const deck: string[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push(rank + suit);
    }
  }
  return deck;
}

export function shuffleDeck(seed: number | string): string[] {
  const rng = createRng(seed);
  const deck = makeDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  return deck;
}

export function isCard(card: unknown): card is string {
  return typeof card === 'string' && CARD_PATTERN.test(card);
}

export function rankValue(card: string): number {
  return RANKS.indexOf(card[0]!) + 2;
}

export function cardName(card: string): string {
  return `${RANK_WORDS[rankValue(card)]} of ${SUIT_WORDS[card[1]!]}`;
}

export function evaluateHand(cards: readonly string[]): HandEvaluation {
  if (!Array.isArray(cards) || cards.length !== HAND_SIZE) {
    throw new TypeError('A poker hand has exactly five cards');
  }
  const seen = new Set<string>();
  for (const card of cards) {
    if (!isCard(card) || seen.has(card)) {
      throw new TypeError(`Bad or repeated card: ${String(card)}`);
    }
    seen.add(card);
  }

  const values = cards.map(rankValue).sort((a, b) => b - a);
  const flush = cards.every((card) => card[1] === cards[0]![1]);
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const groupRanks = groups.map(([rank]) => rank);

  let straightHigh = 0;
  if (groups.length === 5) {
    if (values[0]! - values[4]! === 4) straightHigh = values[0]!;
    else if (values[0] === 14 && values[1] === 5) straightHigh = 5; // A-2-3-4-5 wheel
  }
  const wheel = straightHigh === 5;

  let category: number;
  let ranks: number[];
  if (straightHigh && flush) [category, ranks] = [8, [straightHigh]];
  else if (groups[0]![1] === 4) [category, ranks] = [7, groupRanks];
  else if (groups[0]![1] === 3 && groups[1]![1] === 2) [category, ranks] = [6, groupRanks];
  else if (flush) [category, ranks] = [5, values];
  else if (straightHigh) [category, ranks] = [4, [straightHigh]];
  else if (groups[0]![1] === 3) [category, ranks] = [3, groupRanks];
  else if (groups[0]![1] === 2 && groups[1]![1] === 2) [category, ranks] = [2, groupRanks];
  else if (groups[0]![1] === 2) [category, ranks] = [1, groupRanks];
  else [category, ranks] = [0, values];

  return {
    category,
    name: CATEGORY_NAMES[category]!,
    ranks,
    wheel,
    label: describeHand(category, ranks, wheel),
    cards: [...cards],
  };
}

function describeHand(category: number, ranks: number[], wheel: boolean): string {
  const r0 = ranks[0] ?? 0;
  const r1 = ranks[1] ?? 0;
  switch (category) {
    case 8:
      if (r0 === 14) return 'Royal Flush';
      return wheel
        ? 'Straight Flush, Five high (steel wheel)'
        : `Straight Flush, ${RANK_WORDS[r0]} high`;
    case 7:
      return `Four ${RANK_PLURALS[r0]}`;
    case 6:
      return `Full House, ${RANK_PLURALS[r0]} over ${RANK_PLURALS[r1]}`;
    case 5:
      return `Flush, ${RANK_WORDS[r0]} high`;
    case 4:
      return wheel
        ? 'Straight, Five high (the wheel, A-2-3-4-5)'
        : `Straight, ${RANK_WORDS[r0]} high`;
    case 3:
      return `Three ${RANK_PLURALS[r0]}`;
    case 2:
      return `Two Pair, ${RANK_PLURALS[r0]} and ${RANK_PLURALS[r1]}`;
    case 1:
      return `Pair of ${RANK_PLURALS[r0]}`;
    default:
      return `${RANK_WORDS[r0]} high`;
  }
}

export function compareHands(
  a: readonly string[] | HandEvaluation,
  b: readonly string[] | HandEvaluation,
): -1 | 0 | 1 {
  const x = 'category' in a ? a : evaluateHand(a);
  const y = 'category' in b ? b : evaluateHand(b);
  if (x.category !== y.category) return x.category > y.category ? 1 : -1;
  for (let i = 0; i < Math.max(x.ranks.length, y.ranks.length); i++) {
    const d = (x.ranks[i] ?? 0) - (y.ranks[i] ?? 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

export function decideShowdown(hands: Record<Seat, readonly string[]>): ShowdownDecision {
  const cowboy = evaluateHand(hands.cowboy);
  const wizard = evaluateHand(hands.wizard);
  const order = compareHands(cowboy, wizard);
  const revealed: Record<Seat, HandSummary> = {
    cowboy: summarize(cowboy),
    wizard: summarize(wizard),
  };
  if (order === 0) {
    return {
      winner: 'draw',
      reason: `Dead even: both hold ${cowboy.label}. Suits never break a tie, so the hand is a draw.`,
      hands: revealed,
    };
  }
  const winner: Seat = order > 0 ? 'cowboy' : 'wizard';
  const [best, beaten] = winner === 'cowboy' ? [cowboy, wizard] : [wizard, cowboy];
  return { winner, reason: explainWin(winner, best, beaten), hands: revealed };
}

function summarize(evaluation: HandEvaluation): HandSummary {
  return {
    cards: [...evaluation.cards],
    category: evaluation.category,
    name: evaluation.name,
    label: evaluation.label,
  };
}

function explainWin(winner: Seat, best: HandEvaluation, beaten: HandEvaluation): string {
  const name = SEAT_NAMES[winner];
  if (best.label !== beaten.label) {
    return `The ${name} wins: ${best.label} beats ${beaten.label}.`;
  }
  const i = best.ranks.findIndex((rank, k) => rank !== beaten.ranks[k]);
  return `The ${name} wins: both hold ${best.label}, and the ${name}'s ${RANK_WORDS[best.ranks[i] ?? 0]} kicker beats the ${RANK_WORDS[beaten.ranks[i] ?? 0]}.`;
}

function checkStrategy(name: string): StrategyName {
  if (name !== 'standard' && name !== 'pat') {
    throw new RangeError(`Unknown strategy "${name}"; use "standard" or "pat"`);
  }
  return name;
}

function normalizeStrategies(
  strategy?: StrategyName | Partial<StrategyConfig> | null,
): StrategyConfig {
  if (strategy !== null && typeof strategy === 'object') {
    return {
      cowboy: checkStrategy(strategy.cowboy ?? 'standard'),
      wizard: checkStrategy(strategy.wizard ?? 'standard'),
    };
  }
  const name = checkStrategy(strategy ?? 'standard');
  return { cowboy: name, wizard: name };
}

export function chooseDiscards(
  cards: readonly string[],
  strategy: StrategyName = 'standard',
): number[] {
  checkStrategy(strategy);
  const hand = evaluateHand(cards);
  if (strategy === 'pat' || hand.category >= 4) return [];
  if (hand.category >= 1) {
    const counts = new Map<string, number>();
    for (const card of cards) counts.set(card[0]!, (counts.get(card[0]!) ?? 0) + 1);
    return indicesWhere(cards, (card) => (counts.get(card[0]!) ?? 0) < 2);
  }
  const flushMiss = findFourFlush(cards);
  if (flushMiss >= 0) return [flushMiss];
  const straightMiss = findFourStraight(cards);
  if (straightMiss >= 0) return [straightMiss];
  let best = 0;
  cards.forEach((card, i) => {
    if (rankValue(card) > rankValue(cards[best]!)) best = i;
  });
  return indicesWhere(cards, (_, i) => i !== best);
}

function indicesWhere(
  cards: readonly string[],
  testFn: (card: string, index: number) => boolean,
): number[] {
  const out: number[] = [];
  cards.forEach((card, i) => {
    if (testFn(card, i)) out.push(i);
  });
  return out;
}

function findFourFlush(cards: readonly string[]): number {
  for (const suit of SUITS) {
    const off = indicesWhere(cards, (card) => card[1] !== suit);
    if (off.length === 1) return off[0]!;
  }
  return -1;
}

function findFourStraight(cards: readonly string[]): number {
  for (let skip = 0; skip < cards.length; skip++) {
    const values = cards.filter((_, i) => i !== skip).map(rankValue);
    if (new Set(values).size !== 4) continue;
    for (const set of [values, values.map((v) => (v === 14 ? 1 : v))]) {
      if (Math.max(...set) - Math.min(...set) === 3) return skip;
    }
  }
  return -1;
}

export function otherSeat(seat: Seat): Seat {
  return seat === 'cowboy' ? 'wizard' : 'cowboy';
}

export function normalizeSeat(value: unknown): Seat {
  if (value == null || value === 0) return 'cowboy';
  if (value === 1) return 'wizard';
  const text = String(value).trim().toLowerCase();
  if (text === 'cowboy' || text === 'wizard') return text;
  throw new RangeError(`Unknown seat "${String(value)}"; use "cowboy" or "wizard"`);
}

export function nextSeed(seed: number | string): number {
  return (Math.imul(normalizeSeed(seed), 1664525) + 1013904223) >>> 0;
}

export interface NewDealOptions {
  seed?: number | string;
  first?: Seat | 0 | 1 | string;
  human?: Seat | 0 | 1 | string | null;
  strategy?: StrategyName | Partial<StrategyConfig>;
  dealNumber?: number;
}

export function newDeal({
  seed = 17,
  first = 'cowboy',
  human = 'cowboy',
  strategy = 'standard',
  dealNumber = 1,
}: NewDealOptions = {}): DealState {
  const s = normalizeSeed(seed);
  const firstSeat = normalizeSeat(first);
  const humanSeat = human === null ? null : normalizeSeat(human);
  const strategies = normalizeStrategies(strategy);
  const deck = shuffleDeck(s);
  const order: [Seat, Seat] = [firstSeat, otherSeat(firstSeat)];
  const hands: Record<Seat, string[]> = { cowboy: [], wizard: [] };
  for (let i = 0; i < HAND_SIZE; i++) {
    for (const seat of order) {
      hands[seat].push(deck.shift()!);
    }
  }

  const state: DealState = {
    seed: s,
    dealNumber,
    first: firstSeat,
    human: humanSeat,
    strategy,
    strategies,
    order,
    deck,
    muck: [],
    hands,
    marked: { cowboy: [], wizard: [] },
    drew: { cowboy: null, wizard: null },
    turn: 1,
    phase: 'draw',
    toAct: firstSeat,
    log: [`Deal #${dealNumber}, seed ${s}. The ${SEAT_NAMES[firstSeat]} draws first.`],
    result: null,
  };
  return autoPlay(state);
}

export function replayDeal(state: DealState): DealState {
  return newDeal({
    seed: state.seed,
    first: state.first,
    human: state.human,
    strategy: state.strategy,
    dealNumber: state.dealNumber,
  });
}

export function nextDeal(state: DealState): DealState {
  return newDeal({
    seed: nextSeed(state.seed),
    first: otherSeat(state.first),
    human: state.human,
    strategy: state.strategy,
    dealNumber: state.dealNumber + 1,
  });
}

export function toggleDiscard(state: DealState, index: number): DealState {
  const seat = requireHumanTurn(state);
  if (!Number.isInteger(index) || index < 0 || index >= HAND_SIZE) {
    throw new RangeError(`Card index must be 0-${HAND_SIZE - 1}`);
  }
  const next = cloneState(state);
  const marked = new Set(next.marked[seat]);
  if (marked.has(index)) marked.delete(index);
  else marked.add(index);
  next.marked[seat] = [...marked].sort((a, b) => a - b);
  return next;
}

export function submitDraw(state: DealState, indices?: readonly number[]): DealState {
  const seat = requireHumanTurn(state);
  return autoPlay(takeDraw(state, seat, indices === undefined ? state.marked[seat] : indices));
}

function requireHumanTurn(state: DealState): Seat {
  if (state.human == null) throw new Error('This deal has no human seat');
  if (state.phase !== 'draw') throw new Error('The hand is over; replay or deal again');
  if (state.toAct !== state.human) throw new Error(`It is not the ${SEAT_NAMES[state.human]}'s turn`);
  return state.human;
}

function autoPlay(state: DealState): DealState {
  let s = state;
  while (s.phase === 'draw' && s.toAct !== null && s.toAct !== s.human) {
    const actor = s.toAct;
    s = takeDraw(s, actor, chooseDiscards(s.hands[actor], s.strategies[actor]));
  }
  return s;
}

function takeDraw(state: DealState, seat: Seat, indices: readonly number[]): DealState {
  const toss = normalizeIndices(indices);
  const next = cloneState(state);
  for (const i of toss) {
    next.muck.push(next.hands[seat][i]!);
    next.hands[seat][i] = next.deck.shift()!;
  }
  next.drew[seat] = toss.length;
  next.marked[seat] = [];
  next.log.push(
    toss.length === 0
      ? `Turn ${next.turn}: the ${SEAT_NAMES[seat]} stands pat.`
      : `Turn ${next.turn}: the ${SEAT_NAMES[seat]} tosses ${toss.length} and draws ${toss.length}.`,
  );

  const other = otherSeat(seat);
  if (next.drew[other] === null) {
    next.turn += 1;
    next.toAct = other;
  } else {
    next.phase = 'showdown';
    next.toAct = null;
    next.result = { ...decideShowdown(next.hands), endTurn: next.turn };
    next.log.push(`Showdown: ${next.result.reason}`);
  }
  return next;
}

export function normalizeIndices(indices: readonly number[]): number[] {
  if (!Array.isArray(indices)) throw new TypeError('Discards must be an array of card indices');
  const unique = new Set(indices);
  if (unique.size !== indices.length) throw new RangeError('A card can only be tossed once');
  for (const i of unique) {
    if (!Number.isInteger(i) || i < 0 || i >= HAND_SIZE) {
      throw new RangeError(`Card index must be 0-${HAND_SIZE - 1}`);
    }
  }
  return [...unique].sort((a, b) => a - b);
}

function cloneState(state: DealState): DealState {
  return {
    ...state,
    strategies: { ...state.strategies },
    order: [...state.order] as [Seat, Seat],
    deck: [...state.deck],
    muck: [...state.muck],
    hands: { cowboy: [...state.hands.cowboy], wizard: [...state.hands.wizard] },
    marked: { cowboy: [...state.marked.cowboy], wizard: [...state.marked.wizard] },
    drew: { ...state.drew },
    log: [...state.log],
  };
}

export function viewState(state: DealState, seat: Seat | string = state.human ?? 'cowboy'): SeatView {
  const you = normalizeSeat(seat);
  const opponent = otherSeat(you);
  const revealed = state.phase === 'showdown';
  return {
    seed: state.seed,
    dealNumber: state.dealNumber,
    first: state.first,
    turn: state.turn,
    phase: state.phase,
    toAct: state.toAct,
    you,
    opponent,
    canAct: state.phase === 'draw' && state.toAct === you && state.human === you,
    hand: [...state.hands[you]],
    handLabel: evaluateHand(state.hands[you]).label,
    marked: [...state.marked[you]],
    youDrew: state.drew[you],
    opponentHand: revealed ? [...state.hands[opponent]] : new Array<null>(HAND_SIZE).fill(null),
    opponentLabel: revealed && state.result ? state.result.hands[opponent].label : null,
    opponentDrew: state.drew[opponent],
    deckCount: state.deck.length,
    log: [...state.log],
    result: revealed && state.result ? JSON.parse(JSON.stringify(state.result)) : null,
  };
}

export function playPokerDuel(
  seed: number | string,
  first: Seat | 0 | 1 | string = 'cowboy',
  strategy: StrategyName | Partial<StrategyConfig> = 'standard',
): { winner: Winner; endTurn: number } {
  const state = newDeal({ seed, first, human: null, strategy });
  return { winner: state.result!.winner, endTurn: state.result!.endTurn };
}
