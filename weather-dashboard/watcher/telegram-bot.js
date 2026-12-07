// Always-on GitWeather Telegram bot. Answers commands (/now, /rain, /week, ...) within seconds via
// Telegram long-polling, and runs the weather-watcher alert check every 10 minutes, replacing the
// old every-10-min scheduled one-shot. Started at logon by install-task.ps1. Free, keyless data only:
// Open-Meteo (forecast + air quality) and NOAA tides. Only answers the chat ID in config.json.
const fs = require('fs');
const path = require('path');
const W = require('./weather-watcher');

const LOG_PATH = path.join(__dirname, 'bot.log');
const ALERT_EVERY_MS = 10 * 60000;
const CACHE_MS = 5 * 60000;
const MAX_MESSAGE_AGE_S = 15 * 60; // skip commands that piled up while the bot/PC was off
let logToFile = false; // only the real bot (main) writes bot.log; tests just print

// ---------- small helpers ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
const round = n => Math.round(n);
const at = t => new Date(t); // Open-Meteo/NOAA local timestamps parse as local time on this PC
const fmtTime = t => at(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const fmtHourShort = t => at(t).toLocaleTimeString('en-US', { hour: 'numeric' }).replace(':00', '');
const fmtDay = t => at(t).toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' });
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const sanitizeTelegramHtml = text => String(text)
  .replace(/&(?!(?:amp|lt|gt|quot|#\d+|#x[\da-f]+);)/gi, '&amp;')
  .replace(/<\/?b>|[<>]/gi, tag => /^<\/?b>$/i.test(tag) ? tag : tag === '<' ? '&lt;' : '&gt;');
const compass = deg => ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round(((deg % 360) + 360) % 360 / 22.5) % 16];

function log(...a) {
  const line = `[${new Date().toISOString()}] ${a.join(' ')}\n`;
  process.stdout.write(line);
  if (!logToFile) return;
  try {
    if (fs.existsSync(LOG_PATH) && fs.statSync(LOG_PATH).size > 512 * 1024) {
      fs.writeFileSync(LOG_PATH, fs.readFileSync(LOG_PATH, 'utf8').slice(-256 * 1024));
    }
    fs.appendFileSync(LOG_PATH, line);
  } catch (e) { /* logging must never take the bot down */ }
}

// WMO weather codes used by Open-Meteo.
const WMO = {
  0: ['☀️', 'Clear'], 1: ['🌤', 'Mostly clear'], 2: ['⛅', 'Partly cloudy'], 3: ['☁️', 'Overcast'],
  45: ['🌫', 'Fog'], 48: ['🌫', 'Freezing fog'], 51: ['🌦', 'Light drizzle'], 53: ['🌦', 'Drizzle'], 55: ['🌧', 'Heavy drizzle'],
  56: ['🌧', 'Freezing drizzle'], 57: ['🌧', 'Freezing drizzle'], 61: ['🌦', 'Light rain'], 63: ['🌧', 'Rain'], 65: ['🌧', 'Heavy rain'],
  66: ['🌧', 'Freezing rain'], 67: ['🌧', 'Freezing rain'], 71: ['🌨', 'Light snow'], 73: ['🌨', 'Snow'], 75: ['❄️', 'Heavy snow'],
  77: ['🌨', 'Snow grains'], 80: ['🌦', 'Light showers'], 81: ['🌧', 'Showers'], 82: ['⛈', 'Heavy showers'],
  85: ['🌨', 'Snow showers'], 86: ['🌨', 'Heavy snow showers'], 95: ['⛈', 'Thunderstorm'], 96: ['⛈', 'Thunderstorm with hail'], 99: ['⛈', 'Thunderstorm with hail'],
};
const wmo = c => WMO[c] || ['🌡', 'Unknown'];
const isStorm = c => c >= 95;

function uvLabel(v) { return v < 3 ? 'Low' : v < 6 ? 'Moderate' : v < 8 ? 'High' : v < 11 ? 'Very high' : 'Extreme'; }
function aqiLabel(v) { return v <= 50 ? 'Good' : v <= 100 ? 'Moderate' : v <= 150 ? 'Unhealthy for sensitive groups' : v <= 200 ? 'Unhealthy' : v <= 300 ? 'Very unhealthy' : 'Hazardous'; }

// Index of the current hour in an Open-Meteo hourly series (which starts at local midnight).
function nowIndex(w) {
  const now = (w.current?.time || W.localHourIso()).slice(0, 13);
  const i = w.hourly.time.findIndex(t => t.slice(0, 13) >= now);
  return i < 0 ? 0 : i;
}
const hoursFrom = (w, n) => { const s = nowIndex(w); return Array.from({ length: n }, (_, k) => s + k).filter(i => i < w.hourly.time.length); };

// Moon phase from the mean synodic month, anchored on the 2000-01-06 18:14 UTC new moon. Accurate
// to within about a day, which is plenty for a phase name and illumination.
function moonPhase(date = new Date()) {
  const SYNODIC = 29.530588853, NEW = Date.UTC(2000, 0, 6, 18, 14);
  const age = ((((date - NEW) / 86400000) % SYNODIC) + SYNODIC) % SYNODIC;
  const illum = Math.round((1 - Math.cos(2 * Math.PI * age / SYNODIC)) / 2 * 100);
  const names = [['🌑', 'New moon'], ['🌒', 'Waxing crescent'], ['🌓', 'First quarter'], ['🌔', 'Waxing gibbous'], ['🌕', 'Full moon'], ['🌖', 'Waning gibbous'], ['🌗', 'Last quarter'], ['🌘', 'Waning crescent']];
  const [icon, name] = names[Math.floor((age / SYNODIC) * 8 + 0.5) % 8];
  const toFull = ((SYNODIC / 2 - age) + SYNODIC) % SYNODIC, toNew = SYNODIC - age;
  return { icon, name, illum, age, daysToFull: toFull, daysToNew: toNew };
}

// ---------- formatters (pure: data in, message text out) ----------
function fmtNow(w, air, cfg) {
  const c = w.current, [icon, desc] = wmo(c.weather_code);
  const next6 = hoursFrom(w, 6), maxRain = Math.max(0, ...next6.map(i => w.hourly.precipitation_probability[i] ?? 0));
  const sa = W.detectSantaAna(c.wind_speed_10m, c.wind_direction_10m, c.relative_humidity_2m, c.wind_gusts_10m);
  const lines = [
    `${icon} <b>Now in ${esc(cfg.locationName)}</b> — ${desc}`,
    `🌡 ${round(c.temperature_2m)}°F (feels like ${round(c.apparent_temperature)}°F)`,
    `💧 Humidity ${round(c.relative_humidity_2m)}%`,
    `🌬 Wind ${round(c.wind_speed_10m)} mph ${compass(c.wind_direction_10m)}, gusts ${round(c.wind_gusts_10m)}`,
    `☔ Rain chance next 6 hrs: ${maxRain}%`,
    `🕶 UV now ${(c.uv_index ?? 0).toFixed(1)} (${uvLabel(c.uv_index ?? 0)})`,
  ];
  if (air?.current?.us_aqi != null) lines.push(`🏭 Air quality ${round(air.current.us_aqi)} — ${aqiLabel(air.current.us_aqi)}`);
  if (sa === 'active') lines.push('🔥 <b>Santa Ana conditions active</b> — dry offshore wind, high fire danger');
  else if (sa === 'possible') lines.push('🔥 Santa Ana conditions possible');
  return lines.join('\n');
}

function fmtToday(w) {
  const d = w.daily, [icon, desc] = wmo(d.weather_code[0]), peakI = uvPeakIndex(w);
  const lines = [
    `${icon} <b>Today, ${fmtDay(d.time[0] + 'T12:00')}</b> — ${desc}`,
    `🌡 High ${round(d.temperature_2m_max[0])}° / low ${round(d.temperature_2m_min[0])}°`,
    `☔ Rain chance ${d.precipitation_probability_max[0] ?? 0}%${d.precipitation_sum[0] > 0 ? `, about ${d.precipitation_sum[0].toFixed(2)} in` : ''}`,
    `🌬 Gusts up to ${round(d.wind_gusts_10m_max[0])} mph`,
    `🕶 UV peak ${(d.uv_index_max[0] ?? 0).toFixed(1)} (${uvLabel(d.uv_index_max[0] ?? 0)})${(w.hourly.uv_index[peakI] ?? 0) > 0 ? ` around ${fmtHourShort(w.hourly.time[peakI])}` : ''}`,
    `🌅 Sunrise ${fmtTime(d.sunrise[0])} · 🌇 sunset ${fmtTime(d.sunset[0])}`,
  ];
  return lines.join('\n');
}

function fmtRain(w, cfg) {
  const idx = hoursFrom(w, 12), h = w.hourly;
  const wet = idx.filter(i => (h.precipitation_probability[i] ?? 0) > 0);
  const eta = idx.find(i => (h.precipitation_probability[i] ?? 0) >= cfg.rainThresholdPct);
  const storm = idx.some(i => isStorm(h.weather_code[i]));
  const total = idx.reduce((s, i) => s + (h.precipitation[i] ?? 0), 0);
  const lines = ['☔ <b>Rain — next 12 hours</b>'];
  if (!wet.length) lines.push('No rain expected. Every hour is 0%.');
  else {
    const peak = Math.max(...wet.map(i => h.precipitation_probability[i]));
    lines.push(eta !== undefined
      ? `Likely from about <b>${fmtHourShort(h.time[eta])}${h.time[eta].slice(0, 10) !== w.daily.time[0] ? ` ${at(h.time[eta]).toLocaleDateString('en-US', { weekday: 'short' })}` : ''}</b> (${h.precipitation_probability[eta]}%). Peak chance ${peak}%.`
      : `Low chance only: peak ${peak}%, below your ${cfg.rainThresholdPct}% alert level.`);
    if (total >= 0.01) lines.push(`Expected total: about ${total.toFixed(2)} in.`);
    if (storm) lines.push('⛈ Thunderstorms possible.');
    lines.push('', ...wet.map(i => `${fmtHourShort(h.time[i]).padEnd(5)} ${String(h.precipitation_probability[i]).padStart(3)}%${h.precipitation[i] >= 0.01 ? `  ${h.precipitation[i].toFixed(2)} in` : ''}  ${wmo(h.weather_code[i])[0]}`));
  }
  const d = w.daily, wetDays = d.time.map((t, i) => i).slice(1).filter(i => (d.precipitation_probability_max[i] ?? 0) >= cfg.rainThresholdPct);
  lines.push('', wetDays.length
    ? `📅 Rain days ahead: ${wetDays.map(i => `${fmtDay(d.time[i] + 'T12:00')} ${d.precipitation_probability_max[i]}%`).join(', ')}`
    : '📅 No rain days in the 7-day outlook.');
  return lines.join('\n');
}

function fmtWeek(w) {
  const d = w.daily;
  return ['📅 <b>7-day forecast</b>', ...d.time.map((t, i) =>
    `${wmo(d.weather_code[i])[0]} <b>${fmtDay(t + 'T12:00')}</b> ${round(d.temperature_2m_max[i])}°/${round(d.temperature_2m_min[i])}° · rain ${d.precipitation_probability_max[i] ?? 0}% · gusts ${round(d.wind_gusts_10m_max[i])}`)].join('\n');
}

// Hourly indexes belonging to today, and the one with the highest UV.
const todayIndexes = w => w.hourly.time.map((t, i) => i).filter(i => w.hourly.time[i].slice(0, 10) === w.daily.time[0]);
const uvPeakIndex = w => todayIndexes(w).reduce((b, i) => (w.hourly.uv_index[i] ?? 0) > (w.hourly.uv_index[b] ?? 0) ? i : b, todayIndexes(w)[0]);

function fmtUv(w) {
  const h = w.hourly, todayIdx = todayIndexes(w), peakI = uvPeakIndex(w);
  const peak = h.uv_index[peakI] ?? 0, now = w.current.uv_index ?? 0;
  const protect = todayIdx.filter(i => (h.uv_index[i] ?? 0) >= 3);
  const lines = [`🕶 <b>UV index</b>`, `Now: ${now.toFixed(1)} (${uvLabel(now)})`, `Today's peak: ${peak.toFixed(1)} (${uvLabel(peak)}) around ${fmtHourShort(h.time[peakI])}`];
  if (protect.length) lines.push(`Sunscreen (SPF 30+), hat and sunglasses: ${fmtHourShort(h.time[protect[0]])}–${fmtHourShort(new Date(at(h.time[protect[protect.length - 1]]).getTime() + 3600000))}`);
  else lines.push('UV stays low today. No sunscreen window needed.');
  if (peak >= 1) {
    // Same burn math as the dashboard: minimal erythema dose (J/m²) ÷ (1.5 × UV index) = minutes.
    const burn = med => round(med / (1.5 * peak));
    lines.push('', `At the peak, unprotected skin burns in about:`, `• very fair: ${burn(200)} min · fair: ${burn(250)} min · medium: ${burn(350)} min · olive: ${burn(450)} min`, 'Reapply sunscreen every 2 hours.');
  }
  return lines.join('\n');
}

function fmtAir(air) {
  const c = air?.current;
  if (!c || c.us_aqi == null) return '🏭 Air quality data is unavailable right now.';
  const later = (air.hourly?.us_aqi || []).filter(v => v != null);
  const lines = [`🏭 <b>Air quality: ${round(c.us_aqi)}</b> — ${aqiLabel(c.us_aqi)}`,
    `PM2.5 ${c.pm2_5?.toFixed(1) ?? '–'} · PM10 ${c.pm10?.toFixed(1) ?? '–'} · ozone ${round(c.ozone ?? 0)} · NO₂ ${round(c.nitrogen_dioxide ?? 0)} (µg/m³)`];
  if (later.length) lines.push(`Today's range: ${round(Math.min(...later))}–${round(Math.max(...later))}`);
  if (c.us_aqi > 100) lines.push('⚠️ Sensitive groups should limit long or heavy outdoor exertion.');
  return lines.join('\n');
}

function fmtTides(tides, now = new Date(), stationName = 'Newport Bay') {
  const ev = (tides?.predictions || []).map(p => ({ t: at(p.t.replace(' ', 'T')), v: parseFloat(p.v), type: p.type }));
  if (!ev.length) return '🌊 Tide data is unavailable right now.';
  const next = ev.filter(e => e.t > now).slice(0, 4);
  const lines = [`🌊 <b>Tides — ${esc(stationName)}</b>`];
  if (next.length) lines.push(`Now: ${next[0].type === 'H' ? 'rising ⬆️' : 'falling ⬇️'} toward ${next[0].type === 'H' ? 'high' : 'low'} tide at ${fmtTime(next[0].t)}`);
  lines.push('', ...next.map(e => `${e.type === 'H' ? '⬆️ High' : '⬇️ Low '}  ${e.t.toLocaleDateString('en-US', { weekday: 'short' })} ${fmtTime(e.t).padStart(8)}  ${e.v.toFixed(1)} ft`));
  return lines.join('\n');
}

function fmtSun(w, now = new Date()) {
  const d = w.daily, rise = at(d.sunrise[0]), set = at(d.sunset[0]);
  const mins = round((set - rise) / 60000), m = moonPhase(now);
  const lines = ['🌞 <b>Sun & Moon</b>',
    `🌅 Sunrise ${fmtTime(rise)} · 🌇 sunset ${fmtTime(set)}`,
    `Daylight ${Math.floor(mins / 60)} h ${mins % 60} min${d.sunrise[1] ? ` · tomorrow's sunrise ${fmtTime(d.sunrise[1])}` : ''}`,
    `${m.icon} ${m.name}, ${m.illum}% lit`,
    m.name === 'Full moon' ? 'Full moon now — bright nights.' : m.name === 'New moon' ? 'New moon now — darkest skies for stargazing.'
      : m.daysToFull < m.daysToNew ? `Full moon in about ${Math.round(m.daysToFull)} days.` : `New moon in about ${Math.round(m.daysToNew)} days.`];
  return lines.join('\n');
}

function fmtAlerts(cfg, state, now = Date.now(), profile = null) {
  if (profile) {
    const t = profile.thresholds, enabled = profile.enabled;
    const row = (key, label, rule) => `• ${label}: ${enabled[key] ? rule : 'off'}`;
    return ['🔔 <b>Imported Storm Mode alerts</b> (checked every 10 min, next 6 hours)',
      `Alert location: ${profile.location.lat}, ${profile.location.lon}`,
      row('rain', 'Rain', `chance ≥ ${t.rainPct}% (forecast, not radar)`),
      row('wind', 'Wind', `speed or gust > ${t.windMph} mph`),
      row('uv', 'UV', `≥ ${t.uv}`), row('heat', 'Feels-like heat', `≥ ${t.heatF}°F`),
      row('cold', 'Feels-like cold', `≤ ${t.coldF}°F`), row('aqi', 'US AQI', `≥ ${t.aqi}`),
      row('official', 'Official NWS alerts', 'on'),
      `Repeat cooldown: ${cfg.alertCooldownMinutes || 180} min per category/phase.`,
      'Re-export and import dashboard settings after changes. Existing config.json credentials are unchanged.'].join('\n');
  }
  const row = (key, label, rule) => {
    const last = state[key], left = last ? cfg.alertCooldownMinutes - Math.floor((now - last) / 60000) : 0;
    return `• ${label}: ${rule}${left > 0 ? ` — last sent ${new Date(last).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}, quiet for ${left} more min` : ''}`;
  };
  return ['🔔 <b>Automatic alerts</b> (checked every 10 min, next 6 hours)',
    row('rain', 'Rain', `chance ≥ ${cfg.rainThresholdPct}%`),
    row('wind', 'Wind', `speed or gust ≥ ${cfg.windThresholdMph} mph`),
    row('santaAna', 'Santa Ana', 'NE wind + gusts ≥ 25 mph + humidity < 25%'),
    row('heat', 'Heat', `≥ ${cfg.heatThresholdF}°F`),
    `Each alert repeats at most every ${cfg.alertCooldownMinutes} min. Change the levels in watcher/config.json.`].join('\n');
}

const HELP = ['🌦 <b>GitWeather bot</b> — tap a button or send:',
  '/now — current conditions', '/today — today\'s summary', '/rain — rain timing for the next 12 hours',
  '/week — 7-day forecast', '/uv — UV and burn times', '/air — air quality', '/tides — next highs and lows',
  '/sun — sunrise, sunset and moon phase', '/alerts — what triggers automatic alerts',
  '', 'Full dashboard: https://gitweather.vercel.app'].join('\n');

// ---------- commands ----------
// Each command: words that trigger it (slash or plain text or keyboard button) and its data needs.
const COMMANDS = {
  now: { words: ['now', 'current', 'weather'], button: '🌤 Now', need: ['weather', 'air'], run: (x, cfg) => fmtNow(x.weather, x.air, cfg) },
  today: { words: ['today'], button: '📋 Today', need: ['weather'], run: x => fmtToday(x.weather) },
  rain: { words: ['rain', 'precip'], button: '☔ Rain', need: ['weather'], run: (x, cfg) => fmtRain(x.weather, cfg) },
  week: { words: ['week', 'forecast', '7day'], button: '📅 Week', need: ['weather'], run: x => fmtWeek(x.weather) },
  uv: { words: ['uv', 'sun exposure'], button: '🕶 UV', need: ['weather'], run: x => fmtUv(x.weather) },
  air: { words: ['air', 'aqi'], button: '🏭 Air', need: ['air'], run: x => fmtAir(x.air) },
  tides: { words: ['tides', 'tide'], button: '🌊 Tides', need: ['tides'], run: (x, cfg) => fmtTides(x.tides, new Date(), cfg.tideStationName) },
  sun: { words: ['sun', 'moon', 'sunrise', 'sunset', 'sky'], button: '🌞 Sun & Moon', need: ['weather'], run: x => fmtSun(x.weather) },
  alerts: { words: ['alerts', 'alert', 'settings'], button: '🔔 Alerts', need: ['state', 'hazards'], run: (x, cfg) => fmtAlerts(cfg, x.state, Date.now(), x.hazards) },
  help: { words: ['help', 'start', 'menu', '?'], button: '❓ Help', need: [], run: () => HELP },
};
const KEYBOARD = { keyboard: [['🌤 Now', '📋 Today', '☔ Rain'], ['📅 Week', '🕶 UV', '🏭 Air'], ['🌊 Tides', '🌞 Sun & Moon', '🔔 Alerts']], resize_keyboard: true, is_persistent: true };

function parseCommand(text) {
  const t = String(text || '').trim();
  for (const [key, c] of Object.entries(COMMANDS)) if (t === c.button) return key;
  const word = t.toLowerCase().replace(/^\//, '').replace(/@\w+$/, '').trim();
  for (const [key, c] of Object.entries(COMMANDS)) if (c.words.includes(word)) return key;
  return null;
}

// Returns the reply text for an incoming Telegram update, or null to stay silent. `load(need)` fetches
// the data a command needs; injected so tests can run without the network.
async function replyFor(update, cfg, load, nowS = Date.now() / 1000) {
  const msg = update.message;
  if (!msg || typeof msg.text !== 'string') return null;
  if (String(msg.chat?.id) !== String(cfg.telegramChatId)) { log('ignored: message from another chat', msg.chat?.id); return null; } // only the owner's chat
  if (nowS - msg.date > MAX_MESSAGE_AGE_S) { log(`ignored: stale message (${Math.round((nowS - msg.date) / 60)} min old)`); return null; }
  const key = parseCommand(msg.text);
  if (!key) return 'I didn\'t catch that. Tap a button below or send /help.';
  const cmd = COMMANDS[key];
  try {
    return cmd.run(await load(cmd.need), cfg);
  } catch (e) {
    log('command failed:', key, e.message);
    return '⚠️ Couldn\'t reach the weather service just now. Try again in a minute.';
  }
}

// ---------- network ----------
async function getJson(url, timeoutMs = 20000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).host}`);
  return r.json();
}

function makeLoader(cfg) {
  const cache = {};
  const cached = async (name, fn) => {
    if (cache[name] && Date.now() - cache[name].ts < CACHE_MS) return cache[name].data;
    const data = await fn();
    cache[name] = { data, ts: Date.now() };
    return data;
  };
  const sources = {
    weather: () => cached('weather', () => getJson(`https://api.open-meteo.com/v1/forecast?latitude=${cfg.lat}&longitude=${cfg.lon}` +
      '&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,uv_index' +
      '&hourly=temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,uv_index' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_gusts_10m_max,uv_index_max,sunrise,sunset' +
      '&forecast_days=7&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=auto')),
    air: () => cached('air', () => getJson(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${cfg.lat}&longitude=${cfg.lon}` +
      '&current=us_aqi,pm2_5,pm10,ozone,nitrogen_dioxide&hourly=us_aqi&forecast_days=1&timezone=auto')),
    tides: () => cached('tides', () => {
      const d = new Date(), ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
      return getJson(`https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=predictions&application=gitweather&begin_date=${ymd}&range=48` +
        `&datum=MLLW&station=${cfg.tideStation}&time_zone=lst_ldt&units=english&interval=hilo&format=json`);
    }),
    state: async () => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'state.json'), 'utf8')); } catch (e) { return {}; } },
    hazards: async () => W.loadHazardProfile(),
  };
  return async need => {
    const out = {};
    for (const n of need) out[n] = await sources[n]();
    return out;
  };
}

async function tg(cfg, method, body, timeoutMs = 20000) {
  const r = await fetch(`https://api.telegram.org/bot${cfg.telegramToken}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) { const e = new Error(`Telegram ${method}: ${r.status} ${j.description || ''}`); e.status = r.status; throw e; }
  return j.result;
}

// ---------- main loop ----------
async function main() {
  const cfg = { locationName: 'Orange, CA', tideStation: '9410580', tideStationName: 'Newport Bay', ...W.loadConfig() };
  W.requireTelegramConfig(cfg);
  logToFile = true;
  const load = makeLoader(cfg);
  log('GitWeather bot starting');

  await tg(cfg, 'setMyCommands', { commands: Object.entries(COMMANDS).filter(([k]) => k !== 'help').map(([k]) => ({ command: k, description: HELP.split('\n').find(l => l.startsWith(`/${k} `))?.split('— ')[1] || k })).concat([{ command: 'help', description: 'list commands' }]) })
    .catch(e => log('setMyCommands failed:', e.message));

  const alertTick = async () => { try { const sent = await W.runAlerts(cfg); if (sent.length) log('alerts sent:', sent.map(m => m.key).join(',')); } catch (e) { log('alert check failed:', e.message); } };
  alertTick();
  setInterval(alertTick, ALERT_EVERY_MS);

  let offset = 0, conflicts = 0;
  for (;;) {
    try {
      const updates = await tg(cfg, 'getUpdates', { offset, timeout: 50, allowed_updates: ['message'] }, 65000);
      conflicts = 0;
      for (const u of updates) {
        offset = u.update_id + 1;
        const reply = await replyFor(u, cfg, load);
        if (reply) {
          await tg(cfg, 'sendMessage', { chat_id: cfg.telegramChatId, text: sanitizeTelegramHtml(reply), parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: KEYBOARD });
          log('answered:', JSON.stringify(u.message.text).slice(0, 40));
        }
      }
    } catch (e) {
      // 409 = another copy of the bot is already polling. Back off; if it persists, that copy is the
      // healthy one, so exit (the scheduled task's keep-alive restarts us if it ever goes away).
      log('poll error:', e.message);
      if (e.status === 409 && ++conflicts >= 3) { log('another copy is already running; exiting'); process.exit(0); }
      await sleep(e.status === 409 ? 30000 : 5000);
    }
  }
}

module.exports = { makeLoader, parseCommand, replyFor, sanitizeTelegramHtml, moonPhase, fmtNow, fmtToday, fmtRain, fmtWeek, fmtUv, fmtAir, fmtTides, fmtSun, fmtAlerts, COMMANDS, KEYBOARD };

if (require.main === module) main().catch(e => { log('fatal:', e.stack || e.message); process.exit(1); });
