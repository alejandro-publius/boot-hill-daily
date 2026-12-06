// Local multi-user preview server (`npm run local`).
// Lets developers & playtesters test splash.html, play.html, logged-in users (?user=alex),
// and logged-out guests (?guest=1) in any browser at http://localhost:4173.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { buildDailyShootout, solveDeal, todayUtcString } from '../src/shared/daily.ts';
import { createGauntletSeeds, solveVsDeal } from '../src/shared/duel.ts';
import { createAppRouter } from '../src/server/router.ts';
import { BootHillService, type RedditGateway } from '../src/server/service.ts';
import { InMemoryStore } from '../src/server/store.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, '../public');

const store = new InMemoryStore();
const comments: Array<{ postId: string; text: string }> = [];

const localReddit: RedditGateway = {
  async getSnoovatarUrl() {
    return null;
  },
  async setUserFlair(_sub, username, text) {
    console.log(`[local flair] u/${username} -> "${text}"`);
    return true;
  },
  async submitUserComment(postId, text) {
    const id = `t1_local_${comments.length + 1}`;
    comments.push({ postId, text });
    console.log(`[local comment ${id}]\n${text}`);
    return id;
  },
  async subscribeCurrentUser() {
    console.log('[local subscribe] subscribed to r/boot_hill_daily_dev');
  },
  async publishRealtime(channel) {
    console.log(`[local realtime] broadcast on ${channel}`);
  },
  async submitDailyCustomPost({ title }) {
    const postId = `t3_local_${Date.now()}`;
    return { postId, url: `http://localhost:4173/splash.html` };
  },
  async highlightPost(postId) {
    console.log(`[local highlight] highlighted ${postId}`);
  },
  async unhighlightPost(postId) {
    console.log(`[local unhighlight] unhighlighted ${postId}`);
  },
  async submitStickyRecapComment(_postId, text) {
    console.log(`[local sticky]\n${text}`);
    return 't1_sticky';
  },
};

const service = new BootHillService({ store, reddit: localReddit });

// Seed 3 realistic saloon players so the leaderboard, faction bar & tombstones feel alive immediately!
async function seedDemoTown(): Promise<void> {
  const today = todayUtcString();
  const shootout = buildDailyShootout(today);
  const s0 = solveDeal(shootout.rounds[0].seed, shootout.rounds[0].tellCount);
  const s1 = solveDeal(shootout.rounds[1].seed, shootout.rounds[1].tellCount);
  const s2 = solveDeal(shootout.rounds[2].seed, shootout.rounds[2].tellCount);

  await service.submitShootout(
    {
      userId: 't2_doc',
      username: 'doc_holliday',
      postId: 't3_demo',
      subredditName: 'boot_hill_daily_dev',
    },
    { dateUtc: today, faction: 'cowboy', masks: [s0.parMask, s1.parMask, s2.naiveMask] },
  );
  await service.submitShootout(
    {
      userId: 't2_merlin',
      username: 'hex_weaver',
      postId: 't3_demo',
      subredditName: 'boot_hill_daily_dev',
    },
    { dateUtc: today, faction: 'wizard', masks: [s0.naiveMask, s1.parMask, s2.naiveMask] },
  );
  await service.placeTombstone(
    {
      userId: 't2_merlin',
      username: 'hex_weaver',
      postId: 't3_demo',
      subredditName: 'boot_hill_daily_dev',
    },
    { dateUtc: today, epitaphId: 'ace_left', roundLost: 3 },
  );

  // Also seed real simulated Redditor VS Gauntlets + a live Kill-Feed duel!
  const docSeeds = createGauntletSeeds('redditor:doc_holliday');
  await service.throwGauntlet(
    {
      userId: 't2_doc',
      username: 'doc_holliday',
      postId: 't3_demo',
      subredditName: 'boot_hill_daily_dev',
    },
    {
      faction: 'cowboy',
      archetypeId: 'sheriff',
      seeds: docSeeds,
      challengerSeat: 'even',
      masks: [5, 12, 3],
      taunt: 'Think you can out-draw my Peacemaker on the shared rail?',
    },
  );

  const merlinVsMasks: [number, number, number] = [
    solveVsDeal('vs-gauntlet:starter:B1LY:r1', 'even', 0, 2).parMask,
    solveVsDeal('vs-gauntlet:starter:B1LY:r2', 'even', 0, 1).parMask,
    0,
  ];
  await service.submitVsDuel(
    {
      userId: 't2_merlin',
      username: 'hex_weaver',
      postId: 't3_demo',
      subredditName: 'boot_hill_daily_dev',
    },
    {
      code: 'B1LY',
      faction: 'wizard',
      archetypeId: 'rune_mage',
      masks: merlinVsMasks,
    },
  );
}

const api = createAppRouter({
  service,
  reddit: localReddit,
  async resolveContext(req) {
    const isGuest = req.query.guest === '1';
    const userParam =
      typeof req.query.user === 'string' && req.query.user.trim()
        ? req.query.user.trim()
        : 'sheriff_alex';
    return {
      userId: isGuest ? null : `t2_${userParam.toLowerCase()}`,
      username: isGuest ? null : userParam,
      postId: 't3_demo',
      subredditName: 'boot_hill_daily_dev',
      postDateUtc: typeof req.query.date === 'string' ? req.query.date : null,
      isPracticePost: req.query.practice === '1',
    };
  },
});

const host = express();
host.get('/', (_req, res) => res.redirect('/splash.html'));
host.use(express.static(publicDir));
host.use(api);

const PORT = Number(process.env.PORT ?? 4173);
seedDemoTown().then(() => {
  host.listen(PORT, () => {
    console.log(`\n🤠 Boot Hill Daily local Saloon running:`);
    console.log(`   Inline Feed Splash: http://localhost:${PORT}/splash.html`);
    console.log(`   Saloon Play Table:  http://localhost:${PORT}/play.html?user=alex`);
    console.log(`   Logged-Out Guest:   http://localhost:${PORT}/play.html?guest=1\n`);
  });
});
