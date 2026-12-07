# GitWeather v2.1.0 release notes

Candidate status: implementation prepared for PR; production release pending main merge approval.

## What changed

Storm Mode can alert for rain, wind, or both, with optional UV, extreme feels-like temperatures,
and official NWS warnings/watches/advisories. Wind triggers strictly above 10 mph for speed or gusts.
Open Hazards to monitor to enable or disable each category. All start enabled; settings persist in
this browser. Forecast hazards use hourly Open-Meteo estimates for the next six hours, refreshed
15-minutely; NWS checks run every five minutes. Evaluation runs every minute while the tab runs.
Non-rain monitoring stays on until Exit; rain-only monitoring retains the 30-minute dry exit.

Authoritative version: dashboard `APP_VERSION`, 2.1.0 (minor feature increment from 2.0.1).
Runtime/package version duplicates: none; ZIP naming reads this constant.

## Setup, migration and compatibility

No new API keys, runtime packages, server or migration required. Existing credentials are preserved.
A new localStorage key `wk_storm_hazards` saves only booleans; delete that key to restore defaults.
The PC watcher and Telegram bot retain their own configuration and thresholds.
Model wind is not a measured gust sensor. UV/temperature thresholds are defaults, not comprehensive
personal safety limits. Air quality is not independently monitored by this feature. Keep official
alerts enabled for hazards outside the numeric categories. Closed, locked or suspended tabs cannot
provide reliable continuous monitoring; configured account transports require existing credentials.

## Verification commands and results

Run in repository root (PowerShell):

1. `node --test --test-reporter=dot (Get-ChildItem tests/*.test.js).FullName` — 167 tests passed.
2. `node tests/check-project.cjs` — inline JS syntax, JSON and version consistency.
3. `node --check weather-dashboard/watcher/weather-watcher.js` and
   `node --check weather-dashboard/watcher/telegram-bot.js` — syntax passed.
4. `node tests/check-cdn-online.js` — all four live CDN fingerprints matched.
5. `node tests/storm-hazards.browser.cjs` — 1480px/375px fixture passed: combined hazards,
   independent switches, persistence, deduplication, stale data, layout and zero page errors.
6. `node tests/dashboard-live.browser.cjs` — live keyless dashboard startup at both widths:
   zero page/console errors, failed requests and horizontal overflow. Storm Mode started from the top
   button, loaded live wind/gust data, exposed enabled switches and exited with Escape.
7. PowerShell parser check of `weather-dashboard/watcher/install-task.ps1` — passed.
8. `git diff --check` and `git diff --cached --check` — whitespace gates before commit.

Browser scripts require Playwright and Chromium; installation and module path are in PROJECT.md.
Formatting uses existing style and whitespace checks; static analysis uses syntax checks and review.
No configured linter or TypeScript/type checker exists; type checking is inapplicable to untyped JS.
No compilation pipeline exists: the static HTML and launcher are the build deliverables.
Live Open-Meteo request validated seven hourly and 24 rain intervals with mph/°F units.
Real voice audibility, real showers, keyed providers and real account message delivery are not
covered by fixture transports; credentials are intentionally not required for deterministic tests.

## Package and manual acceptance

1. Prerequisites: Python 3, an HTTP-capable browser and internet for CDN/weather endpoints.
2. For a trial, run `python scripts/package.py WORKTREE <output-directory>`.
   After source commit, run `python scripts/package.py HEAD <output-directory>`; record its printed
   source commit, version, filename, byte size and SHA-256. The ZIP includes only the dashboard,
   local launcher, README, PROJECT, changelog and these notes. Local credentials/state are excluded.
3. Extract `GitWeather-v2.1.0.zip`. Run
   `python -m http.server 8642 --directory <extracted-directory>/weather-dashboard`.
   Open `http://localhost:8642/weather-dashboard.html`; expect v2.1.0 and a loaded dashboard.
   On Windows the included `weather-dashboard/run-local-server.bat` runs the equivalent server.
4. Click Storm Mode, then Hazards to monitor. Wind/gusts >10 mph should alert even without rain.
   Rain continues its radar distance/arrival behavior. Each other enabled category appears when its
   threshold is reached; multiple categories coexist. Disable a category: it stops announcing.
   Exit and reopen: switches retain their state. Voice off mutes speech while leaving pushes enabled.
5. From the source checkout run `node tests/storm-hazards.browser.cjs <extracted-directory>` and
   `node tests/dashboard-live.browser.cjs <extracted-directory>` to execute controlled failure/edge
   checks and real startup against the packaged file. The fixture verifies missing/stale handling
   without waiting for real bad weather, and never sends messages. Threshold boundary tests verify
   10 mph does not alert, values above it do, and null readings do not become weather claims.
6. Stop the server with Ctrl+C and Exit Storm Mode. Only browser preferences/cache persist; remove
   `wk_storm_hazards` to reset these switches. Rollback: serve the prior HTML; no storage migration.

## Publication state and limitations

Source commit, verified push, package checksum/size/location and PR are reported with the delivery.
Production merge requires approval under PROJECT.md. No production deployment, v2.1.0 tag or GitHub
Release is claimed here. Release packaging must be rebuilt from the eventual approved main commit,
then verified, attached with its checksum, downloaded and compared before marking release completed.
