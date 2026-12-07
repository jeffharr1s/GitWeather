# Changelog

## 2.2.0 — candidate, 2026-12-07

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
