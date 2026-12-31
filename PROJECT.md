# PROJECT.md — GitWeather

## Purpose

Personal weather dashboard for Orange, CA: multi-source forecast consensus, rain/wind/heat/Santa Ana
awareness, air quality, UV, radar maps, tides, sun/moon/sky (planets, ISS, launches), plus background
Telegram alerts. Single user. Priorities: MVP-first, low complexity, free/cheap APIs.

## Architecture

- `weather-dashboard/weather-dashboard.html`: the whole app. One static HTML file with inline CSS and JS,
  no runtime build step (the shared hazard source is embedded with `node scripts/sync-hazards.cjs`). Libraries from CDN: Chart.js 4.4.1, Leaflet 1.9.4 (cdnjs), satellite.js 5.0.0 (jsDelivr, SRI-pinned).
  - Data: NOAA/NWS and Open-Meteo (keyless forecast sources), Visual Crossing, OpenWeatherMap, Tomorrow.io (optional keyed sources), NOAA tides, NOAA SWPC,
    RainViewer, CelesTrak, Launch Library 2, Open-Meteo Marine, NOAA SWPC solar-wind summaries (all keyless).
  - Default Rain timeline spans the current hour minus two hours through plus ten hours
    (12 hours total). Past uses RainViewer observations; future uses the Open-Meteo precipitation
    grid, clearly labeled model forecast. Ten-minute slider/play steps reach +10h before looping
    to -2h. Missing frames/grid coverage are labeled unavailable rather than replaced with current
    tiles. The window rolls with the local clock. Now/All/Monitor select the current-hour position.
    Wind follows the selected time, including model history across midnight; temperature/cloud
    tiles remain current-only and are labeled accordingly. Optional Rain 48h is unchanged.
  - Storm Mode (v1.13.0; ⛈ buttons at the top and on the radar since v2.0.1): checks NOAA MRMS radar (`opengeo.ncep.noaa.gov` WMS layer
    `conus_bref_qcd`, keyless, about 2 minutes between scans) every 60 s, also in a hidden tab. The 120-mile image is both
    the latest map overlay and what distance is measured from (legend colors to dBZ, 20 dBZ and up counts as rain).
    Small connected echoes at the selected location are retained; isolated specks elsewhere are filtered. Movement
    comes from comparing scans 10 and 20 minutes apart; no motion means no countdown. Radar can miss ground rain,
    and timing is an estimate. Optional device location changes the whole dashboard and shares coordinates with
    weather and map providers; ZIP locations may be miles away. Arrival beyond 90 minutes gets no countdown;
    radar over 10 minutes old stops it. Announces and pushes per PLAN.md; turns off after
    30 dry minutes once rain has passed only when all non-rain hazard switches are off. One small Open-Meteo call per 15 minutes.
  - "Big forces" card (next to Tides): live Santa Ana gauge (LAX−Tonopah pressure gap + gusts at the passes,
    one multi-point Open-Meteo call), ocean currents + El Niño, solar wind; each tab has a "More" write-up.
  - NOAA/NWS contributes the official U.S. hourly forecast and precipitation probability without an API key.
    The dashboard averages it with Open-Meteo; keyed providers are added when configured.
  - Hourly rain chart overlays source probability lines with blue consensus precipitation bars in inches
    per hour; 0.1 inch aligns with 10% on the 0–1 inch/0–100% scales.
  - Today shows the weekday beside its title and compact consensus charts spanning two hours back
    through ten hours ahead (13 hourly points across 12 hours), updated every minute without API calls.
    Past hours use timestamped Open-Meteo model data (`past_days=1` covers midnight), not observations.
    Unavailable values remain gaps; full provider-comparison charts and alert windows are unchanged.
  - Open-Meteo load control (v1.9.0): free cap is 10,000 calls/day, 5,000/hour, 600/minute per IP, and
    each map point in a multi-point request counts as a call. Radar rain/wind grids are 48 points each,
    reload 800 ms after the map stops moving, refresh every 30 minutes (reused in between), and pause
    while the tab is hidden.
    Any 429 or timeout pauses every Open-Meteo request (2 min for the per-minute limit), and the page
    shows the reason and retry time. Settings → Today's API usage meters Open-Meteo per point.
  - Forecast loading (v1.10.0): the five sources, the NWS alerts check and the start-up loads run at the
    same time; every provider request has a 10 s limit. Each source's raw answer is saved in
    localStorage (`wk_src_*`, per location; same local day except Visual Crossing). Reused copies drop
    hours/days that have passed so they line up with now. A page load reuses copies under 30 min
    (Visual Crossing 3 h, also on Refresh); a Visual Crossing copy up to 12 h old fills in when it is
    skipped. Active NWS watches/warnings/advisories (`api.weather.gov/alerts/active?point=`) show as
    banners at the top; a warning disappears when its end time passes (checked every minute).
  - Current conditions popup charts open on 6 hours; 12 hours / 1 day / 2 days / Week buttons widen them. Beyond about a day
    most sources have no hourly data here, so a note lists where each one ends (NOAA/NWS runs ~6.5 days).
  - API keys and Telegram credentials are entered in the page's Settings and stored in that browser's
    localStorage only. They are never in the repo or the deployed files.
  - Quota note: Visual Crossing ≈ 2 refreshes/day on the free plan (~360 records per call, 1000/day).
