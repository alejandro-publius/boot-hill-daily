import { buildDailyShootout, todayUtcString } from '../shared/daily.ts';
import type { CommunitySummary, DailyStateResponse, UserSessionState } from '../shared/protocol.ts';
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

  const tomb = community.latestTombstones[0];
  const tombHtml = tomb
    ? `<div class="tombstone-ticker">🪦 Latest on Boot Hill — u/${escapeHtml(tomb.username)}: "${escapeHtml(tomb.epitaphText)}"</div>`
    : `<div class="tombstone-ticker">⚡ Zero luck: every toss shifts which rail cards the Wizard draws next.</div>`;

  const ctaLabel =
    user?.alreadyCompleted && user.savedRun
      ? `VIEW YOUR SCORECARD (${user.savedRun.score} PTS · #${user.savedRun.rank}) →`
      : `DRAW TODAY'S 3 HANDS →`;

  root.innerHTML = `
    <div class="splash-top">
      <span class="splash-kicker">#${ed} · ${escapeHtml(difficultyLabel)}</span>
      <span class="splash-kicker">${community.totalPlayers} ${community.totalPlayers === 1 ? 'Outlaw' : 'Outlaws'} Today</span>
    </div>

    <div class="splash-center">
      <h1 class="splash-title">BOOT HILL DAILY</h1>
      <p class="splash-sub">Three seeded hands. One visible draw rail. Cut the Wizard off his outs before High Noon.</p>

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
