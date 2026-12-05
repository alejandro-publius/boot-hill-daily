# Boot Hill Daily — Architecture & PR Orchestration Plan

**Target:** `#1` in **Best Ported Daily Game (`$6,000`)** and Top-Podium contender in **Best Daily Game (`$15,000`)** at **Reddit's Game of the Day Hackathon** (Deadline: **Tue Dec 8, 2026 @ 6:00 PM PST**).

## Non-Negotiable Guardrails
1. **Frozen Kiroween Repos Untouched:** Never touch, commit, tag, or push to `alejandro-publius/cowboys-vs-wizards` or `cowboys-vs-wizards-night-watch`. All work happens exclusively in `alejandro-publius/boot-hill-daily`.
2. **One Branch & One PR Per Slice:** Every slice below lands via its own branch and GitHub Pull Request, gated by `npm test` (`tsc --noEmit` + `node --test` + `esbuild` client & server bundles) and GitHub Actions CI.
3. **Strict Devvit Rules Compliance:**
   - **Zero external links** inside the Devvit webview (`splash.html` / `play.html`). Port provenance lives only in `README.md` and the Devpost submission form.
   - **Zero gambling/betting mechanics:** Pure 5-card draw hand-rank puzzle vs. Par (no chips, ante, or wagering).
   - **Zero AI/dev jargon** in the player UI: no debug seeds, balance tables, or tool badges.
   - **Explicit user consent:** Commenting (`SUBMIT_COMMENT`) and subscribing (`SUBSCRIBE_TO_SUBREDDIT`) happen only on separate, optional buttons on the single Result Card—never gating gameplay.
   - **Keep App Unlisted/Private:** Use `npx devvit upload` (never `devvit publish` / `npm run launch`) and host the live demo post in a **Public** subreddit with `<200` members.

---

## Pull Request Roadmap

| PR | Branch | Scope & Deliverables | Key Acceptance Checks |
| :---: | :--- | :--- | :--- |
| **PR #1** | `feat/pr1-engine-and-solver` | Port `Boot Hill Poker` (`engine.ts`) + `mulberry32` (`rng.ts`) + build exact `32`-mask `solveDeal()` solver & calibrated 3-deal UTC daily generator (`daily.ts`: *Sundown · Midnight · High Noon*) where Deal 2–3 require a real *Dead Man's Cut* deck-shift to beat naive play. | Original + new solver unit tests pass; 30 consecutive UTC dates verified solvable with non-trivial cuts. |
| **PR #2** | `feat/pr2-saloon-play-ui` | Build expanded `play.html` + `src/client/play.ts`: mobile-first portrait Saloon table, crisp vector/SVG Western playing cards, face-up Opponent Tell card, live 6-card **Saloon Rail** (`🤠 YOU` / `🧙 FOE` sliding draw badges), keyboard `1–5` + `D` shortcuts, 1-tap `CRT` retro mode toggle, & WebAudio card/showdown stings. | Plays all 3 deals smoothly at `375×667` mobile & desktop with zero inner scrollbars; reduced-motion respected. |
| **PR #3** | `feat/pr3-splash-and-local-harness` | Build scroll-trap-free `splash.html` (`touch-action: pan-y`), `_direct_launch` (`0.15.4`) entry routing, Wanted Boss banner, live `Cowboys vs. Wizards` tug-of-war meter, latest Boot Hill Tombstone ticker, & `tools/local-server.ts` multi-user preview (`?user=billy`, `?guest=1`). | Inline splash loads `<100 KB` JS, zero vertical scroll hijacking, opens expanded mode with custom `0.15.0` title. |
| **PR #4** | `feat/pr4-server-redis-and-social` | Build Devvit `0.15.6` server (`src/server/`): server-side deterministic move replay (`anti-cheat`), Redis `ZSET` daily leaderboard, `hSetNX` **First-Outlaw Golden Cut** stamp, **Yesterday's `#1` Ghost Boss** promotion into Deal 3, **Boot Hill Graveyard** epitaphs, Faction User Flair (`setUserFlair`), `@devvit/realtime` broadcast, & 1-tap spoiler-free Receipt Comment. | Full server + in-memory Redis integration suite passes (`1` ranked submission/user/day, tamper-proof replay, Ghost Boss & Tombstone round-trip). |
| **PR #5** | `feat/pr5-scheduler-journeys-and-polish` | Wire `00:00 UTC` Scheduler Cron + Mod Menu actions with `post.highlight()` / `unhighlight()` (`0.14.7`) & `submitCustomPost({ flairText })` (`0.15.3`), `@devvit/analytics` **Devvit Journeys** (`App.Ready` → `Start` → `Progress` → `End`), Logged-Out guest flow (`showLoginPrompt()`), `onPostDelete` cleanup, & `docs/CLAUDE-HANDOFF.md` playtest/polish checklist. | All Journeys, Cron highlight rotation, logged-out state handoff, and post-deletion tests pass; CI green. |

---

## Post-PR #5 Live Playtest & Polish Queue (Sun–Tue)
- **PR #6 (`polish/difficulty-calendar-and-taunts`):** Weekly difficulty curve (Gentle Mon → Cursed Sunday Boss) + contextual Wizard/Outlaw bark lines.
- **PR #7 (`polish/mobile-ux-and-a11y-audit`):** Real iOS/Android Reddit app playtest fixes from `r/boot_hill_daily_dev` + ARIA screen-reader polish.
- **PR #8 (`docs/submission-pack-and-video-script`):** Final `<0:52` live phone demo shot list, Devpost copy, Rachel IP sign-off note, & `$200` Devvit Feedback Survey field notes (`@devvit/mcp`, `_direct_launch`, `Journeys`, `post.highlight()`).
