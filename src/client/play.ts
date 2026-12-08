import {
  bestEvaluationByTossCount,
  buildDailyShootout,
  evaluateRoundPlay,
  formatShareReceipt,
  indicesToMask,
  maskToIndices,
  previewRail,
  shiftDateUtc,
  solveDeal,
  todayUtcString,
  type DailyShootout,
  type DealSolution,
  type RoundPlayResult,
} from '../shared/daily.ts';
import {
  ARCHETYPES,
  buildStarterGauntlets,
  createGauntletSeeds,
  evaluateVsRound,
  formatGauntletChallengeComment,
  getArchetype,
  normalizeGauntletCode,
  resolveShowdownAttack,
  solveVsDeal,
  STARTING_ELO,
  toPublicGauntlet,
  type SignatureAttack,
  type VsGauntletPublic,
  type VsRoundOutcome,
} from '../shared/duel.ts';
import { cardName, evaluateHand, rankValue } from '../shared/engine.ts';
import {
  EPITAPH_PRESETS,
  type CommunitySummary,
  type DailyStateResponse,
  type DuelProfile,
  type Faction,
  type SubmitShootoutResponse,
  type SubmitVsDuelResponse,
  type UserSessionState,
  type VsLobbyResponse,
} from '../shared/protocol.ts';
import { pickShowdownTaunt } from '../shared/taunts.ts';
import { sound } from './audio.ts';
import {
  displayRank,
  renderBackCardHtml,
  renderFaceCardHtml,
  scoringCardIndices,
  suitGlyph,
} from './cards.ts';
import { journeys } from './journeys.ts';
import {
  apiUrl,
  isInlineFeedView,
  onWebViewModeChange,
  openExpandedGame,
  promptRedditLogin,
  subscribeLiveChannel,
  toast,
} from './platform.ts';
import {
  renderDuelStageHtml,
  renderFighterPortraitSvg,
  type TurnAnimPhase,
} from './stage.ts';

type ActiveMode = 'daily' | 'vs' | 'loadout';

interface AppState {
  activeMode: ActiveMode;
  shootout: DailyShootout;
  subredditName: string;
  community: CommunitySummary;
  user: UserSessionState;
  faction: Faction;

  // Daily Shootout state
  roundIndex: 0 | 1 | 2;
  marked: number[];
  phase: 'playing' | 'round_reveal' | 'summary';
  completedRounds: RoundPlayResult[];
  claimedFirstGolden: boolean;
  newlyDiscoveredRounds: number[];
  rankedRank: number | null;
  rankedPercentile: number | null;
  practiceMode: boolean;
  archiveMode: boolean;
  liveDateUtc: string;

  // Turn-by-turn animation choreography (shared by Daily & VS)
  animPhase: TurnAnimPhase;
  youAnimSubBeat: 'tossing' | 'pulled';
  pendingAttack: SignatureAttack | null;

  // VS Redditor Arena & Progression state
  vsLobby: VsLobbyResponse;
  vsPhase: 'lobby' | 'playing' | 'round_reveal' | 'summary';
  vsTarget: VsGauntletPublic | null;
  vsIsFreshThrow: boolean;
  vsRoundIndex: 0 | 1 | 2;
  vsMarked: number[];
  vsCompletedRounds: VsRoundOutcome[];
  vsLastSummary: SubmitVsDuelResponse | null;
  vsCodeDraft: string;
  vsCommentedCodes: Record<string, boolean>;
  receiptNoteDraft: string;

  crtMode: boolean;
  showHelp: boolean;
  busyAction: string | null;
  whatIfMask: number | null;
  hasTappedCard: boolean;
}

const DEFAULT_COMMUNITY = (dateUtc: string): CommunitySummary => ({
  totalPlayers: 0,
  beatBossCount: 0,
  cowboyPlayers: 1,
  wizardPlayers: 1,
  cowboyPoints: 500,
  wizardPoints: 500,
  top3: [],
  boss: {
    username: 'Outlaw_Billy',
    faction: 'cowboy',
    score: 690,
    parScore: 720,
    handLabel: 'Full House, Aces over Kings',
    snoovatarUrl: null,
    dateUtc,
    isDefaultBoss: true,
  },
  firstGoldenOutlaw: null,
  latestTombstones: [],
});

const DEFAULT_USER: UserSessionState = {
  loggedIn: false,
  username: null,
  snoovatarUrl: null,
  faction: null,
  streak: 0,
  bestStreak: 0,
  alreadyCompleted: false,
  savedRun: null,
  commentPosted: false,
  tombstonePlaced: false,
};

const DEFAULT_PROFILE = (faction: Faction): DuelProfile => ({
  rating: STARTING_ELO,
  vsWins: 0,
  vsLosses: 0,
  totalMatches: 0,
  totalGoldenCuts: 0,
  equippedArchetype: faction === 'wizard' ? 'apprentice' : 'billy',
  unlockedArchetypes: ['billy', 'apprentice'],
  currentTitle: 'Dusty Tenderfoot',
  stolenTitle: null,
  latestGauntletCode: null,
});

const rootEl = document.getElementById('app')!;
let state: AppState;
let journeyStarted = false;
let animTimers: Array<ReturnType<typeof setTimeout>> = [];

