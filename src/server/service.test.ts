import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDailyShootout, solveDeal } from '../shared/daily.ts';
import { solveVsDeal } from '../shared/duel.ts';
import { BootHillService, type RedditGateway } from './service.ts';
import { InMemoryStore } from './store.ts';

function makeFakeGateway() {
  const flairs: string[] = [];
  const comments: string[] = [];
  const highlights: string[] = [];
  const unhighlights: string[] = [];
  let postSeq = 0;

  const gateway: RedditGateway = {
    async getSnoovatarUrl(username) {
      return `https://i.redd.it/snoovatar/${username}.png`;
    },
    async setUserFlair(_sub, username, text) {
      flairs.push(`${username}:${text}`);
      return true;
    },
    async submitUserComment(targetId, text) {
      comments.push(`${targetId}::${text}`);
      return `t1_${comments.length}`;
    },
    async subscribeCurrentUser() {},
    async publishRealtime() {},
    async submitDailyCustomPost({ title, dateUtc }) {
      postSeq += 1;
      return {
        postId: `t3_post_${postSeq}`,
        url: `https://reddit.com/r/test/comments/${postSeq}/${encodeURIComponent(dateUtc)}`,
      };
    },
    async highlightPost(postId) {
      highlights.push(postId);
    },
    async unhighlightPost(postId) {
      unhighlights.push(postId);
    },
    async submitStickyRecapComment() {
      return 't1_sticky';
    },
  };

  return { gateway, flairs, comments, highlights, unhighlights };
}

