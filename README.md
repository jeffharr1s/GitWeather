# GitWeather

Personal weather dashboard for Orange, CA. Live at **<https://gitweather.vercel.app>**.
Details on how it's built, the check commands and deployment are in [PROJECT.md](PROJECT.md).

- Open it: the link above, or locally with `weather-dashboard\run-local-server.bat`.
- API keys: enter them in the page's **Settings**. They're saved in that browser only.
- Forecast sources: Open-Meteo and NOAA/NWS work without keys; Visual Crossing, OpenWeatherMap, and Tomorrow.io remain optional keyed sources.
- Rain chart: probability lines overlay blue bars for expected inches per hour; at the base scale, 0.1 in lines up with 10%.
- Official NWS watches, warnings and advisories for your location show as red (severe) or amber banners at
  the top, with the end time, a Details toggle and a link to weather.gov.
- Reloading within 30 minutes reuses the forecast already downloaded (Visual Crossing: 3 hours), so reloads
  are fast and don't use up the free allowances. The section Refresh buttons still fetch
  fresh data, except Visual Crossing, which is fetched at most once every 3 hours.
- A yellow line under the top banner (e.g. "Open-Meteo limit reached, retrying at 2:05 PM") means a free
  source is paused. The rest of the page keeps working; it clears by itself. The usage panel
  shows how much of each source's daily allowance is used (open Settings, then look under Today's API usage).
- **⛈ Storm Mode** (top of the page and on the Radar map): monitors radar rain plus wind/gusts,
  UV, feels-like heat/cold, air quality (US AQI), and official NWS alerts. Open **Hazards to monitor**
  to switch categories on/off and edit their numeric thresholds, then press **Save thresholds**.
  Defaults: wind/gusts **over 10 mph**, UV **≥6**, feels-like heat **≥95°F**, cold **≤32°F**, US AQI **≥101**.
  All categories start enabled. Settings persist in this browser; existing switches are preserved.
  Rain stays in the main readout, while other hazards appear separately. The map shows the latest
  radar scan, not a live ground observation. Scans are typically about two minutes apart; rain can
  be missed, and arrival times are estimates based on radar movement, not exact predictions.
  Check the tracked location in the panel: a ZIP-code location may be miles from you. Select
  **Use device location** and allow browser location access to use your device's reported position
  across the dashboard. Its reported accuracy is shown; the coordinates are saved in the browser
  and sent to the dashboard's weather and map providers. Re-export the watcher profile afterward
  if you want background alerts at the new location.
  Radar rain and forecast hazards can alert separately or together. Hourly model timing covers the
  current hour through six hours ahead; it is not measured wind or an exact countdown.
  Missing readings and stale weather/AQI feeds are disclosed; incomplete coverage cannot produce
  an unqualified six-hour all-clear. Voice and browser/Telegram/Pushover channels use existing settings.
  Keep the page open for browser alerts. Locked/suspended tabs may pause checks. Esc or Exit stops
  monitoring; rain-only monitoring keeps its 30-minute dry exit. For alerts with the page closed,
  export these settings into the PC watcher as described below. Re-export/import after changes.
- Telegram bot (@GitweatherBot): tap the buttons or send `/help`. It also messages you automatically about
  rain (forecast and radar), wind, UV, heat, cold, air quality and NWS warnings. It runs on the PC, so the PC must be on. If it stops answering, see below.

## Use the same hazard settings with the dashboard closed

The existing PC bot checks every 10 minutes. It needs Node 18+, internet, a running/logged-in PC,
and its existing Telegram configuration. Browser and PC settings are separate until you export/import.

1. Install the new watcher runtime files (`weather-watcher.js`, `hazard-profile.js`, `telegram-bot.js`
   and `install-task.ps1`) in `weather-dashboard/watcher`. Preserve your existing `config.json`,
   `state.json`, `hazards.json` and logs. On a new install only, copy `config.example.json` to
   `config.json` and enter your Telegram token/chat ID locally.
2. After upgrading the code, restart/install the bot once using
   `powershell -NoProfile -ExecutionPolicy Bypass -File .\weather-dashboard\watcher\install-task.ps1`.
   It replaces the existing task and restarts the bot; it does not replace your credential config.
3. In Storm Mode, set the switches and thresholds, save, then click **Export for background watcher**.
   The downloaded `gitweather-hazards.json` contains switches, thresholds and location, without credentials.
4. Import the downloaded file:
   ```powershell
   node .\weather-dashboard\watcher\weather-watcher.js --import-hazards "$env:USERPROFILE\Downloads\gitweather-hazards.json"
   ```
   The watcher validates before replacing its local `hazards.json`. The updated bot reads that file at
   every check, so later imports need no restart. An invalid import leaves the previous profile intact.
5. Close the dashboard. Alerts continue through the PC bot while the PC is running. `/alerts` reports
   the imported switches, thresholds and alert coordinates. Bot weather commands keep their existing
   `config.json` location; the profile location controls automatic hazard alerts.

Background rain uses forecast probability (default ≥10%) plus live radar distance/arrival from the PC. Without an imported profile the watcher uses these defaults and the location in config.json.
Background alerts have a per-category/phase cooldown (default 180 minutes); a future hazard reaching
its current hour can alert again. Missing forecast/AQI/official data produces a cooldown-gated coverage
warning; other available categories continue. Without an import, legacy watcher settings are unchanged.
To return to legacy alerts, rename `weather-dashboard/watcher/hazards.json` to `hazards.json.disabled`;
restore it to re-enable the imported profile. Keep exported files private because they contain location.
Browser reset: remove only `wk_storm_hazards` and `wk_storm_thresholds` to restore default settings.

## Troubleshooting: Telegram bot doesn't answer