- `weather-dashboard/watcher/` (Node 18+, no dependencies; needs the PC on):
  - `telegram-bot.js`: always-on Telegram bot. Answers `/now /today /rain /week /uv /air /tides /sun /alerts /help`
    (plus tap buttons) via long-polling, only for the configured chat. Runs the alert check every 10 min.
    Data: Open-Meteo forecast + air quality, NOAA tides (keyless).
  - `weather-watcher.js`: the alert check (rain, wind, UV, heat, cold, AQI, NWS warnings over the next 6 hours,
    plus NOAA radar via `background-radar.js`/`storm-radar-math.js`; cooldown per category in `state.json`). Uses an
    imported `hazards.json`, else the shared defaults at the config.json location. Used by the bot; can still be run once by hand.
  - `install-task.ps1`: registers Task Scheduler task `GitWeatherWatcher`. It starts the bot hidden at logon
    and re-launches it within 5 min if it stops, never 2 copies. The script prints the restart and remove commands.
  - `config.json`, `state.json` and `bot.log` are local only (gitignored); `config.example.json` is the template.
- `weather-dashboard/run-local-server.bat`: serves the folder at <http://localhost:8642> (Python).

## Verified commands

Run from the repo root unless noted. No package.json, linter, type checker or CI. Tests use Node's
built-in runner (Node 18+, no dependencies).

| Check | Command |
| --- | --- |
| Regression tests (watcher alerts, bot commands/formatting, NOAA/Open-Meteo source wiring, Open-Meteo load control, forecast loading and NWS warnings, CDN fingerprints present) | `node --test tests/*.test.js` (bash) or `node --test (Get-ChildItem tests/*.test.js).FullName` (PowerShell). Node 22 treats a bare `tests/` as a module path and fails. |
| CDN fingerprints still match live files (needs internet) | `node tests/check-cdn-online.js` |
| Watcher and bot syntax | `node --check weather-dashboard/watcher/weather-watcher.js` and `.../telegram-bot.js` |
| JSON validity | `node -e "JSON.parse(require('fs').readFileSync('weather-dashboard/vercel.json','utf8'))"` (same for `watcher/config.example.json`) |
| Dashboard script syntax | compile each inline `<script>` with Node `vm.Script` (no execution) |
| Install script parse | PowerShell `[System.Management.Automation.Language.Parser]::ParseFile(...)` |
| Whitespace | `git diff --check`, `git diff --cached --check` |
| Runtime smoke | Playwright (headless Chromium): load the page at 1480px and iPhone 13. Expect 0 page errors, 0 console errors, 0 failed requests, 0px horizontal overflow. |

Not covered automatically: the 3 keyed providers (need keys) and real Telegram sends (need `config.json`).

## Git

