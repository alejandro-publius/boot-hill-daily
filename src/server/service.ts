import {
  buildDailyShootout,
  evaluateRoundPlay,
  isValidDateUtc,
  maskToIndices,
  todayUtcString,
  type RoundPlayResult,
} from '../shared/daily.ts';
import {
  EPITAPH_PRESETS,
  type CommunitySummary,
  type CompletedShootoutRecord,
  type DailyStateResponse,
  type Faction,
  type FirstCutHonor,
  type GhostBossInfo,
  type LeaderboardRow,
  type PlaceTombstoneRequest,
  type SubmitShootoutRequest,
  type SubmitShootoutResponse,
  type TombstoneEntry,
  type UserSessionState,
} from '../shared/protocol.ts';
import type { KeyValueStore } from './store.ts';

export interface RequestContext {
  userId: string | null;
  username: string | null;
  postId: string | null;
  subredditName: string;
  postDateUtc?: string | null;
  isPracticePost?: boolean;
}

export interface RedditGateway {
  getSnoovatarUrl(username: string): Promise<string | null>;
  setUserFlair(subredditName: string, username: string, text: string, faction: Faction): Promise<boolean>;
  submitUserComment(postId: string, text: string): Promise<string | null>;
  subscribeCurrentUser(): Promise<void>;
  publishRealtime(channel: string, payload: unknown): Promise<void>;
  submitDailyCustomPost(opts: {
    subredditName: string;
    title: string;
    dateUtc: string;
    isPractice: boolean;
    fallbackText: string;
  }): Promise<{ postId: string; url: string }>;
  highlightPost(postId: string): Promise<void>;
  unhighlightPost(postId: string): Promise<void>;
  submitStickyRecapComment(postId: string, text: string): Promise<string | null>;
}

const THIRTY_DAYS_SECONDS = 30 * 86_400;

