# PLAN.md

## Active: Storm Mode rain accuracy follow-up

Outcome: make nearby rain and its estimated arrival the primary Storm Mode readout, while
showing the radar's location, age and limitations. Other hazard alerts remain independent.
Out of scope: guaranteed ground observations, new paid providers and automatic deployment.

- done: detect small local radar echoes, keep the newest map scan visible and prioritize rain.
- done: add opt-in device location and disclose sharing, radar gaps and estimated timing.
- done: validate local echoes, location handling, stale radar, other hazards and desktop/phone layout.
- done: PR #1 merged as `fac4f154e163090070a42ef0cf865f60fe895a66` and deployed.
- todo: verify and address the three CodeRabbit review findings on PR #1, with regression tests.
- todo: compare radar against a real shower at the selected location; check voice and message delivery.

Acceptance: a small local echo is not discarded as distant rain; radar does not claim a ground
observation or exact arrival; users can identify and improve the monitored location; wind and
other alerts remain available without replacing the rain readout.

Validation from the repository root: 189 Node regression tests passed; `node tests/check-project.cjs`
passed; `git diff --check` passed; `node tests/storm-hazards.browser.cjs` passed at 1480 and 375 pixels;
`node tests/dashboard-live.browser.cjs` passed at both widths with no unexpected errors or overflow.
Live radar loaded, but no ground-truth comparison at the user's location was available. Radar may
still miss rain or report precipitation that does not reach the ground.

On 2026-12-31, production returned HTTP 200 and its dashboard SHA-256 matched the merged main file:
`34450adebd2d9b6034f61d43f020bb47a4e2b515f367b4f7bb1bcc34334ceb63`. Vercel reported success for
the merge commit. The user authorized merge and deployment; no new release or tag was created in
this session. The latest listed GitHub release is v2.3.1, while the deployed dashboard still identifies
itself as v2.3.0; reconcile version and release records under the project's release policy before
the next release rather than implying this deployment was a tagged release.

CodeRabbit reported that an older device-location callback can overwrite a newer selection; that an
old-location hazard request can alert after a location change while radar is busy; and that the
late-callback test can hide a failure inside a caught exception. These findings are not yet independently
verified or fixed. Next: read PR #1's inline comments, reproduce each against current main, and fix
confirmed races and the regression test on a new branch. Preserve the unrelated `.playwright-mcp` directory
and local watcher credentials and state. No live account sends or watcher restarts were performed.

## Previous: v2.3.0 sync reminder, background radar and safe preview

User approved implementation and normal merge/release continuation. Preserve local credentials, profiles,
state and the unrelated .playwright-mcp directory.

- done: track last exported profile fingerprint and disclose import is unverified (browser test, 1480px and 375px).
- done: share radar math, decode NOAA PNG in Node, send distance/arrival with freshness checks (tests/background-radar.test.js).
- done: no-send preview of current settings and controlled samples, with missing-data disclosure (browser test).
- done: failure/boundary tests, desktop/phone integration, live-page smoke (0 errors, 0px overflow at 1480 and 375).
- done: always-on defaults: watcher uses hazard defaults (rain >=10%, wind/gust >10 mph, UV 6, heat 95F, cold 32F, AQI 101, NWS)
  at the config.json location when no hazards.json is imported; legacy config threshold keys removed; tests rewritten.
- done: version 2.3.0, CHANGELOG, RELEASE-NOTES, README, PROJECT.
- in_progress: reviewed PR; exact-artifact trial package (scripts/package.py); merge only with user authorization.
- todo: after merge, re-run install-task.ps1 so the bot (running since 2026-11-25 on pre-v2.2.0 code) loads the new code.
- todo (public readiness, after the release): (done in the clean-history repo: HANDOFF.md/ACTION-ITEMS.md removed, LICENSE added) review
  innerHTML uses for unescaped external data, publish clean-history repo, reconnect Vercel, add main ruleset. See audit
  in chat 2026-12-09; email/history approach awaiting user confirmation.