function clearAnimTimers(): void {
  for (const t of animTimers) clearTimeout(t);
  animTimers = [];
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function loadSavedGuestRun(dateUtc: string): {
  faction: Faction;
  masks: [number, number, number];
} | null {
  try {
    const raw = localStorage.getItem(`bhd_run_${dateUtc}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { faction?: Faction; masks?: number[] };
    if (
      (parsed.faction === 'cowboy' || parsed.faction === 'wizard') &&
      Array.isArray(parsed.masks) &&
      parsed.masks.length === 3
    ) {
      return {
        faction: parsed.faction,
        masks: [parsed.masks[0]!, parsed.masks[1]!, parsed.masks[2]!],
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function saveGuestRun(dateUtc: string, faction: Faction, masks: [number, number, number]): void {
  try {
    localStorage.setItem(`bhd_run_${dateUtc}`, JSON.stringify({ faction, masks }));
  } catch {
    // ignore
  }
}

function rankTierName(wins: number, goldenCuts: number): string {
  if (goldenCuts === 3) return 'High Noon Legend';
  if (wins === 3 && goldenCuts >= 1) return 'Dead-Eye Cutter';
  if (wins === 3) return 'Saloon Champion';
  if (wins === 2) return 'Frontier Survivor';
  if (wins === 1) return 'Dusty Tenderfoot';
  return 'Boot Hill Ghost';
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isInActiveRound(): boolean {
  if (state.activeMode === 'daily') return state.phase !== 'summary';
  if (state.activeMode === 'vs') {
    return state.vsPhase === 'playing' || state.vsPhase === 'round_reveal';
  }
  return false;
}

function renderTopBar(): string {
  const inlineNow = isInlineFeedView();
  const expandBtn = inlineNow
    ? `<button type="button" class="icon-btn" data-action="expand-view" title="Expand fullscreen" aria-label="Expand fullscreen">⛶</button>`
    : '';

  // Per Devpost "Focused Gameplay" guidance: remove secondary mode tabs & clutter during active rounds!
  if (isInActiveRound()) {
    const leftHtml =
      state.activeMode === 'vs'
        ? `
          <div class="brand-cluster">
            <button type="button" class="icon-btn" data-action="vs-back-lobby">← Arena</button>
            <span class="edition-tag">⚔️ #${escapeHtml(state.vsTarget?.code ?? 'VS')}</span>
          </div>
        `
        : `
          <div class="brand-cluster">
            <span class="edition-tag">Boot Hill #${String(state.shootout.editionNumber).padStart(3, '0')}</span>
            <span style="font-size:10.5px;color:var(--text-muted);font-weight:700;">${escapeHtml(state.shootout.rounds[state.roundIndex]!.title)}</span>
          </div>
        `;
    return `
      <header class="topbar">
        ${leftHtml}
        <div class="top-actions">
          ${expandBtn}
          <button type="button" class="icon-btn" data-action="toggle-mute" aria-pressed="${sound.isMuted()}" title="Toggle Sound">${sound.isMuted() ? '🔇' : '🔊'}</button>
          <button type="button" class="icon-btn" data-action="toggle-help" aria-label="How to play">?</button>
        </div>
      </header>
    `;
  }

  const redditorCount = state.vsLobby.gauntlets.filter((g) => !g.isStarter).length;
  const vsBadge = redditorCount > 0 ? ` (${redditorCount})` : '';
  return `
    <header class="topbar">
      <nav class="mode-tabs" aria-label="Game modes">
        <button
          type="button"
          class="mode-tab ${state.activeMode === 'daily' ? 'active' : ''}"
          data-mode="daily"
        >🎯 Daily</button>
        <button
          type="button"
          class="mode-tab ${state.activeMode === 'vs' ? 'active' : ''}"
          data-mode="vs"
        >⚔️ VS${vsBadge}</button>
        <button
          type="button"
          class="mode-tab ${state.activeMode === 'loadout' ? 'active' : ''}"
          data-mode="loadout"
        >🏅 ${state.vsLobby.profile.rating} RP</button>
      </nav>
      <div class="top-actions">
        ${expandBtn}
        <button type="button" class="icon-btn" data-action="toggle-crt" aria-pressed="${state.crtMode}" title="Toggle Retro CRT Mode">CRT</button>
        <button type="button" class="icon-btn" data-action="toggle-mute" aria-pressed="${sound.isMuted()}" title="Toggle Sound">${sound.isMuted() ? '🔇' : '🔊'}</button>
        <button type="button" class="icon-btn" data-action="toggle-help" aria-label="How to play">?</button>
      </div>
    </header>
  `;
}

function getActiveTableContext(): {
  isVs: boolean;
  roundIdx: 0 | 1 | 2;
  roundNumber: 1 | 2 | 3;
  sol: DealSolution;
  marked: number[];
  revealed: boolean;
  latestResult: RoundPlayResult | null;
  parScore: number;
  winMaskCount: number;
  youHearts: number;
  foeHearts: number;
  foeName: string;
  foeSubtitle: string;
  foeFaction: Faction;
  foeCrest: ReturnType<typeof getArchetype>['crest'];
  foeAvatarHtml: string;
  isBoss: boolean;
  pipsHtml: string;
} {
  const isVs = state.activeMode === 'vs';

  if (isVs && state.vsTarget) {
    const g = state.vsTarget;
    const idx = state.vsRoundIndex;
    const tellCount: 1 | 2 = idx === 0 ? 2 : 1;
    const sol = solveVsDeal(g.seeds[idx]!, g.challengerSeat, g.challengerMasks[idx]!, tellCount);
    const revealed = state.vsPhase === 'round_reveal';
    const latest =
      revealed || state.animPhase !== 'idle' ? (state.vsCompletedRounds[idx] ?? null) : null;

    // Count completed rounds BEFORE current if still playing/animating before clash
    const settledCount =
      revealed || state.animPhase === 'clash' ? idx + 1 : idx;
    const settled = state.vsCompletedRounds.slice(0, settledCount);
    const youWins = settled.filter((r) => r.winner === 'cowboy').length;
    const foeWins = settled.filter((r) => r.winner === 'wizard').length;

    const foeArch = getArchetype(g.archetypeId, g.faction);
    const foeDisplay = g.isStarter ? g.challengerUsername : `u/${g.challengerUsername}`;
    const foeAvatarHtml = g.snoovatarUrl
      ? `<img class="avatar-dot" src="${escapeHtml(g.snoovatarUrl)}" alt="">`
      : `<span class="avatar-dot">${g.faction === 'cowboy' ? '🤠' : '🧙'}</span>`;

    const pipsHtml = [0, 1, 2]
      .map((i) => {
        const done = i < settledCount ? state.vsCompletedRounds[i] : undefined;
        let cls = 'r-pip';
        if (done) {
          cls += done.isGoldenCut ? ' golden' : done.winner === 'cowboy' ? ' won' : ' lost';
        } else if (i === idx) {
          cls += ' active';
        }
        return `<span class="${cls}">R${i + 1}</span>`;
      })
      .join('');

    return {
      isVs: true,
      roundIdx: idx,
      roundNumber: (idx + 1) as 1 | 2 | 3,
      sol,
      marked: state.vsMarked,
      revealed,
      latestResult: latest,
      parScore: sol.parScore,
      winMaskCount: sol.winMaskCount,
      youHearts: Math.max(0, 3 - foeWins),
      foeHearts: Math.max(0, 3 - youWins),
      foeName: foeDisplay,
      foeSubtitle: `${foeArch.name} · ${g.rating} RP`,
      foeFaction: g.faction,
      foeCrest: foeArch.crest,
      foeAvatarHtml,
      isBoss: idx === 2,
      pipsHtml,
    };
  }

  // Daily Shootout context
  const idx = state.roundIndex;
  const spec = state.shootout.rounds[idx]!;
  const sol = solveDeal(spec.seed, spec.tellCount);
  const revealed = state.phase === 'round_reveal';
  const latest =
    revealed || state.animPhase !== 'idle' ? (state.completedRounds[idx] ?? null) : null;

  const settledCount =
    revealed || state.animPhase === 'clash' ? idx + 1 : idx;
  const settled = state.completedRounds.slice(0, settledCount);
  const youWins = settled.filter((r) => r.winner === 'cowboy').length;
  const foeWins = settled.filter((r) => r.winner === 'wizard').length;

  const boss = state.community.boss;
  const isBoss = spec.isBossRound;
  const foeName = isBoss
    ? boss.isDefaultBoss
      ? 'Outlaw Billy'
      : `u/${boss.username}`
    : spec.round === 1
      ? 'Saloon Hexer'
      : 'Rune Archmage';
  const foeSubtitle = isBoss
    ? `Wanted Boss · ${boss.score} pts`
    : `${spec.title} Deal`;
  const foeFaction: Faction = isBoss ? boss.faction : 'wizard';
  const foeCrest: ReturnType<typeof getArchetype>['crest'] = isBoss
    ? boss.faction === 'cowboy'
      ? 'star'
      : 'lantern'
    : spec.round === 1
      ? 'wand'
      : 'rune';
  const foeAvatarHtml =
    isBoss && boss.snoovatarUrl
      ? `<img class="avatar-dot" src="${escapeHtml(boss.snoovatarUrl)}" alt="">`
      : `<span class="avatar-dot">${isBoss ? '⭐' : '🧙'}</span>`;

  const pipsHtml = state.shootout.rounds
    .map((r, i) => {
      const done = i < settledCount ? state.completedRounds[i] : undefined;
      let cls = 'r-pip';
      if (done) {
        cls += done.isGoldenCut ? ' golden' : done.winner === 'cowboy' ? ' won' : ' lost';
      } else if (i === idx) {
        cls += ' active';
      }
      return `<span class="${cls}">R${r.round}<span class="pip-name"> ${r.title}</span></span>`;
    })
    .join('');

  return {
    isVs: false,
    roundIdx: idx,
    roundNumber: spec.round,
    sol,
    marked: state.marked,
    revealed,
    latestResult: latest,
    parScore: spec.parScore,
    winMaskCount: spec.winMaskCount,
    youHearts: Math.max(0, 3 - foeWins),
    foeHearts: Math.max(0, 3 - youWins),
    foeName,
    foeSubtitle,
    foeFaction,
    foeCrest,
    foeAvatarHtml,
    isBoss,
    pipsHtml,
  };
}

function renderActiveDuelTable(): string {
  const ctx = getActiveTableContext();
  const { sol, marked, revealed, latestResult } = ctx;
  const animating = state.animPhase !== 'idle';
  const showFoeFinal = revealed || state.animPhase === 'clash';
  const showYouFinal =
    revealed ||
    state.animPhase === 'foe_draw' ||
    state.animPhase === 'clash' ||
    (state.animPhase === 'you_draw' && state.youAnimSubBeat === 'pulled');

  const youArch = getArchetype(state.vsLobby.profile.equippedArchetype, state.faction);
  const youDisplayName = state.user.username ? `u/${state.user.username}` : 'You';

  const byToss = revealed ? bestEvaluationByTossCount(sol) : [];
  const whatIfEval =
    revealed && state.whatIfMask !== null ? (sol.evaluations[state.whatIfMask] ?? null) : null;

  const shownWinner = whatIfEval ? whatIfEval.winner : (latestResult?.winner ?? 'draw');
  const shownFoeCards = whatIfEval
    ? whatIfEval.foeHand
    : (latestResult?.foeFinal ?? sol.foeInitial);
  const shownFoeLabel = whatIfEval ? whatIfEval.foeLabel : (latestResult?.foeLabel ?? '');
  const shownYouCards = whatIfEval
    ? whatIfEval.youHand
    : showYouFinal && latestResult
      ? latestResult.youFinal
      : sol.youInitial;
  const shownYouIndices = whatIfEval
    ? whatIfEval.indices
    : latestResult
      ? latestResult.indices
      : marked;
  const shownYouLabel = whatIfEval
    ? whatIfEval.youLabel
    : showYouFinal && latestResult
      ? latestResult.youLabel
      : evaluateHand(sol.youInitial).label;

  // 8-Card Saloon Draw Rail (computed early so the Desert Canyon Stage telegraphs ⚡ STEAL & weapon tier live!)
  const youTossCount = revealed || animating ? shownYouIndices.length : marked.length;
  const markedLookup = new Set(marked);
  const highlightRanks = [
    ...sol.youInitial.filter((_, idx) => !markedLookup.has(idx)).map(rankValue),
    ...sol.tellIndices.map((idx) => rankValue(sol.foeInitial[idx]!)),
  ];
  const railSlots = previewRail(
    sol.railCards,
    youTossCount,
    sol.foeTossCount,
    !revealed && !animating ? highlightRanks : undefined,
  );
  const stealCount =
    !revealed && !animating ? railSlots.filter((s) => Boolean(s.isKeySteal)).length : 0;

  // Compute live previewed hand & weapon tier from visible rail cards (100% deterministic, zero hidden RNG)
  const sortedMarked = [...marked].sort((a, b) => a - b);
  const livePreviewCards =
    revealed && latestResult
      ? shownYouCards
      : sol.youInitial.map((card, idx) => {
          const tossOrder = sortedMarked.indexOf(idx);
          return tossOrder >= 0 && sol.railCards[tossOrder]
            ? sol.railCards[tossOrder]!
            : card;
        });
  const livePreviewEval = evaluateHand(livePreviewCards);
  const livePreviewMask = sortedMarked.reduce((acc, idx) => acc | (1 << idx), 0);
  const isPreviewPar = !revealed && !animating && sol.evaluations[livePreviewMask]?.score === sol.parScore;
  const livePreviewAtk = resolveShowdownAttack(
    youArch.faction,
    livePreviewEval.category,
    isPreviewPar,
  );

  // Duel Stage banner text & clash state
  let stageBanner: string;
  if (state.animPhase === 'you_draw') {
    stageBanner =
      shownYouIndices.length === 0
        ? 'Turn 1: Stand Pat!'
        : `Turn 1: You Draw ${shownYouIndices.length}!`;
  } else if (state.animPhase === 'foe_draw') {
    stageBanner =
      sol.foeTossCount === 0
        ? 'Turn 2: Rival Stands Pat!'
        : `Turn 2: Rival Draws ${sol.foeTossCount}!`;
  } else if (state.animPhase === 'clash') {
    stageBanner = state.pendingAttack ? `⚡ ${state.pendingAttack.name}` : '⚔️ Standoff Tie!';
  } else if (revealed && latestResult) {
    stageBanner =
      latestResult.winner === 'cowboy'
        ? `R${ctx.roundNumber} Won (+${latestResult.score})`
        : latestResult.winner === 'draw'
          ? `R${ctx.roundNumber} Tie (+${latestResult.score})`
          : `R${ctx.roundNumber} Lost (+${latestResult.score})`;
  } else if (stealCount > 0) {
    stageBanner = `⚡ STEAL ×${stealCount} · ${livePreviewAtk.name.replace(/!$/, '')}`;
  } else if (marked.length > 0) {
    stageBanner = `Cut ${marked.length} → ${livePreviewAtk.name.replace(/!$/, '')}`;
  } else {
    stageBanner = ctx.isVs
      ? `Wave ${ctx.roundNumber}/3 · #${state.vsTarget?.code ?? 'VS'}`
      : `Wave ${ctx.roundNumber}/3 · #${String(state.shootout.editionNumber).padStart(3, '0')}`;
  }

  const clashSide: 'you' | 'foe' | 'draw' | null =
    latestResult?.winner === 'cowboy'
      ? 'you'
      : latestResult?.winner === 'wizard'
        ? 'foe'
        : latestResult
          ? 'draw'
          : null;

  const duelStageHtml = renderDuelStageHtml({
    youName: youDisplayName,
    youSubtitle: youArch.name,
    youFaction: youArch.faction,
    youCrest: youArch.crest,
    youHearts: ctx.youHearts,
    foeName: ctx.foeName,
    foeSubtitle: ctx.foeSubtitle,
    foeFaction: ctx.foeFaction,
    foeCrest: ctx.foeCrest,
    foeHearts: ctx.foeHearts,
    roundPipsHtml: ctx.pipsHtml,
    animPhase: state.animPhase,
    activeAttack: state.pendingAttack,
    clashWinner: clashSide,
    statusBanner: stageBanner,
    previewTier: livePreviewAtk.tier,
    hasStealActive: stealCount > 0 || isPreviewPar,
  });

  // Opponent Hand Cards
  const tellSet = new Set(sol.tellIndices);
  const foeDiscardSet = new Set(sol.foeDiscardIndices);
  const foeGlowSet =
    showFoeFinal && latestResult && shownWinner !== 'cowboy'
      ? scoringCardIndices(shownFoeCards)
      : new Set<number>();

  const foeCardsHtml = [0, 1, 2, 3, 4]
    .map((idx) => {
      if (showFoeFinal && latestResult) {
        const finalCard = shownFoeCards[idx]!;
        const wasReplaced = sol.foeInitial[idx] !== finalCard;
        return `<div class="foe-card-wrap">${renderFaceCardHtml(finalCard, {
          badge: wasReplaced ? 'DREW' : undefined,
          badgeTone: 'foe',
          foeSize: true,
          comboGlow: foeGlowSet.has(idx),
          extraClass: state.animPhase === 'clash' ? 'anim-card-flip' : '',
          delayMs: state.animPhase === 'clash' ? idx * 55 : 0,
        })}</div>`;
      }
      if (state.animPhase === 'foe_draw' && foeDiscardSet.has(idx)) {
        return `<div class="foe-card-wrap">${renderBackCardHtml({
          label: 'DREW',
          foeSize: true,
          extraClass: 'anim-rail-pull',
        })}</div>`;
      }
      if (tellSet.has(idx)) {
        return `<div class="foe-card-wrap">${renderFaceCardHtml(sol.foeInitial[idx]!, {
          badge: 'TELL',
          badgeTone: 'tell',
          foeSize: true,
        })}</div>`;
      }
      return `<div class="foe-card-wrap">${renderBackCardHtml({ foeSize: true })}</div>`;
    })
    .join('');

  const railHtml = railSlots
    .map((slot) => {
      const showSteal = !revealed && !animating && Boolean(slot.isKeySteal);
      const ownerTag = showSteal
        ? '⚡ STEAL'
        : slot.owner === 'you'
          ? '🤠 YOU'
          : slot.owner === 'foe'
            ? '🧙 FOE'
            : `#${slot.index + 1}`;
      const pulseNow =
        (state.animPhase === 'you_draw' && slot.owner === 'you') ||
        (state.animPhase === 'foe_draw' && slot.owner === 'foe');
      return `<div class="rail-slot owner-${slot.owner} ${showSteal ? 'is-steal' : ''} ${pulseNow ? 'pulse-draw' : ''}">
        <span class="rail-owner-tag">${ownerTag}</span>
        ${renderFaceCardHtml(slot.card, { compact: true })}
      </div>`;
    })
    .join('');

  // Player Hand Cards
  const markedSet = new Set(marked);
  const youGlowSet =
    showFoeFinal && latestResult && shownWinner !== 'wizard'
      ? scoringCardIndices(shownYouCards)
      : new Set<number>();

  const youHandHtml = shownYouCards
    .map((card, idx) => {
      if (animating || revealed) {
        const wasTossed = shownYouIndices.includes(idx);
        const tossingRightNow =
          state.animPhase === 'you_draw' && state.youAnimSubBeat === 'tossing' && wasTossed;
        const justPulled =
          ((state.animPhase === 'you_draw' && state.youAnimSubBeat === 'pulled') ||
            state.animPhase === 'foe_draw') &&
          wasTossed;
        return `<div class="card-btn">${renderFaceCardHtml(card, {
          badge: showYouFinal && wasTossed ? 'NEW' : tossingRightNow ? 'TOSS' : undefined,
          badgeTone: tossingRightNow ? 'toss' : 'new',
          comboGlow: youGlowSet.has(idx),
          extraClass: tossingRightNow ? 'anim-toss-out' : justPulled ? 'anim-rail-pull' : '',
        })}</div>`;
      }
      const isMarked = markedSet.has(idx);
      return `
        <button
          type="button"
          class="card-btn ${isMarked ? 'marked' : ''}"
          data-card-index="${idx}"
          aria-pressed="${isMarked}"
          aria-label="Card ${idx + 1}: ${cardName(card)}, ${isMarked ? 'marked to toss' : 'kept'}"
        >
          ${renderFaceCardHtml(card, {
            badge: isMarked ? 'TOSS' : undefined,
            badgeTone: 'toss',
          })}
        </button>
      `;
    })
    .join('');

  // Bottom Controls
  let bottomControlsHtml: string;
  if (animating) {
    bottomControlsHtml = `
      <p class="hint-line active-shift">${escapeHtml(stageBanner)} — Watching turn sequence...</p>
      <button type="button" class="secondary-btn" data-action="skip-anim">⚡ Skip Animation →</button>
    `;
  } else if (revealed && latestResult) {
    const isGoldenReveal = !whatIfEval && latestResult.isGoldenCut;
    const winCls = [
      shownWinner === 'cowboy' ? 'is-win' : shownWinner === 'wizard' ? 'is-loss' : '',
      isGoldenReveal ? 'is-golden' : '',
    ]
      .filter(Boolean)
      .join(' ');

    let verdictTitle: string;
    let verdictStoryHtml: string;
    let tauntHtml = '';
    if (whatIfEval) {
      const tossedCardsText =
        whatIfEval.indices.length === 0
          ? 'Stand Pat'
          : `Toss ${whatIfEval.indices
              .map((i) => `${displayRank(sol.youInitial[i]!)}${suitGlyph(sol.youInitial[i]!)}`)
              .join(' ')}`;
      const outcomeWord =
        whatIfEval.score === sol.parScore
          ? '★ PAR WIN'
          : whatIfEval.winner === 'cowboy'
            ? 'WIN'
            : whatIfEval.winner === 'draw'
              ? 'DRAW'
              : 'LOSS';
      verdictTitle = `🔍 WHAT-IF (${tossedCardsText}) → ${outcomeWord} (${whatIfEval.score} pts)`;
      verdictStoryHtml = `${escapeHtml(whatIfEval.youLabel)} vs ${escapeHtml(whatIfEval.foeLabel)} · <span style="color:var(--brass-bright)">Locked R${ctx.roundNumber}: +${latestResult.score} pts</span>`;
    } else {
      const atkTag = state.pendingAttack ? ` · ${state.pendingAttack.name}` : '';
      verdictTitle = latestResult.isGoldenCut
        ? `★ GOLDEN CUT!${atkTag} (+${latestResult.score})`
        : latestResult.winner === 'cowboy'
          ? `ROUND ${ctx.roundNumber} WON!${atkTag} (+${latestResult.score})`
          : latestResult.winner === 'draw'
            ? `STANDOFF DRAW · +${latestResult.score} pts`
            : `RIVAL HITS${atkTag} (${latestResult.foeLabel})`;
      verdictStoryHtml = escapeHtml(latestResult.cutStory);
      tauntHtml = `<div class="verdict-taunt" style="font-size:11px;margin-top:3px;font-style:italic;color:var(--brass);">${escapeHtml(pickShowdownTaunt(latestResult, ctx.isBoss))}</div>`;
    }

    const yoursLabel =
      latestResult.indices.length === 0 ? 'Yours (Pat)' : `Yours (${latestResult.indices.length})`;
    const whatIfPillsHtml = [
      `<button type="button" class="whatif-pill ${state.whatIfMask === null ? 'active' : ''}" data-whatif-mask="-1" aria-pressed="${state.whatIfMask === null}">${yoursLabel}</button>`,
      ...byToss.map((ev, count) => {
        const isPar = ev.score === sol.parScore;
        const isSelected = state.whatIfMask !== null && state.whatIfMask === ev.mask;
        const cls = [
          'whatif-pill',
          isSelected ? 'active' : '',
          isPar ? 'is-par' : '',
          ev.winner === 'cowboy' ? 'is-win-pill' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const lbl = `${count === 0 ? 'Pat' : count}${isPar ? '★' : ''}`;
        return `<button type="button" class="${cls}" data-whatif-mask="${ev.mask}" aria-pressed="${isSelected}" title="Preview best ${count}-card cut">${lbl}</button>`;
      }),
    ].join('');

    const nextLabel =
      ctx.roundIdx < 2
        ? ctx.isVs
          ? `DEAL ${ctx.roundIdx + 2} VS ${escapeHtml(ctx.foeName.toUpperCase())} →`
          : `DEAL ${ctx.roundIdx + 2}: ${state.shootout.rounds[ctx.roundIdx + 1]!.title.toUpperCase()} →`
        : ctx.isVs
          ? 'SEE VS DUEL BOUNTY RESULT →'
          : 'SEE DAILY SHOOTOUT SCORECARD →';

    bottomControlsHtml = `
      <div class="verdict-banner ${winCls}" aria-live="polite">
        <div class="verdict-headline">${verdictTitle}</div>
        <div class="verdict-story">${verdictStoryHtml}</div>
        ${tauntHtml}
        <div class="whatif-bar" role="group" aria-label="Test counterfactual discard counts">
          <span class="whatif-lbl">What if:</span>
          ${whatIfPillsHtml}
        </div>
      </div>
      <button type="button" class="primary-btn" data-action="next-round">${nextLabel}</button>
    `;
  } else {
    const drawText =
      marked.length === 0
        ? 'STAND PAT — DEAL'
        : `TOSS ${marked.length} — STEAL & DEAL`;
    const m = marked.length;
    const k = sol.foeTossCount;
    let hintHtml: string;
    if (m === 0) {
      if (!state.hasTappedCard) {
        hintHtml = `<p class="hint-line onboarding-cue">🎯 <strong>Goal:</strong> Beat Rival’s hand — toss cards to draw first &amp; ⚡ STEAL theirs</p>`;
      } else {
        const foeRange = k > 1 ? `#1–#${k}` : k === 1 ? '#1' : '0';
        hintHtml = `<p class="hint-line">Pat: Rival draws ${foeRange}</p>`;
      }
    } else {
      const youRange = m > 1 ? `#1–#${m}` : '#1';
      const foeRange = k > 1 ? `#${m + 1}–#${m + k}` : k === 1 ? `#${m + 1}` : 'pat';
      hintHtml = `<p class="hint-line active-shift">You take ${youRange} · Rival shifts to ${foeRange}</p>`;
    }
    bottomControlsHtml = `
      ${hintHtml}
      <button type="button" class="primary-btn" data-action="submit-draw">${drawText}</button>
    `;
  }

  const foePlanText =
    showFoeFinal && latestResult
      ? whatIfEval
        ? `What-If: ${escapeHtml(shownFoeLabel)}`
        : escapeHtml(shownFoeLabel)
      : `Draws ${sol.foeTossCount} after you`;

  const handHeaderPrefix = whatIfEval ? 'What-If' : 'Your Hand';

  return `
    ${duelStageHtml}

    <section class="zone-box" aria-label="Opponent hand">
      <div class="zone-header">
        <span style="font-size:10.5px;font-weight:800;color:var(--text-muted);letter-spacing:0.03em;">RIVAL HAND</span>
        <span class="foe-plan-tag">${foePlanText}</span>
      </div>
      <div class="hand-row">${foeCardsHtml}</div>
    </section>

    <section class="rail-box" aria-label="Saloon Draw Rail">
      <div class="rail-header">
        <span class="rail-title">DRAW RAIL</span>
        <span class="rail-legend" aria-live="polite">
          <span class="leg-you">🤠 You (${youTossCount})</span>
          <span class="leg-foe">🧙 Rival (${sol.foeTossCount})</span>
        </span>
      </div>
      <div class="rail-grid">${railHtml}</div>
    </section>

    <section class="zone-box player-zone" aria-label="Your hand">
      <div class="zone-header">
        <strong>${handHeaderPrefix}: ${escapeHtml(shownYouLabel)}</strong>
        <span style="font-size:10.5px;color:var(--text-muted)">Par ${ctx.parScore} · ${ctx.winMaskCount}/32 win</span>
      </div>
      <div class="hand-row">${youHandHtml}</div>
      <div class="action-bar">${bottomControlsHtml}</div>
    </section>
  `;
}

function renderDailySummaryCard(): string {
  const totalScore = state.completedRounds.reduce((s, r) => s + r.score, 0);
  const totalPar = state.shootout.totalParScore;
  const wins = state.completedRounds.filter((r) => r.winner === 'cowboy').length;
  const goldenCuts = state.completedRounds.filter((r) => r.isGoldenCut).length;
  const tier = rankTierName(wins, goldenCuts);

  const cPts = Math.max(1, state.community.cowboyPoints);
  const wPts = Math.max(1, state.community.wizardPoints);
  const cowboyPct = Math.round((cPts / (cPts + wPts)) * 100);
  const beatBossPct =
    state.community.totalPlayers > 0
      ? Math.round((state.community.beatBossCount / state.community.totalPlayers) * 100)
      : wins >= 2
        ? 100
        : 0;

  const roundRecapRows = state.completedRounds
    .map((r) => {
      const icon = r.isGoldenCut
        ? '🟨'
        : r.winner === 'cowboy'
          ? '🟩'
          : r.winner === 'draw'
            ? '⬜'
            : '🟥';
      const title = state.shootout.rounds[r.round - 1]!.title;
      return `<div style="font-size:11.5px;display:flex;justify-content:space-between;gap:8px;">
        <span>${icon} <strong>${title}:</strong> ${escapeHtml(r.youLabel)} vs ${escapeHtml(r.foeLabel)}</span>
        <strong style="color:var(--brass-bright)">${r.score}/${r.parScore}</strong>
      </div>`;
    })
    .join('');

  const firstGoldenHtml = state.claimedFirstGolden
    ? `<div class="verdict-banner is-win is-golden" style="padding:6px 8px;font-size:12px;">⭐ <strong>FIRST OUTLAW!</strong> You claimed today's first Golden Cut honor!</div>`
    : state.rankedRank === 1 && !state.practiceMode && !state.archiveMode
      ? `<div class="verdict-banner is-win is-golden" style="padding:6px 8px;font-size:12px;">👑 <strong>NEW #1 SHERIFF!</strong> Hold #1 until 00:00 UTC to become Tomorrow's Round 3 Wanted Boss!</div>`
      : state.community.firstGoldenOutlaw
        ? `<div style="font-size:11.5px;text-align:center;color:var(--text-muted);">⭐ First Golden Cut Honor: <strong>u/${escapeHtml(state.community.firstGoldenOutlaw.username)}</strong> (${state.community.firstGoldenOutlaw.score} pts)</div>`
        : '';

  const denom = Math.max(1, state.community.totalPlayers);
  const rCounts = state.community.roundWinCounts ?? [
    Math.max(1, Math.round(denom * 0.75)),
    Math.max(0, Math.round(denom * 0.45)),
    state.community.beatBossCount,
  ];
  const rPcts = state.community.totalPlayers > 0
    ? [
        Math.min(100, Math.round((rCounts[0] / denom) * 100)),
        Math.min(100, Math.round((rCounts[1] / denom) * 100)),
        Math.min(100, Math.round((rCounts[2] / denom) * 100)),
      ]
    : state.completedRounds.map((r) => (r.winner === 'cowboy' ? 100 : 0));

  const survivalFunnelHtml = `
    <div class="survival-box" aria-label="How Reddit Survived Today">
      <div style="display:flex;justify-content:space-between;font-size:10px;font-weight:900;color:var(--brass-bright);letter-spacing:0.04em;">
        <span>HOW REDDIT SURVIVED TODAY</span>
        <span style="color:var(--text-muted)">${state.community.totalPlayers} Outlaws</span>
      </div>
      <div class="survival-bars">
        <div class="surv-row">
          <span>R1 Sundown</span>
          <div class="surv-track"><div class="surv-fill" style="width:${rPcts[0]}%"></div></div>
          <strong>${rPcts[0]}%</strong>
        </div>
        <div class="surv-row">
          <span>R2 Midnight</span>
          <div class="surv-track"><div class="surv-fill" style="width:${rPcts[1]}%"></div></div>
          <strong>${rPcts[1]}%</strong>
        </div>
        <div class="surv-row">
          <span>R3 Boss</span>
          <div class="surv-track"><div class="surv-fill is-boss-bar" style="width:${rPcts[2]}%"></div></div>
          <strong>${rPcts[2]}%</strong>
        </div>
      </div>
    </div>
  `;

  const trailRows: string[] = [];
  let totalWaysPossible = 0;
  let totalWaysFound = 0;
  for (let rIdx = 0; rIdx < 3; rIdx++) {
    const spec = state.shootout.rounds[rIdx]!;
    const rRes = state.completedRounds[rIdx];
    const ledger = state.community.cutLedger?.[rIdx] ?? { counts: {}, discoverers: {} };
    const foundMasks = new Set(Object.keys(ledger.discoverers));
    if (rRes && rRes.winner === 'cowboy') {
      foundMasks.add(String(rRes.mask));
    }
    const foundCount = Math.min(spec.winMaskCount, foundMasks.size);
    totalWaysPossible += spec.winMaskCount;
    totalWaysFound += foundCount;

    const rLabel = rIdx === 2 ? 'R3 Boss' : `R${rIdx + 1} ${spec.title}`;
    if (rRes && rRes.winner === 'cowboy') {
      const mKey = String(rRes.mask);
      const totalRoundWins = Math.max(
        1,
        Object.values(ledger.counts).reduce((a, b) => a + b, 0) || 1,
      );
      const myMaskCount = Math.max(1, ledger.counts[mKey] ?? 1);
      const rarityPct = Math.max(1, Math.min(100, Math.round((myMaskCount / totalRoundWins) * 100)));
      const pioneer = ledger.discoverers[mKey];
      const isMePioneer =
        state.newlyDiscoveredRounds.includes(rIdx + 1) ||
        (Boolean(pioneer) && pioneer === state.user.username);
      const pioneerTag = isMePioneer
        ? `<strong style="color:var(--win-green)">★ 1st found by you!</strong>`
        : pioneer
          ? `1st by <strong>u/${escapeHtml(pioneer)}</strong>`
          : `Uncharted cut`;
      const rarityTag =
        myMaskCount === 1 && totalRoundWins > 1
          ? `<span style="color:var(--win-green);font-weight:800;">💎 Unique (1/${totalRoundWins})</span>`
          : rarityPct <= 35 && totalRoundWins >= 3
            ? `<span style="color:var(--brass-bright);font-weight:800;">💎 Rare (${rarityPct}%)</span>`
            : `<span style="color:var(--text-muted);">${rarityPct}% of wins</span>`;
      trailRows.push(`
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:10.5px;">
          <span><strong>${escapeHtml(rLabel)}</strong> (${foundCount}/${spec.winMaskCount} ways): ${pioneerTag}</span>
          ${rarityTag}
        </div>
      `);
    } else {
      trailRows.push(`
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:10.5px;color:var(--text-muted);">
          <span><strong>${escapeHtml(rLabel)}:</strong> ${foundCount}/${spec.winMaskCount} winning cuts found by Reddit</span>
          <span>Tap Replay to hunt</span>
        </div>
      `);
    }
  }

  const trailblazerHtml = `
    <div class="survival-box" aria-label="Winning Cuts Discovered and Rarity">
      <div style="display:flex;justify-content:space-between;font-size:10px;font-weight:900;color:var(--win-green);letter-spacing:0.04em;">
        <span>🗺️ WINNING CUTS DISCOVERED &amp; RARITY</span>
        <span style="color:var(--text-muted)">${totalWaysFound}/${totalWaysPossible} Ways Found</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:3px;">
        ${trailRows.join('')}
      </div>
    </div>
  `;
  const lostAny =
    wins < 2 && state.user.loggedIn && !state.user.tombstonePlaced && !state.practiceMode;
  const tombstonePickerHtml = lostAny
    ? `
      <div class="faction-bar-wrap">
        <div style="font-size:11px;font-weight:800;margin-bottom:5px;color:var(--loss-red);">🪦 Carve Your Boot Hill Tombstone (Shows on Feed):</div>
        <div class="epitaph-grid">
          ${EPITAPH_PRESETS.map(
            (ep) =>
              `<button type="button" class="secondary-btn" data-epitaph="${ep.id}" style="font-size:10.5px;padding:6px;">"${escapeHtml(ep.text)}"</button>`,
          ).join('')}
        </div>
      </div>
    `
    : '';

  const hasNote = state.receiptNoteDraft.trim().length > 0;
  const authOrCommentBtn = !state.user.loggedIn
    ? `<button type="button" class="primary-btn" data-action="login-prompt">🔑 LOG IN TO SAVE STREAK & BOUNTY RP</button>`
    : `
      ${
        state.user.commentPosted
          ? ''
          : `<input
              id="receipt-note-input"
              class="code-input"
              style="text-transform:none;font-family:var(--font-ui);font-weight:600;font-size:11.5px;"
              type="text"
              maxlength="120"
              placeholder="Add your take on today's cut (optional)..."
              aria-label="Optional comment to include with your score receipt"
              value="${escapeHtml(state.receiptNoteDraft)}"
            >`
      }
      <button type="button" class="primary-btn" data-action="post-receipt" ${state.user.commentPosted || state.busyAction === 'receipt' ? 'disabled' : ''}>
        ${
          state.user.commentPosted
            ? '✓ RECEIPT POSTED TO COMMENTS'
            : hasNote
              ? '💬 POST COMMENT + RECEIPT'
              : '💬 POST SCORE TO PINNED THREAD'
        }
      </button>
    `;

  return `
    <div class="standoff-banner" role="img" aria-label="High Noon Showdown">
      <span style="font-size:11px;font-weight:900;letter-spacing:0.05em;color:var(--brass-bright);text-transform:uppercase;">
        #${String(state.shootout.editionNumber).padStart(3, '0')} · ${escapeHtml(state.shootout.difficultyLabel)}
      </span>
      <span style="font-size:11px;font-weight:800;color:#f6ead4;">
        ${wins}/3 Deals · ${goldenCuts}/3 ★ Par Cuts
      </span>
    </div>

    <section class="result-card" aria-label="Daily Shootout Result">
      <div class="result-hero">
        <div style="font-size:11px;font-weight:800;color:var(--text-muted);letter-spacing:0.06em;">
          BOOT HILL DAILY #${String(state.shootout.editionNumber).padStart(3, '0')} ${
            state.archiveMode
              ? '(YESTERDAY ARCHIVE)'
              : state.practiceMode
                ? '(PRACTICE REPLAY)'
                : ''
          }
        </div>
        <div class="rank-tier">${tier}</div>
        <div style="font-size:12px;color:var(--text-muted);">${wins}/3 Deals Won · ${goldenCuts} Golden Par Cut${goldenCuts === 1 ? '' : 's'}</div>
      </div>

      <div class="stat-grid">
        <div class="stat-cell">
          <div class="stat-val">${totalScore}</div>
          <div class="stat-lbl">Par ${totalPar}</div>
        </div>
        <div class="stat-cell">
          <div class="stat-val">${state.rankedRank ? `#${state.rankedRank}` : '—'}</div>
          <div class="stat-lbl">Rank Today</div>
        </div>
        <div class="stat-cell">
          <div class="stat-val">${beatBossPct}%</div>
          <div class="stat-lbl">Players Beat Boss</div>
        </div>
        <div class="stat-cell">
          <div class="stat-val">🔥 ${Math.max(state.user.streak, wins >= 2 ? 1 : 0)}</div>
          <div class="stat-lbl">Day Streak</div>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:4px;padding:7px 9px;border-radius:8px;background:rgba(0,0,0,0.28);">
        ${roundRecapRows}
      </div>

      ${survivalFunnelHtml}

      ${trailblazerHtml}

      ${firstGoldenHtml}

      <button type="button" class="primary-btn" data-mode="vs">⚔️ DUEL REAL REDDITORS IN VS ARENA →</button>

      <div class="faction-bar-wrap">
        <div class="faction-split-labels">
          <span style="color:var(--you-glow)">🤠 Posse ${cowboyPct}%</span>
          <span style="color:#d8b4fe">🧙 Coven ${100 - cowboyPct}%</span>
        </div>
        <div class="faction-track">
          <div class="faction-fill-cowboy" style="width:${cowboyPct}%"></div>
        </div>
        <div class="faction-pick-row" style="margin-top:6px;">
          <button type="button" class="secondary-btn faction-btn ${state.faction === 'cowboy' ? 'selected' : ''}" data-faction="cowboy">🤠 Pledge Cowboys</button>
          <button type="button" class="secondary-btn faction-btn ${state.faction === 'wizard' ? 'selected' : ''}" data-faction="wizard">🧙 Pledge Wizards</button>
        </div>
      </div>

      ${tombstonePickerHtml}

      ${authOrCommentBtn}

      <div class="cta-grid">
        <button type="button" class="secondary-btn" data-action="copy-receipt">📋 Copy Receipt</button>
        <button type="button" class="secondary-btn" data-action="practice-replay">🔄 Replay #${String(state.shootout.editionNumber).padStart(3, '0')}</button>
      </div>
      <button type="button" class="secondary-btn" data-action="toggle-yesterday" style="width:100%;">
        ${
          state.archiveMode
            ? '📅 Return to Today’s Live Shootout →'
            : `📅 Play Yesterday’s Archive Deal (#${String(Math.max(1, state.shootout.editionNumber - 1)).padStart(3, '0')}) — Unranked`
        }
      </button>
    </section>
  `;
}

function renderVsLobby(): string {
  const prof = state.vsLobby.profile;
  const arch = getArchetype(prof.equippedArchetype, state.faction);
  const activeCode = prof.latestGauntletCode;

  const gauntletRows = state.vsLobby.gauntlets
    .map((g) => {
      const gArch = getArchetype(g.archetypeId, g.faction);
      const isSelf = state.user.username && g.challengerUsername === state.user.username;
      const displayUser = g.isStarter
        ? escapeHtml(g.challengerUsername)
        : `u/${escapeHtml(g.challengerUsername)}`;
      const badgeHtml = g.isStarter
        ? `<span style="font-size:9px;color:var(--text-muted)">#${g.code}</span>`
        : `<span class="redditor-pill">REDDITOR #${escapeHtml(g.code)}</span>`;
      return `
        <div class="gauntlet-card ${g.isStarter ? '' : 'is-redditor'}">
          <div style="display:flex;align-items:center;gap:7px;min-width:0;">
            <div class="fighter-avatar-wrap">
              ${renderFighterPortraitSvg(g.faction, gArch.crest, false)}
            </div>
            <div style="min-width:0;">
              <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                <strong style="font-size:12px;color:#fff5df;">${displayUser}</strong>
                ${badgeHtml}
              </div>
              <div style="font-size:10.5px;color:var(--brass-bright);font-weight:700;">
                ${escapeHtml(g.title)} · ${g.rating} RP · ${g.wins}W-${g.losses}L
              </div>
              <div style="font-size:10px;color:var(--text-muted);font-style:italic;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:210px;">
                "${escapeHtml(g.taunt)}"
              </div>
            </div>
          </div>
          <button
            type="button"
            class="secondary-btn"
            data-duel-code="${escapeHtml(g.code)}"
            style="flex-shrink:0;border-color:var(--brass-bright);color:var(--brass-bright);"
          >⚔️ ${isSelf ? 'Spar' : 'Duel'}</button>
        </div>
      `;
    })
    .join('');

  const feedRows =
    state.vsLobby.feed.length > 0
      ? state.vsLobby.feed
          .slice(0, 4)
          .map((f) => {
            const wIcon = f.winnerFaction === 'cowboy' ? '🤠' : '🧙';
            const stolenTag = f.stoleTitle ? ` · 👑 Stole "${escapeHtml(f.stoleTitle)}"` : '';
            return `<div>⚔️ ${wIcon} <strong>${escapeHtml(f.winnerName)}</strong> beat <strong>${escapeHtml(f.loserName)}</strong> (${escapeHtml(f.scoreLine)}) via <em>${escapeHtml(f.finisherAttack)}</em>${stolenTag}</div>`;
          })
          .join('')
      : `<div>⚔️ Pick any Redditor below (or enter a #CODE from the comments) to start an animated Best-of-3 Saloon Duel!</div>`;

  const myCodeHtml = activeCode
    ? `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 8px;border-radius:8px;background:rgba(245,185,66,0.12);border:1px solid rgba(245,185,66,0.4);font-size:11px;">
        <span>📣 Your Live Gauntlet: <strong style="color:var(--brass-bright)">#${escapeHtml(activeCode)}</strong></span>
        <button type="button" class="secondary-btn" data-post-code="${escapeHtml(activeCode)}" style="padding:4px 8px;font-size:10.5px;">
          ${state.vsCommentedCodes[activeCode] ? '✓ Posted' : '💬 Post #CODE to Thread'}
        </button>
      </div>
    `
    : '';

  return `
    <section class="vs-panel" aria-label="VS Redditor Saloon Arena">
      <div class="dossier-strip">
        <div style="display:flex;align-items:center;gap:7px;min-width:0;">
          <div class="fighter-avatar-wrap">
            ${renderFighterPortraitSvg(arch.faction, arch.crest, false)}
          </div>
          <div style="min-width:0;">
            <div style="font-size:12px;font-weight:900;color:#fff5df;">
              ${escapeHtml(arch.name)} · <span style="color:var(--brass-bright)">${prof.rating} RP</span>
            </div>
            <div style="font-size:10.5px;color:var(--text-muted);">
              👑 ${escapeHtml(prof.currentTitle)} · ${prof.vsWins}W-${prof.vsLosses}L
            </div>
          </div>
        </div>
        <button type="button" class="secondary-btn" data-mode="loadout" style="padding:5px 8px;font-size:10.5px;">🏅 Swap Fighter</button>
      </div>

      ${myCodeHtml}

      <div class="code-lookup-row">
        <button type="button" class="primary-btn" data-action="vs-quick" style="padding:8px 10px;font-size:12px;">
          ⚡ QUICK DUEL REDDITOR
        </button>
        <div class="code-form-inline">
          <input
            id="vs-code-input"
            class="code-input"
            type="text"
            maxlength="6"
            placeholder="#CODE"
            aria-label="Enter 4-character gauntlet code"
            value="${escapeHtml(state.vsCodeDraft)}"
          >
          <button type="button" class="secondary-btn" data-action="vs-code-go">Go</button>
        </div>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;font-weight:800;color:var(--brass-bright);">
        <span>OPEN SALOON GAUNTLETS (ZERO QUEUE WAIT)</span>
        <button type="button" class="secondary-btn" data-action="vs-throw-fresh" style="padding:3px 7px;font-size:10px;">+ Set New Trap</button>
      </div>

      <div class="gauntlet-list">
        ${gauntletRows}
      </div>

      <div class="killfeed-box" aria-live="polite">
        <strong style="color:var(--brass-bright);font-size:10px;letter-spacing:0.04em;">LIVE SALOON KILL-FEED</strong>
        ${feedRows}
      </div>
    </section>
  `;
}

function renderVsSummary(): string {
  const res = state.vsLastSummary;
  const foe = state.vsTarget;
  const youWins = state.vsCompletedRounds.filter((r) => r.winner === 'cowboy').length;
  const foeWins = state.vsCompletedRounds.filter((r) => r.winner === 'wizard').length;
  const won = youWins > foeWins;
  const tied = youWins === foeWins;

  const delta = res?.ratingDelta ?? 0;
  const deltaText = delta >= 0 ? `+${delta} RP` : `${delta} RP`;
  const afterRp = res?.ratingAfter ?? state.vsLobby.profile.rating;

  const stoleBanner = res?.stoleTitle
    ? `<div class="verdict-banner is-win" style="font-size:12px;">👑 <strong>TITLE STOLEN!</strong> You claimed <strong>"${escapeHtml(res.stoleTitle)}"</strong>!</div>`
    : '';

  const unlockBanner =
    res && res.newlyUnlockedArchetypes.length > 0
      ? `<div class="verdict-banner is-win" style="font-size:12px;">🔓 <strong>NEW FIGHTER UNLOCKED:</strong> ${res.newlyUnlockedArchetypes
          .map((id) => escapeHtml(getArchetype(id).name))
          .join(' & ')}!</div>`
      : '';

  const minted = res?.publishedGauntlet;
  const shareBox = minted
    ? `
      <div class="faction-bar-wrap" style="text-align:center;">
        <div style="font-size:11.5px;font-weight:800;color:var(--brass-bright);margin-bottom:5px;">
          ⚔️ Your 3-Hand Gauntlet is Live: <strong>#${escapeHtml(minted.code)}</strong>
        </div>
        <div class="cta-grid">
          <button
            type="button"
            class="primary-btn"
            data-post-code="${escapeHtml(minted.code)}"
            style="font-size:11.5px;padding:8px;"
            ${state.vsCommentedCodes[minted.code] ? 'disabled' : ''}
          >${state.vsCommentedCodes[minted.code] ? '✓ Posted to Thread' : `💬 Post #${escapeHtml(minted.code)} Challenge`}</button>
          <button type="button" class="secondary-btn" data-copy-code="${escapeHtml(minted.code)}">📋 Copy #${escapeHtml(minted.code)}</button>
        </div>
      </div>
    `
    : !state.user.loggedIn
      ? `<button type="button" class="primary-btn" data-action="login-prompt">🔑 LOG IN TO SAVE ${afterRp} RP & POST YOUR GAUNTLET</button>`
      : '';

  const roundRows = state.vsCompletedRounds
    .map((r) => {
      const icon = r.winner === 'cowboy' ? '🟩' : r.winner === 'draw' ? '⬜' : '🟥';
      const atk = r.attack ? ` · <em>${escapeHtml(r.attack.name)}</em>` : '';
      return `<div style="font-size:11.5px;display:flex;justify-content:space-between;gap:6px;">
        <span>${icon} <strong>R${r.round}:</strong> ${escapeHtml(r.youLabel)} vs ${escapeHtml(r.foeLabel)}${atk}</span>
        <strong style="color:var(--brass-bright)">+${r.score}</strong>
      </div>`;
    })
    .join('');

  return `
    <section class="result-card" aria-label="VS Duel Result">
      <div class="result-hero">
        <div style="font-size:11px;font-weight:800;color:var(--text-muted);letter-spacing:0.06em;">
          SALOON VS DUEL · VS ${escapeHtml(foe?.challengerUsername ?? 'Rival')}
        </div>
        <div class="rank-tier" style="color:${won ? 'var(--win-green)' : tied ? 'var(--brass-bright)' : 'var(--loss-red)'}">
          ${won ? '⚔️ DUEL VICTORY!' : tied ? '⚔️ MEXICAN STANDOFF!' : '💀 OUT-DRAWN!'}
        </div>
        <div style="font-size:12.5px;font-weight:800;color:#fff5df;">
          ${youWins}–${foeWins} Deals · Bounty Rating: <span style="color:var(--brass-bright)">${afterRp} RP (${deltaText})</span>
        </div>
      </div>

      ${stoleBanner}
      ${unlockBanner}

      <div style="display:flex;flex-direction:column;gap:4px;padding:7px 9px;border-radius:8px;background:rgba(0,0,0,0.28);">
        ${roundRows}
      </div>

      ${shareBox}

      <div class="cta-grid">
        <button type="button" class="primary-btn" data-action="vs-back-lobby">⚔️ Fight Next Redditor</button>
        <button type="button" class="secondary-btn" data-duel-code="${escapeHtml(foe?.code ?? 'B1LY')}">🔄 Rematch</button>
      </div>
    </section>
  `;
}

function renderLoadoutPanel(): string {
  const prof = state.vsLobby.profile;
  const cardsHtml = ARCHETYPES.map((a) => {
    const unlocked = prof.unlockedArchetypes.includes(a.id);
    const equipped = prof.equippedArchetype === a.id;
    const cls = [
      'arch-card',
      equipped ? 'is-equipped' : '',
      !unlocked ? 'is-locked' : '',
    ]
      .filter(Boolean)
      .join(' ');
    const actionBtn = equipped
      ? `<span style="font-size:10px;font-weight:900;color:var(--brass-bright);">✓ EQUIPPED</span>`
      : unlocked
        ? `<button type="button" class="secondary-btn" data-equip-arch="${a.id}" style="padding:4px 8px;font-size:10.5px;">Equip Fighter</button>`
        : `<span style="font-size:9.5px;color:var(--text-muted);">🔒 ${escapeHtml(a.unlockHint)}</span>`;

    return `
      <div class="${cls}">
        <div style="display:flex;align-items:center;gap:6px;">
          <div class="fighter-avatar-wrap">
            ${renderFighterPortraitSvg(a.faction, a.crest, false)}
          </div>
          <div style="min-width:0;">
            <div style="font-size:11.5px;font-weight:900;color:#fff5df;">${escapeHtml(a.name)}</div>
            <div style="font-size:9.5px;color:var(--brass-bright);font-weight:700;">${escapeHtml(a.weapon)}</div>
          </div>
        </div>
        <div style="font-size:10px;color:var(--text-muted);line-height:1.25;">${escapeHtml(a.tagline)}</div>
        <div>${actionBtn}</div>
      </div>
    `;
  }).join('');

  return `
    <section class="loadout-panel" aria-label="Outlaw Dossier and Fighter Loadout">
      <div class="dossier-strip">
        <div>
          <div style="font-size:13px;font-weight:900;color:var(--brass-bright);">👑 ${escapeHtml(prof.currentTitle)}</div>
          <div style="font-size:11px;color:var(--text-muted);">
            ${prof.rating} RP · ${prof.vsWins}W-${prof.vsLosses}L VS · ${prof.totalGoldenCuts} ★ Golden Cuts
          </div>
        </div>
        <button type="button" class="secondary-btn" data-mode="vs" style="padding:5px 9px;font-size:11px;">⚔️ Enter VS →</button>
      </div>

      <div style="font-size:11px;font-weight:800;color:var(--brass-bright);">
        UNLOCKABLE COWBOYS & WIZARDS (${prof.unlockedArchetypes.length}/${ARCHETYPES.length})
      </div>

      <div class="arch-grid">
        ${cardsHtml}
      </div>
    </section>
  `;
}

function renderHelpModal(): string {
  if (!state.showHelp) return '';
  return `
    <div class="modal-backdrop" data-action="close-help">
      <div class="modal-sheet" role="dialog" aria-label="How to Play Boot Hill Daily">
        <h3 style="margin:0 0 8px;color:var(--brass-bright);">How Dead Man's Cut Works</h3>
        <p style="margin:0 0 8px;"><strong>1. Shared Saloon Rail:</strong> You draw first, and your rival draws right behind you from the <strong>8 visible cards on the Saloon Rail</strong>. Tossing an extra card shifts which rail cards slide into their hand!</p>
        <p style="margin:0 0 8px;"><strong>2. Turn-Based Showdown:</strong> Winning a hand fires a hand-scaled signature attack (<em>Quickdraw, Powder Blast, Gatling Sweep, Arcane Bolt, Rune Cannon, Hellfire</em>) and knocks off 1 Rival Heart.</p>
        <p style="margin:0 0 12px;"><strong>3. Daily + VS Redditor Arena:</strong> Play Today's 3-Deal Daily Shootout for the daily leaderboard, then jump into <strong>⚔️ VS</strong> to duel real Redditors' recorded 3-hand Gauntlets, climb Bounty RP, steal Wanted Titles, and unlock all 8 fighters!</p>
        <button type="button" class="primary-btn" data-action="close-help">BACK TO THE SALOON</button>
      </div>
    </div>
  `;
}

function render(): void {
  document.body.classList.toggle('crt-mode', state.crtMode);
  const isCompactTopAlign =
    state.activeMode === 'loadout' ||
    (state.activeMode === 'daily' && state.phase === 'summary') ||
    (state.activeMode === 'vs' && (state.vsPhase === 'lobby' || state.vsPhase === 'summary'));
  rootEl.classList.toggle('summary-layout', isCompactTopAlign);

  let bodyHtml: string;
  if (state.activeMode === 'loadout') {
    bodyHtml = renderLoadoutPanel();
  } else if (state.activeMode === 'vs') {
    if (state.vsPhase === 'lobby') bodyHtml = renderVsLobby();
    else if (state.vsPhase === 'summary') bodyHtml = renderVsSummary();
    else bodyHtml = renderActiveDuelTable();
  } else {
    bodyHtml = state.phase === 'summary' ? renderDailySummaryCard() : renderActiveDuelTable();
  }

  rootEl.innerHTML = `${renderTopBar()}${bodyHtml}${renderHelpModal()}`;

  const codeInput = document.getElementById('vs-code-input') as HTMLInputElement | null;
  if (codeInput) {
    codeInput.addEventListener('input', () => {
      state.vsCodeDraft = codeInput.value;
    });
    codeInput.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        void handleLookupCodeAndDuel();
      }
    });
  }

  const noteInput = document.getElementById('receipt-note-input') as HTMLInputElement | null;
  if (noteInput) {
    noteInput.addEventListener('input', () => {
      const prevHad = state.receiptNoteDraft.trim().length > 0;
      state.receiptNoteDraft = noteInput.value;
      const nextHas = state.receiptNoteDraft.trim().length > 0;
      if (prevHad !== nextHas) {
        const btn = rootEl.querySelector<HTMLButtonElement>('[data-action="post-receipt"]');
        if (btn) {
          btn.textContent = nextHas
            ? '💬 POST COMMENT + RECEIPT'
            : '💬 POST SCORE TO PINNED THREAD';
        }
      }
    });
  }
}

async function refreshVsLobby(): Promise<void> {
  try {
    const res = await fetch(apiUrl('/api/vs/lobby'));
    if (!res.ok) return;
    const lobby = (await res.json()) as VsLobbyResponse;
    state.vsLobby = lobby;
    render();
  } catch {
    // offline fallback uses starter gauntlets
  }
}

async function syncDailySubmissionToServer(): Promise<void> {
  const masks: [number, number, number] = [
    state.completedRounds[0]!.mask,
    state.completedRounds[1]!.mask,
    state.completedRounds[2]!.mask,
  ];
  saveGuestRun(state.shootout.dateUtc, state.faction, masks);
  if (state.practiceMode) return;

  try {
    const res = await fetch(apiUrl('/api/submit'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dateUtc: state.shootout.dateUtc,
        faction: state.faction,
        masks,
      }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as SubmitShootoutResponse;
    state.community = data.community;
    state.user = data.user;
    state.claimedFirstGolden = data.claimedFirstGolden;
    state.newlyDiscoveredRounds = data.newlyDiscoveredRounds ?? [];
    state.rankedRank = data.record.rank;
    state.rankedPercentile = data.record.percentile;
    render();
    void refreshVsLobby();
  } catch {
    // Offline fallback keeps local summary intact
  }
}

async function syncVsDuelToServer(): Promise<void> {
  if (!state.vsTarget) return;
  const masks: [number, number, number] = [
    state.vsCompletedRounds[0]!.mask,
    state.vsCompletedRounds[1]!.mask,
    state.vsCompletedRounds[2]!.mask,
  ];

  if (state.vsIsFreshThrow && state.user.loggedIn) {
    try {
      const res = await fetch(apiUrl('/api/vs/throw'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          faction: state.faction,
          archetypeId: state.vsLobby.profile.equippedArchetype,
          seeds: state.vsTarget.seeds,
          challengerSeat: state.vsTarget.challengerSeat === 'even' ? 'odd' : 'even',
          masks,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          ok: boolean;
          gauntlet: VsGauntletPublic | null;
          lobby: VsLobbyResponse;
        };
        state.vsLobby = data.lobby;
        if (data.gauntlet) {
          toast(`New Gauntlet #${data.gauntlet.code} armed on the Saloon Board!`);
        }
      }
    } catch {
      // ignore
    }
  }

  try {
    const res = await fetch(apiUrl('/api/vs/submit'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: state.vsTarget.code,
        faction: state.faction,
        archetypeId: state.vsLobby.profile.equippedArchetype,
        masks,
      }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as SubmitVsDuelResponse;
    state.vsLastSummary = data;
    state.vsLobby = data.lobby;
    render();
  } catch {
    // offline fallback keeps local VS summary intact
  }
}

