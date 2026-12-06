import {
  bestEvaluationByTossCount,
  buildDailyShootout,
  evaluateRoundPlay,
  formatShareReceipt,
  indicesToMask,
  maskToIndices,
  previewRail,
  solveDeal,
  todayUtcString,
  type DailyShootout,
  type DealSolution,
  type RoundPlayResult,
} from '../shared/daily.ts';
import { pickShowdownTaunt } from '../shared/taunts.ts';
import { cardName, evaluateHand } from '../shared/engine.ts';
import {
  EPITAPH_PRESETS,
  type CommunitySummary,
  type DailyStateResponse,
  type Faction,
  type SubmitShootoutResponse,
  type UserSessionState,
} from '../shared/protocol.ts';
import { sound } from './audio.ts';
import {
  displayRank,
  renderBackCardHtml,
  renderFaceCardHtml,
  scoringCardIndices,
  suitGlyph,
} from './cards.ts';
import { journeys } from './journeys.ts';
import { apiUrl, promptRedditLogin, subscribeLiveChannel, toast } from './platform.ts';

interface AppState {
  shootout: DailyShootout;
  subredditName: string;
  community: CommunitySummary;
  user: UserSessionState;
  faction: Faction;
  roundIndex: 0 | 1 | 2;
  marked: number[];
  phase: 'playing' | 'round_reveal' | 'summary';
  completedRounds: RoundPlayResult[];
  claimedFirstGolden: boolean;
  rankedRank: number | null;
  rankedPercentile: number | null;
  practiceMode: boolean;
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

const rootEl = document.getElementById('app')!;
let state: AppState;
let journeyStarted = false;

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

function currentSpec() {
  return state.shootout.rounds[state.roundIndex]!;
}

function currentSolution(): DealSolution {
  const spec = currentSpec();
  return solveDeal(spec.seed, spec.tellCount);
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

function renderTopBar(): string {
  const totalSoFar = state.completedRounds.reduce((s, r) => s + r.score, 0);
  const pips = state.shootout.rounds
    .map((r, idx) => {
      const done = state.completedRounds[idx];
      let cls = 'r-pip';
      if (done) {
        cls += done.isGoldenCut ? ' golden' : done.winner === 'cowboy' ? ' won' : ' lost';
      } else if (state.phase !== 'summary' && idx === state.roundIndex) {
        cls += ' active';
      }
      return `<span class="${cls}">R${r.round}<span class="pip-name"> ${r.title}</span></span>`;
    })
    .join('');

  return `
    <header class="topbar">
      <div class="brand-cluster">
        <span class="edition-tag">#${String(state.shootout.editionNumber).padStart(3, '0')}</span>
        <div class="round-pips">${pips}</div>
      </div>
      <div class="top-actions">
        <span class="score-pill">${totalSoFar} pts</span>
        <button type="button" class="icon-btn" data-action="toggle-crt" aria-pressed="${state.crtMode}" title="Toggle Retro CRT Mode">CRT</button>
        <button type="button" class="icon-btn" data-action="toggle-mute" aria-pressed="${sound.isMuted()}" title="Toggle Sound">${sound.isMuted() ? '🔇' : '🔊'}</button>
        <button type="button" class="icon-btn" data-action="toggle-help" aria-label="How to play">?</button>
      </div>
    </header>
  `;
}

function renderActiveRound(): string {
  const spec = currentSpec();
  const sol = currentSolution();
  const revealed = state.phase === 'round_reveal';
  const latestResult = revealed ? state.completedRounds[state.roundIndex]! : null;

  const isBoss = spec.isBossRound;
  const boss = state.community.boss;
  const foeName = isBoss
    ? boss.isDefaultBoss
      ? `Wanted Boss: Outlaw Billy (${boss.score} pts)`
      : `Wanted Boss: u/${escapeHtml(boss.username)} (${boss.score} pts)`
    : spec.round === 1
      ? 'Saloon Wizard (Sundown)'
      : 'Saloon Archmage (Midnight)';

  const avatarHtml =
    isBoss && boss.snoovatarUrl
      ? `<img class="avatar-dot" src="${escapeHtml(boss.snoovatarUrl)}" alt="">`
      : `<span class="avatar-dot">${isBoss ? '⭐' : '🧙'}</span>`;

  const byToss = revealed ? bestEvaluationByTossCount(sol) : [];
  const whatIfEval =
    revealed && state.whatIfMask !== null ? (sol.evaluations[state.whatIfMask] ?? null) : null;

  const shownWinner = whatIfEval ? whatIfEval.winner : latestResult?.winner ?? 'draw';
  const shownFoeCards = whatIfEval ? whatIfEval.foeHand : latestResult?.foeFinal ?? sol.foeInitial;
  const shownFoeLabel = whatIfEval ? whatIfEval.foeLabel : latestResult?.foeLabel ?? '';
  const shownYouCards = whatIfEval ? whatIfEval.youHand : latestResult?.youFinal ?? sol.youInitial;
  const shownYouLabel = whatIfEval
    ? whatIfEval.youLabel
    : revealed && latestResult
      ? latestResult.youLabel
      : evaluateHand(sol.youInitial).label;
  const shownYouIndices = whatIfEval ? whatIfEval.indices : latestResult?.indices ?? [];

  const tellSet = new Set(sol.tellIndices);
  const foeGlowSet =
    revealed && latestResult && shownWinner !== 'cowboy'
      ? scoringCardIndices(shownFoeCards)
      : new Set<number>();
  const foeCardsHtml = [0, 1, 2, 3, 4]
    .map((idx) => {
      if (revealed && latestResult) {
        const finalCard = shownFoeCards[idx]!;
        const wasReplaced = sol.foeInitial[idx] !== finalCard;
        return `<div class="foe-card-wrap">${renderFaceCardHtml(finalCard, {
          badge: wasReplaced ? 'DREW' : undefined,
          badgeTone: 'foe',
          foeSize: true,
          comboGlow: foeGlowSet.has(idx),
          animateIn: wasReplaced,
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

  const youTossCount = revealed && latestResult ? shownYouIndices.length : state.marked.length;
  const railSlots = previewRail(sol.railCards, youTossCount, sol.foeTossCount);
  const railHtml = railSlots
    .map((slot) => {
      const ownerTag =
        slot.owner === 'you'
          ? '🤠 YOU'
          : slot.owner === 'foe'
            ? '🧙 FOE'
            : `#${slot.index + 1}`;
      return `<div class="rail-slot owner-${slot.owner}">
        <span class="rail-owner-tag">${ownerTag}</span>
        ${renderFaceCardHtml(slot.card, { compact: true })}
      </div>`;
    })
    .join('');

  const markedSet = new Set(state.marked);
  const youCardsToRender = revealed && latestResult ? shownYouCards : sol.youInitial;
  const currentYouLabel = shownYouLabel;
  const youGlowSet =
    revealed && latestResult && shownWinner !== 'wizard'
      ? scoringCardIndices(shownYouCards)
      : new Set<number>();

  const youHandHtml = youCardsToRender
    .map((card, idx) => {
      if (revealed && latestResult) {
        const wasDrawn = shownYouIndices.includes(idx);
        return `<div class="card-btn">${renderFaceCardHtml(card, {
          badge: wasDrawn ? 'NEW' : undefined,
          badgeTone: 'new',
          comboGlow: youGlowSet.has(idx),
          animateIn: wasDrawn,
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

  let bottomControlsHtml: string;
  if (revealed && latestResult) {
    const winCls =
      shownWinner === 'cowboy' ? 'is-win' : shownWinner === 'wizard' ? 'is-loss' : '';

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
      verdictStoryHtml = `${escapeHtml(whatIfEval.youLabel)} vs ${escapeHtml(whatIfEval.foeLabel)} · <span style="color:var(--brass-bright)">Locked R${spec.round}: +${latestResult.score} pts</span>`;
    } else {
      verdictTitle = latestResult.isGoldenCut
        ? `★ GOLDEN CUT! +${latestResult.score} pts`
        : latestResult.winner === 'cowboy'
          ? `YOU WIN ROUND ${spec.round}! +${latestResult.score} pts`
          : latestResult.winner === 'draw'
            ? `DEAD EVEN DRAW · +${latestResult.score} pts`
            : `FOE TAKES IT (${latestResult.foeLabel}) · +${latestResult.score} pts`;
      verdictStoryHtml = escapeHtml(latestResult.cutStory);
      tauntHtml = `<div style="font-size:11px;margin-top:3px;font-style:italic;color:var(--brass);">${escapeHtml(pickShowdownTaunt(latestResult, isBoss))}</div>`;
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
      state.roundIndex < 2
        ? `DEAL ${state.roundIndex + 2}: ${state.shootout.rounds[state.roundIndex + 1]!.title.toUpperCase()} →`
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
      state.marked.length === 0
        ? 'STAND PAT (TOSS 0) — REVEAL SHOWDOWN'
        : `TOSS ${state.marked.length} & DRAW ${state.marked.length} FROM RAIL`;
    const m = state.marked.length;
    const k = sol.foeTossCount;
    let hintHtml: string;
    if (m === 0) {
      if (state.roundIndex === 0 && !state.hasTappedCard) {
        hintHtml = `<p class="hint-line onboarding-cue">👆 Tap 0–5 cards above to see how your toss shifts the Wizard's draw!</p>`;
      } else {
        const foeRange = k > 1 ? `#1–#${k}` : '#1';
        hintHtml = `<p class="hint-line">Standing pat (0 tossed): Foe draws rail ${foeRange}. Tap cards (1–5) to shift the shoe.</p>`;
      }
    } else {
      const youRange = m > 1 ? `#1–#${m}` : '#1';
      const foeRange = k > 1 ? `#${m + 1}–#${m + k}` : `#${m + 1}`;
      hintHtml = `<p class="hint-line active-shift">Tossing ${m}: You take rail ${youRange} · Foe shifts to ${foeRange}!</p>`;
    }
    bottomControlsHtml = `
      ${hintHtml}
      <button type="button" class="primary-btn" data-action="submit-draw">${drawText}</button>
    `;
  }

  const foePlanText =
    revealed && latestResult
      ? whatIfEval
        ? `What-If: ${escapeHtml(shownFoeLabel)}`
        : escapeHtml(shownFoeLabel)
      : isBoss
        ? `Boss tosses ${sol.foeTossCount} after you`
        : `Draws ${sol.foeTossCount} after you`;

  const handHeaderPrefix = whatIfEval ? 'What-If Hand' : 'Your Hand';

  return `
    <section class="zone-box" aria-label="Opponent hand">
      <div class="zone-header">
        <span class="foe-identity">${avatarHtml} <span>${foeName}</span></span>
        <span class="foe-plan-tag">${foePlanText}</span>
      </div>
      <div class="hand-row">${foeCardsHtml}</div>
    </section>

    <section class="rail-box" aria-label="Saloon Draw Rail">
      <div class="rail-header">
        <span class="rail-title">SALOON SHOE — NEXT 8 CARDS IN ORDER</span>
        <span class="rail-legend" aria-live="polite">
          <span class="leg-you">🤠 You (${youTossCount})</span>
          <span class="leg-foe">🧙 Foe (${sol.foeTossCount})</span>
        </span>
      </div>
      <div class="rail-grid">${railHtml}</div>
    </section>

    <section class="zone-box player-zone" aria-label="Your hand">
      <div class="zone-header">
        <strong>${handHeaderPrefix}: ${escapeHtml(currentYouLabel)}</strong>
        <span style="font-size:11px;color:var(--text-muted)">Par ${spec.parScore} · ${spec.winMaskCount}/32 cuts win</span>
      </div>
      <div class="hand-row">${youHandHtml}</div>
      <div class="action-bar">${bottomControlsHtml}</div>
    </section>
  `;
}

function renderSummaryCard(): string {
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
      const icon = r.isGoldenCut ? '🟨' : r.winner === 'cowboy' ? '🟩' : r.winner === 'draw' ? '⬜' : '🟥';
      const title = state.shootout.rounds[r.round - 1]!.title;
      return `<div style="font-size:11.5px;display:flex;justify-content:space-between;gap:8px;">
        <span>${icon} <strong>${title}:</strong> ${escapeHtml(r.youLabel)} vs ${escapeHtml(r.foeLabel)}</span>
        <strong style="color:var(--brass-bright)">${r.score}/${r.parScore}</strong>
      </div>`;
    })
    .join('');

  const firstGoldenHtml = state.claimedFirstGolden
    ? `<div class="verdict-banner is-win" style="padding:6px 8px;font-size:12px;">⭐ <strong>FIRST OUTLAW!</strong> You were the first player today to land a Golden Cut sweep!</div>`
    : state.community.firstGoldenOutlaw
      ? `<div style="font-size:11.5px;text-align:center;color:var(--text-muted);">⭐ First Golden Sweep Today: <strong>u/${escapeHtml(state.community.firstGoldenOutlaw.username)}</strong> (${state.community.firstGoldenOutlaw.score} pts)</div>`
      : '';

  const lostAny = wins < 2 && state.user.loggedIn && !state.user.tombstonePlaced && !state.practiceMode;
  const tombstonePickerHtml = lostAny
    ? `
      <div class="faction-bar-wrap">
        <div style="font-size:11px;font-weight:800;margin-bottom:5px;color:var(--loss-red);">🪦 Carve Your Boot Hill Tombstone (Optional — Shows on Feed):</div>
        <div class="epitaph-grid">
          ${EPITAPH_PRESETS.map(
            (ep) =>
              `<button type="button" class="secondary-btn" data-epitaph="${ep.id}" style="font-size:10.5px;padding:6px;">"${escapeHtml(ep.text)}"</button>`,
          ).join('')}
        </div>
      </div>
    `
    : '';

  const authOrCommentBtn = !state.user.loggedIn
    ? `<button type="button" class="primary-btn" data-action="login-prompt">🔑 LOG IN TO SAVE STREAK & PLEDGE FACTION</button>`
    : `
      <button type="button" class="primary-btn" data-action="post-receipt" ${state.user.commentPosted || state.busyAction === 'receipt' ? 'disabled' : ''}>
        ${state.user.commentPosted ? '✓ RECEIPT POSTED TO THREAD' : '💬 POST SPOILER-FREE RECEIPT'}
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
          BOOT HILL DAILY #${String(state.shootout.editionNumber).padStart(3, '0')} ${state.practiceMode ? '(PRACTICE REPLAY)' : ''}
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

      ${firstGoldenHtml}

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
        <button type="button" class="secondary-btn" data-action="subscribe-sub">⭐ Join r/${escapeHtml(state.subredditName)}</button>
      </div>
      <button type="button" class="secondary-btn" data-action="practice-replay">🔄 Practice Replay (Unranked — Explore All 32 Cuts)</button>
    </section>
  `;
}

function renderHelpModal(): string {
  if (!state.showHelp) return '';
  return `
    <div class="modal-backdrop" data-action="close-help">
      <div class="modal-sheet" role="dialog" aria-label="How to Play Boot Hill Daily">
        <h3 style="margin:0 0 8px;color:var(--brass-bright);">How Dead Man's Cut Works</h3>
        <p style="margin:0 0 8px;">Everyone on Reddit plays the <strong>exact same 3 seeded deals</strong> today (<em>Sundown · Midnight · High Noon</em>). Standard 5-card poker ranks apply; suits never break ties.</p>
        <p style="margin:0 0 8px;"><strong>The Twist:</strong> You draw first, and the foe draws right behind you from the <strong>8 visible cards on the Saloon Rail</strong>. Tossing an extra card shifts which rail cards slide into the foe's hand—letting you steal their outs!</p>
        <p style="margin:0 0 12px;"><strong>Tomorrow's Boss:</strong> Today's <strong>#1 scorer</strong> becomes tomorrow's Round 3 Wanted Boss.</p>
        <button type="button" class="primary-btn" data-action="close-help">BACK TO THE TABLE</button>
      </div>
    </div>
  `;
}

function render(): void {
  document.body.classList.toggle('crt-mode', state.crtMode);
  rootEl.classList.toggle('summary-layout', state.phase === 'summary');
  const bodyHtml = state.phase === 'summary' ? renderSummaryCard() : renderActiveRound();
  rootEl.innerHTML = `${renderTopBar()}${bodyHtml}${renderHelpModal()}`;
}

async function syncSubmissionToServer(): Promise<void> {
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
    state.rankedRank = data.record.rank;
    state.rankedPercentile = data.record.percentile;
    render();
  } catch {
    // Offline/static fallback keeps local summary intact
  }
}

