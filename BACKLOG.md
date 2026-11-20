# BACKLOG.md

Deferred ideas, labeled per the MVP rule. Not scheduled until moved into PLAN.md.

## Later

- **Telegram morning briefing**: one daily summary message from the watcher (high/low, rain, wind, UV peak, tides). Small; reuses the existing watcher.
- **Vercel Root Directory = `weather-dashboard`** (auto-deploy on push is already on; `main` is production): would make `weather-dashboard/vercel.json` and `.vercelignore` the only deploy config and let the root `vercel.json`/`.vercelignore` go. Small; needs a Vercel project-settings change plus a production check.
- **Launch webcast links**: Launch Library 2 `mode=detailed` gives `vidURLs` (YouTube). Show "Watch live" on the launch line.
- **Keep Visual Crossing data across reloads**: persist the last VC response in localStorage so a reload while over the daily cap still shows 4 sources.
- **One-command check script** (`check.ps1`): run the verified commands from PROJECT.md plus the Playwright smoke in one go.

## Not recommended (for now)

- ESLint/Prettier over the dashboard HTML: a huge reformatting diff, and real risk in the template strings, for little gain on a single-author file.
- Two-way bot on serverless (webhook): it moves secrets to a hosting provider and adds infrastructure. Revisit only if the PC-on requirement becomes a problem.