function finishTurnAnimationImmediately(): void {
  clearAnimTimers();
  if (state.animPhase === 'idle') return;
  state.animPhase = 'idle';
  const isVs = state.activeMode === 'vs';
  const latest = isVs
    ? state.vsCompletedRounds[state.vsRoundIndex]
    : state.completedRounds[state.roundIndex];
  if (isVs) state.vsPhase = 'round_reveal';
  else state.phase = 'round_reveal';

  if (latest) {
    if (latest.winner === 'cowboy') sound.winSting(latest.isGoldenCut);
    else if (latest.winner === 'wizard') sound.lossSting();
  }
  render();
}

function startTurnChoreography(result: RoundPlayResult, attack: SignatureAttack | null): void {
  clearAnimTimers();
  state.pendingAttack = attack;
  state.whatIfMask = null;

  if (prefersReducedMotion()) {
    state.animPhase = 'idle';
    if (state.activeMode === 'vs') state.vsPhase = 'round_reveal';
    else state.phase = 'round_reveal';
    if (result.winner === 'cowboy') sound.winSting(result.isGoldenCut);
    else if (result.winner === 'wizard') sound.lossSting();
    render();
    return;
  }

  // Beat 1: Your Toss & Rail Pull (0..500ms)
  state.animPhase = 'you_draw';
  state.youAnimSubBeat = result.indices.length > 0 ? 'tossing' : 'pulled';
  sound.drawSlide();
  render();

  if (result.indices.length > 0) {
    animTimers.push(
      setTimeout(() => {
        state.youAnimSubBeat = 'pulled';
        render();
      }, 210),
    );
  }

  // Beat 2: Rival's Toss & Shifted Rail Pull (500..1000ms)
  animTimers.push(
    setTimeout(() => {
      state.animPhase = 'foe_draw';
      sound.foeDraw();
      render();
    }, 500),
  );

  // Beat 3: Staggered 3D Showdown Flip & Signature Attack Clash (1000..1760ms)
  animTimers.push(
    setTimeout(() => {
      state.animPhase = 'clash';
      sound.cardFlip();
      if (attack) {
        animTimers.push(
          setTimeout(() => {
            sound.attackSfx(attack.vfx);
            sound.heartHit();
          }, 120),
        );
      }
      render();
    }, 1000),
  );

  // Settle into interactive Round Reveal + What-If Scrubber
  animTimers.push(
    setTimeout(() => {
      finishTurnAnimationImmediately();
    }, 1760),
  );
}