Acceptance: settings/location changes invalidate export status; preview never calls notification transports
or mutates cooldowns; background radar labels uncertain/stale data and never invents ETA; forecast
alerts continue through radar failure. No real account sends or live task restarts during fixtures.
Next: open PR, user authorizes merge, then deploy/tag/release verification and restart the bot (install-task.ps1).

## v2.2.0 editable hazards, air quality and background parity

Requested next: implement all three deferred hazard improvements. Existing v2.1.0 wind work remains in PR #45.
This milestone supersedes that unpublished candidate with v2.2.0. User authorized merge/release;
PR #45 merged as 9750915 on 2026-12-07 and production v2.2.0 HTML matches source.

| Task | State |
| --- | --- |
| Shared validated thresholds and complete six-hour coverage assessment | done |
| Browser numeric settings, US AQI and credential-free profile export | done |
| Watcher import/reload, matching categories and location, legacy compatibility | done |
| Source regression, live/fixture browsers and trial-package acceptance | done |
| Exact-commit package acceptance | done for merged feature source; repeated for final release source |
| Update existing PR #45 and verify remote HEAD | done |
| Main merge and production checksum verification | done: PR #45, Vercel success, source/live hashes match |
| Tag and GitHub Release | final publication tracked by matching GitHub tag/release and delivery report |

Acceptance: thresholds are validated and persistent; independent fresh AQI; incomplete forecasts never
claim a six-hour all-clear; imported profiles drive the same numeric rules in the closed-browser watcher;
credentials and existing legacy configuration remain intact. Background rain is probability-based,
while dashboard rain remains radar-based. No automatic browser-to-disk synchronization is claimed.
Verified: 182/182 Node tests passed; shared/inline source equality, script/JSON/version syntax, PowerShell
installer parse, CDN integrity and whitespace passed. Live AQI returned seven UTC US AQI readings;
NWS accepted the watcher request with HTTP 200. Desktop/phone fixture exported real browser profiles
and verified isolated installed-watcher behavior, preserved config, cooldowns and invalid-import rejection.
Trial ZIP contents/version/shared code were inspected and its extracted browser/CLI acceptance passed.
Live dashboard checks passed with zero page/console errors, unexpected request failures or overflow;
intentional RainViewer ERR_ABORTED tile cancellations during mode switches are counted separately.
Final review: normal/combined alerts, strict/inclusive thresholds, partial data, provider/storage/send
failures, midnight/phase transitions, profile/location changes, secrets and legacy compatibility.
No live account messages, personal profile imports or real task restarts were performed.
Next action: finalize release documents, repeat final-source packaging/acceptance, publish v2.2.0,
and download/verify the published package. The matching GitHub Release records the actual final
source SHA, package size and checksum; no extra source commit is needed to record its own identity.


## Previous candidate: v2.1.0 configurable Storm Mode hazards

Outcome: rain or wind or both, plus optional UV, extreme feels-like temperatures and official warnings.
Scope excludes background watcher changes, automatic start, new hazard data providers and security-header work.

| Task | State |
| --- | --- |
| Independent six-hour forecast hazards, >10 mph wind/gusts, switches and browser persistence | done |
| Combined readout, duplicate suppression, stale/missing data, location race protection | done |
| Regression/browser/API validation and minor version/release documentation | done |
| Trial ZIP and extracted fixture/live acceptance | done |
| Exact-commit candidate packaging and extracted-artifact acceptance | done: v2.1.0 source 03a811b |
| Feature PR and remote verification | done: PR #45, 03a811b verified |
| Production merge, main-source package, v2.1.0 tag and GitHub Release | blocked: merge requires user approval |

