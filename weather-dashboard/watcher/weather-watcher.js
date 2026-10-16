// Standalone background weather watcher — runs independently of the browser dashboard (which only
// auto-refreshes/alerts while its tab is open). Meant to be triggered on a schedule by Windows Task
// Scheduler (see install-task.ps1), not run as a long-lived process. Uses only Open-Meteo (free, no
// key, no daily cap) so it never competes with the dashboard's own API budgets.
const fs = require('fs');
const path = require('path');

const CONFIG_PATH = path.join(__dirname, 'config.json');
const STATE_PATH = path.join(__dirname, 'state.json');

function loadConfig() {
  if (!fs.existsSync(CONFIG_PATH)) {
    console.error(`Missing ${CONFIG_PATH} — copy config.example.json to config.json and fill in your Telegram token/chat ID.`);
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
}

function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')); } catch (e) { return {}; }
}
function saveState(state) {
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
}

// Same NE-wind + gust + low-humidity rule the dashboard uses (detectSantaAna in weather-dashboard.html).
function detectSantaAna(windMph, windDirDeg, humidityPct, gustMph) {
  const isNE = (windDirDeg >= 0 && windDirDeg <= 90) || windDirDeg >= 315;
  const hi = (gustMph || windMph) >= 25;
  const lo = humidityPct < 25;
  if (isNE && hi && lo) return 'active';
  if (isNE && (hi || lo)) return 'possible';
  return 'none';
}

async function fetchForecast(lat, lon) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation` +
    `&hourly=temperature_2m,precipitation_probability,wind_speed_10m,wind_gusts_10m,wind_direction_10m,relative_humidity_2m` +
    // 2 days so a late-evening run still sees the hours after midnight.
    `&forecast_days=2&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Open-Meteo HTTP ${r.status}`);
  return r.json();
}

async function sendTelegram(token, chatId, text) {
  const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text }),
  });
  if (!r.ok) {
    const body = await r.text();
    throw new Error(`Telegram HTTP ${r.status}: ${body.slice(0, 200)}`);
  }
}

// Cooldown-gated so the same ongoing condition doesn't re-alert every 10 minutes — only once per
// alertCooldownMinutes per category, and only while that category's condition is actually true.
function shouldFire(state, key, cooldownMin) {
  const last = state[key];
  if (!last) return true;
  return Date.now() - last >= cooldownMin * 60000;
}

const fmtHour = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

// Local "YYYY-MM-DDTHH" for the current hour, matching Open-Meteo's timezone=auto timestamps.
function localHourIso(d = new Date()) {
  const p = x => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}`;
}

// Open-Meteo's hourly series always starts at local midnight, so find the current hour first —
// `nowIso` is current.time from the same response (e.g. "2026-10-10T17:45").
function nextHours(hourly, n, nowIso = localHourIso()) {
  const start = hourly.time.findIndex(t => t.slice(0, 13) >= nowIso.slice(0, 13));
  if (start < 0) return [];
  const at = (arr, i) => arr?.[i] ?? 0;
  return Array.from({ length: n }, (_, k) => start + k).map(i => ({
    time: hourly.time[i],
    precip: at(hourly.precipitation_probability, i),
    wind: at(hourly.wind_speed_10m, i),
    gust: at(hourly.wind_gusts_10m, i),
    dir: at(hourly.wind_direction_10m, i),
    humidity: at(hourly.relative_humidity_2m, i),
    temp: at(hourly.temperature_2m, i),
  })).filter(h => h.time);
}

// Each check returns an alert {key, text} or null. `ready(key)` = that category is off cooldown.
function checkRain(hours, cfg, ready) {
  const hit = hours.find(h => h.precip >= cfg.rainThresholdPct);
  if (!hit || !ready('rain')) return null;
  return { key: 'rain', text: `Rain watch: ${hit.precip}% chance around ${fmtHour(hit.time)}.` };
}

// Santa Ana takes priority; the generic wind alert is the fallback — including when Santa Ana is
// active but still on its own cooldown.
function checkWind(hours, current, cfg, ready) {
  const sa = detectSantaAna(current.wind_speed_10m, current.wind_direction_10m, current.relative_humidity_2m, current.wind_gusts_10m);
  if (sa === 'active' && ready('santaAna')) {
    return { key: 'santaAna', text: `Santa Ana conditions active: wind ${current.wind_speed_10m}mph (gust ${current.wind_gusts_10m}), humidity ${current.relative_humidity_2m}%.` };
  }
  const hit = hours.find(h => Math.max(h.wind, h.gust) >= cfg.windThresholdMph);
  if (!hit || !ready('wind')) return null;
  return { key: 'wind', text: `Wind watch: up to ${Math.round(Math.max(hit.wind, hit.gust))}mph around ${fmtHour(hit.time)}.` };
}

function checkHeat(hours, cfg, ready) {
  const hit = hours.find(h => h.temp >= cfg.heatThresholdF);
  if (!hit || !ready('heat')) return null;
  return { key: 'heat', text: `Heat watch: ${Math.round(hit.temp)}°F around ${fmtHour(hit.time)}.` };
}

// One alert pass: fetch, check, send, persist cooldowns. Used by main() (scheduled one-shot) and by
// telegram-bot.js (every 10 min inside the always-on bot).
async function runAlerts(cfg) {
  const state = loadState();
  const data = await fetchForecast(cfg.lat, cfg.lon);
  const hours = nextHours(data.hourly, 6, data.current?.time);
  const ready = key => shouldFire(state, key, cfg.alertCooldownMinutes);

  const messages = [
    checkRain(hours, cfg, ready),
    checkWind(hours, data.current, cfg, ready),
    checkHeat(hours, cfg, ready),
  ].filter(Boolean);

  for (const m of messages) {
    await sendTelegram(cfg.telegramToken, cfg.telegramChatId, `GitWeather: ${m.text}`);
    state[m.key] = Date.now();
    console.log(`Sent: ${m.text}`);
  }
  if (!messages.length) console.log('No new alerts.');
  saveState(state);
  return messages;
}

function requireTelegramConfig(cfg) {
  if (!cfg.telegramToken || !cfg.telegramChatId) {
    console.error('config.json is missing telegramToken/telegramChatId.');
    process.exit(1);
  }
}

async function main() {
  const cfg = loadConfig();
  requireTelegramConfig(cfg);
  await runAlerts(cfg);
}

module.exports = { loadConfig, requireTelegramConfig, runAlerts, sendTelegram, detectSantaAna, nextHours, localHourIso, fmtHour };

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
