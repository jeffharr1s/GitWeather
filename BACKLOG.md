# BACKLOG.md

Deferred ideas, labeled per the MVP rule. Not scheduled until moved into PLAN.md.

## Later

- **Fix or drop OpenWeatherMap**: PR 22 reported HTTP 401 (key not active/invalid). On 2026-12-02 the live page's first load made a live OpenWeatherMap request that succeeded (it joined the forecast and its copy was saved), so the key looks accepted again; confirm over a few days before closing. Small.
- **Say when the NWS warnings check failed**: today a failed check and "no warnings" both show nothing. A small "couldn't check NWS warnings" note would tell them apart (CodeRabbit, PR 32). Small.
- **NWS warnings in Telegram**: have the watcher send new NWS warnings for the location (same `alerts/active?point=` call the page uses). Small; reuses the watcher.
- **Cache Open-Meteo on Vercel**: a serverless function with edge caching so all devices share one copy. Only if v1.9.0's load control isn't enough. Medium.
- **Snap radar grids to a coarse lattice**: small pans would then reuse the cached grid. Small; only if usage is still high.
- **Telegram morning briefing**: one daily summary message from the watcher (high/low, rain, wind, UV peak, tides). Small; reuses the existing watcher.
- **Vercel Root Directory = `weather-dashboard`** (auto-deploy on push is already on; `main` is production): would make `weather-dashboard/vercel.json` and `.vercelignore` the only deploy config and let the root `vercel.json`/`.vercelignore` go. Small; needs a Vercel project-settings change plus a production check.
- **Launch webcast links**: Launch Library 2 `mode=detailed` gives `vidURLs` (YouTube). Show "Watch live" on the launch line.
- **One-command check script** (`check.ps1`): run the verified commands from PROJECT.md plus the Playwright smoke in one go.

## Not recommended (for now)

- ESLint/Prettier over the dashboard HTML: a huge reformatting diff, and real risk in the template strings, for little gain on a single-author file.
- Two-way bot on serverless (webhook): it moves secrets to a hosting provider and adds infrastructure. Revisit only if the PC-on requirement becomes a problem.
