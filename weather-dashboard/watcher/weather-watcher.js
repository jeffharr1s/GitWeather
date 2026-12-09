// Background weather checks used by the always-on Telegram bot every ten minutes, or once via CLI.
// An imported hazards.json applies dashboard categories, thresholds and location while the browser
// is closed. Without an import, existing config.json rain/wind/Santa Ana/heat behavior is preserved.
// Keyless Open-Meteo and NWS calls remain subject to provider quotas and timeouts.
const fs = require('fs');
const path = require('path');
const crypto = require('node:crypto');
const H = require('./hazard-profile');
const R = require('./background-radar');
const RM = require('./storm-radar-math');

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

// Without an imported profile the watcher still monitors every hazard, using the shared defaults and the
// location in config.json, so a fresh install is protected before any settings export/import.
function defaultHazardProfile(cfg) {
  return H.validateHazardProfile({ schemaVersion: 1, location: { lat: cfg.lat, lon: cfg.lon }, enabled: H.HAZARD_DEFAULT_ENABLED, thresholds: H.HAZARD_DEFAULT_THRESHOLDS });
}
function effectiveHazardProfile(cfg) { return loadHazardProfile() || defaultHazardProfile(cfg); }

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
  const radarRead = dependencies.radar || R.readRadar;
  const [weather, air, official, radar] = await Promise.all([
    request(weatherEnabled, `https://api.open-meteo.com/v1/forecast?${point}&hourly=precipitation_probability,wind_speed_10m,wind_gusts_10m,uv_index,apparent_temperature&forecast_hours=7&temperature_unit=fahrenheit&wind_speed_unit=mph&timeformat=unixtime`, 'weather'),
    request(profile.enabled.aqi, `https://air-quality-api.open-meteo.com/v1/air-quality?${point}&hourly=us_aqi&forecast_hours=7&timeformat=unixtime`, 'air'),
    request(profile.enabled.official, `https://api.weather.gov/alerts/active?point=${lat},${lon}`, 'official'),
    profile.enabled.rain ? Promise.resolve().then(()=>radarRead(lat,lon,now)).catch(()=>null) : null,
  ]);
  const weatherResult = H.evaluateHazards(weather?.hourly, { ...profile, enabled: { ...profile.enabled, aqi: false } }, now, true);
  const airResult = H.evaluateHazards(air?.hourly, { ...profile, enabled: { aqi: profile.enabled.aqi } }, now);
  const candidates = [...weatherResult.items, ...airResult.items, ...(official ? H.officialHazards(official, now) : [])];
  const missing = [...weatherResult.missing, ...airResult.missing];
  if (profile.enabled.official && !official) missing.push('official alerts');
  if (profile.enabled.rain && !radar) missing.push('radar rain');
  if (missing.length) candidates.push({ key: 'coverage', at: now, text: `Hazard data unavailable or incomplete for: ${missing.join(', ')}. Monitoring continues; this is not an all-clear.` });
  const state = read();
  const profileId = crypto.createHash('sha256').update(JSON.stringify(profile)).digest('hex').slice(0, 16);
  if (state.hazardProfileId !== profileId) { state.hazardProfileId = profileId; state.hazardAlerts = {}; delete state.radarTalk; delete state.radarLast; delete state.radarState; }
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
  if(profile.enabled.rain&&radar){
    const talk=state.radarTalk||RM.stormNewTalk();
    // JSON encodes Infinity as null; restore the math state's distance sentinels after persistence.
    for(const key of ['level','pushed','near'])if(talk[key]===null)talk[key]=Infinity;
    const result=RM.stormTalk(talk,radar.assessment,now);
    const active=['here','approaching'].includes(radar.assessment.state);
    if(active&&(result.push||state.radarState!==radar.assessment.state||now-(state.radarLast||0)>=15*60000)){
      const text='Radar rain: '+(result.say||RM.stormSummary(radar.assessment))+' Radar scan '+new Date(radar.latest).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})+'. Checks every 10 minutes; arrival is an estimate.';
      await send('GitWeather: '+text);state.radarLast=now;sent.push({key:'radar',text});
    }
    state.radarState=radar.assessment.state;state.radarTalk=talk;save(state);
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

// Local "YYYY-MM-DDTHH" for the current hour, matching Open-Meteo's timezone=auto timestamps.
function localHourIso(d = new Date()) {
  const p = x => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}`;
}

// One alert pass: fetch, check, send, persist cooldowns (imported profile, else shared defaults). Used by main() (scheduled one-shot) and by
// telegram-bot.js (every 10 min inside the always-on bot).
async function runAlerts(cfg) {
  // Reload at every tick: an import takes effect in an already-running bot without restarting it.
  return runHazardAlerts(cfg, effectiveHazardProfile(cfg));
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

module.exports = { loadConfig, requireTelegramConfig, runAlerts, runHazardAlerts, importHazardProfile, loadHazardProfile, defaultHazardProfile, effectiveHazardProfile, sendTelegram, detectSantaAna, localHourIso };

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