test('BootHillService replays moves server-side, stamps First Outlaw via hSetNX, promotes Tomorrow Boss, and tracks streaks', async () => {
  const store = new InMemoryStore();
  const { gateway, flairs, comments } = makeFakeGateway();
  const service = new BootHillService({ store, reddit: gateway });

  const day1 = '2026-12-05';
  const shootout1 = buildDailyShootout(day1);
  const goldenMasks: [number, number, number] = [
    solveDeal(shootout1.rounds[0].seed, shootout1.rounds[0].tellCount).parMask,
    solveDeal(shootout1.rounds[1].seed, shootout1.rounds[1].tellCount).parMask,
    solveDeal(shootout1.rounds[2].seed, shootout1.rounds[2].tellCount).parMask,
  ];

  // Player 1 sweeps Golden Par on Day 1
  const res1 = await service.submitShootout(
    {
      userId: 't2_alice',
      username: 'alice_gunslinger',
      postId: 't3_1',
      subredditName: 'boot_hill_daily_dev',
    },
    { dateUtc: day1, faction: 'cowboy', masks: goldenMasks },
  );

  assert.equal(res1.ranked, true);
  assert.equal(res1.record.score, shootout1.totalParScore);
  assert.equal(res1.record.goldenCuts, 3);
  assert.equal(res1.record.rank, 1);
  assert.equal(res1.claimedFirstGolden, true);
  assert.deepEqual(res1.newlyDiscoveredRounds, [1, 2, 3]);
  assert.equal(res1.user.streak, 1);
  assert.match(flairs[0]!, /alice_gunslinger:🤠 Cowboy · 🔥 1d/);

  // Duplicate submission on same day is locked and returns original record
  const dup = await service.submitShootout(
    {
      userId: 't2_alice',
      username: 'alice_gunslinger',
      postId: 't3_1',
      subredditName: 'boot_hill_daily_dev',
    },
    { dateUtc: day1, faction: 'cowboy', masks: [0, 0, 0] },
  );
  assert.equal(dup.record.score, shootout1.totalParScore);
  assert.equal(dup.claimedFirstGolden, false);

  // Player 2 also sweeps Golden Par, but hSetNX prevents second First-Outlaw claim!
  const res2 = await service.submitShootout(
    {
      userId: 't2_bob',
      username: 'bob_archmage',
      postId: 't3_1',
      subredditName: 'boot_hill_daily_dev',
    },
    { dateUtc: day1, faction: 'wizard', masks: goldenMasks },
  );
  assert.equal(res2.claimedFirstGolden, false);
  assert.deepEqual(res2.newlyDiscoveredRounds, []);
  assert.equal(res2.community.totalPlayers, 2);
  assert.equal(res2.community.cutLedger?.[0]?.counts[String(goldenMasks[0])], 2);
  assert.equal(
    res2.community.cutLedger?.[0]?.discoverers[String(goldenMasks[0])],
    'alice_gunslinger',
  );

  // Player 3 clears Round 1 with an alternate valid winning cut and earns First-Discoverer credit on R1!
  const r1Sol = solveDeal(shootout1.rounds[0].seed, shootout1.rounds[0].tellCount);
  const altR1 = r1Sol.evaluations.find(
    (ev) => ev.winner === 'cowboy' && ev.mask !== goldenMasks[0],
  );
  assert.ok(altR1, 'Deal 1 should have an alternate winning cut');
  const res3 = await service.submitShootout(
    {
      userId: 't2_carol',
      username: 'carol_scout',
      postId: 't3_1',
      subredditName: 'boot_hill_daily_dev',
    },
    { dateUtc: day1, faction: 'cowboy', masks: [altR1.mask, goldenMasks[1], goldenMasks[2]] },
  );
  assert.deepEqual(res3.newlyDiscoveredRounds, [1]);
  assert.equal(
    res3.community.cutLedger?.[0]?.discoverers[String(altR1.mask)],
    'carol_scout',
  );

  // Tombstone placement + sanitization on receipt comments
  const tomb = await service.placeTombstone(
    {
      userId: 't2_bob',
      username: 'bob_archmage',
      postId: 't3_1',
      subredditName: 'boot_hill_daily_dev',
    },
    { dateUtc: day1, epitaphId: 'stood_pat', roundLost: 3 },
  );
  assert.equal(tomb.ok, true);
  assert.equal(tomb.community.latestTombstones[0]?.username, 'bob_archmage');

  const rc = await service.postReceiptComment(
    {
      userId: 't2_alice',
      username: 'alice_gunslinger',
      postId: 't3_1',
      subredditName: 'boot_hill_daily_dev',
    },
    day1,
    'Boot Hill Daily #005 · Secret card AS leaked?',
  );
  assert.equal(rc.ok, true);
  assert.equal(/\bAS\b/.test(comments[0]!), false);

  // Day 2: Alice should now appear as Round 3 Wanted Boss, and her streak increments to 2!
  const day2 = '2026-12-06';
  const stateDay2 = await service.getDailyState(
    {
      userId: 't2_alice',
      username: 'alice_gunslinger',
      postId: 't3_2',
      subredditName: 'boot_hill_daily_dev',
    },
    day2,
  );
  assert.equal(stateDay2.community.boss.username, 'alice_gunslinger');
  assert.equal(stateDay2.community.boss.isDefaultBoss, false);

  const resDay2 = await service.submitShootout(
    {
      userId: 't2_alice',
      username: 'alice_gunslinger',
      postId: 't3_2',
      subredditName: 'boot_hill_daily_dev',
    },
    { dateUtc: day2, faction: 'cowboy', masks: [0, 0, 0] },
  );
  assert.equal(resDay2.user.streak, 2);
});