Acceptance: all categories independently switch; rain stays functional; wind-only and concurrent hazards
alert through existing channels; no false safe claim from missing forecast; no dry automatic shutdown
with non-rain monitoring enabled; desktop/phone fit; deterministic and live checks pass.
Validation: 167 Node tests, inline/JSON/watcher syntax, install-script parse and four live CDN fingerprints passed.
Desktop (1480px) and phone (375px) hazard fixtures and live startup passed without page errors or overflow.
The expanded live forecast request returned seven hourly and 24 rain intervals in mph/°F.
Live Storm Mode start, model hazard display, switches and Escape passed at both widths; transports captured.
Review covered normal/combined hazards, strict wind boundary, null data, stale feeds, request failure,
location races, official updates and storage compatibility; no secrets or unrelated state included.
Next action: commit reviewed source, package exact commit, verify extracted page, then PR.


## Latest milestone (released): v2.0.1 Storm Mode button at the top

**Outcome:** the user couldn't find Storm Mode (below the first screen, in a row of radar buttons). A second
⛈ Storm Mode button now sits beside Refresh all; both show the same label. Also fixes the harmless "AudioContext is
closed" console error. Storm Mode still starts only when pressed.

| Task | State |
| --- | --- |
| Top button, label sync, audio fix, tests, browser check | done |
| PR, merge (user approved going live), production check, tag v2.0.1 | done |

**Validation (repo root, 2026-12-03):** `node --test tests/*.test.js` 158/158. Browser (local server): the top button is
on the first screen at desktop and 375 px (no overflow), starts Storm Mode, both labels switch, Esc turns it off; no
console errors.
**Released (2026-12-03 local):** PR 43 merged as `19337e8` once Vercel passed (Kilo and CodeRabbit were still running).
Vercel production `success` at 2026-12-04T06:55:09Z. Live page shows `APP_VERSION='2.0.1'` and the top button, SHA-256
identical to `main`'s file; the 8 private paths checked return 404. In Chrome the top button is on the first screen, starts
Storm Mode (7 live scans), and Esc turns it off; no console errors (messages blocked). Annotated tag `v2.0.1` pushed at `19337e8`.
**Next action:** the Storm Mode check on the next real shower (BACKLOG.md). Without rain, do the Visual Crossing live
check (BACKLOG.md) if the daily cap allows it.

## Previous milestone (released): v2.0.0 version bump and short popup views

**Outcome:** the header shows v2.0.0, because the user counts Storm Mode as a major release. Current
conditions popups open on the next 6 hours, with 12 hours, 1 day, 2 days and Week buttons, and a dot on every hour in the
6 and 12 hour views. The `v1.13.0` tag stays where it is.
**Out of scope:** detail finer than hourly (BACKLOG.md).

| Task | State |
| --- | --- |
| Version bump, records, tests | done |
| 6 and 12 hour popup views, tests, browser check | done |
| PR review, merge on the user's approval, production check, tag v2.0.0 | done |

**Validation (repo root, 2026-12-03):** `node --test tests/*.test.js` 158/158 (4 new). Browser (local server, no
keys): rain, wind, temperature and humidity draw 7/13/24/48/156 points and reopen on 6 hours; UV opens on 6 hours.
**Released (2026-12-03):** PR 41 merged as `8b7aac0` (158/158 tests on its head `2285ff2`; Kilo reviewed that head clean;
this also merged PR 40). Vercel production `success` at 2026-12-03T14:56:47Z. Live page shows `APP_VERSION='2.0.0'`,
SHA-256 identical to `main`'s file; the 8 private paths checked return 404. In Chrome with the user's keys all six popups
open on 6 hours and draw 7/13/24/48 points (Week: 156, UV 168, air quality 96). Storm Mode was off until pressed, loaded
7 live scans, and restored the layers on exit (messages blocked). One console error, from scripting Storm Mode without a
click (BACKLOG.md). Annotated tag `v2.0.0` pushed at `8b7aac0`.
**Not covered:** the new buttons at phone width.
**Next action (superseded, now at the top):** the Storm Mode check on the next real shower.

## Previous milestone (released): v1.13.0 Storm Mode

