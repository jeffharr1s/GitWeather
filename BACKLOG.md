# BACKLOG.md

Deferred ideas, labeled per the MVP rule. Not scheduled until moved into PLAN.md.

## Later

- **Fix or drop OpenWeatherMap**: PR 22 reported HTTP 401 (key not active/invalid). Needs a valid key from the user, or remove it from the consensus and the temp/cloud radar layers. Small.
- **Visual Crossing allowance per page load**: every full page load spends ~360 of its 1,000 daily units (seen 2026-12-02: 384 → 744 after one reload), so after ~2 loads a day the page skips it (by design, other sources cover). Option: cache its result for a few hours in localStorage so reloads reuse it. Small.
- **Cache Open-Meteo on Vercel**: a serverless function with edge caching so all devices share one copy. Only if v1.9.0's load control isn't enough. Medium.
- **Snap radar grids to a coarse lattice**: small pans would then reuse the cached grid. Small; only if usage is still high.
- **Telegram morning briefing**: one daily summary message from the watcher (high/low, rain, wind, UV peak, tides). Small; reuses the existing watcher.
- **Vercel Root Directory = `weather-dashboard`** (auto-deploy on push is already on; `main` is production): would make `weather-dashboard/vercel.json` and `.vercelignore` the only deploy config and let the root `vercel.json`/`.vercelignore` go. Small; needs a Vercel project-settings change plus a production check.
- **Launch webcast links**: Launch Library 2 `mode=detailed` gives `vidURLs` (YouTube). Show "Watch live" on the launch line.
- **Keep Visual Crossing data across reloads**: persist the last VC response in localStorage so a reload while over the daily cap still shows 4 sources.
- **One-command check script** (`check.ps1`): run the verified commands from PROJECT.md plus the Playwright smoke in one go.

## Not recommended (for now)

- ESLint/Prettier over the dashboard HTML: a huge reformatting diff, and real risk in the template strings, for little gain on a single-author file.
- Two-way bot on serverless (webhook): it moves secrets to a hosting provider and adds infrastructure. Revisit only if the PC-on requirement becomes a problem.
