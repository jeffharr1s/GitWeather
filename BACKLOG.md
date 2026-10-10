# BACKLOG.md

Deferred ideas, labeled per the MVP rule. Not scheduled until moved into PLAN.md.

## Later

- **Telegram morning briefing**: one daily summary message from the watcher (high/low, rain, wind, UV peak, tides). Small; reuses the existing watcher.
- **Two-way Telegram bot**: commands like `now`, `rain`, `uv`, `tides`, `week` with reply buttons. Needs the PC on continuously (long-polling process at logon); a few hours of work.
- **Vercel auto-deploy on push**: connect the GitHub repo and set Root Directory to `weather-dashboard` in Vercel project settings. Decide which branch is production.
- **Launch webcast links**: Launch Library 2 `mode=detailed` gives `vidURLs` (YouTube). Show "Watch live" on the launch line.
- **Keep Visual Crossing data across reloads**: persist the last VC response in localStorage so a reload while over the daily cap still shows 4 sources.
- **One-command check script** (`check.ps1`): run the verified commands from PROJECT.md plus the Playwright smoke in one go.

## Not recommended (for now)

- ESLint/Prettier over the dashboard HTML: a huge reformatting diff, and real risk in the template strings, for little gain on a single-author file.
- Two-way bot on serverless (webhook): it moves secrets to a hosting provider and adds infrastructure. Revisit only if the PC-on requirement becomes a problem.
