# Changelog

## 2.3.0 — 2026-12-09

- Background PC watcher now monitors every hazard by default, with no import needed: wind/gusts >10 mph, rain chance ≥10%,
  UV ≥6, feels-like heat ≥95°F, cold ≤32°F, US AQI ≥101 and official NWS warnings, at the location in config.json.
  An imported profile still overrides these. The old rainThresholdPct/windThresholdMph/heatThresholdF config keys are
  no longer used and were removed from config.example.json.
- Default rain chance threshold lowered from 20% to 10% (dashboard and watcher).
- Background radar: the watcher reads NOAA MRMS radar every check (Node PNG decoder, shared storm math) and messages
  Telegram with distance and an estimated arrival when rain is near; stale or single-scan data never produces a countdown.
- Dashboard: "last exported" reminder that flags settings/location changes since the last export (import on the PC is not verified).
- Dashboard: "Preview alerts (no sends)" for current cached data or invented sample hazards; it never sends or changes cooldowns.
- Package the new radar runtime files.

Minor increment from 2.2.0. No credential migration or storage schema changes. Existing hazards.json imports keep working.

## 2.2.0 — 2026-12-07

- Add validated, persistent numeric thresholds beside Storm Mode switches.
- Add independent modeled US AQI alerts (default ≥101), freshness and coverage disclosure.
- Share profile validation and hazard calculations between browser and watcher through generated inline code.
- Export credential-free settings/location and import them atomically into the PC watcher.
- Reload profiles each ten-minute check; preserve legacy behavior without an import and show imported rules in /alerts.
- Continue available categories when one source fails; preserve earlier delivery cooldowns after later send failures.
- Fix partial hourly forecasts incorrectly receiving a six-hour all-clear (PR #45 review finding).
- Add desktop/phone export-to-installed-watcher tests and package the background runtime.

Minor increment from task starting v2.1.0. No credential migration or existing storage schema changes.
The new transferable hazard profile has independent schemaVersion 1. Supersedes the unpublished v2.1.0 candidate.


## 2.1.0 — candidate, 2026-12-07

- Expand Storm Mode from rain radar to independent wind/gusts over 10 mph, UV ≥6,
  apparent heat ≥95°F, apparent cold ≤32°F, and official NWS alerts.
- Add browser-saved category switches and show simultaneous hazards prominently.
- Reuse voice and existing notification channels; suppress duplicate readings and announce
  forecast-to-current transitions and changed official warning headlines.
- Keep monitoring after rain ends when non-rain categories are enabled; retain rain-only dry exit.
- Identify missing/stale forecasts and official checks; protect in-flight location changes.
- Add regression tests, desktop/phone hazard fixtures, live smoke and exact-source packaging.

Minor version: backward-compatible monitoring features; no data schema migration or runtime dependencies.
Existing browser credentials and independent watcher configuration remain compatible.
Production merge, tag and GitHub Release are pending the protected main merge workflow.