test('publishDailyDealPost rotates Community Highlights (0.14.7) and cleanupDeletedPost removes keys', async () => {
  const store = new InMemoryStore();
  const { gateway, highlights, unhighlights } = makeFakeGateway();
  const service = new BootHillService({ store, reddit: gateway });

  const p1 = await service.publishDailyDealPost({
    subredditName: 'boot_hill_daily_dev',
    dateUtc: '2026-12-05',
  });
  assert.equal(p1.alreadyPosted, false);
  assert.deepEqual(highlights, ['t3_post_1']);

  // Idempotent on same day
  const p1Again = await service.publishDailyDealPost({
    subredditName: 'boot_hill_daily_dev',
    dateUtc: '2026-12-05',
  });
  assert.equal(p1Again.alreadyPosted, true);
  assert.equal(p1Again.postId, 't3_post_1');

  // Next day unhighlights yesterday's post and highlights today's!
  const p2 = await service.publishDailyDealPost({
    subredditName: 'boot_hill_daily_dev',
    dateUtc: '2026-12-06',
  });
  assert.equal(p2.postId, 't3_post_2');
  assert.deepEqual(unhighlights, ['t3_post_1']);
  assert.deepEqual(highlights, ['t3_post_1', 't3_post_2']);

  await service.cleanupDeletedPost('t3_post_2');
  const afterDel = await service.publishDailyDealPost({
    subredditName: 'boot_hill_daily_dev',
    dateUtc: '2026-12-06',
  });
  assert.equal(afterDel.alreadyPosted, false);

  // Verify 0.15.7 Commenting Game Scores pattern: score-only replies under sticky, human note posts top-level
  const { gateway: g2, comments: c2 } = makeFakeGateway();
  const s2 = new BootHillService({ store: new InMemoryStore(), reddit: g2 });
  const dailyPost = await s2.publishDailyDealPost({
    subredditName: 'boot_hill_daily_dev',
    dateUtc: '2026-12-07',
  });
  const scoreOnly = await s2.postReceiptComment(
    {
      userId: 't2_u1',
      username: 'u1',
      postId: dailyPost.postId,
      subredditName: 'boot_hill_daily_dev',
    },
    '2026-12-07',
    'Boot Hill Daily #007',
    '',
  );
  assert.equal(scoreOnly.threadedUnderSticky, true);
  assert.match(c2[0]!, /^t1_sticky::/);

  const withNote = await s2.postReceiptComment(
    {
      userId: 't2_u2',
      username: 'u2',
      postId: dailyPost.postId,
      subredditName: 'boot_hill_daily_dev',
    },
    '2026-12-07',
    'Boot Hill Daily #007',
    'Tossing my own Ace on Deal 3 felt wild!',
  );
  assert.equal(withNote.threadedUnderSticky, false);
  assert.match(c2[1]!, new RegExp(`^${dailyPost.postId}::Tossing my own Ace`));
});

test('VS Redditor Arena updates Elo, steals higher Wanted Titles, mints Counter-Gauntlets & posts #CODE challenges', async () => {
  const store = new InMemoryStore();
  const { gateway, comments } = makeFakeGateway();
  const service = new BootHillService({ store, reddit: gateway });

  const aliceCtx = {
    userId: 't2_alice',
    username: 'alice_outlaw',
    postId: 't3_vs',
    subredditName: 'boot_hill_daily_dev',
  };

  const initialLobby = await service.getVsLobby(aliceCtx);
  assert.ok(initialLobby.gauntlets.length >= 4);
  assert.equal(initialLobby.profile.rating, 1000);

  // Beat high-rated starter Lantern_Morrow (#WRTH, Rune Breaker, 1095 RP) to steal title & unlock archetypes!
  const target = initialLobby.gauntlets.find((g) => g.code === 'WRTH')!;
  const winMasks: [number, number, number] = [
    solveVsDeal(target.seeds[0], target.challengerSeat, target.challengerMasks[0], 2).parMask,
    solveVsDeal(target.seeds[1], target.challengerSeat, target.challengerMasks[1], 1).parMask,
    solveVsDeal(target.seeds[2], target.challengerSeat, target.challengerMasks[2], 1).parMask,
  ];

  const vsRes = await service.submitVsDuel(aliceCtx, {
    code: 'WRTH',
    faction: 'cowboy',
    masks: winMasks,
  });

  assert.equal(vsRes.ranked, true);
  assert.equal(vsRes.match.winner, 'you');
  assert.ok(vsRes.ratingDelta > 15);
  assert.equal(vsRes.stoleTitle, 'Rune Breaker');
  assert.ok(vsRes.newlyUnlockedArchetypes.includes('mesa_scout'));
  assert.ok(vsRes.publishedGauntlet !== null);

  // Equip newly unlocked archetype
  const eq = await service.equipArchetype(aliceCtx, 'mesa_scout');
  assert.equal(eq.ok, true);
  assert.equal(eq.profile.equippedArchetype, 'mesa_scout');

  // Post #CODE challenge comment & look up gauntlet by code
  const mintedCode = vsRes.publishedGauntlet!.code;
  const lookedUp = await service.getGauntletByCode(mintedCode);
  assert.equal(lookedUp?.challengerUsername, 'alice_outlaw');

  const postRes = await service.postGauntletComment(aliceCtx, mintedCode);
  assert.equal(postRes.ok, true);
  assert.match(comments[0]!, new RegExp(`#${mintedCode}`));
});
