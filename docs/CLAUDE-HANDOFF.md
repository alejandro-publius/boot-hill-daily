# Multi-Agent & PR Handoff Guide (Alex · Antigravity · Claude Code)

Repo: `https://github.com/alejandro-publius/boot-hill-daily`
Local Workspace: `/Users/alexvintera/.gemini/antigravity/scratch/boot-hill-daily`
Deadline: **Tuesday, Dec 8, 2026 @ 6:00 PM PST**

> **CRITICAL RULE:** Never modify, commit, tag, or push to `alejandro-publius/cowboys-vs-wizards` or `alejandro-publius/cowboys-vs-wizards-night-watch` (frozen for Kiroween judging through Jan 29, 2027).

---

## 1. Test Locally Right Now (30 Seconds)

```sh
cd /Users/alexvintera/.gemini/antigravity/scratch/boot-hill-daily
npm test
npm run local
```

Open in your browser:
- **Inline Feed Card (`splash.html`):** `http://localhost:4173/splash.html`
- **Saloon Table (`play.html`, signed-in):** `http://localhost:4173/play.html?user=alex`
- **Logged-Out Guest Handoff:** `http://localhost:4173/play.html?guest=1`

---

## 2. Live Reddit Playtest & Private Upload (Alex — 5 Minutes)

1. Authenticate Devvit CLI `0.15.6`:
   ```sh
   cd /Users/alexvintera/.gemini/antigravity/scratch/boot-hill-daily
   npx devvit login
   ```
2. Create or pick your public test subreddit (**must be Public and `< 200` members**, e.g. `r/boot_hill_daily_dev`), update `"dev": { "subreddit": "..." }` in `devvit.json` if needed, and run:
   ```sh
   npm run playtest
   ```
3. When ready to mint the `developers.reddit.com/apps/boot-hill-daily` listing:
   ```sh
   npm run upload
   ```
   *(Do **NOT** click Publish / App Review—official rules ask entrants to keep the uploaded app private and install it on your `<200`-member public test subreddit or add `https://developers.reddit.com/apps/devvit-dev-bot`.)*

---

## 3. Copy-Paste Prompt to Hand Claude Code for Next PRs

```text
You are working in `/Users/alexvintera/.gemini/antigravity/scratch/boot-hill-daily` (`https://github.com/alejandro-publius/boot-hill-daily`).
NEVER touch `alejandro-publius/cowboys-vs-wizards` or `cowboys-vs-wizards-night-watch`.
Read `docs/ORCHESTRATION.md` and inspect open GitHub Issues & PRs with `gh pr list` and `gh issue list`.
Work one branch and one PR per task. Before opening or merging any PR, run `npm test` (`tsc` client + server, `node --test`, and `esbuild` bundles) and verify GitHub Actions CI passes.
Keep 100% Devvit Rules compliance: zero external off-Reddit links inside `public/` or `src/client/`, zero betting/gambling terms, zero AI/dev badges in the player UI, and explicit optional consent buttons on the single Result Card.
```