**Outcome:** one button follows incoming rain on live NOAA radar: distance, direction, arrival range, voice countdown
(20, 15, 10, then each mile; status every 15 minutes), color/pulse alerts, and Telegram/Pushover/browser messages at
10, 5, 1 miles and arrival. No refreshing by hand.
**Approach (chosen by the user 2026-12-03):** measure radar images in the page. Not chosen: forecast-only (no real
distance), Telegram bot tracking (later). **Anti-goal:** guessing when radar is old (over 10 minutes: countdown stops).
**Out of scope:** Iowa State backup radar, tracking with the page closed, lightning, hail, automatic start (BACKLOG.md).

| Task | State |
| --- | --- |
| Radar reading, tracking, announcements, tests | done |
| Storm screen, auto-refresh, alerts, browser check with live radar | done |
| Replay of real scans (last 2 hours, nearby points) | done |
| PR review, merge on the user's approval, production check, tag v1.13.0 | done |

**Validation (repo root, 2026-12-03):** `node --test tests/*.test.js` 154/154 (22 new in `tests/storm-mode.test.js`);
both inline scripts compile. Browser (local server, no keys): live MRMS frames loaded and
looped; a new scan was picked up without a refresh; motion math 12 ms; all alert colors and the stale state rendered;
Esc, Exit and Monitor each turn it off and restore the layers; fresh 375 px load fits. Replaying 2 hours of real scans
for two nearby points ran end to end and exposed absurd arrival times for slow showers, fixed with the 90-minute cap;
replayed arrival times still jumped between 36 and 62 minutes for one slow shower. Two HTTP 429 console errors during
heavy reload/replay testing were not traced to a service; none in the later run.
**Not covered:** a real shower tracked all the way to arrival (none available), audible speech, real Telegram/Pushover sends.
**Released (2026-12-03):** PR 39 merged as `4163863` (154/154 tests on its head `b97e24d` before merging; Kilo re-reviewed
that head, Codex only the first commit `38f7c2b`). Vercel production `success` at 2026-12-03T12:35:27Z. Live page shows
`APP_VERSION='1.13.0'`, SHA-256 identical to `main`'s file; the 8 private paths checked return 404. In Chrome, Storm Mode
loaded 7 live scans ("no rain within 60 mi"), and Esc restored the layers; no errors in the console, though capture
began after page load. Messages were blocked during that check. Annotated tag `v1.13.0` pushed at `4163863`.
**Next action (superseded, now at the top):** use Storm Mode on the next real shower and check distance, arrival time, voice and Telegram
(BACKLOG.md). Without rain, do the Visual Crossing live check (BACKLOG.md) if the daily cap allows it.

## Previous milestone (released): v1.12.0 Date in the header

**Outcome:** the header shows the weekday and full date under the clock, changing on its own at midnight.
**Out of scope:** date-based version numbers (proposed to the user, not decided).

| Task | State |
| --- | --- |
| Date under the clock, test, browser check | done |
| PR review, merge on the user's approval, production check, tag v1.12.0 | done |

**Validation (repo root, 2026-12-02):** `node --test tests/*.test.js` 132/132 (1 new, `tests/header-clock.test.js`,
which covers the midnight and new-year rollover). Browser (local server, no keys): date under the clock at 1280 and 375 px,
no horizontal overflow on a fresh 375 px load, no console errors.
**Released (2026-12-02 local):** PR 37 merged as `fd68610` (132/132 tests on its head `1a3a0f8` before merging). Kilo's three
test-file warnings were checked and needed no change (test passes in 4 time zones; a file that throws does not stop
other test files). Vercel production deploy `success` at 2026-12-03T05:16:18Z. Live page shows `APP_VERSION='1.12.0'`,
SHA-256 identical to `main`'s file; the 8 private paths checked return 404. In Chrome the header shows the time with
"Wednesday, December 2, 2026" under it, no console errors. Annotated tag `v1.12.0` pushed at `fd68610`.
**Next action (superseded):** the Visual Crossing saved-copy check is tracked in BACKLOG.md; the current next action is at the top of this file.

