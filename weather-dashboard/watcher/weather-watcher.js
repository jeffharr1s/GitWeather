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
    `&forecast_days=1&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto`;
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

async function main() {
  const cfg = loadConfig();
  if (!cfg.telegramToken || !cfg.telegramChatId) {
    console.error('config.json is missing telegramToken/telegramChatId.');
    process.exit(1);
  }
  const state = loadState();
  const data = await fetchForecast(cfg.lat, cfg.lon);

  const nowIdx = 0; // hourly[0] is the current hour with forecast_days=1&timezone=auto
  const hourly = data.hourly;
  const next6 = Array.from({ length: 6 }, (_, i) => ({
    time: hourly.time[nowIdx + i],
    precip: hourly.precipitation_probability?.[nowIdx + i] ?? 0,
    wind: hourly.wind_speed_10m?.[nowIdx + i] ?? 0,
    gust: hourly.wind_gusts_10m?.[nowIdx + i] ?? 0,
    dir: hourly.wind_direction_10m?.[nowIdx + i] ?? 0,
    humidity: hourly.relative_humidity_2m?.[nowIdx + i] ?? 0,
    temp: hourly.temperature_2m?.[nowIdx + i] ?? 0,
  })).filter(h => h.time);

  const messages = [];

  // Rain
  const rainHit = next6.find(h => h.precip >= cfg.rainThresholdPct);
  if (rainHit && shouldFire(state, 'rain', cfg.alertCooldownMinutes)) {
    const hour = new Date(rainHit.time).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    messages.push({ key: 'rain', text: `Rain watch: ${rainHit.precip}% chance around ${hour}.` });
  }

  // Wind / Santa Ana
  const windHit = next6.find(h => Math.max(h.wind, h.gust) >= cfg.windThresholdMph);
  const sa = detectSantaAna(data.current.wind_speed_10m, data.current.wind_direction_10m, data.current.relative_humidity_2m, data.current.wind_gusts_10m);
  if (sa === 'active' && shouldFire(state, 'santaAna', cfg.alertCooldownMinutes)) {
    messages.push({ key: 'santaAna', text: `Santa Ana conditions active: wind ${data.current.wind_speed_10m}mph (gust ${data.current.wind_gusts_10m}), humidity ${data.current.relative_humidity_2m}%.` });
  } else if (windHit && shouldFire(state, 'wind', cfg.alertCooldownMinutes)) {
    const hour = new Date(windHit.time).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    messages.push({ key: 'wind', text: `Wind watch: up to ${Math.round(Math.max(windHit.wind, windHit.gust))}mph around ${hour}.` });
  }

  // Heat
  const heatHit = next6.find(h => h.temp >= cfg.heatThresholdF);
  if (heatHit && shouldFire(state, 'heat', cfg.alertCooldownMinutes)) {
    const hour = new Date(heatHit.time).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    messages.push({ key: 'heat', text: `Heat watch: ${Math.round(heatHit.temp)}°F around ${hour}.` });
  }

  for (const m of messages) {
    await sendTelegram(cfg.telegramToken, cfg.telegramChatId, `GitWeather: ${m.text}`);
    state[m.key] = Date.now();
    console.log(`Sent: ${m.text}`);
  }
  if (!messages.length) console.log('No new alerts.');
  saveState(state);
}

main().catch(e => { console.error(e); process.exit(1); });
