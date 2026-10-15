# PROJECT.md — GitWeather

## Purpose

Personal weather dashboard for Orange, CA: multi-source forecast consensus, rain/wind/heat/Santa Ana
awareness, air quality, UV, radar maps, tides, sun/moon/sky (planets, ISS, launches), plus background
Telegram alerts. Single user. Priorities: MVP-first, low complexity, free/cheap APIs.

## Architecture

- `weather-dashboard/weather-dashboard.html`: the whole app. One static HTML file with inline CSS and JS,
  no build step. Libraries from CDN: Chart.js 4.4.1, Leaflet 1.9.4 (cdnjs), satellite.js 5.0.0 (jsDelivr, SRI-pinned).
  - Data: Visual Crossing, OpenWeatherMap, Tomorrow.io (keyed), Open-Meteo, NOAA tides, NOAA SWPC,
    RainViewer, CelesTrak, Launch Library 2 (all keyless).
  - API keys and Telegram credentials are entered in the page's Settings and stored in that browser's
    localStorage only. They are never in the repo or the deployed files.
  - Quota note: Visual Crossing ≈ 2 refreshes/day on the free plan (~360 records per call, 1000/day).
- `weather-dashboard/watcher/`: `weather-watcher.js` (Node 18+, no dependencies) checks Open-Meteo and
  sends Telegram alerts. `install-task.ps1` registers it in Windows Task Scheduler every 10 min.
  `config.json` and `state.json` are local only (gitignored); `config.example.json` is the template.
- `weather-dashboard/run-local-server.bat`: serves the folder at <http://localhost:8642> (Python).

## Verified commands

Run from the repo root unless noted. No package.json, linter, type checker or CI. Tests use Node's
built-in runner (Node 18+, no dependencies).

| Check | Command |
| --- | --- |
| Regression tests (watcher alerts, CDN fingerprints present) | `node --test tests/` |
| CDN fingerprints still match live files (needs internet) | `node tests/check-cdn-online.js` |
| Watcher syntax | `node --check weather-dashboard/watcher/weather-watcher.js` |
| JSON validity | `node -e "JSON.parse(require('fs').readFileSync('weather-dashboard/vercel.json','utf8'))"` (same for `watcher/config.example.json`) |
| Dashboard script syntax | compile each inline `<script>` with Node `vm.Script` (no execution) |
| Install script parse | PowerShell `[System.Management.Automation.Language.Parser]::ParseFile(...)` |
| Whitespace | `git diff --check`, `git diff --cached --check` |
| Runtime smoke | Playwright (headless Chromium): load the page at 1480px and iPhone 13. Expect 0 page errors, 0 console errors, 0 failed requests, 0px horizontal overflow. |

Not covered automatically: the 3 keyed providers (need keys) and real Telegram sends (need `config.json`).

## Git

- Remote: `origin` = <https://github.com/jeffharr1s/GitWeather> (private). Default branch `main`.
- Work happens on feature branches (currently `feature/moon-sky-tides-alerts`). Merge to `main` only on request.
- Line endings: `.gitattributes` pins LF (CRLF for `.bat`).

## Deployment

- Vercel project `jeff-6786s-projects/gitweather`, production URL <https://gitweather.vercel.app>.
- **Manual deploy only.** Pushing does NOT deploy. From `weather-dashboard/`: `npx vercel deploy --prod --yes`.
- `vercel.json` rewrites `/` to the dashboard page. `.vercelignore` keeps `watcher/`, `*.bat` and `.env*` out of the deploy.
- After deploying, confirm the live file matches: compare `sha256sum` of the local file and of `curl https://gitweather.vercel.app/weather-dashboard.html`.
- **Speed Insights** is enabled in the Vercel project. The page loads Vercel's `/_vercel/speed-insights/script.js`
  from a small inline script in `<head>`, only on http(s) and not on localhost, so local runs don't log a 404.
  No npm package is needed for a plain HTML page. Data: Vercel dashboard → Project → Speed Insights.
  Verified: the live page sends `POST /_vercel/speed-insights/vitals` (200) when hidden. The script skips
  headless/automated browsers, so tests must spoof `navigator.webdriver` and the UA to see the send.

## Release policy

None. No versions, tags or releases. A "Page version" stamp in the header shows the file's last-modified time.