- Remote: `origin` = <https://github.com/jeffharr1s/GitWeather> (private). Default branch `main`.
- Work happens on feature branches, merged to `main` through a PR, and only on request.
- Line endings: `.gitattributes` pins LF (CRLF for `.bat`).

## Deployment

- Vercel project `jeff-6786s-projects/gitweather`, production URL <https://gitweather.vercel.app>.
- **Pushing deploys (Vercel GitHub integration, verified 2026-11-20).** Every pushed branch gets a preview
  deployment; a push or merge to `main` deploys to **production**. Deploys build from the repository root.
- Root `vercel.json` rewrites `/` and `/weather-dashboard.html` to `/weather-dashboard/weather-dashboard.html`.
  `weather-dashboard/vercel.json` and `weather-dashboard/.vercelignore` only apply to a manual CLI deploy run from
  `weather-dashboard/` (`npx vercel deploy --prod --yes`).
- Root `.vercelignore` is an allowlist: only `weather-dashboard/weather-dashboard.html` (and `vercel.json`) deploy.
  Before it existed (until 2026-11-20), production served `/PROJECT.md`, `/PLAN.md`, `/AGENTS.md`, `/tests/...`
  and `/weather-dashboard/watcher/*.js`. Any new public file must be re-included there.
- After a deploy, `/PROJECT.md` and `/weather-dashboard/watcher/weather-watcher.js` should return 404
  (verified on production 2026-11-20, deploy of `7ffa76e`).
- Preview deployments are behind Vercel Authentication: a plain `curl` gets the login page (200). Check
  previews through the Vercel MCP `web_fetch_vercel_url` or a signed-in browser.
- After deploying, confirm the live file matches: compare `sha256sum` of the local file and of `curl https://gitweather.vercel.app/weather-dashboard.html`.
- **Speed Insights** is enabled in the Vercel project. The page loads Vercel's `/_vercel/speed-insights/script.js`
  from a small inline script in `<head>`, only on http(s) and not on localhost, so local runs don't log a 404.
  No npm package is needed for a plain HTML page. Data: Vercel dashboard → Project → Speed Insights.
  Verified: the live page sends `POST /_vercel/speed-insights/vitals` (200) when hidden. The script skips
  headless/automated browsers, so tests must spoof `navigator.webdriver` and the UA to see the send.

## Release policy

Semantic version, shown in the header as `vX.Y.Z` (constant `APP_VERSION` in `weather-dashboard.html`).
Bump it in every change that ships: **major** (X) for a big overhaul, **minor** (Y) for a medium feature or
behavior change, **patch** (Z) for a small fix. Each release is a PR merged to `main`, a Vercel prod deploy and a
`vX.Y.Z` git tag.

