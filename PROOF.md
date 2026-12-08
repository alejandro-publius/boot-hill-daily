# Boot Hill Daily: Dead Man's Cut — Verification & Port Proof (`PROOF.md`)

This document records verified, reproducible evidence for **Boot Hill Daily: Dead Man's Cut** (`@devvit/web@0.15.7`) across port provenance, zero-luck solver calibration, signed-out inline gameplay, and social mechanics.

---

## 1. Confirmed Pre-Hackathon Port Lineage (`Best Ported Daily Game`)

- **Original Source IP:** **Cowboys vs. Wizards** (`Copyright (c) 2026 Alejandro Velazquez`, MIT License)
- **Frozen Pre-Port Reference Commit:** `43dd8179` (`https://github.com/alejandro-publius/cowboys-vs-wizards/tree/43dd8179`)
- **What Carried Over Directly:**
  - Deterministic `mulberry32` seeded PRNG, 52-card shuffle, tie-free five-card draw hand evaluator (`evaluateHand`, `compareEvaluations`), and deterministic `chooseDiscards` opponent policy (`apps/boot-hill-poker/engine.js` -> ported to TypeScript in `src/shared/engine.ts`).
  - Original *Cowboys vs. Wizards* Sundown Mesa / High Noon Standoff pixel-art universe (`public/assets/sundown-mesa.webp`, `public/assets/showdown-standoff.webp`) and optional 1-tap Amber CRT BBS mode.
- **What Was Built Brand-New for Reddit (`Dec 5–8, 2026`, PRs `#1`–`#22`):**
  - **Zero-Splash `512px` Inline Devvit Post (`devvit.json` `default` -> `public/play.html`):** Opens directly onto the playable Saloon table with `0px` vertical/horizontal overflow at `520×512` and `390×512` and a 1-sentence pre-tap goal (*"Goal: Beat Rival's hand — toss cards to draw first & ⚡ STEAL theirs"*).
  - **Visible 8-Card Saloon Draw Rail + `⚡ STEAL` & Counterfactual `"What if:"` Scrubber (`src/shared/daily.ts`):** Exhaustive `32`-mask `solveDeal()` Par solver, live rail-shift brackets (`🤠 YOU`, `⚡ STEAL`, `🧙 FOE`), and post-hand counterfactual scrubber (`Pat`, `1`..`5★`).
  - **Open Sundown Mesa Desert Canyon Combat Stage (`src/client/stage.ts`):** Handcrafted `24×24` 16-bit full-body pixel-art sprites for 8 unlockable Cowboy & Wizard archetypes, floating segmented HP bars, live 45° weapon-diamond upgrades, dotted canyon sightlines, and 3-beat turn choreography.
  - **Reddit-Native Social Loop (`src/server/service.ts`):**
    1. **Yesterday's `#1` Scorer = Today's Round 3 High Noon Wanted Boss** (`u/username` + Snoovatar + defending score).
    2. **Winning Cuts Discovered & Rarity Ledger (`cuts:first` `hSetNX` + `cuts:counts`):** Credits the first `u/Redditor` to discover each valid winning discard mask on R1–R3 and computes live route rarity (`% of winners`).
    3. **Devvit `0.15.7` Commenting Game Scores Threading:** Score-only receipts reply cleanly under the post's pinned `stickyCommentId` (`T1`); receipts with human commentary post top-level (`T3`).
    4. **Zero-Wait `⚔️ VS Redditor` `#CODE` Gauntlet Arena (`src/shared/duel.ts`):** Async recorded 3-hand duels, Elo Bounty Rating (`RP`), upset Wanted Title stealing, and `@devvit/realtime` Faction War & Kill-Feed.

---

## 2. Reproducible Automated Verification (`npm test && npm run calendar`)

Anyone cloning this repository can verify all `17` unit/integration suites, split browser/server TypeScript compilation, esbuild bundle generation, and the 14-day judging-window seed audit in `< 3 seconds`:

```bash
npm install
npm test          # tsc (client + server) + 17/17 Node unit/integration tests + esbuild bundles
npm run calendar  # Audits 14 consecutive UTC judging days: confirms 0 degenerate 0-win or 32/32 trivial Boss deals
```

Verified behaviors in `src/server/service.test.ts`, `src/shared/daily.test.ts`, `src/shared/duel.test.ts`, and `src/client/stage.test.ts`:
- Tamper-proof server-side move replay (client scores are never trusted; server replays `masks: [m0, m1, m2]` against UTC seed).
- Signed-out guest completion (`ranked: false`) returns full verified 3-round evaluation, community survival bars, and cut-discovery rarity without throwing auth errors, and restores seamlessly after `showLoginPrompt()`.
- Atomic `hSetNX` race safety on both `First Golden Cut` honor and per-round `First-Discoverer` cut credits.
- Day `N` `#1` leaderboard finisher automatically promotes to Day `N+1` Round 3 Wanted Boss.

---

## 3. Signed-Out Viewport & Zero-Overflow Verification

Verified in headless Chromium across all 3 target Devvit viewports with **`0` console/page errors** and **`0` external webview URLs**:

| Viewport | Context | Active Play Box | Round Reveal + `What if:` Box | Overflow |
| :--- | :--- | :---: | :---: | :---: |
| **`520 × 512`** | Desktop `reddit.com` inline `"tall"` post iframe | `520 × 512` | `520 × 512` | **`0px` H / `0px` V** |
| **`390 × 512`** | Mobile Reddit feed inline `"tall"` post iframe | `390 × 512` | `390 × 512` | **`0px` H / `0px` V** |
| **`390 × 844`** | Mobile expanded fullscreen view (`⛶`) | `390 × 844` | `390 × 844` | **`0px` H / `0px` V** |

---

## 4. Live Public Subreddit Judge Checklist (Pre-Submission Gate)

Before submitting on Devpost, verify every item below in a **private/incognito browser window (signed out)**:

- [ ] Demo subreddit is **Public** (`< 200` members) and **18+ / Mature Content is OFF** (so signed-out judges never hit a 404 or Mature gate).
- [ ] Private build uploaded via `npx devvit login && npm run upload` (**not** `devvit publish` during judging) and installed on the Public demo subreddit.
- [ ] Live Daily Shootout post created via **`🤠 Post Today's Boot Hill Shootout`** (pinned to Community Highlights via `post.highlight()` with pinned `0.15.7` score thread).
- [ ] **Incognito Signed-Out Solve Verified:** Open the live Reddit post URL signed out at `390px` mobile width -> play Deals 1–3 inline inside `512px` -> confirm Scorecard, `HOW REDDIT SURVIVED TODAY`, `WINNING CUTS DISCOVERED & RARITY`, and `🔑 LOG IN TO SAVE STREAK & BOUNTY RP` render cleanly.
- [ ] **Logged-In + Second-Account Activity Verified:** Complete a logged-in run -> verify score-only reply under pinned `stickyCommentId`, top-level human-commentary receipt, `#CODE` VS Gauntlet comment, user flair update, and `#1` Wanted Boss promotion.
