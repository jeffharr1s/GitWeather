# PLAN.md

## Active milestone: Two-way Telegram bot

**Outcome:** @GitweatherBot answers commands and tap buttons within seconds and keeps sending automatic alerts.
**Why:** the user sent /start, /help, /now, /rain and got nothing. Only one-way alerts existed.
**Out of scope:** radar or chart images in Telegram, a serverless bot, a morning briefing (see BACKLOG.md).

| # | Task | State |
| --- | --- | --- |
| 1 | Diagnose: config, token, scheduled task OK; no command handler existed | done |
| 2 | Fix alert window bug: watcher checked 12–5 AM (series starts at midnight), not the next 6 hours | done |
| 3 | `telegram-bot.js`: 10 commands + keyboard, owner-only, skips messages > 15 min old, alerts every 10 min | done |
| 4 | Tests: bot parsing/formatting/permissions + midnight regression (31 total, all pass) | done |
| 5 | `install-task.ps1`: always-on hidden task (logon + 5-min keep-alive, single instance, no time limit) | done, installed and running |
| 6 | Docs: README troubleshooting, PROJECT, ACTION-ITEMS 1b, BACKLOG | done |
| 7 | User taps buttons on the phone and confirms replies | todo: user |
| 8 | Fix popup window: the PowerShell wrapper showed a window (Win11 + Windows Terminal); closing it made the 5-min keep-alive relaunch it and start a duplicate bot (409s). Now `conhost --headless` launches node directly; duplicate copies exit on repeated 409 | done |
| 9 | Escape malformed Telegram HTML in bot replies without breaking bold formatting | done |

**Acceptance criteria:** `node --test tests/` passes; each command renders on live data (dry run); the task is running with 1 bot process; the user gets replies on the phone.

**Next action:** user taps a button in Telegram (ACTION-ITEMS 1b).

## Completed

- v1.4.2: single "Today" section holding temperature, rain and wind charts plus summary.
- v1.5.0: radar layers are stackable toggles with All/None; Rain and Rain 48h are mutually exclusive; wind follows the rain timeline.
- v1.5.1: radar Now button shows current conditions with all layers on, paused.
- v1.4.1: temperature popup limited to today with now/peak/cool-down summary and rain today.
- v1.4.0: Rain today / Wind today charts under Current conditions; full forecasts moved below 7-day rain/wind.
- v1.3.1: banners/cards 24 h only; rain and wind overviews (time, amount, speed) above the charts.
- v1.3.0: unified Santa Ana status (surface + pressure gradient), wind/rain start and end times, "high winds" wording; tests in `tests/event-window.test.js`.
- v1.2.0: "Rain 48h" radar layer (Open-Meteo model grid, slider/play to +48 h).
- v1.1.0: rain modal/card consistent 24 h window, weekday chart axes, versioning (see PROJECT.md).
- Wind streaks and mph arrows, wind tied to play/pause and slider, expandable/full-screen radar (v1.0.0 baseline).
- "Big forces" card: Santa Ana, ocean currents and solar wind tabs with live data, schematic maps and history
  write-ups; helper tests in `tests/big-forces.test.js` (branch `feature/big-picture-card`).
- Rain forecasts now show the local weekday, date, and time instead of an hours-and-minutes countdown across alerts, cards, detail views, and notifications.
- "Everything green" hygiene pass: SRI hashes, tests, records, line endings, merged to `main` at `8682fd9` and deployed.
- Another agent session: kept watcher config local (root `.gitignore`), and fixed and verified a hidden-window
  10-minute watcher task. Its hidden-launch approach was kept when the task became the always-on bot.
- Hourly rain chart: overlay blue consensus inches-per-hour bars with provider probability lines and
  dual axes; regression tests verify the 0–1 inch alignment and expansion for heavier rain.
- NOAA/NWS forecast source: added as the second keyless provider, including official hourly forecast
  probability and grid quantitative precipitation; keyed providers remain optional.
- Open: CodePulse complexity warning on weather-watcher.js shows a cached pre-refactor result until the file is saved in VS Code.
- v1.6.0: radar Monitor mode (full screen, current conditions, all layers, glance readout, 10-min auto-refresh, wake lock, ?monitor=1).