1. Is the PC on and logged in? The bot runs there.
2. Check it's running: `Get-ScheduledTask -TaskName GitWeatherWatcher | Get-ScheduledTaskInfo`. It should show
   last result `267009` (running). Then read `weather-dashboard\watcher\bot.log`.
3. Messages older than 15 minutes are skipped on purpose (so it doesn't answer a backlog). Send the command again.
4. Restart it: re-run `weather-dashboard\watcher\install-task.ps1`. That replaces and starts the task.

**A blank PowerShell or Terminal window keeps popping up?** That's an old version of the task. It used a
"hidden" PowerShell wrapper, which Windows 11 shows anyway, and closing it made the task relaunch every
5 minutes. Fix it by running this once in PowerShell. It stops the old copies and reinstalls the windowless version:

```powershell
cd D:\Dev\GitWeather\weather-dashboard\watcher
.\install-task.ps1
```

---

## Troubleshooting: maps or charts don't show up

The page loads three outside libraries, each pinned to an exact version with a fingerprint
(an `integrity="sha512-…"` hash). If the downloaded file doesn't match its fingerprint byte for byte,
the browser **refuses to run it**. This protects your saved API keys if the download server were
ever tampered with, but it means a mismatch makes that feature disappear.

| Library | What it draws | If it's blocked |
| --- | --- | --- |
| Leaflet (`leaflet.min.js` + `leaflet.min.css`) | Radar map and other maps | Map area is empty or missing |
| Chart.js (`chart.umd.js`) | All charts (rain, wind, temp, UV…) | Charts are blank |
| satellite.js | ISS position and flyovers | ISS row shows no data |

### Step 1: Confirm it's actually this problem (1 minute)

1. Open the dashboard on a computer and press **F12** to open the browser's developer tools. Go to the **Console** tab.
2. Reload the page (Ctrl+F5).
3. Look for a red message like:
   `Failed to find a valid digest in the 'integrity' attribute for resource 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js'…`
   usually followed by `L is not defined` (Leaflet) or `Chart is not defined` (Chart.js).

- **If you see that message**, it's a fingerprint mismatch. Go to step 2.
- **If you don't**, it's something else. Common causes are no internet, the download site being down, or an ad/script blocker blocking `cdnjs.cloudflare.com` or `cdn.jsdelivr.net`. Try another network or browser, or turn off the blocker for this page.

### Step 2: Get the correct fingerprint

**Quickest:** from the repo folder run `node tests/check-cdn-online.js`. It downloads each library
and prints `OK`, or `FAIL` with the value the page has and the value the file really has. Before
using the new value, confirm it against the official list below.

The URL in the error tells you which file. Look up its official fingerprint (don't copy one from the error message):

- **cdnjs files (Leaflet, Chart.js):** open the library's version list, for example
  <https://api.cdnjs.com/libraries/leaflet/1.9.4?fields=sri> or
  <https://api.cdnjs.com/libraries/Chart.js/4.4.1?fields=sri>,
  and copy the `sha512-…` value for the exact file name (`leaflet.min.js`, `leaflet.min.css`, `chart.umd.js`).
- **jsDelivr (satellite.js), or to double-check any file yourself:** run this in PowerShell, using the URL from the error.
  It prints the fingerprint of the file as it's served right now:

  ```powershell
  $u='https://cdn.jsdelivr.net/npm/satellite.js@5.0.0/dist/satellite.min.js'
  $b=(Invoke-WebRequest $u -UseBasicParsing).RawContentStream.ToArray()
  'sha384-'+[Convert]::ToBase64String([Security.Cryptography.SHA384]::Create().ComputeHash($b))
  ```

  (satellite.js uses `sha384`. For the cdnjs files, swap both `384`s for `512`. Tested: this reproduces
  the exact fingerprints currently in the page.) Only trust a self-computed value if it matches what
  the cdnjs list shows, or if you know the file legitimately changed.

### Step 3: Fix the page

1. Open `weather-dashboard/weather-dashboard.html`. The library tags are at the very top (lines 7–10).
2. Replace the `integrity="…"` value on the broken line with the one from step 2. Don't change the version in the URL.
3. Save, reload, and confirm the maps and charts are back with no red integrity errors in the Console.
4. Commit and push on a branch and open a PR. Merging to `main` redeploys the live site automatically
   (Vercel's GitHub integration; see [PROJECT.md](PROJECT.md#deployment)).

### Emergency fallback (if you just need it working right now)

Delete the `integrity="…"` part (only that attribute) from the broken line, save, then redeploy the same
way as [Step 3, item 4](#step-3-fix-the-page): push on a branch, open a PR and merge it to `main`. Everything
works again, just without the tamper protection for that one library. Put the correct fingerprint
back afterwards using steps 2–3. Until you do, `node --test tests/*.test.js` will fail on purpose and name
the library that's missing its fingerprint.

### Or: ask Claude

Say *"maps/charts aren't showing — check the integrity hashes"*. The procedure above is what it will follow.
It recomputes each file's fingerprint, cross-checks it against cdnjs's published value, updates the tag,
re-tests in a browser and redeploys.

### Why would a fingerprint ever stop matching?

Rarely. Files at an exact version on cdnjs/jsDelivr shouldn't change. It happens if the file is
re-published or corrupted at the source, or if someone **edits the version number in the URL** without
updating the fingerprint. When upgrading a library, always change the URL and the fingerprint together.

## About this repository

A personal project shared as-is under the [MIT License](LICENSE). It is not accepting changes by default: pull requests and
issues are welcome to read, but only the owner merges. The live site counts anonymous page views (Vercel Web Analytics).
Never put API keys, Telegram tokens or chat IDs in this repository; they belong in your browser settings or the local,
git-ignored `watcher/config.json`.