## Previous milestone (released): v1.11.0 Popup chart ranges

**Outcome:** every Current conditions popup with a chart (temperature, rain, wind, humidity, air quality, UV)
opens on 1 day, with 2 days and Week buttons. A note names sources whose hourly data ends before the range.
**Out of scope:** fetching longer hourly data from more sources (BACKLOG.md); Santa Ana and Sources popups (no chart).

| Task | State |
| --- | --- |
| Range buttons, coverage note, tests, browser check | done |
| PR review, merge on the user's approval | done |
| Production check, tag v1.11.0 | done |

**Validation (repo root, 2026-12-02):** `node --test tests/*.test.js` 131/131 (7 new in `tests/detail-range.test.js`).
Browser (local server, no keys): temperature, rain, wind, humidity 24/48/156 hours; UV 24/48/168; air quality 24/48/96
(sample data); each reopens on 1 day; no console errors.
**Released (2026-12-02):** PR 35 merged as `b3d53fb` (131/131 tests on its head `62952f7` before merging). The Vercel
deploy started late, during a GitHub webhook-delay incident (likely cause): production `success` at 2026-12-02T18:19:17Z.
Live page shows `APP_VERSION='1.11.0'`, SHA-256 identical to `main`'s file; the private paths (`/HANDOFF.md`, `/PROJECT.md`,
`/PLAN.md`, `/AGENTS.md`, `/README.md`, `/BACKLOG.md`, a test file, a watcher file) return 404. In Chrome with the
user's keys (OpenWeatherMap, Tomorrow.io, Open-Meteo, NOAA/NWS): temperature, rain, wind and humidity show 24/48/156
hours with the early-end note; air quality 24/48/96 (note on Week); UV 24/48/168; each reopens on 1 day; no console
errors. Annotated tag `v1.11.0` pushed at `b3d53fb`.
**Next action (superseded):** the Visual Crossing saved-copy check is tracked in BACKLOG.md; the current next action is at the top of this file.

## Previous milestone (released): v1.10.0 Faster loading and NWS warnings

**Outcome:** The forecast loads faster and spends less quota, and official NWS warnings show at the top.
1. All five forecast sources are requested at the same time, each with a 10 s limit, and the other
   start-up loads (history, ENSO, space weather, launches, ISS) run alongside instead of one by one.
2. Each source's last raw answer is saved in the browser (per location; same day only, except Visual
   Crossing, whose past days are dropped when reused). A page load
   reuses copies under 30 min old (Visual Crossing: 3 h, also on manual Refresh); a Visual Crossing
   copy up to 12 h old fills in when it can't be fetched.
3. Active NWS warnings/advisories for the location (`api.weather.gov/alerts/active?point=`) show as
   a banner with event, end time, headline, expandable details and a weather.gov link.
**Out of scope:** OpenWeatherMap key fix, phone layout/home-screen app, Telegram NWS alerts (BACKLOG.md).

| Task | State |
| --- | --- |
| Parallel source fetches with per-request timeouts; parallel start-up loads | done |
| Save raw source answers; reuse on load (VC also on Refresh); 12 h VC fallback | done |
| NWS warnings banner (filter expired/test/cancelled, sort by severity, escape text) | done |
| Tests, browser check, docs, PR | done |

