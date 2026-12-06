import { buildDailyShootout, solveDeal, todayUtcString } from '../shared/daily.ts';
import type { CommunitySummary, DailyStateResponse, UserSessionState } from '../shared/protocol.ts';
import { renderFaceCardHtml } from './cards.ts';
import { journeys } from './journeys.ts';
import { apiUrl, openExpandedGame, subscribeLiveChannel } from './platform.ts';

const root = document.getElementById('app')!;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

let dateUtc = todayUtcString();
let editionNumber = buildDailyShootout(dateUtc).editionNumber;
let difficultyLabel = buildDailyShootout(dateUtc).difficultyLabel;
let community: CommunitySummary = {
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
};
let user: UserSessionState | null = null;

function render(): void {
  const ed = String(editionNumber).padStart(3, '0');
  const cPts = Math.max(1, community.cowboyPoints);
  const wPts = Math.max(1, community.wizardPoints);
  const cowboyPct = Math.round((cPts / (cPts + wPts)) * 100);

  const bossName = community.boss.isDefaultBoss
    ? 'Outlaw Billy'
    : `u/${escapeHtml(community.boss.username)}`;
  const bossAvatar = community.boss.snoovatarUrl
    ? `<img class="avatar-dot" src="${escapeHtml(community.boss.snoovatarUrl)}" alt="">`
    : `<span class="avatar-dot">⭐</span>`;

  const top3Html =
    community.top3.length > 0
      ? `<div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;font-size:11px;color:#f6ead4;">
          ${community.top3
            .map(
              (r, i) =>
                `<span style="padding:2px 7px;border-radius:999px;background:rgba(0,0,0,0.55);border:1px solid rgba(228,174,86,0.35);">${
                  i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'
                } u/${escapeHtml(r.username)} <strong>${r.score}</strong></span>`,
            )
            .join('')}
        </div>`
      : '';

  const shootout = buildDailyShootout(dateUtc);
  const r1 = shootout.rounds[0];
  const r1Sol = solveDeal(r1.seed, r1.tellCount);
  const firstTellIdx = r1Sol.tellIndices[0] ?? 0;
  const tellCard = r1Sol.foeInitial[firstTellIdx]!;
  const previewRailCards = r1Sol.railCards.slice(0, 4);

  const railPreviewHtml = `
    <div class="splash-rail-preview" aria-label="Today's Deal 1 Saloon Rail Preview">
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:10px;font-weight:800;letter-spacing:0.04em;color:var(--brass-bright);">
        <span>DEAL 1 · SUNDOWN RAIL</span>
        <span style="color:var(--text-muted)">Foe draws ${r1Sol.foeTossCount} · ${r1.winMaskCount}/32 cuts win</span>
      </div>
      <div class="splash-rail-cards">
        <div class="rail-slot owner-foe">
          <span class="rail-owner-tag">🧙 TELL</span>
          ${renderFaceCardHtml(tellCard, { compact: true })}
        </div>
        ${previewRailCards
          .map(
            (card, i) => `
          <div class="rail-slot owner-you">
            <span class="rail-owner-tag">RAIL #${i + 1}</span>
            ${renderFaceCardHtml(card, { compact: true })}
          </div>`,
          )
          .join('')}
      </div>
    </div>
  `;

  const tomb = community.latestTombstones[0];
  const tombHtml = tomb
    ? `<div class="tombstone-ticker">🪦 Boot Hill — u/${escapeHtml(tomb.username)}: "${escapeHtml(tomb.epitaphText)}"</div>`
    : `<div class="tombstone-ticker">⚡ Zero luck — your toss shifts the Wizard's draw.</div>`;

  const ctaLabel =
    user?.alreadyCompleted && user.savedRun
      ? `VIEW YOUR SCORECARD (${user.savedRun.score} PTS · #${user.savedRun.rank}) →`
      : `DRAW TODAY'S 3 HANDS →`;

  root.innerHTML = `
    <div class="splash-top">
      <span class="splash-kicker">#${ed} · ${escapeHtml(difficultyLabel)}</span>
      <span class="splash-kicker">${community.totalPlayers} ${community.totalPlayers === 1 ? 'Outlaw' : 'Outlaws'}</span>
    </div>

    <div class="splash-center">
      <h1 class="splash-title">BOOT HILL DAILY</h1>
      <p class="splash-sub">Three seeded hands. One visible draw rail. Cut the Wizard off his outs before High Noon.</p>

      ${railPreviewHtml}

      <div class="wanted-strip">
        ${bossAvatar}
        <span><strong>Round 3 Wanted Boss:</strong> ${bossName} · <span style="color:var(--brass-bright)">${community.boss.score} pts</span></span>
      </div>

      ${top3Html}
    </div>

    <div>
      <div class="faction-bar-wrap" style="margin-bottom:8px;background:rgba(16,9,6,0.82);">
        <div class="faction-split-labels">
          <span style="color:var(--you-glow)">🤠 Cowboys ${cowboyPct}%</span>
          <span style="color:#d8b4fe">🧙 Wizards ${100 - cowboyPct}%</span>
        </div>
        <div class="faction-track">
          <div class="faction-fill-cowboy" style="width:${cowboyPct}%"></div>
        </div>
      </div>

      <button type="button" class="primary-btn" id="launch-btn">${ctaLabel}</button>
      ${tombHtml}
    </div>
  `;

  const btn = document.getElementById('launch-btn');
  btn?.addEventListener('click', (ev) => {
    openExpandedGame(ev, `Boot Hill Daily #${ed} · Dead Man's Cut`);
  });
}

async function init(): Promise<void> {
  render();
  try {
    const res = await fetch(apiUrl('/api/state'));
    if (res.ok) {
      const data = (await res.json()) as DailyStateResponse;
      dateUtc = data.dateUtc;
      editionNumber = data.editionNumber;
      difficultyLabel = data.difficultyLabel;
      community = data.community;
      user = data.user;
      render();

      subscribeLiveChannel(`bhd_${dateUtc}`, (msg) => {
        if (msg && typeof msg === 'object' && 'community' in msg) {
          community = (msg as { community: CommunitySummary }).community;
          render();
        }
      });
    }
  } catch {
    // Offline fallback renders cleanly
  }
  journeys.ready();
}

void init();