| Version | Changes |
| --- | --- |
| 2.3.0 | Watcher monitors all hazards by default (rain ≥10%, wind >10 mph, UV, heat, cold, AQI, NWS) without an import; background NOAA radar distance/arrival in Telegram; export-sync reminder and no-send alert preview. Release records: GitHub v2.3.0 tag and release |
| 2.2.0 | Configurable storm hazards, US AQI, exported profiles and background parity. PR #45 merged as `9750915`; production HTML checksum verified 2026-12-07. Final release source/artifact metadata: GitHub v2.2.0 tag and release |
| 2.0.1 | Storm Mode button also at the top beside Refresh all; fixes an "AudioContext is closed" console error. Merged `19337e8`, production verified and tagged 2026-12-03 |
| 2.0.0 | Major version for Storm Mode (user decision 2026-12-03); popups open on 6 hours with a 12-hour view. Merged `8b7aac0`, production verified and tagged 2026-12-03 |
| 1.13.0 | Storm Mode: live NOAA radar, distance and arrival countdown, voice and alerts. Merged `4163863`, production verified and tagged 2026-12-03 |
| 1.12.0 | Header shows the weekday and full date under the clock. Merged `fd68610`, production verified and tagged 2026-12-02 |
| 1.11.0 | Current conditions popups open on 1 day with 2 days / Week buttons. Merged `b3d53fb`, production verified and tagged 2026-12-02 |
| 1.10.0 | Faster loading: parallel source requests with 10 s limits, saved copies across reloads (Visual Crossing at most once per 3 h), NWS warnings banner. Merged `fcf28af`, production verified and tagged 2026-12-02 |
| 1.9.0 | Open-Meteo load control: debounced and cached radar grids (48 points), no hidden-tab refreshes, shared pause with on-page reasons, per-point usage meter. Merged `1f1e065`, production verified and tagged 2026-12-02 |
| 1.8.0 | Default radar Rain timeline: two hours back, ten hours ahead with labeled model forecasts |
| 1.7.0 | Cleaner Today charts: weekday heading, short time labels and rolling 12-hour window starting two hours back |
| 1.2.1 | Radar time label sits right beside the slider circle |
| 1.4.2 | One "Today" section: temperature, rain and wind charts side by side with a now/peak/cools summary |
| 1.5.0 | Radar overlays are stackable toggles (rain, wind, temp, clouds at once) with All/None buttons |
| 1.5.1 | Radar "Now" button: pause at the present with every layer on |
| 1.6.0 | Radar Monitor mode: full screen, Now view, all layers, live at-a-glance readout, auto-refresh (also ?monitor=1) |
| 1.4.1 | Temperature popup shows only today, with "now / peak at / cools to" summary and rain today |
| 1.4.0 | "Rain today" and "Wind today" charts right under Current conditions; full hourly Precipitation/Wind forecasts moved down below 7-day rain/wind |
| 1.3.1 | Rain/wind banners and cards limited to the next 24 h; lower "what's coming" overviews (time, rain amount, wind speed) above the charts |
| 1.3.0 | Santa Ana status unified (surface + pressure gradient); wind and rain start/end times in banners, cards and modals; "high winds" wording |
| 1.2.0 | New "Rain 48h" radar layer: model-forecast rain up to 48 hours ahead with slider and play |
| 1.1.0 | Rain modal and card use one 24-hour window (no more 64% beside "dry"); chart axes show weekday + hour; version shown in header |
| 1.0.0 | Baseline: wind particles and arrows tied to play/pause, expandable/full-screen radar, Big forces card, calendar rain ETAs, two-way Telegram bot |

## v2.1.0 hazard monitoring and packaging

Authoritative version: `APP_VERSION` in the dashboard HTML; no runtime or packaging version duplicates.
This is a minor increment from 2.0.1 for backward-compatible configurable hazard monitoring.
Storm Mode requests surface wind/gusts, UV and apparent temperature in its existing 15-minute model call
(seven forecast hours); it checks NWS alerts independently every five minutes. Hazard evaluation runs
once per minute and remains independent of radar failures. Data older than 30 minutes is not assessed.
No server or dependencies are added to runtime. Existing watcher/bot thresholds are unchanged.
Preferences use the separate browser key `wk_storm_hazards`; no existing storage schema changes.

Additional validation (repository root):

- `node tests/check-project.cjs`: inline JS syntax, JSON and release version consistency.
- `node tests/storm-hazards.browser.cjs`: deterministic Chromium integration at 1480px and 375px.
  Install Playwright outside the repository (`npm install --prefix "$env:TEMP/gitweather-validation" playwright`)
  and set `$env:PLAYWRIGHT_MODULE="$env:TEMP/gitweather-validation/node_modules/playwright"`.
  Install Chromium with `node "$env:PLAYWRIGHT_MODULE/cli.js" install chromium` if absent.
  The fixture suppresses automatic weather startup, uses real page functions and controls, captures all
  transports, and substitutes weather/map boundaries; it sends no account messages.
- `python scripts/package.py HEAD <output-directory>`: allowlisted ZIP from the exact Git commit,
  excluding local state and unrelated work; prints version, source SHA, size and SHA-256.
- Extract that ZIP and run `node tests/storm-hazards.browser.cjs <extracted-directory>` using tests from
  the source checkout. Serve the exact extracted page with `python -m http.server 8642 --directory
  <extracted-directory>/weather-dashboard`; open `/weather-dashboard.html` to verify installation.