**Acceptance:** a reload within 30 min sends no forecast requests and shows the same sources; a
source that hangs is dropped after 10 s while the rest render; Visual Crossing is called at most
once per 3 h; an active NWS alert appears at the top and disappears once expired; no console errors.
**Validation (repo root, 2026-12-02):** `node --test tests/*.test.js` 107/107 pass, 3 runs (14 new in
`tests/forecast-loading.test.js`; the v1.9.0 resume-timer test now allows a few ms of clock drift, which
had failed once under load); both inline scripts compile with `vm.Script`; 4 deliberate code breaks
(cooldown kept for saved copies, VC copy on Refresh, test-alert filter, NWS trim) each fail a test.
Browser (local server, no keys, so Open-Meteo + NWS only): first load started the Open-Meteo forecast,
NWS points and the alerts check within 1 ms of each other and saved copies of 21 KB and 84 KB; a
reload sent only the alerts check, logged "Using the copy saved 0 min ago" for both sources and drew
the charts (156 hourly points); real active alerts (a Severe High Wind Watch and a Moderate Dense Fog
Advisory, from elsewhere) rendered as red and amber banners with end time, details and link; no console errors.
**Review fixes (PR 32):** reused NWS and Tomorrow.io copies now drop past hours (their normalizers
keep the first hour as-is, so a copy crossing an hour boundary was one hour behind); the Visual
Crossing fallback works across midnight by dropping past days; expired warnings are removed every
minute; the "updated" label ignores the Visual Crossing copy kept on purpose. `node --test tests/*.test.js`
111/111; each fix fails a test when reverted. Second round (CodeRabbit): answers are saved under the
location they were requested for and discarded if the location changed meanwhile; changing location
clears the old warnings and the 45 s reuse gate; the in-memory Visual Crossing fallback is limited to
12 h; the minute check no longer closes an open Details; space weather, launches, ISS, history (30 s)
and ENSO requests have time limits. 116/116; each of the 6 fixes fails a test when reverted; a local
browser load shows every section and no console errors. Third round: a late answer for an old location
is not saved (one slot per source), changing location also drops the in-memory Visual Crossing copy,
and the banner memo lives on its element. 119/119. Fourth round: a late answer for an old location is
dropped before normalizing (Open-Meteo also sets UV/cloud), a discarded load returns false so
auto-refresh skips its redraw, and only the newest warnings check may change the banner. 121/121. Fifth round: section Refresh buttons and
Refresh all skip their forecast redraw if the location changed while loading (fetchForecastHere). 122/122.
Sixth round: Refresh all also skips Sun/Moon/Tides/Sky/Big forces then (Big forces redraws the metric
cards), and a live success clears its provider pause on arrival again, not after the slowest source. 124/124.
**Released (2026-12-02):** PR 32 merged as `fcf28af` (124/124 tests on its head `564310b` before merging); Vercel production deploy of
`fcf28af`: `success` at 2026-12-02T09:49:25Z. Live page shows `APP_VERSION='1.10.0'`, SHA-256 identical to `main`'s
file; `/HANDOFF.md`, `/PROJECT.md`, `/PLAN.md`, `/AGENTS.md`, `/README.md`, `/tests/*` and `/weather-dashboard/watcher/*`
return 404. In Chrome with the user's keys: Tomorrow.io and the two NWS requests (points and alerts) started within
4 ms of each other (other request URLs were hidden by the browser tool; the automated tests cover all sources starting in parallel); Visual Crossing was skipped by its daily cap (768/1000 already used that day, before saved copies
existed); a reload sent no forecast requests (all 4 from saved copies, 14 charts, no errors). Annotated tag `v1.10.0`
pushed at `fcf28af`.
**Follow-up check (2026-12-02, 06:19 PST, live page in Chrome):** OpenWeatherMap forecast request OK; Temp and Clouds radar
layers each loaded 14 of 14 tiles with no errors (HTTP 200, `image/png`). Visual Crossing was still skipped by its
daily cap (768/1000), so reuse of its saved copy is not yet checked live (automated tests only).
**Next action (superseded):** the Visual Crossing saved-copy check is tracked in BACKLOG.md; the current next action is at the top of this file.

## Previous milestone: v1.9.0 Open-Meteo load control