export function addUtcDays(dateUtc: string, deltaDays: number): string {
  const ms = Date.parse(`${dateUtc}T00:00:00Z`) + deltaDays * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

function defaultBoss(dateUtc: string): GhostBossInfo {
  return {
    username: 'Outlaw_Billy',
    faction: 'cowboy',
    score: 690,
    parScore: 720,
    handLabel: 'Full House, Aces over Kings',
    snoovatarUrl: null,
    dateUtc,
    isDefaultBoss: true,
  };
}

export class BootHillService {
  private readonly store: KeyValueStore;
  private readonly reddit: RedditGateway;

  constructor(deps: { store: KeyValueStore; reddit: RedditGateway }) {
    this.store = deps.store;
    this.reddit = deps.reddit;
  }

  private resolveDate(ctx: RequestContext, explicitDate?: string): string {
    if (explicitDate && isValidDateUtc(explicitDate)) return explicitDate;
    if (ctx.postDateUtc && isValidDateUtc(ctx.postDateUtc)) return ctx.postDateUtc;
    return todayUtcString();
  }

  async getBossForDate(dateUtc: string): Promise<GhostBossInfo> {
    const raw = await this.store.get(`boss:for:${dateUtc}`);
    if (raw) {
      try {
        return JSON.parse(raw) as GhostBossInfo;
      } catch {
        // fall through
      }
    }
    return defaultBoss(dateUtc);
  }

  async getCommunitySummary(dateUtc: string): Promise<CommunitySummary> {
    const [warHash, totalPlayers, topEntries, boss, firstGoldenRaw, tombsRaw] =
      await Promise.all([
        this.store.hGetAll(`war:daily:${dateUtc}`),
        this.store.zCard(`lb:daily:${dateUtc}`),
        this.store.zRange(`lb:daily:${dateUtc}`, 0, 2, { by: 'rank', reverse: true }),
        this.getBossForDate(dateUtc),
        this.store.hGet(`lines:daily:${dateUtc}`, 'first_golden'),
        this.store.get(`tombs:daily:${dateUtc}`),
      ]);

    const top3: LeaderboardRow[] = [];
    for (let i = 0; i < topEntries.length; i++) {
      const entry = topEntries[i]!;
      const metaRaw = await this.store.hGet(`players:daily:${dateUtc}`, entry.member);
      let meta: {
        username?: string;
        faction?: Faction;
        score?: number;
        wins?: number;
        goldenCuts?: number;
        snoovatarUrl?: string | null;
      } = {};
      if (metaRaw) {
        try {
          meta = JSON.parse(metaRaw);
        } catch {
          // ignore
        }
      }
      top3.push({
        rank: i + 1,
        username: meta.username ?? entry.member,
        faction: meta.faction ?? 'cowboy',
        score: meta.score ?? Math.floor(entry.score),
        wins: meta.wins ?? 0,
        goldenCuts: meta.goldenCuts ?? 0,
        snoovatarUrl: meta.snoovatarUrl ?? null,
      });
    }

    let firstGoldenOutlaw: FirstCutHonor | null = null;
    if (firstGoldenRaw) {
      try {
        firstGoldenOutlaw = JSON.parse(firstGoldenRaw) as FirstCutHonor;
      } catch {
        // ignore
      }
    }

    let latestTombstones: TombstoneEntry[] = [];
    if (tombsRaw) {
      try {
        latestTombstones = JSON.parse(tombsRaw) as TombstoneEntry[];
      } catch {
        // ignore
      }
    }

    return {
      totalPlayers,
      beatBossCount: Number(warHash.beat_boss ?? '0'),
      cowboyPlayers: Number(warHash.cowboy_players ?? '0'),
      wizardPlayers: Number(warHash.wizard_players ?? '0'),
      cowboyPoints: 500 + Number(warHash.cowboy_pts ?? '0'),
      wizardPoints: 500 + Number(warHash.wizard_pts ?? '0'),
      top3,
      boss,
      firstGoldenOutlaw,
      latestTombstones,
    };
  }

  async getUserState(ctx: RequestContext, dateUtc: string): Promise<UserSessionState> {
    if (!ctx.userId || !ctx.username) {
      return {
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
    }

    const [stats, runRaw, flagsHash] = await Promise.all([
      this.store.hGetAll(`user:${ctx.userId}:stats`),
      this.store.get(`user:${ctx.userId}:run:${dateUtc}`),
      this.store.hGetAll(`user:${ctx.userId}:flags:${dateUtc}`),
    ]);

    let savedRun: CompletedShootoutRecord | null = null;
    if (runRaw) {
      try {
        savedRun = JSON.parse(runRaw) as CompletedShootoutRecord;
      } catch {
        // ignore
      }
    }

    const faction: Faction | null =
      stats.faction === 'cowboy' || stats.faction === 'wizard' ? stats.faction : null;

    return {
      loggedIn: true,
      username: ctx.username,
      snoovatarUrl: stats.snoovatarUrl || null,
      faction,
      streak: Number(stats.streak ?? '0'),
      bestStreak: Number(stats.bestStreak ?? '0'),
      alreadyCompleted: savedRun !== null,
      savedRun,
      commentPosted: flagsHash.comment === '1',
      tombstonePlaced: flagsHash.tombstone === '1',
    };
  }

  async getDailyState(ctx: RequestContext, requestedDate?: string): Promise<DailyStateResponse> {
    const dateUtc = this.resolveDate(ctx, requestedDate);
    const shootout = buildDailyShootout(dateUtc);
    const [community, user] = await Promise.all([
      this.getCommunitySummary(dateUtc),
      this.getUserState(ctx, dateUtc),
    ]);

    return {
      dateUtc,
      editionNumber: shootout.editionNumber,
      difficultyLabel: shootout.difficultyLabel,
      totalParScore: shootout.totalParScore,
      subredditName: ctx.subredditName,
      isPracticePost: Boolean(ctx.isPracticePost),
      rounds: shootout.rounds,
      community,
      user,
    };
  }

  async submitShootout(
    ctx: RequestContext,
    req: SubmitShootoutRequest,
  ): Promise<SubmitShootoutResponse> {
    const dateUtc = this.resolveDate(ctx, req.dateUtc);
    const shootout = buildDailyShootout(dateUtc);
    const faction: Faction = req.faction === 'wizard' ? 'wizard' : 'cowboy';
    const cleanMasks: [number, number, number] = [
      Math.max(0, Math.min(31, Math.trunc(req.masks[0] ?? 0))),
      Math.max(0, Math.min(31, Math.trunc(req.masks[1] ?? 0))),
      Math.max(0, Math.min(31, Math.trunc(req.masks[2] ?? 0))),
    ];

    // Server-side deterministic move replay (anti-cheat): never trust client scores.
    const rounds: [RoundPlayResult, RoundPlayResult, RoundPlayResult] = [
      evaluateRoundPlay(shootout.rounds[0], maskToIndices(cleanMasks[0])),
      evaluateRoundPlay(shootout.rounds[1], maskToIndices(cleanMasks[1])),
      evaluateRoundPlay(shootout.rounds[2], maskToIndices(cleanMasks[2])),
    ];

    const score = rounds[0].score + rounds[1].score + rounds[2].score;
    const wins = rounds.filter((r) => r.winner === 'cowboy').length;
    const goldenCuts = rounds.filter((r) => r.isGoldenCut).length;

    // Guest / unranked path returns verified evaluation without mutating leaderboards.
    if (!ctx.userId || !ctx.username || ctx.isPracticePost) {
      const community = await this.getCommunitySummary(dateUtc);
      const user = await this.getUserState(ctx, dateUtc);
      return {
        ok: true,
        ranked: false,
        record: {
          dateUtc,
          faction,
          masks: cleanMasks,
          score,
          parScore: shootout.totalParScore,
          wins,
          goldenCuts,
          rank: Math.max(1, community.totalPlayers + 1),
          percentile: 100,
          submittedAt: Date.now(),
        },
        rounds,
        claimedFirstGolden: false,
        flairApplied: false,
        community,
        user,
      };
    }

    // Enforce 1 ranked submission per user per UTC day.
    const existingRaw = await this.store.get(`user:${ctx.userId}:run:${dateUtc}`);
    if (existingRaw) {
      const existing = JSON.parse(existingRaw) as CompletedShootoutRecord;
      const [community, user] = await Promise.all([
        this.getCommunitySummary(dateUtc),
        this.getUserState(ctx, dateUtc),
      ]);
      return {
        ok: true,
        ranked: true,
        record: existing,
        rounds,
        claimedFirstGolden: false,
        flairApplied: false,
        community,
        user,
      };
    }

    const snoovatarUrl = await this.reddit.getSnoovatarUrl(ctx.username).catch(() => null);

    // Update user rolling UTC streak.
    const prevStats = await this.store.hGetAll(`user:${ctx.userId}:stats`);
    const yesterdayUtc = addUtcDays(dateUtc, -1);
    const prevStreak = Number(prevStats.streak ?? '0');
    const nextStreak =
      prevStats.lastDateUtc === dateUtc
        ? prevStreak
        : prevStats.lastDateUtc === yesterdayUtc
          ? prevStreak + 1
          : 1;
    const bestStreak = Math.max(Number(prevStats.bestStreak ?? '0'), nextStreak);

    await this.store.hSet(`user:${ctx.userId}:stats`, {
      username: ctx.username,
      faction,
      streak: String(nextStreak),
      bestStreak: String(bestStreak),
      lastDateUtc: dateUtc,
      snoovatarUrl: snoovatarUrl ?? '',
    });

    // Composite ZSET score breaks ties cleanly by Golden Cuts, then Deal Wins.
    const compositeScore = score + goldenCuts * 0.01 + wins * 0.0001;
    await this.store.zAdd(`lb:daily:${dateUtc}`, {
      member: ctx.userId,
      score: compositeScore,
    });
    await this.store.hSet(`players:daily:${dateUtc}`, {
      [ctx.userId]: JSON.stringify({
        username: ctx.username,
        faction,
        score,
        wins,
        goldenCuts,
        snoovatarUrl,
      }),
    });

    // Update Cowboys vs. Wizards Faction War counters.
    await this.store.hIncrBy(
      `war:daily:${dateUtc}`,
      faction === 'cowboy' ? 'cowboy_players' : 'wizard_players',
      1,
    );
    await this.store.hIncrBy(
      `war:daily:${dateUtc}`,
      faction === 'cowboy' ? 'cowboy_pts' : 'wizard_pts',
      score,
    );
    if (rounds[2].winner === 'cowboy') {
      await this.store.hIncrBy(`war:daily:${dateUtc}`, 'beat_boss', 1);
    }

    // Atomic hSetNX stamp for the FIRST Outlaw to achieve a Golden Cut on Boss Round or 3/3 sweep!
    let claimedFirstGolden = false;
    if (goldenCuts >= 2 || rounds[2].isGoldenCut) {
      const honor: FirstCutHonor = { username: ctx.username, snoovatarUrl, score };
      const wonRace = await this.store.hSetNX(
        `lines:daily:${dateUtc}`,
        'first_golden',
        JSON.stringify(honor),
      );
      claimedFirstGolden = wonRace === 1;
    }

    // Compute exact leaderboard rank & percentile.
    const allDesc = await this.store.zRange(`lb:daily:${dateUtc}`, 0, -1, {
      by: 'rank',
      reverse: true,
    });
    const idx = allDesc.findIndex((e) => e.member === ctx.userId);
    const rank = idx >= 0 ? idx + 1 : 1;
    const total = Math.max(1, allDesc.length);
    const percentile = Math.max(1, Math.round(((total - rank + 1) / total) * 100));

    // If this player now holds #1 today, promote them as Tomorrow's Round 3 Wanted Boss!
    if (rank === 1) {
      const tomorrowUtc = addUtcDays(dateUtc, 1);
      const nextBoss: GhostBossInfo = {
        username: ctx.username,
        faction,
        score,
        parScore: shootout.totalParScore,
        handLabel: rounds[2].youLabel,
        snoovatarUrl,
        dateUtc: tomorrowUtc,
        isDefaultBoss: false,
      };
      await this.store.set(`boss:for:${tomorrowUtc}`, JSON.stringify(nextBoss));
    }

    const record: CompletedShootoutRecord = {
      dateUtc,
      faction,
      masks: cleanMasks,
      score,
      parScore: shootout.totalParScore,
      wins,
      goldenCuts,
      rank,
      percentile,
      submittedAt: Date.now(),
    };

    const runKey = `user:${ctx.userId}:run:${dateUtc}`;
    await this.store.set(runKey, JSON.stringify(record));
    await this.store.expire(runKey, THIRTY_DAYS_SECONDS);

    // Apply dynamic faction + streak user flair.
    const flairLabel = `${faction === 'cowboy' ? '🤠 Cowboy' : '🧙 Wizard'} · 🔥 ${nextStreak}d`;
    const flairApplied = await this.reddit
      .setUserFlair(ctx.subredditName, ctx.username, flairLabel, faction)
      .catch(() => false);

    const [community, user] = await Promise.all([
      this.getCommunitySummary(dateUtc),
      this.getUserState(ctx, dateUtc),
    ]);

    await this.reddit
      .publishRealtime(`bhd_${dateUtc}`, { community })
      .catch(() => undefined);

    return {
      ok: true,
      ranked: true,
      record,
      rounds,
      claimedFirstGolden,
      flairApplied,
      community,
      user,
    };
  }

  async pledgeFaction(
    ctx: RequestContext,
    dateUtc: string,
    faction: Faction,
  ): Promise<{ ok: boolean; flairApplied: boolean; community: CommunitySummary }> {
    const safeDate = this.resolveDate(ctx, dateUtc);
    const cleanFaction: Faction = faction === 'wizard' ? 'wizard' : 'cowboy';
    let flairApplied = false;
    if (ctx.userId && ctx.username) {
      const stats = await this.store.hGetAll(`user:${ctx.userId}:stats`);
      const streak = Math.max(1, Number(stats.streak ?? '1'));
      await this.store.hSet(`user:${ctx.userId}:stats`, { faction: cleanFaction });
      const flairLabel = `${cleanFaction === 'cowboy' ? '🤠 Cowboy' : '🧙 Wizard'} · 🔥 ${streak}d`;
      flairApplied = await this.reddit
        .setUserFlair(ctx.subredditName, ctx.username, flairLabel, cleanFaction)
        .catch(() => false);
    }
    const community = await this.getCommunitySummary(safeDate);
    return { ok: true, flairApplied, community };
  }

  async placeTombstone(
    ctx: RequestContext,
    req: PlaceTombstoneRequest,
  ): Promise<{ ok: boolean; community: CommunitySummary }> {
    const dateUtc = this.resolveDate(ctx, req.dateUtc);
    if (!ctx.userId || !ctx.username) {
      return { ok: false, community: await this.getCommunitySummary(dateUtc) };
    }
    const preset = EPITAPH_PRESETS.find((p) => p.id === req.epitaphId);
    if (!preset) {
      return { ok: false, community: await this.getCommunitySummary(dateUtc) };
    }
    const wonFlag = await this.store.hSetNX(
      `user:${ctx.userId}:flags:${dateUtc}`,
      'tombstone',
      '1',
    );
    if (wonFlag === 1) {
      await this.store.expire(`user:${ctx.userId}:flags:${dateUtc}`, THIRTY_DAYS_SECONDS);
      const stats = await this.store.hGetAll(`user:${ctx.userId}:stats`);
      const faction: Faction = stats.faction === 'wizard' ? 'wizard' : 'cowboy';
      const existingRaw = await this.store.get(`tombs:daily:${dateUtc}`);
      const list: TombstoneEntry[] = existingRaw ? (JSON.parse(existingRaw) as TombstoneEntry[]) : [];
      list.unshift({
        username: ctx.username,
        faction,
        epitaphId: preset.id,
        epitaphText: preset.text,
        roundLost: req.roundLost,
        createdAt: Date.now(),
      });
      await this.store.set(`tombs:daily:${dateUtc}`, JSON.stringify(list.slice(0, 8)));
    }
    const community = await this.getCommunitySummary(dateUtc);
    await this.reddit.publishRealtime(`bhd_${dateUtc}`, { community }).catch(() => undefined);
    return { ok: true, community };
  }

  async postReceiptComment(
    ctx: RequestContext,
    dateUtc: string,
    text: string,
  ): Promise<{ ok: boolean; commentId?: string; message?: string }> {
    const safeDate = this.resolveDate(ctx, dateUtc);
    if (!ctx.userId || !ctx.postId) {
      return { ok: false, message: 'Sign in on Reddit to post your receipt.' };
    }
    const firstPost = await this.store.hSetNX(
      `user:${ctx.userId}:flags:${safeDate}`,
      'comment',
      '1',
    );
    if (firstPost === 0) {
      return { ok: false, message: 'You already posted your receipt today.' };
    }
    await this.store.expire(`user:${ctx.userId}:flags:${safeDate}`, THIRTY_DAYS_SECONDS);

    // Strip any card codes just in case a client tampers with receipt text.
    const safeText = String(text ?? '')
      .slice(0, 280)
      .replace(/\b[2-9TJQKA][SHDC]\b/g, '🂠');
    const commentId = await this.reddit.submitUserComment(ctx.postId, safeText);
    return { ok: Boolean(commentId), commentId: commentId ?? undefined };
  }

  /**
   * Publishes Today's Daily Shootout custom post (idempotent per UTC day unless isPractice),
   * rotates Community Highlights (`0.14.7` post.highlight / unhighlight), and pins a starter comment.
   */
  async publishDailyDealPost(opts: {
    subredditName: string;
    dateUtc?: string;
    isPractice?: boolean;
  }): Promise<{ postId: string; url: string; alreadyPosted: boolean }> {
    const dateUtc = opts.dateUtc && isValidDateUtc(opts.dateUtc) ? opts.dateUtc : todayUtcString();
    const isPractice = Boolean(opts.isPractice);

    if (!isPractice) {
      const existingPostId = await this.store.get(`post:byDate:${dateUtc}`);
      const existingUrl = await this.store.get(`postUrl:byDate:${dateUtc}`);
      if (existingPostId && existingUrl) {
        return { postId: existingPostId, url: existingUrl, alreadyPosted: true };
      }
    }

    const shootout = buildDailyShootout(dateUtc);
    const boss = await this.getBossForDate(dateUtc);
    const ed = String(shootout.editionNumber).padStart(3, '0');
    const bossLabel = boss.isDefaultBoss ? 'Outlaw Billy' : `u/${boss.username}`;
    const title = isPractice
      ? `Boot Hill Daily [Practice Table] — Dead Man's Cut`
      : `Boot Hill Daily #${ed} (${dateUtc}) — ${shootout.difficultyLabel} · Wanted: ${bossLabel}`;

    const created = await this.reddit.submitDailyCustomPost({
      subredditName: opts.subredditName,
      title,
      dateUtc,
      isPractice,
      fallbackText: `Play Boot Hill Daily #${ed} inside Reddit: three seeded five-card draw hands where your discards shift the Wizard's draw rail.`,
    });

    await this.store.hSet(`post:meta:${created.postId}`, {
      dateUtc,
      isPractice: isPractice ? '1' : '0',
    });

    if (!isPractice) {
      const prevHighlightId = await this.store.get('post:highlighted:current');
      if (prevHighlightId && prevHighlightId !== created.postId) {
        await this.reddit.unhighlightPost(prevHighlightId).catch(() => undefined);
      }
      await this.reddit.highlightPost(created.postId).catch(() => undefined);
      await this.store.set('post:highlighted:current', created.postId);
      await this.store.set(`post:byDate:${dateUtc}`, created.postId);
      await this.store.set(`postUrl:byDate:${dateUtc}`, created.url);

      await this.reddit
        .submitStickyRecapComment(
          created.postId,
          `**Boot Hill Daily #${ed}** — Today's Round 3 Wanted Boss is **${bossLabel}** (${boss.score} pts).\n\nShare your spoiler-free receipt below and keep the exact winning card indices under wraps!`,
        )
        .catch(() => null);
    }

    return { postId: created.postId, url: created.url, alreadyPosted: false };
  }

  async cleanupDeletedPost(postId: string): Promise<void> {
    const meta = await this.store.hGetAll(`post:meta:${postId}`);
    await this.store.del(`post:meta:${postId}`);
    if (meta.dateUtc) {
      const mapped = await this.store.get(`post:byDate:${meta.dateUtc}`);
      if (mapped === postId) {
        await this.store.del(`post:byDate:${meta.dateUtc}`, `postUrl:byDate:${meta.dateUtc}`);
      }
    }
    const currentHl = await this.store.get('post:highlighted:current');
    if (currentHl === postId) {
      await this.store.del('post:highlighted:current');
    }
  }
}