function handleToggleCard(idx: number): void {
  if (state.animPhase !== 'idle') return;
  const isVs = state.activeMode === 'vs';
  if (isVs && state.vsPhase !== 'playing') return;
  if (!isVs && (state.activeMode !== 'daily' || state.phase !== 'playing')) return;

  if (!journeyStarted) {
    journeyStarted = true;
    journeys.start();
  }
  state.hasTappedCard = true;
  const current = isVs ? state.vsMarked : state.marked;
  const set = new Set(current);
  const selecting = !set.has(idx);
  if (selecting) set.add(idx);
  else set.delete(idx);
  const next = [...set].sort((a, b) => a - b);
  if (isVs) state.vsMarked = next;
  else state.marked = next;
  sound.cardTap(selecting);
  render();
}

function handleSubmitDraw(): void {
  if (state.animPhase !== 'idle') return;
  if (!journeyStarted) {
    journeyStarted = true;
    journeys.start();
  }

  if (state.activeMode === 'vs') {
    if (state.vsPhase !== 'playing' || !state.vsTarget) return;
    const g = state.vsTarget;
    const idx = state.vsRoundIndex;
    const youArch = getArchetype(state.vsLobby.profile.equippedArchetype, state.faction);
    const vsRound = evaluateVsRound({
      round: (idx + 1) as 1 | 2 | 3,
      seed: g.seeds[idx]!,
      challengerSeat: g.challengerSeat,
      challengerMask: g.challengerMasks[idx]!,
      challengerName: g.challengerUsername,
      youFaction: youArch.faction,
      foeFaction: g.faction,
      discardIndices: state.vsMarked,
    });
    state.vsCompletedRounds[idx] = vsRound;
    journeys.interact('vs_round_complete', String(idx + 1));
    startTurnChoreography(vsRound, vsRound.attack);
    return;
  }

  if (state.phase !== 'playing') return;
  const spec = state.shootout.rounds[state.roundIndex]!;
  const result = evaluateRoundPlay(spec, state.marked);
  state.completedRounds[state.roundIndex] = result;
  journeys.roundComplete(spec.round);

  const youArch = getArchetype(state.vsLobby.profile.equippedArchetype, state.faction);
  const foeFaction: Faction = spec.isBossRound ? state.community.boss.faction : 'wizard';
  const resultEvalCat = evaluateHand(
    result.winner === 'cowboy' ? result.youFinal : result.foeFinal,
  ).category;
  const attack =
    result.winner === 'cowboy'
      ? resolveShowdownAttack(youArch.faction, resultEvalCat, result.isGoldenCut)
      : result.winner === 'wizard'
        ? resolveShowdownAttack(foeFaction, resultEvalCat, resultEvalCat >= 4)
        : null;

  startTurnChoreography(result, attack);
}

