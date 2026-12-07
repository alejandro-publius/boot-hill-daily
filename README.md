# Boot Hill Daily: Dead Man's Cut

**Three seeded hands at the Saloon's back table. One visible draw rail. Cut the Wizard off his outs—then duel real Redditors' recorded hands.**

Built natively on **Reddit Devvit Web (`@devvit/web@0.15.6` + `@devvit/analytics@0.15.6`)** for **Reddit's Game of the Day Hackathon** (*Best Daily Game* + *Best Ported Daily Game*).

---

## Why *Dead Man's Cut* Plays Unlike Any Other Daily Game on Reddit

Standard poker has luck. **Boot Hill Daily has zero luck and zero gambling:**

1. **The Visible 8-Card Saloon Rail (*Dead Man's Cut*):** Every UTC day (`00:00 UTC`), everyone on Reddit gets the exact same **3-Deal Shootout** (*Sundown · Midnight · High Noon*). You draw **first**, and your rival draws **right behind you** from the **8 face-up cards on the brass Saloon Rail** while flashing 1–2 face-up **Tell cards**. Tapping `0–5` cards to toss slides live **`🤠 YOU`**, **`⚡ STEAL`**, and **`🧙 FOE`** brackets across the rail—letting you **steal the Wizard's Ace or pair-maker right out of his draw window**.
2. **Turn-Based Cowboy vs. Wizard Duel Stage (`3 Hearts` HP + Signature Attacks):** Launching a turn plays a snappy, skippable **3-Beat Turn Sequence** (*Turn 1: Your Toss & Rail Pull* -> *Turn 2: Rival's Shifted Rail Pull* -> *Showdown 3D Card Flip & Signature Attack Clash*), unleashing poker-rank-scaled attacks from *Cowboys vs. Wizards* (**Six-Shooter Quickdraw / Arcane Bolt**, **Powder Blast / Rune Cannon**, **Golden Gatling Sweep / Hellfire Volley**) with synthesized WebAudio foley.
3. **Counterfactual "What-If" Showdown Scrubber:** After every deal, tap `What if: [Yours] [Pat] [1] [2] [3] [4] [5]` (with `★` marking the exact `32`-mask Par cut) to preview on the live table how *any* discard count would have shifted both hands—without altering your locked score.
4. **Yesterday's `#1` Scorer = Today's Round 3 Wanted Boss:** Claim `#1` on Today's Daily Leaderboard and **your Reddit username + Snoovatar** take over tomorrow's Round 3 High Noon Boss Poster. Bust out and carve an optional **Boot Hill Tombstone** that scrolls across the inline Reddit feed card.
5. **Zero-Wait `⚔️ VS Redditor` Duel Arena & 8 Unlockable Fighters:** Done with Today's Daily? Switch to **`⚔️ VS`** to fight **real Redditors' recorded 3-hand Gauntlets** on the shared Saloon Rail with zero matchmaking wait—climb **Bounty Rating (`RP`)**, **steal higher Wanted Titles** on upset wins, auto-mint your own **`#CODE` Counter-Gauntlet**, post **1-tap `#CODE` Challenges** to the Reddit comments, and unlock all **8 Cowboy & Wizard Archetypes** (*Outlaw Billy, Mesa Scout, High Noon Sheriff, Deadeye Gunslinger, Saloon Hexer, Veiled Tidecaller, Rune Cannonier, Lantern Wraith*).

---

## Official 4-Pillar Judging Rubric Alignment

| Rubric Pillar | Built & Verified in `boot-hill-daily` |
| :--- | :--- |
| **1. Delightful UX** *(Tie-Breaker #1)* | Scroll-trap-free inline feed card (`splash.html` with live Deal 1 Tell + Rail preview) + `_direct_launch` (`0.15.4`); `0px`-overflow `390×844` portrait table; `⚡ STEAL` tactical rail badges; 3-beat turn choreography + signature attack VFX; interactive `What if:` counterfactual scrubber; 1-tapYesterday Archive replay; optional CRT retro mode. |
| **2. Polish** | Pure vector SVG court/Ace medallions & fighter silhouettes (zero AI-generated card slop, zero external webview URLs); synthesized WebAudio attack & card foley with mute memory; split browser/server TypeScript (`0` warnings) + `17/17` unit/integration tests + 30-day seed calibration test in GitHub Actions CI; full keyboard (`1–5`, `D`, `0–5`, `U`, `C`) & VoiceOver ARIA live regions. |
| **3. Reddit-y** | Real `u/` usernames & Snoovatars; Yesterday's `#1` promoted to Today's Wanted Boss; dynamic Faction + Archetype + Elo + Streak User Flair (`🤠 High Noon Sheriff · 1048 RP · 🔥 3d`); 1-tap spoiler-free Daily Receipt comments & `#CODE` Gauntlet Challenge comments; seamless logged-out guest play -> `showLoginPrompt()` state restoration; `post.highlight()` (`0.14.7`) daily Community Highlights rotation; `@devvit/analytics` Journeys (`0.15.4`). |
| **4. Recurring Community Play** | `00:00 UTC` daily 3-deal rollover + weekly difficulty arc (*Monday Warmup* -> *Sunday Archmage Showdown*); per-round **How Reddit Survived Today** bars (`R1 · R2 · R3 Boss`); `@devvit/realtime` **Cowboys vs. Wizards** Faction Tug-of-War & **Saloon Kill-Feed**; async `#CODE` Redditor VS Gauntlets + Elo `RP` + Wanted Title stealing. |

---

## Original IP & Port Provenance (`Best Ported Daily Game`)

**Boot Hill Daily: Dead Man's Cut** is a newly built Reddit Devvit Web adaptation of our own original MIT-licensed game **Cowboys vs. Wizards** (`Copyright (c) 2026 Alejandro Velazquez`, frozen pre-port reference commit `43dd8179` at `https://github.com/alejandro-publius/cowboys-vs-wizards`).

| Layer | Carried Over from `Cowboys vs. Wizards` (`43dd8179`) | Built Brand-New for Reddit (`Dec 5–8, 2026`) |
| :--- | :--- | :--- |
| **Rules & Solver** | Pure 5-card draw evaluator, tie-free hand comparator, deterministic `chooseDiscards`, & `mulberry32` PRNG (`apps/boot-hill-poker/engine.js`) + Cowboy/Wizard faction & attack lore | TypeScript port + exact `32`-mask `solveDeal` & `solveVsDeal` solvers, 30-day calibrated 3-deal generator, visible 8-card Saloon Rail + `⚡ STEAL` badges, counterfactual `What-If` analyzer, & shared-shoe VS Gauntlet engine (`even`/`odd` seat split) |
| **Client & Feel** | Sundown Mesa / High Noon Standoff artwork & optional amber CRT mode | `390×844` portrait table, ornate SVG court/Ace cards, Cowboy vs. Wizard 3-Heart Duel Stage, 3-beat turn choreography, 6 weapon-specific WebAudio synths, inline `splash.html` card preview, & 8 unlockable Fighter Loadouts |
| **Reddit Backend** | None (original was static single-player web/CLI) | Devvit `0.15.6` Express server, tamper-proof move replay, Redis ZSET leaderboards, atomic `hSetNX` First-Outlaw honor, Yesterday's `#1` Wanted Boss promotion, per-round survival telemetry, Async VS Arena + Elo `RP` + `#CODE` thread challenges, `@devvit/realtime` Faction War & Kill-Feed, `00:00 UTC` scheduler with `post.highlight()` (`0.14.7`), & `onPostDelete` cleanup |

---

## Quick Start & Commands

```sh
npm install
npm test          # Split browser/server tsc + 17 Node unit/integration tests + esbuild bundles
npm run calendar  # Audit 14-day judging window seed calibration & win-mask windows
npm run local     # Run local multi-user preview at http://localhost:4173
npx devvit login  # Authenticate with Reddit Developer Platform
npm run playtest  # Live playtest in your <200-member Public test subreddit
npm run upload    # Upload private version to developers.reddit.com (do NOT run publish during judging)
```

See [docs/SUBMISSION-CHECKLIST.md](docs/SUBMISSION-CHECKLIST.md) for the `<0:52` demo video storyboard and Devpost checklist, and [docs/ORCHESTRATION.md](docs/ORCHESTRATION.md) for the PR architecture.
