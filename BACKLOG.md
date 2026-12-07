# BACKLOG.md

Deferred ideas, labeled per the MVP rule. Not scheduled until moved into PLAN.md.

## Later

- **Profile sync status**: show the last exported profile timestamp and remind after local changes. Small; add a nonsecret profile fingerprint to the browser status.
- **Background radar arrival**: match browser radar distance/countdown in the PC watcher; current background rain uses probability. Medium; evaluate image decoding and radar fallback first.
- **Hazard test preview**: show which saved settings would fire against a sample without sending messages. Small; reuse the shared evaluator in a read-only settings preview.


- **Finer than hourly in the 6-hour popup**: Open-Meteo has 15-minute rain (the model Storm Mode already reads); other sources are hourly here, so it would be a single-source line. Small to medium.
- **Storm Mode on a real shower**: confirm distance, arrival time, audible voice and real Telegram/Pushover messages; tune the 20 dBZ rain cutoff and arrival smoothing if needed. Small.
- **Storm Mode backup radar**: use Iowa State NEXRAD (5 min, CORS works, checked 2026-12-03) when NOAA MRMS is down. Needs its own color table. Small to medium.
- **Storm Mode with the page closed**: track in the Telegram bot (needs radar image decoding in Node; PC on). Medium.
- **Storm Mode automatic start, lightning, hail**: only after it has followed a few real storms. Medium.

- **Check Visual Crossing's saved copy live**: on 2026-12-02 it was skipped by its daily cap (768/1000) and had no saved copy. On a later local day, open the page once, reload, and look for Visual Crossing's "no request sent" line in the debug log. Don't reset the usage counter to force it. Small.
- **Close out OpenWeatherMap (was HTTP 401 in PR 22)**: no code change was made, but on 2026-12-02 the forecast and the Temp and Clouds radar layers all worked on the live page (HTTP 200). Keep it; close if it still works after a few days. Small.
- **More sources in the 2-day/Week popups**: Open-Meteo already sends 16 days of hourly data but only today's hours are used; OpenWeatherMap sends 5 days, cut to 24 h. Using them would make the longer views a real multi-source consensus instead of mostly NOAA/NWS. It also changes alert and rain-timing inputs, so it needs its own tests. Medium.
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