function handleNextRound(): void {
  if (state.animPhase !== 'idle') {
    finishTurnAnimationImmediately();
    return;
  }
  state.whatIfMask = null;
  state.pendingAttack = null;

  if (state.activeMode === 'vs') {
    if (state.vsPhase !== 'round_reveal') return;
    if (state.vsRoundIndex < 2) {
      state.vsRoundIndex = (state.vsRoundIndex + 1) as 0 | 1 | 2;
      state.vsMarked = [];
      state.vsPhase = 'playing';
      render();
    } else {
      state.vsPhase = 'summary';
      render();
      void syncVsDuelToServer();
    }
    return;
  }

  if (state.phase !== 'round_reveal') return;
  if (state.roundIndex < 2) {
    state.roundIndex = (state.roundIndex + 1) as 0 | 1 | 2;
    state.marked = [];
    state.phase = 'playing';
    render();
  } else {
    state.phase = 'summary';
    const wins = state.completedRounds.filter((r) => r.winner === 'cowboy').length;
    const totalScore = state.completedRounds.reduce((s, r) => s + r.score, 0);
    journeys.finish(wins >= 2, totalScore);
    render();
    void syncDailySubmissionToServer();
  }
}

function startVsMatchAgainst(gauntlet: VsGauntletPublic, isFreshThrow = false): void {
  clearAnimTimers();
  state.activeMode = 'vs';
  state.vsTarget = gauntlet;
  state.vsIsFreshThrow = isFreshThrow;
  state.vsRoundIndex = 0;
  state.vsMarked = [];
  state.vsCompletedRounds = [];
  state.vsLastSummary = null;
  state.whatIfMask = null;
  state.pendingAttack = null;
  state.animPhase = 'idle';
  state.vsPhase = 'playing';
  journeys.interact('vs_duel_start', gauntlet.code);
  render();
}

