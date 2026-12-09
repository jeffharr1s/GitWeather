# GitWeather v2.3.0 release notes

## What changed

The PC watcher is now protected out of the box. With no imported settings it monitors rain (chance ≥10% in the next
six hours), wind and gusts (>10 mph), UV (≥6), feels-like heat (≥95°F) and cold (≤32°F), US AQI (≥101) and official NWS
warnings, at the location in config.json. Importing a dashboard profile still overrides all of it. The old
rainThresholdPct/windThresholdMph/heatThresholdF keys in config.json no longer do anything and can be deleted.
The default rain threshold is now 10% (was 20%) in both the dashboard and the watcher.

The watcher also reads live NOAA radar on every ten-minute check and sends distance and an estimated arrival to Telegram
when rain is approaching or overhead. Stale radar (over 10 minutes old), one scan only, or a failed read never produces
a distance or countdown; forecast alerts continue regardless.

The dashboard shows whether your saved settings still match the last export, and offers "Preview alerts (no sends)"
using current cached data or invented sample hazards. Preview never contacts Telegram/Pushover or changes cooldowns.
"Matches the last export" means the file was requested here; whether it was imported on the PC is not verified.

## Upgrade

Restart the watcher so it loads the new code: run watcher/install-task.ps1 once in PowerShell. (A bot started before
v2.2.0 keeps running old code until restarted.) No credential or storage migration.

Authoritative version: dashboard APP_VERSION 2.3.0.

---

# Previous release: GitWeather v2.2.0 release notes

This minor release supersedes the unpublished v2.1.0 wind-monitoring candidate.
PR #45 merged with user authorization on 2026-12-07; production serves v2.2.0 and its HTML checksum
matches the merged source. The matching GitHub tag/release records the final source and ZIP checksum.

## What changed

Storm Mode now offers editable numeric thresholds, independent modeled US AQI alerts, and an exportable
settings profile for the background PC watcher. Defaults are wind/gusts >10 mph, UV ≥6, feels-like heat
≥95°F, cold ≤32°F, and US AQI ≥101. All categories start enabled, including radar rain and official NWS
alerts. Switches and thresholds persist locally. Settings reject invalid ranges/steps and cold ≥ heat.

A single shared hazard evaluator powers browser and watcher numeric checks. The dashboard embeds the
shared source; no extra public script, runtime dependency, API key or backend is introduced. The PC
watcher can run while the browser is closed using the same imported switches, thresholds and location.
Background rain uses forecast probability (default ≥20%), while browser rain retains radar tracking.

Complete coverage requires all seven hourly slots through the six-hour window, and both speed and
gust readings for wind. Available hazards still alert across gaps, but incomplete data never receives
an unqualified six-hour all-clear. Weather/AQI fetch age must be under 30 minutes in the browser.
AQI uses CAMS via Open-Meteo on a separate request; one source failing does not suppress the others.
NWS expiry is checked at evaluation time. Background coverage failures send cooldown-gated notices.
Successful sends persist immediately so later delivery failure cannot erase earlier cooldowns.

## Version, documentation and migration

Authoritative version: dashboard APP_VERSION 2.2.0; no runtime/packaging version duplicates.
This is a backward-compatible minor increase from task starting version 2.1.0.
Existing wk_storm_hazards switches are preserved; AQI defaults on. New key: wk_storm_thresholds.
No existing storage/backup schema is changed. The new transferable profile has separate schemaVersion 1.
README and PROJECT document browser settings, watcher upgrade/import, compatibility and recovery;
PLAN records acceptance/progress, BACKLOG removes these implemented ideas and lists deferred work.

Existing config.json credentials, state and legacy watcher behavior are preserved without an import.
Install/update the new watcher code and restart the bot once to load it. Afterward it reloads hazards.json
on every ten-minute check, so new imports need no restart. No automatic browser-to-disk sync is claimed.
/alerts reports the imported profile; interactive bot weather commands keep their config.json location.

## Validation and review

Commands run from the repository root (PowerShell):

- `node scripts/sync-hazards.cjs` regenerates the inline source;
  `node scripts/sync-hazards.cjs --check` verifies exact shared/inline equality.
- `node --test --test-reporter=dot (Get-ChildItem tests/*.test.js).FullName` — 182/182 passed; regression suite covers
  thresholds, AQI, complete coverage, time/phase boundaries, expiry, independent failures, storage errors,
  import safety, cooldown persistence and existing watcher/bot behavior.
- `node tests/check-project.cjs` — five inline scripts compile, JSON/version consistency and shared code.
- `node --check` on watcher, bot, shared hazard module and browser/install test scripts — syntax checks.
- PowerShell parser check of `weather-dashboard/watcher/install-task.ps1` — installation script syntax.
- `node tests/check-cdn-online.js` — four live CDN integrity fingerprints.
- `node tests/storm-hazards.browser.cjs` — Chromium 1480px and 375px: combined hazards/AQI, valid and
  invalid threshold changes, switches, saved reload state, real browser download to isolated watcher
  import, matching captured alerts, incomplete/stale data and layout, with no page errors.
