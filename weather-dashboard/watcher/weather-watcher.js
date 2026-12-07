// Background weather checks used by the always-on Telegram bot every ten minutes, or once via CLI.
// An imported hazards.json applies dashboard categories, thresholds and location while the browser
// is closed. Without an import, existing config.json rain/wind/Santa Ana/heat behavior is preserved.
// Keyless Open-Meteo and NWS calls remain subject to provider quotas and timeouts.
const fs = require('fs');
const path = require('path');
const crypto = require('node:crypto');
const H = require('./hazard-profile');

const CONFIG_PATH = path.join(__dirname, 'config.json');
const STATE_PATH = path.join(__dirname, 'state.json');
const HAZARDS_PATH = path.join(__dirname, 'hazards.json');

function importHazardProfile(source, destination = HAZARDS_PATH) {
  const profile = H.validateHazardProfile(JSON.parse(fs.readFileSync(source, 'utf8').replace(/^\uFEFF/, '')));
  // Validate completely before touching the existing file; never read or write config credentials.
  const temporary = destination + '.tmp';
  fs.writeFileSync(temporary, JSON.stringify(profile, null, 2) + '\n');
  try { fs.renameSync(temporary, destination); }
  finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
  return profile;
}

function loadHazardProfile() {
  return fs.existsSync(HAZARDS_PATH) ? H.validateHazardProfile(JSON.parse(fs.readFileSync(HAZARDS_PATH, 'utf8'))) : null;
}

async function hazardJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Weather provider HTTP ${response.status}`);
  return response.json();
}

async function runHazardAlerts(cfg, rawProfile, dependencies = {}) {
  const profile = H.validateHazardProfile(rawProfile);
  const get = dependencies.getJson || hazardJson;
  const read = dependencies.loadState || loadState;
  const save = dependencies.saveState || saveState;
  const send = dependencies.send || (text => sendTelegram(cfg.telegramToken, cfg.telegramChatId, text));
  const now = dependencies.now ?? Date.now();
  const { lat, lon } = profile.location;
  const point = `latitude=${lat}&longitude=${lon}`;
  const weatherEnabled = ['rain', 'wind', 'uv', 'heat', 'cold'].some(k => profile.enabled[k]);
  const request = async (enabled, url, kind) => {
    if (!enabled) return null;
    try {
      const data = await get(url);
      if (kind === 'official' ? !Array.isArray(data?.features) : !Array.isArray(data?.hourly?.time)) throw new Error('Malformed provider data');
      return data;
    } catch (e) {
      // Do not expose provider bodies or credential-bearing URLs in Telegram or logs.
      console.error(`${kind} hazard data unavailable; other categories continue.`);
      return null;
    }
  };
  const [weather, air, official] = await Promise.all([
    request(weatherEnabled, `https://api.open-meteo.com/v1/forecast?${point}&hourly=precipitation_probability,wind_speed_10m,wind_gusts_10m,uv_index,apparent_temperature&forecast_hours=7&temperature_unit=fahrenheit&wind_speed_unit=mph&timeformat=unixtime`, 'weather'),
    request(profile.enabled.aqi, `https://air-quality-api.open-meteo.com/v1/air-quality?${point}&hourly=us_aqi&forecast_hours=7&timeformat=unixtime`, 'air'),
    request(profile.enabled.official, `https://api.weather.gov/alerts/active?point=${lat},${lon}`, 'official'),
  ]);
  const weatherResult = H.evaluateHazards(weather?.hourly, { ...profile, enabled: { ...profile.enabled, aqi: false } }, now, true);
  const airResult = H.evaluateHazards(air?.hourly, { ...profile, enabled: { aqi: profile.enabled.aqi } }, now);
  const candidates = [...weatherResult.items, ...airResult.items, ...(official ? H.officialHazards(official, now) : [])];
  const missing = [...weatherResult.missing, ...airResult.missing];
  if (profile.enabled.official && !official) missing.push('official alerts');
  if (missing.length) candidates.push({ key: 'coverage', at: now, text: `Hazard data unavailable or incomplete for: ${missing.join(', ')}. Monitoring continues; this is not an all-clear.` });
  const state = read();
  const profileId = crypto.createHash('sha256').update(JSON.stringify(profile)).digest('hex').slice(0, 16);
  if (state.hazardProfileId !== profileId) { state.hazardProfileId = profileId; state.hazardAlerts = {}; }
  state.hazardAlerts ||= {};
  const cooldown = Number.isFinite(cfg.alertCooldownMinutes) && cfg.alertCooldownMinutes >= 1 ? cfg.alertCooldownMinutes : 180;
  const sent = [];
  for (const item of candidates) {
    const phase = item.at <= now ? 'now' : 'forecast';
    const key = `${item.key}:${phase}`;
    if (state.hazardAlerts[key] && now - state.hazardAlerts[key] < cooldown * 60000) continue;
    await send(`GitWeather: ${item.text}`);
    state.hazardAlerts[key] = now;
    save(state); // A later transport failure must not erase earlier successful delivery cooldowns.
    sent.push(item);
  }
  // Remove expired identities so warning updates do not grow state without bound.
  for (const [key, at] of Object.entries(state.hazardAlerts)) if (now - at >= cooldown * 60000) delete state.hazardAlerts[key];
  save(state);
  if (!sent.length) console.log('No new hazard alerts.');
  return sent;
}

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
  // Reload at every tick: an import takes effect in an already-running bot without restarting it.
  const profile = loadHazardProfile();
  if (profile) return runHazardAlerts(cfg, profile);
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
  if (process.argv[2] === '--import-hazards') {
    if (!process.argv[3]) throw new Error('Usage: node weather-watcher.js --import-hazards <profile.json>');
    const profile = importHazardProfile(process.argv[3]);
    console.log(`Imported hazard profile for ${profile.location.lat}, ${profile.location.lon}. Existing credentials preserved. The running bot reloads this on its next 10-minute check.`);
    return;
  }
  const cfg = loadConfig();
  requireTelegramConfig(cfg);
  await runAlerts(cfg);
}

module.exports = { loadConfig, requireTelegramConfig, runAlerts, runHazardAlerts, importHazardProfile, loadHazardProfile, sendTelegram, detectSantaAna, nextHours, localHourIso, fmtHour };

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