async function handleLookupCodeAndDuel(): Promise<void> {
  const clean = normalizeGauntletCode(state.vsCodeDraft);
  if (!clean) {
    toast('Enter a 4-character #CODE first!');
    return;
  }
  const localMatch = state.vsLobby.gauntlets.find((g) => g.code === clean);
  if (localMatch) {
    startVsMatchAgainst(localMatch, false);
    return;
  }
  try {
    const res = await fetch(apiUrl(`/api/vs/gauntlet/${encodeURIComponent(clean)}`));
    if (res.ok) {
      const data = (await res.json()) as { gauntlet: VsGauntletPublic };
      startVsMatchAgainst(data.gauntlet, false);
      return;
    }
  } catch {
    // fall through
  }
  toast(`Challenge code #${clean} not found.`);
}

function handleQuickVsDuel(): void {
  const pool = state.vsLobby.gauntlets.filter(
    (g) => !state.user.username || g.challengerUsername !== state.user.username,
  );
  const picked = pool[0] ?? state.vsLobby.gauntlets[0]!;
  startVsMatchAgainst(picked, false);
}

function handleThrowFreshTrap(): void {
  const base = buildStarterGauntlets()[1]!;
  const freshSeeds = createGauntletSeeds(`trap:${Date.now()}`);
  startVsMatchAgainst(
    {
      ...toPublicGauntlet(base),
      seeds: freshSeeds,
      challengerUsername: 'Saloon_Trap_Setter',
      title: 'Setting Your Gauntlet',
    },
    true,
  );
}