function handleToggleCard(idx: number): void {
  if (state.phase !== 'playing') return;
  if (!journeyStarted) {
    journeyStarted = true;
    journeys.start();
  }
  state.hasTappedCard = true;
  const set = new Set(state.marked);
  const selecting = !set.has(idx);
  if (selecting) set.add(idx);
  else set.delete(idx);
  state.marked = [...set].sort((a, b) => a - b);
  sound.cardTap(selecting);
  render();
}

function handleSubmitDraw(): void {
  if (state.phase !== 'playing') return;
  if (!journeyStarted) {
    journeyStarted = true;
    journeys.start();
  }
  sound.drawSlide();
  const spec = currentSpec();
  const result = evaluateRoundPlay(spec, state.marked);
  state.completedRounds[state.roundIndex] = result;
  state.whatIfMask = null;
  state.phase = 'round_reveal';
  journeys.roundComplete(spec.round);

  if (result.winner === 'cowboy') {
    sound.winSting(result.isGoldenCut);
  } else if (result.winner === 'wizard') {
    sound.lossSting();
  }
  render();
}

function handleNextRound(): void {
  if (state.phase !== 'round_reveal') return;
  state.whatIfMask = null;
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
    void syncSubmissionToServer();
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
      body: JSON.stringify({ dateUtc: state.shootout.dateUtc, text: receipt }),
    });
    const payload = (await res.json()) as { ok?: boolean; message?: string };
    if (payload.ok) {
      state.user.commentPosted = true;
      toast('Bounty receipt posted to the thread!');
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
    '[data-card-index],[data-whatif-mask],[data-action],[data-faction],[data-epitaph]',
  );
  if (!target) return;

  if (target.dataset.cardIndex !== undefined) {
    handleToggleCard(Number(target.dataset.cardIndex));
    return;
  }
  if (target.dataset.whatifMask !== undefined) {
    const raw = Number(target.dataset.whatifMask);
    const latest = state.completedRounds[state.roundIndex];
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
    case 'next-round':
      handleNextRound();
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
    case 'subscribe-sub':
      journeys.interact('subscribe');
      fetch(apiUrl('/api/subscribe'), { method: 'POST' })
        .then(() => toast('Subscribed to daily deals!'))
        .catch(() => toast('Subscribed!'));
      break;
    case 'practice-replay':
      state.practiceMode = true;
      state.roundIndex = 0;
      state.marked = [];
      state.whatIfMask = null;
      state.completedRounds = [];
      state.phase = 'playing';
      render();
      break;
  }
});

