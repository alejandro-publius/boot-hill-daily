# Boot Hill Daily: Dead Man's Cut

**Three seeded hands at the Saloon's back table. One visible draw rail. Steal the Wizard's outs before High Noon.**

Built natively on **Reddit Devvit Web (`@devvit/web@0.15.6`)** for **Reddit's Game of the Day Hackathon** (*Best Ported Daily Game* + *Best Daily Game*).

---

## Overview

Every day at `00:00 UTC`, every player on Reddit sits down to the exact same **3-Deal Saloon Shootout** (*Sundown · Midnight · High Noon*):

1. **Five-card draw with zero betting and zero luck:** Standard poker hand ranks decide each deal—there are no chips, wagers, or RNG retries.
2. **The Saloon Rail (*Dead Man's Cut*):** Because the 52-card shoe is fixed by today's UTC date and **you draw first**, the next cards of the shoe sit face-up on the brass rail while the opponent flashes a face-up **Tell card**. As you tap `0–5` cards to toss, live **`YOU`** and **`FOE`** markers slide along the rail—letting you **cut the Wizard off from his Trip Ace or Flush card** and pull it into your own hand.
3. **Deal 3 — Yesterday's `#1` Champion Is Today's Wanted Boss:** Beat the Saloon Wizard at Sundown and Midnight to face **Yesterday's `#1` Redditor** at High Noon (*Outlaw Billy* on Day 1). Score highest today to put **your username and Snoovatar** on tomorrow's Wanted Poster—or leave a **Boot Hill Tombstone** epitaph if you bust out.
4. **Posse vs. Coven Faction War:** Pledge **Cowboys** or **Wizards**, push the live `@devvit/realtime` subreddit tug-of-war meter, earn dynamic streak flair, and share a 1-tap spoiler-free receipt to the comments.

---

## Original IP & Port Disclosure

This project is a newly built Reddit Devvit Web adaptation of our own original MIT-licensed game **Cowboys vs. Wizards** (`Copyright (c) 2026 Alejandro Velazquez`, frozen reference commit `43dd8179` at `https://github.com/alejandro-publius/cowboys-vs-wizards`).

| Layer | Carried Over from `Cowboys vs. Wizards` (`43dd8179`) | Built Brand-New for Reddit (`Dec 5–8, 2026`) |
| :--- | :--- | :--- |
| **Core Rules** | Pure 5-card draw evaluator, hand comparator, deterministic `chooseDiscards`, & `mulberry32` PRNG (`apps/boot-hill-poker/engine.js`) | TypeScript port + exact `32`-mask `solveDeal` par solver + calibrated 3-deal daily shootout generator (*Dead Man's Cut* rail & Tell mechanics) |
| **Client UX** | Lantern-lit Sundown Mesa saloon art & optional CRT phosphor mode | Portrait-first tactile SVG saloon cards, live rail-shift preview badges, scroll-trap-free inline feed card (`splash.html`), & `_direct_launch` (`0.15.4`) |
| **Reddit Backend** | None (was static browser/CLI only) | Devvit `0.15.6` server, Redis ZSET daily leaderboard, Yesterday's `#1` Ghost Boss promotion, Boot Hill Graveyard epitaphs, `@devvit/realtime` faction war, `00:00 UTC` cron with `post.highlight()` (`0.14.7`), `Devvit Journeys` (`0.15.4`), & logged-out guest play (`showLoginPrompt()`) |

---

## Quick Start & Commands

```sh
npm install
npm test          # Typecheck + Node unit/integration tests + client/server esbuild bundle
npm run local     # Run local multi-user browser preview at http://localhost:4173
npx devvit login  # Authenticate with Reddit Developer Platform
npm run playtest  # Live playtest in r/boot_hill_daily_dev
npm run upload    # Upload private version to developers.reddit.com (do NOT run publish during judging)
```

See [docs/ORCHESTRATION.md](docs/ORCHESTRATION.md) for the full Pull Request architecture and multi-agent roadmap.