Formatting: use existing compact HTML/JS style and `git diff --check`; no whole-file formatter is
configured (see BACKLOG.md). Static analysis is syntax compilation, regression coverage and diff review;
no linter is configured. Type checking is not applicable to this untyped JavaScript/static HTML project.
The package is the build output; no transpilation or dependency bundling is needed.
The main/PR merge policy remains in force. User authorized the v2.2.0 merge and release on 2026-12-07;
v2.1.0 was an unpublished candidate superseded by v2.2.0.

## v2.2.0 shared hazard settings and background alerts

v2.2.0 is a minor feature increase from task starting version 2.1.0, superseding unreleased v2.1.0. APP_VERSION remains authoritative; no runtime/package version duplicate exists.
`weather-dashboard/watcher/hazard-profile.js` is authoritative for profile validation and numeric rules.
`scripts/sync-hazards.cjs` embeds it between HAZARD-PROFILE markers inside the dashboard; `--check`
compares them exactly. Run the sync command after editing the shared source, then source checks.
This keeps the deployed dashboard a single static HTML file; no new public file or CDN dependency.

- Thresholds: wind strictly greater than configured mph; UV/heat/AQI at least the limit; cold at most
  the limit. Numeric range/step validation and cold < heat apply in both browser and watcher.
- Seven UTC hourly slots (current hour plus six) must have readings for full coverage. Both wind and
  gust values are required to claim complete wind coverage. Available hazards still alert across gaps.
- AQI uses the independent Open-Meteo air-quality/CAMS `us_aqi` hourly endpoint, refreshed every 15
  minutes in Storm Mode. Weather and AQI fetch age must be under 30 minutes; missing data is explicit.
- New local browser key `wk_storm_thresholds`; existing `wk_storm_hazards` booleans are preserved with
  AQI enabled by default. No migration of existing credentials or watcher configuration.
- Profile schema version 1 is separate from app version: allowlisted enabled categories, thresholds,
  and coordinates only. Browser exports `gitweather-hazards.json`; watcher CLI `--import-hazards <file>`
  validates then atomically replaces local gitignored `hazards.json`. Credentials/state are untouched.
- Updated bot reloads profiles on each ten-minute alert tick. A one-time restart is required to load
  upgraded runtime code. No browser-to-filesystem auto-sync is claimed. No import means legacy alerts.
- Profile alert data calls run independently with ten-second timeouts. Failed/missing sources produce
  coverage warnings while available hazards continue. Per-category/phase cooldowns are preserved after
  each successful delivery, including when a later send fails. Profile changes reset only profile cooldowns.
- `/alerts` describes imported settings; interactive weather commands retain their existing config location.

Validation adds `node tests/hazard-install.cjs [extracted-directory]` for isolated CLI import, matching
captured alerts, preserved credentials, persisted cooldowns, re-import and invalid profile rejection.
`node tests/storm-hazards.browser.cjs [extracted-directory]` now downloads the real browser export and
executes that installed-watcher acceptance at desktop/phone sizes. Fixtures send no account messages.
`node tests/dashboard-live.browser.cjs [extracted-directory]` starts the full dashboard/Storm Mode with
live weather and AQI, checks switches/default numeric input and Escape. Expected ERR_ABORTED RainViewer
tile cancellations when overlays are removed are counted separately from unexpected network failures.
`node tests/check-project.cjs` also checks generated/shared source consistency.
The ZIP now contains the watcher runtime module, bot, installer and sanitized config template as well
as the dashboard/launcher/docs; personal config, profiles, state and logs are excluded.
Release uses the main PR merge workflow; local account installation is not part of fixture tests.
PR #45 merged on user authorization as 9750915837128414bdd1db40aeec44d0160b25f4. Vercel production
reported success; live HTML v2.2.0 SHA-256 b3fe99ef3e43389dcc720dc518a3c5c80ed625f23997b813c6fd7a920225c7a3
matched merged source on 2026-12-07. Final exact-source package and checksum metadata are on the
matching GitHub Release; release-document finalization does not change application code.
