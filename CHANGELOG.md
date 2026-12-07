# Changelog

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