async function handlePostGauntletCode(code: string): Promise<void> {
  if (!state.user.loggedIn) {
    promptRedditLogin();
    return;
  }
  if (state.busyAction) return;
  state.busyAction = 'vs_comment';
  render();
  try {
    const res = await fetch(apiUrl('/api/vs/comment-gauntlet'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    const data = (await res.json()) as { ok?: boolean; message?: string };
    if (data.ok) {
      state.vsCommentedCodes[code] = true;
      toast(`Posted Challenge #${code} to the Reddit comments!`);
    } else {
      toast(data.message ?? 'Could not post challenge right now.');
    }
  } catch {
    toast(`Copied #${code}!`);
  } finally {
    state.busyAction = null;
    render();
  }
}

async function handleEquipArchetype(archetypeId: string): Promise<void> {
  const arch = getArchetype(archetypeId, state.faction);
  state.faction = arch.faction;
  state.vsLobby.profile.equippedArchetype = arch.id;
  sound.cardTap(true);
  render();
  try {
    const res = await fetch(apiUrl('/api/profile/equip'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ archetypeId: arch.id }),
    });
    if (res.ok) {
      const data = (await res.json()) as { ok: boolean; profile: DuelProfile };
      state.vsLobby.profile = data.profile;
      toast(`Equipped ${arch.name} (${arch.weapon})!`);
      render();
    }
  } catch {
    toast(`Equipped ${arch.name}!`);
  }
}

async function handlePostReceipt(): Promise<void> {
  if (state.busyAction) return;
  state.busyAction = 'receipt';
  render();
  journeys.interact('comment');
  try {
    const receipt = formatShareReceipt({
      editionNumber: state.shootout.editionNumber,
      dateUtc: state.shootout.dateUtc,
      faction: state.faction,
      rounds: state.completedRounds,
      streak: Math.max(1, state.user.streak),
    });
    const res = await fetch(apiUrl('/api/comment-receipt'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dateUtc: state.shootout.dateUtc,
        text: receipt,
        userNote: state.receiptNoteDraft,
      }),
    });
    const payload = (await res.json()) as {
      ok?: boolean;
      threadedUnderSticky?: boolean;
      message?: string;
    };
    if (payload.ok) {
      state.user.commentPosted = true;
      toast(
        payload.threadedUnderSticky
          ? 'Score posted under today’s pinned score thread!'
          : 'Comment + receipt posted to the thread!',
      );
    } else {
      toast(payload.message ?? 'Could not post comment right now.');
    }
  } catch {
    toast('Copied receipt locally!');
  } finally {
    state.busyAction = null;
    render();
  }
}

async function handlePledgeFaction(faction: Faction): Promise<void> {
  state.faction = faction;
  try {
    localStorage.setItem('bhd_faction', faction);
  } catch {
    // ignore
  }
  journeys.interact('pledge_faction', faction);
  render();
  if (!state.user.loggedIn) return;
  try {
    const res = await fetch(apiUrl('/api/faction'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dateUtc: state.shootout.dateUtc, faction }),
    });
    if (res.ok) {
      const data = (await res.json()) as { community?: CommunitySummary; flairApplied?: boolean };
      if (data.community) state.community = data.community;
      toast(
        data.flairApplied
          ? `Pledged ${faction === 'cowboy' ? 'Cowboys' : 'Wizards'} & updated user flair!`
          : `Pledged ${faction === 'cowboy' ? 'Cowboys' : 'Wizards'}!`,
      );
      render();
    }
  } catch {
    // ignore
  }
}

async function handlePlaceTombstone(epitaphId: string): Promise<void> {
  const firstLoss = state.completedRounds.find((r) => r.winner === 'wizard');
  try {
    const res = await fetch(apiUrl('/api/tombstone'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dateUtc: state.shootout.dateUtc,
        epitaphId,
        roundLost: firstLoss?.round ?? 3,
      }),
    });
    if (res.ok) {
      state.user.tombstonePlaced = true;
      toast('Tombstone carved on Boot Hill!');
      render();
    }
  } catch {
    toast('Could not carve tombstone offline.');
  }
}