**Outcome:** The radar map stops over-calling Open-Meteo (free cap 10,000 calls/day, 5,000/hour,
600/minute per IP; each map point counts as a call), cards say why data is missing, and Settings
shows real Open-Meteo usage. Supersedes PR 22 (its three commits are included).
**Out of scope:** a Vercel caching proxy, OpenWeatherMap key fix (see BACKLOG.md).

| Task | State |
| --- | --- |
| Include PR 22: 48-point rain grid (was 108), 10 s timeouts, full 48 h coverage | done |
| Debounce grid reloads after pan/zoom (800 ms); refresh grids every 30 min, reuse them in between | done |
| Stop the double reload (radar-frame refresh restarted the grid); skip timers while the tab is hidden | done |
| One shared Open-Meteo pause on 429/timeout (2 min for the per-minute limit, else 60/5 min) | done |
| Plain-language reasons: notice under the banner, radar label, Big forces | done |
| Meter Open-Meteo per point against 10,000/day in Settings | done |
| PR, review, merge on request, production check, tag v1.9.0 | done |

**Acceptance:** an open tab refreshes each 48-point grid every 30 min: ≈ 2,300 calls/day with rain
only, ≈ 7,100/day worst case in Monitor mode left on 24 h (all layers, its 10-minute Refresh all, archive),
was ≈ 31,000+; a burst of pans costs one grid; layer toggles and Refresh all reuse the cache; a
paused Open-Meteo sends no requests and every affected card names the reason and retry time.
**Validation (repo root, 2026-12-02):** `node --test tests/*.test.js` 93/93 pass (21 new in
`tests/open-meteo-load.test.js`); both inline scripts compile with `vm.Script`; `git diff --check`
clean. Browser (local server): page load sent 5 Open-Meteo requests costing 323 (incl. 261 for the
uncached archive); 5 quick pans → 1 grid; wind on → 1 grid; wind off/on, radar-frame refresh and
Refresh all → 0 grids; simulated 429 → 0 requests, notice, radar label and Big forces showed
"Open-Meteo limit reached, retrying at …"; no console errors. Hidden-tab pause is covered by
static tests only. Re-checked after review fixes (2026-12-02): 5 pans → 1 grid, wind on → 1,
frame refresh → 0, and a simulated short pause cleared its notice and reloaded the blanked rain grid on
its own; no console errors.
**Released (2026-12-02):** PR 29 merged as `1f1e065` (93/93 tests on its head `b6956de` before
merging); Vercel production deploy of `1f1e065`: `success` at 2026-12-02T08:01:38Z. Live page shows
`APP_VERSION='1.9.0'`, SHA-256 identical to `main`'s file; `/HANDOFF.md`, `/PROJECT.md`, `/PLAN.md`,
`/AGENTS.md`, `/README.md`, `/tests/*` and `/weather-dashboard/watcher/*` return 404. In Chrome the live
page loaded with no console errors, no paused sources, no "unavailable" text and all 5 sources.
Annotated tag `v1.9.0` pushed at `1f1e065`. PR 22 closed as superseded.
**Next action:** none for this milestone. Optional follow-ups are in BACKLOG.md.

## Earlier milestone: Rolling 12-hour radar

**Outcome:** Default Rain slider spans two hours before the current hour through ten hours
ahead, with observed radar in the past and clearly labeled Open-Meteo rain forecasts ahead.
**Out of scope:** Removing the optional Rain 48h view, changing forecast charts, or deployment.

| Task | State |
| --- | --- |
| Wire one timestamp-based timeline, rain source transition, playback and Now/Monitor | done |
| Test endpoints, midnight, source switching, missing data and browser layout | done |
| Commit and push the validated task branch; no merge/deploy/tag | done (PRs 20, 21 merged) |
| Release: tag v1.8.0 at `5485fa5` after 71/71 tests pass on `main` | done |