window.addEventListener('keydown', (ev) => {
  if (state.showHelp && ev.key === 'Escape') {
    state.showHelp = false;
    render();
    return;
  }
  if (state.phase === 'playing' && ev.key >= '1' && ev.key <= '5') {
    handleToggleCard(Number(ev.key) - 1);
  } else if (state.phase === 'round_reveal' && ev.key >= '0' && ev.key <= '5') {
    const picked = bestEvaluationByTossCount(currentSolution())[Number(ev.key)];
    const latest = state.completedRounds[state.roundIndex];
    if (picked) {
      state.whatIfMask = latest && picked.mask === latest.mask ? null : picked.mask;
      sound.cardTap(true);
      render();
    }
  } else if (state.phase === 'round_reveal' && (ev.key === 'u' || ev.key === 'U')) {
    state.whatIfMask = null;
    render();
  } else if (ev.key === 'd' || ev.key === 'D' || ev.key === 'Enter') {
    if (state.phase === 'playing') {
      ev.preventDefault();
      handleSubmitDraw();
    } else if (state.phase === 'round_reveal' && ev.key === 'Enter') {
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

  state = {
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
    rankedRank: null,
    rankedPercentile: null,
    practiceMode: false,
    crtMode: false,
    showHelp: false,
    busyAction: null,
    whatIfMask: null,
    hasTappedCard: false,
  };
  render();

  try {
    const res = await fetch(apiUrl('/api/state'));
    if (res.ok) {
      const payload = (await res.json()) as DailyStateResponse;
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
        // Seamless logged-out -> logged-in state handoff across showLoginPrompt() reload!
        const guest = loadSavedGuestRun(payload.dateUtc);
        if (guest) {
          state.faction = guest.faction;
          state.completedRounds = [0, 1, 2].map((i) =>
            evaluateRoundPlay(state.shootout.rounds[i]!, maskToIndices(guest.masks[i]!)),
          );
          state.phase = 'summary';
          render();
          await syncSubmissionToServer();
        }
      }

      subscribeLiveChannel(`bhd_${payload.dateUtc}`, (msg) => {
        if (msg && typeof msg === 'object' && 'community' in msg) {
          state.community = (msg as { community: CommunitySummary }).community;
          if (state.phase === 'summary') render();
        }
      });
    }
  } catch {
    // Static/offline mode works out of the box
  }

  render();
  journeys.ready();
  // Keep indicesToMask referenced for external test hooks if needed
  void indicesToMask;
}

void boot();