rootEl.addEventListener('click', (ev) => {
  const target = (ev.target as HTMLElement).closest<HTMLElement>(
    '[data-mode],[data-card-index],[data-whatif-mask],[data-duel-code],[data-equip-arch],[data-post-code],[data-copy-code],[data-action],[data-faction],[data-epitaph]',
  );
  if (!target) return;

  if (target.dataset.mode) {
    clearAnimTimers();
    state.animPhase = 'idle';
    state.whatIfMask = null;
    state.activeMode = target.dataset.mode as ActiveMode;
    if (state.activeMode === 'vs') void refreshVsLobby();
    sound.cardTap(true);
    render();
    return;
  }

  if (target.dataset.cardIndex !== undefined) {
    handleToggleCard(Number(target.dataset.cardIndex));
    return;
  }

  if (target.dataset.whatifMask !== undefined) {
    const raw = Number(target.dataset.whatifMask);
    const latest =
      state.activeMode === 'vs'
        ? state.vsCompletedRounds[state.vsRoundIndex]
        : state.completedRounds[state.roundIndex];
    if (raw < 0 || (latest && raw === latest.mask)) {
      state.whatIfMask = null;
    } else {
      state.whatIfMask = raw;
    }
    sound.cardTap(true);
    journeys.interact('what_if_scrub');
    render();
    return;
  }

  if (target.dataset.duelCode) {
    const code = target.dataset.duelCode;
    const found = state.vsLobby.gauntlets.find((g) => g.code === code);
    if (found) {
      startVsMatchAgainst(found, false);
    } else {
      state.vsCodeDraft = code;
      void handleLookupCodeAndDuel();
    }
    return;
  }

  if (target.dataset.equipArch) {
    void handleEquipArchetype(target.dataset.equipArch);
    return;
  }

  if (target.dataset.postCode) {
    void handlePostGauntletCode(target.dataset.postCode);
    return;
  }

  if (target.dataset.copyCode) {
    const c = target.dataset.copyCode;
    const arch = getArchetype(state.vsLobby.profile.equippedArchetype, state.faction);
    const msg = formatGauntletChallengeComment({
      code: c,
      faction: arch.faction,
      archetypeName: arch.name,
      rating: state.vsLobby.profile.rating,
      wins: state.vsLobby.profile.vsWins,
      losses: state.vsLobby.profile.vsLosses,
    });
    navigator.clipboard?.writeText(msg).then(
      () => toast(`Copied Challenge #${c} to clipboard!`),
      () => toast(`Gauntlet Code: #${c}`),
    );
    return;
  }

  if (target.dataset.faction) {
    void handlePledgeFaction(target.dataset.faction as Faction);
    return;
  }
  if (target.dataset.epitaph) {
    void handlePlaceTombstone(target.dataset.epitaph);
    return;
  }

  switch (target.dataset.action) {
    case 'submit-draw':
      handleSubmitDraw();
      break;
    case 'skip-anim':
      finishTurnAnimationImmediately();
      break;
    case 'next-round':
      handleNextRound();
      break;
    case 'vs-quick':
      handleQuickVsDuel();
      break;
    case 'vs-code-go':
      void handleLookupCodeAndDuel();
      break;
    case 'vs-throw-fresh':
      handleThrowFreshTrap();
      break;
    case 'vs-back-lobby':
      state.vsPhase = 'lobby';
      void refreshVsLobby();
      render();
      break;
    case 'expand-view':
      openExpandedGame(
        ev,
        `Boot Hill Daily #${String(state.shootout.editionNumber).padStart(3, '0')}`,
      );
      break;
    case 'toggle-crt':
      state.crtMode = !state.crtMode;
      render();
      break;
    case 'toggle-mute':
      sound.toggleMute();
      render();
      break;
    case 'toggle-help':
      state.showHelp = !state.showHelp;
      render();
      break;
    case 'close-help':
      if (ev.target === target || target.tagName === 'BUTTON') {
        state.showHelp = false;
        render();
      }
      break;
    case 'login-prompt':
      journeys.interact('login_prompt');
      promptRedditLogin();
      break;
    case 'post-receipt':
      void handlePostReceipt();
      break;
    case 'copy-receipt': {
      const text = formatShareReceipt({
        editionNumber: state.shootout.editionNumber,
        dateUtc: state.shootout.dateUtc,
        faction: state.faction,
        rounds: state.completedRounds,
        streak: Math.max(1, state.user.streak),
      });
      navigator.clipboard?.writeText(text).then(
        () => toast('Receipt copied to clipboard!'),
        () => toast(text),
      );
      break;
    }
    case 'practice-replay':
      state.practiceMode = true;
      state.roundIndex = 0;
      state.marked = [];
      state.whatIfMask = null;
      state.pendingAttack = null;
      state.completedRounds = [];
      state.phase = 'playing';
      render();
      break;
    case 'toggle-yesterday': {
      clearAnimTimers();
      state.animPhase = 'idle';
      state.whatIfMask = null;
      state.pendingAttack = null;
      if (!state.archiveMode) {
        const yDate = shiftDateUtc(state.liveDateUtc, -1);
        state.archiveMode = true;
        state.practiceMode = true;
        state.shootout = buildDailyShootout(yDate);
        state.roundIndex = 0;
        state.marked = [];
        state.completedRounds = [];
        state.phase = 'playing';
        journeys.interact('play_yesterday_archive');
        toast(`Loaded Yesterday's Archive (#${String(state.shootout.editionNumber).padStart(3, '0')})!`);
      } else {
        state.archiveMode = false;
        state.practiceMode = false;
        state.shootout = buildDailyShootout(state.liveDateUtc);
        if (state.user.alreadyCompleted && state.user.savedRun) {
          const sr = state.user.savedRun;
          state.completedRounds = [0, 1, 2].map((i) =>
            evaluateRoundPlay(state.shootout.rounds[i]!, maskToIndices(sr.masks[i]!)),
          );
          state.phase = 'summary';
        } else {
          const guest = loadSavedGuestRun(state.liveDateUtc);
          if (guest) {
            state.completedRounds = [0, 1, 2].map((i) =>
              evaluateRoundPlay(state.shootout.rounds[i]!, maskToIndices(guest.masks[i]!)),
            );
            state.phase = 'summary';
          } else {
            state.roundIndex = 0;
            state.marked = [];
            state.completedRounds = [];
            state.phase = 'playing';
          }
        }
      }
      render();
      break;
    }
  }
});

window.addEventListener('keydown', (ev) => {
  if ((ev.target as HTMLElement | null)?.tagName === 'INPUT') return;

  if (state.showHelp && ev.key === 'Escape') {
    state.showHelp = false;
    render();
    return;
  }

  if (state.animPhase !== 'idle' && (ev.key === ' ' || ev.key === 'Enter')) {
    ev.preventDefault();
    finishTurnAnimationImmediately();
    return;
  }

  const inPlaying =
    (state.activeMode === 'daily' && state.phase === 'playing') ||
    (state.activeMode === 'vs' && state.vsPhase === 'playing');
  const inReveal =
    (state.activeMode === 'daily' && state.phase === 'round_reveal') ||
    (state.activeMode === 'vs' && state.vsPhase === 'round_reveal');

  if (inPlaying && ev.key >= '1' && ev.key <= '5') {
    handleToggleCard(Number(ev.key) - 1);
  } else if (inReveal && ev.key >= '0' && ev.key <= '5') {
    const ctx = getActiveTableContext();
    const picked = bestEvaluationByTossCount(ctx.sol)[Number(ev.key)];
    if (picked) {
      state.whatIfMask =
        ctx.latestResult && picked.mask === ctx.latestResult.mask ? null : picked.mask;
      sound.cardTap(true);
      render();
    }
  } else if (inReveal && (ev.key === 'u' || ev.key === 'U')) {
    state.whatIfMask = null;
    render();
  } else if (ev.key === 'd' || ev.key === 'D' || ev.key === 'Enter') {
    if (inPlaying) {
      ev.preventDefault();
      handleSubmitDraw();
    } else if (inReveal && ev.key === 'Enter') {
      ev.preventDefault();
      handleNextRound();
    }
  } else if (ev.key === 'c' || ev.key === 'C') {
    state.crtMode = !state.crtMode;
    render();
  }
});

async function boot(): Promise<void> {
  const fallbackDate = todayUtcString();
  const initialShootout = buildDailyShootout(fallbackDate);
  let savedFaction: Faction = 'cowboy';
  try {
    const f = localStorage.getItem('bhd_faction');
    if (f === 'cowboy' || f === 'wizard') savedFaction = f;
  } catch {
    // ignore
  }

  const params = new URLSearchParams(window.location.search);
  const initialMode: ActiveMode = params.get('mode') === 'vs' ? 'vs' : 'daily';

  state = {
    activeMode: initialMode,
    shootout: initialShootout,
    subredditName: 'boot_hill_daily_dev',
    community: DEFAULT_COMMUNITY(fallbackDate),
    user: { ...DEFAULT_USER },
    faction: savedFaction,
    roundIndex: 0,
    marked: [],
    phase: 'playing',
    completedRounds: [],
    claimedFirstGolden: false,
    newlyDiscoveredRounds: [],
    rankedRank: null,
    rankedPercentile: null,
    practiceMode: false,
    archiveMode: false,
    liveDateUtc: fallbackDate,
    animPhase: 'idle',
    youAnimSubBeat: 'pulled',
    pendingAttack: null,
    vsLobby: {
      gauntlets: buildStarterGauntlets().map(toPublicGauntlet),
      feed: [],
      profile: DEFAULT_PROFILE(savedFaction),
    },
    vsPhase: 'lobby',
    vsTarget: null,
    vsIsFreshThrow: false,
    vsRoundIndex: 0,
    vsMarked: [],
    vsCompletedRounds: [],
    vsLastSummary: null,
    vsCodeDraft: '',
    vsCommentedCodes: {},
    receiptNoteDraft: '',
    crtMode: false,
    showHelp: false,
    busyAction: null,
    whatIfMask: null,
    hasTappedCard: false,
  };
  render();

  try {
    const [stateRes, lobbyRes] = await Promise.all([
      fetch(apiUrl('/api/state')),
      fetch(apiUrl('/api/vs/lobby')),
    ]);

    if (lobbyRes.ok) {
      state.vsLobby = (await lobbyRes.json()) as VsLobbyResponse;
    }

    if (stateRes.ok) {
      const payload = (await stateRes.json()) as DailyStateResponse;
      state.liveDateUtc = payload.dateUtc;
      state.shootout = buildDailyShootout(payload.dateUtc);
      if (payload.subredditName) state.subredditName = payload.subredditName;
      state.community = payload.community;
      state.user = payload.user;
      if (payload.user.faction) state.faction = payload.user.faction;

      if (payload.user.alreadyCompleted && payload.user.savedRun) {
        const sr = payload.user.savedRun;
        state.completedRounds = [0, 1, 2].map((i) =>
          evaluateRoundPlay(state.shootout.rounds[i]!, maskToIndices(sr.masks[i]!)),
        );
        state.rankedRank = sr.rank;
        state.rankedPercentile = sr.percentile;
        state.phase = 'summary';
      } else if (payload.user.loggedIn) {
        const guest = loadSavedGuestRun(payload.dateUtc);
        if (guest) {
          state.faction = guest.faction;
          state.completedRounds = [0, 1, 2].map((i) =>
            evaluateRoundPlay(state.shootout.rounds[i]!, maskToIndices(guest.masks[i]!)),
          );
          state.phase = 'summary';
          render();
          await syncDailySubmissionToServer();
        }
      }

      subscribeLiveChannel(`bhd_${payload.dateUtc}`, (msg) => {
        if (msg && typeof msg === 'object' && 'community' in msg) {
          state.community = (msg as { community: CommunitySummary }).community;
          if (state.activeMode === 'daily' && state.phase === 'summary') render();
        }
      });

      subscribeLiveChannel('bhd_vs_arena', (msg) => {
        if (msg && typeof msg === 'object' && 'lobby' in msg) {
          const incoming = (msg as { lobby: VsLobbyResponse }).lobby;
          state.vsLobby.gauntlets = incoming.gauntlets;
          state.vsLobby.feed = incoming.feed;
          if (state.activeMode === 'vs' && state.vsPhase === 'lobby') render();
        }
      });
    }
  } catch {
    // Static/offline mode works out of the box
  }

  onWebViewModeChange(() => render());
  render();
  journeys.ready();
  void indicesToMask;
}

void boot();