**Acceptance:** Exactly 12 hours from -2h to +10h; playback reaches +10h before looping;
no stale radar presented as future rain; unavailable imagery is explicitly labeled;
Now/All/Monitor retain the new window; wind follows selected timestamps, while
OWM temperature/cloud tiles are explicitly current-only.
**Validation (repo root):** `node --test tests/*.test.js` passes all 71 tests, including 9 radar
regressions. Both inline scripts compile with Node `vm.Script`; `git diff --check` passes.
`node tests/check-cdn-online.js` verifies all 4 CDN fingerprints. Playwright live data verified
13 radar frames, 49 model hours, observed/model source switching, aligned -2h/+10h wind,
and playback reaching +10h then looping to -2h with no page/console errors or failed requests.
Repeated live grid requests hit Open-Meteo HTTP 429; the explicit unavailable state was observed.
Remaining controls were tested with controlled precipitation/wind grid responses: Rain 48h,
Wind 24h, Now/Monitor and fresh 1480x1000/390x844 views passed with no errors, failed requests
or horizontal overflow. Browser-only favicon requests were fulfilled with 204.

**Status (2026-11-20):** released. Merged to `main` (`5485fa5`), deployed to production by the
Vercel Git integration on 2026-11-06, tagged `v1.8.0`. Future precipitation is a model estimate,
not ten-hour observed radar.
**Follow-up (PR 23, done):**

- Scope: root `.vercelignore` allowlist so production serves only the dashboard page.
- Why: production had also served project notes, tests and watcher source since about 2026-11-06.
  No secrets were exposed: `config.json` is untracked.
- Evidence: merged as `7ffa76e`. Verified on production 2026-11-20: `/PROJECT.md`, `/PLAN.md`,
  `/AGENTS.md`, `/tests/*` and `/weather-dashboard/watcher/*` return 404; `/` returns 200 with
  v1.8.0, byte-identical to the repo file.

**Next action:** none; PR 22's fixes were folded into v1.9.0.

## Previous milestone: Cleaner rolling Today charts

**Outcome:** Weekday beside Today; uncluttered temperature, rain and wind charts from two hours
before the current hour through ten hours ahead (10 AM means 8 AM-8 PM).
**Out of scope:** Changing the full forecast charts, alert windows, or provider selection.

| Task | State |
| --- | --- |
| Preserve timestamped Open-Meteo past hours without shifting existing forecasts | done |
| Render compact consensus charts, short time labels, weekday and rolling window | done |
| Test exact endpoints, midnight, missing history, hourly rollover and desktop/mobile layout | done |
| Push validated feature branch for review; merge/deploy/tag only when requested | done (PR 19, tag v1.7.0) |

**Acceptance:** 13 hourly points spanning exactly 12 hours; no invented past values; provider
comparison charts unchanged; tests, script syntax, whitespace and browser smoke pass.
**Validation (repo root):** `node --test tests/` passed 61 tests before the summary alignment
regression was added; `node --test tests/today-charts.test.js` then passed all 8 chart tests.
`node tests/check-cdn-online.js` verified all 4 fingerprints. Both inline scripts compile with
`vm.Script`; `git diff --check` passes. Playwright live-data smoke at 1480x1000 and iPhone 13
390x844: no page/console errors, no failed requests, zero horizontal overflow. Browser-only
favicon requests were fulfilled with 204 (the local server otherwise returns an unrelated 404).
Clock simulation verified the charts advance from 8 AM-8 PM to 9 AM-9 PM at 11 AM.

**Status:** released as v1.7.0 (PR 19, tagged).

## Previous milestone: Two-way Telegram bot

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

**Acceptance criteria:** `node --test tests/*.test.js` passes; each command renders on live data (dry run); the task is running with 1 bot process; the user gets replies on the phone.

**Next action:** user taps a button in Telegram (ACTION-ITEMS 1b).

## Completed

- v1.8.0: rolling 12-hour radar timeline (PRs 20, 21), tagged at `5485fa5`; production locked down to the
  dashboard page only with a root `.vercelignore` allowlist (PR 23, `7ffa76e`).
- v1.7.0: rolling 12-hour Today charts (PR 19), tagged.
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