- `node tests/dashboard-live.browser.cjs` — full live keyless dashboard/Storm Mode startup, weather and
  AQI loaded, wind/AQI switches enabled, default wind input, Escape, page/console errors and overflow.
  Expected ERR_ABORTED RainViewer tile cancellations on layer removal are reported separately.
- `node tests/hazard-install.cjs` — isolated CLI installation/import, captured matching alerts, credentials
  preserved, persistent cooldowns, re-import and invalid-file rejection; no real account messages.
- `python scripts/package.py WORKTREE <output-directory>` — trial allowlisted package and contents check.
- `git diff --check` and `git diff --cached --check` — formatting/whitespace gates before source commit.

Formatting uses existing project style plus whitespace gates; no whole-file formatter or linter is
configured. Static analysis uses syntax compilation and diff review. Type checking is inapplicable to
untyped JS. Build validation synchronizes/checks shared code and packages the static HTML/Node runtime.
Live AQI request returned seven UTC hourly timestamps and seven US AQI readings.
Final review covers normal, failure/boundary behavior, secrets, credentials, persistence and old configs.
Actual command outcomes and exact-commit artifact metadata are recorded in the delivery report/PR.

## Manual setup and acceptance

1. Prerequisites: Python 3, Node 18+ for background alerts, an HTTP-capable browser and internet for
   CDN/Open-Meteo/NWS. Existing background Telegram credentials are required only for real delivery.
2. Build candidate: `python scripts/package.py WORKTREE <output-directory>`. After source commit,
   `python scripts/package.py HEAD <output-directory>` uses only that exact commit's allowlisted files.
   Record its source SHA, version, filename, byte size and SHA-256. Extract GitWeather-v2.2.0.zip.
3. Run `python -m http.server 8642 --directory <extracted-directory>/weather-dashboard` and open
   http://localhost:8642/weather-dashboard.html. Expect v2.2.0 and a loaded dashboard.
   The included weather-dashboard/run-local-server.bat serves the same page on Windows.
4. Click Storm Mode → Hazards to monitor. Set wind to 40, Save thresholds: model wind/gusts ≤40 should
   stop triggering, while other categories continue. Set cold ≥ heat and save: expect rejection and
   previous active thresholds retained. Blank/out-of-range inputs cannot save. Reload/reopen: settings persist.
5. Enable AQI and set its numeric limit. Qualifying US AQI appears independently of rain/wind. Disable
   AQI: it stops alerting. Missing AQI or partial hourly readings must be disclosed, not called safe.
6. Save and click Export for background watcher. The downloaded gitweather-hazards.json contains only
   switches, thresholds and location, never Telegram/API credentials. Unsaved threshold edits block export.
7. Install/update watcher runtime files in weather-dashboard/watcher without replacing config.json,
   state.json, hazards.json or logs. For a new installation only, copy config.example.json to config.json
   and fill in Telegram credentials locally. Restart/install the upgraded bot once:
   `powershell -NoProfile -ExecutionPolicy Bypass -File .\weather-dashboard\watcher\install-task.ps1`.
8. Import: `node .\weather-dashboard\watcher\weather-watcher.js --import-hazards "path\to\gitweather-hazards.json"`.
   Expect validation success and credentials preserved. The updated running bot uses it next ten-minute
   check. /alerts shows imported switches, thresholds and coordinates. Close the dashboard; the PC bot
   continues while the PC is running. Re-export/import after browser setting changes.
9. Controlled acceptance from source checkout (Playwright/Chromium setup is in PROJECT.md):
   `node tests/storm-hazards.browser.cjs <extracted-directory>` and
   `node tests/dashboard-live.browser.cjs <extracted-directory>`.
   Also run `node tests/hazard-install.cjs <extracted-directory>`.
   The browser fixture downloads the real profile and exercises the packaged CLI in a temporary
   installation with captured transports. No real messages, credentials, task or persistent user state.
10. Failure cases: invalid imported profile must preserve the prior file. AQI/weather failure must not
    suppress available categories; incomplete sources produce coverage disclosure/warnings. Exactly the
    wind threshold does not alert, above it does; cold/heat/UV/AQI limits are inclusive. Tests execute these
    cases deterministically without waiting for real hazardous weather.

## Cleanup, rollback and limitations

Exit/Escape stops browser monitoring; Ctrl+C stops the local server. Browser preferences/cache persist;
remove only wk_storm_hazards and wk_storm_thresholds to reset the new settings. Import persists local
hazards.json; rename it to hazards.json.disabled to return to legacy watcher alerts, or restore the old
profile. Credentials and existing state remain intact. Test installations are temporary and cleaned up.
The real installation step replaces/restarts the GitWeatherWatcher task; importing alone does not.

Forecasts are modeled, not personal sensors or comprehensive safety guarantees. AQI is regional CAMS
model data. Browser suspension can delay checks; background checks need a running PC, upgraded bot,
valid Telegram configuration and network. Real account delivery and audible voice remain outside fixture
coverage. This task does not apply a profile to the user's live browser/account or restart their real bot.
Production source and the downloadable release are traceable through the v2.2.0 tag and GitHub Release.
The release page records the exact source commit, artifact size and SHA-256; verify a download against
the attached checksum before installing. Release publication includes a downloaded-artifact comparison.
