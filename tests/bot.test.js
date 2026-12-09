// Tests for weather-dashboard/watcher/telegram-bot.js: command parsing, who gets answered, and the
// message formatters, using canned data only (no network, nothing sent). Run: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const B = require(path.join(__dirname, '..', 'weather-dashboard', 'watcher', 'telegram-bot.js'));

const CFG = { telegramChatId: '42', rainThresholdPct: 20, windThresholdMph: 25, heatThresholdF: 95, alertCooldownMinutes: 180, locationName: 'Orange, CA' };
const NOW_S = 1_800_000_000;
const msg = (text, extra = {}) => ({ update_id: 1, message: { date: NOW_S, chat: { id: 42 }, text, ...extra } });

// Two days of hourly data from local midnight 2026-10-07, "now" = 1:20 PM, with optional per-hour overrides.
function weather({ rainAt = {}, codeAt = {}, current = {} } = {}) {
  const p = x => String(x).padStart(2, '0');
  const time = Array.from({ length: 48 }, (_, i) => { const d = new Date(2026, 9, 7, i); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:00`; });
  const col = (fill, over = {}) => time.map((_, i) => over[i] ?? fill);
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(2026, 9, 7 + i); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; });
  return {
    current: { time: '2026-10-07T13:20', temperature_2m: 80, apparent_temperature: 79, relative_humidity_2m: 40, weather_code: 1, wind_speed_10m: 5, wind_gusts_10m: 9, wind_direction_10m: 200, uv_index: 6, ...current },
    hourly: { time, precipitation_probability: col(0, Object.fromEntries(Object.entries(rainAt).map(([h, v]) => [h, v[0]]))), precipitation: col(0, Object.fromEntries(Object.entries(rainAt).map(([h, v]) => [h, v[1]]))), weather_code: col(1, codeAt), uv_index: time.map((_, i) => Math.max(0, 7 - Math.abs(13 - i))), temperature_2m: col(75), wind_speed_10m: col(5), wind_gusts_10m: col(9) },
    daily: { time: days, weather_code: days.map(() => 1), temperature_2m_max: days.map(() => 85), temperature_2m_min: days.map(() => 65), precipitation_probability_max: days.map((_, i) => (i === 2 ? 70 : 0)), precipitation_sum: days.map(() => 0), wind_gusts_10m_max: days.map(() => 12), uv_index_max: days.map(() => 7), sunrise: days.map(d => `${d}T06:50`), sunset: days.map(d => `${d}T18:25`) },
  };
}

test('parses slash commands, bot-suffixed commands, plain words and keyboard buttons', () => {
  assert.strictEqual(B.parseCommand('/rain'), 'rain');
  assert.strictEqual(B.parseCommand('/rain@GitweatherBot'), 'rain');
  assert.strictEqual(B.parseCommand('  Rain '), 'rain');
  assert.strictEqual(B.parseCommand('☔ Rain'), 'rain');
  assert.strictEqual(B.parseCommand('/start'), 'help');
  assert.strictEqual(B.parseCommand('🌞 Sun & Moon'), 'sun');
  assert.strictEqual(B.parseCommand('hello'), null);
});

test('every keyboard button maps to a command', () => {
  for (const label of B.KEYBOARD.keyboard.flat()) assert.ok(B.parseCommand(label), label);
});

test('only answers the configured chat', async () => {
  const load = async () => { throw new Error('should not load data for a stranger'); };
  assert.strictEqual(await B.replyFor(msg('/now', { chat: { id: 999 } }), CFG, load, NOW_S), null);
});

test('ignores commands that piled up while the bot was off (older than 15 min)', async () => {
  assert.strictEqual(await B.replyFor(msg('/help', { date: NOW_S - 16 * 60 }), CFG, async () => ({}), NOW_S), null);
});

test('unknown text gets a hint instead of silence', async () => {
  assert.match(await B.replyFor(msg('hello'), CFG, async () => ({}), NOW_S), /\/help/);
});

test('Telegram HTML preserves bold tags and escapes malformed markup and text characters', () => {
  assert.strictEqual(
    B.sanitizeTelegramHtml('Good <b>now</b>; malformed <> and <weather> stay visible; below < 25%, sun & moon, unclosed <b.'),
    'Good <b>now</b>; malformed &lt;&gt; and &lt;weather&gt; stay visible; below &lt; 25%, sun &amp; moon, unclosed &lt;b.',
  );
});

test('a data failure becomes a friendly message, not a crash', async () => {
  const reply = await B.replyFor(msg('/rain'), CFG, async () => { throw new Error('boom'); }, NOW_S);
  assert.match(reply, /Couldn't reach the weather service/);
});

test('rain: says so when every hour is dry', () => {
  assert.match(B.fmtRain(weather(), CFG), /No rain expected/);
});

test('rain: ETA is the first hour at/above the threshold, from now on', () => {
  // 2 AM (past) is ignored; 3 PM is below threshold; 5 PM is the first ≥ 20%.
  const out = B.fmtRain(weather({ rainAt: { 2: [90, 0.5], 15: [10, 0], 17: [40, 0.05], 18: [60, 0.1] } }), CFG);
  assert.match(out, /Likely from about <b>5 PM<\/b> \(40%\)\. Peak chance 60%/);
  assert.match(out, /about 0\.15 in/);
  assert.doesNotMatch(out, /2 AM/);
});

test('rain: an after-midnight ETA names the day', () => {
  const w = weather({ rainAt: { 24: [50, 0.1] }, current: { time: '2026-10-07T22:10' } });
  assert.match(B.fmtRain(w, CFG), /Likely from about <b>12 AM Thu<\/b>/);
});

test('rain: thunderstorm codes are called out', () => {
  assert.match(B.fmtRain(weather({ rainAt: { 16: [60, 0.3] }, codeAt: { 16: 95 } }), CFG), /Thunderstorms possible/);
});

test('week lists all 7 days', () => {
  assert.strictEqual(B.fmtWeek(weather()).split('\n').length, 8);
});

test('tides: picks upcoming events and the current trend', () => {
  const tides = { predictions: [
    { t: '2026-10-07 04:00', v: '5.0', type: 'H' }, { t: '2026-10-07 10:00', v: '0.5', type: 'L' },
    { t: '2026-10-07 16:30', v: '4.2', type: 'H' }, { t: '2026-10-07 22:45', v: '1.1', type: 'L' }] };
  const out = B.fmtTides(tides, new Date(2026, 9, 7, 13, 20), 'Newport Bay');
  assert.match(out, /rising ⬆️ toward high tide at 4:30 PM/);
  assert.doesNotMatch(out, /4:00 AM/);
});

test('moon phase on known dates', () => {
  assert.strictEqual(B.moonPhase(new Date(Date.UTC(2000, 0, 6, 18, 14))).name, 'New moon');
  assert.strictEqual(B.moonPhase(new Date(Date.UTC(2000, 0, 21, 4, 40))).name, 'Full moon'); // full moon Jan 21 2000
  assert.ok(B.moonPhase(new Date(Date.UTC(2000, 0, 21, 4, 40))).illum >= 98);
});

test('uv: burn times use the dashboard formula at the peak', () => {
  // Peak UV 7 → fair skin (MED 250): 250 / (1.5 × 7) ≈ 24 min.
  assert.match(B.fmtUv(weather()), /fair: 24 min/);
});

test('alerts reports imported thresholds, disabled categories and profile location',()=>{
 const H=require('../weather-dashboard/watcher/hazard-profile');
 const p=H.validateHazardProfile({schemaVersion:1,location:{lat:34,lon:-118},enabled:{...H.HAZARD_DEFAULT_ENABLED,wind:false},thresholds:{...H.HAZARD_DEFAULT_THRESHOLDS,aqi:151,uv:4}});
 const out=B.fmtAlerts(CFG,{},Date.now(),p);
 assert.match(out,/Imported Storm Mode alerts/);assert.match(out,/Alert location: 34, -118/);assert.match(out,/Wind: off/);assert.match(out,/US AQI: ≥ 151/);assert.match(out,/UV: ≥ 4/);
 const d=B.fmtAlerts(CFG,{},Date.now(),H.validateHazardProfile({schemaVersion:1,location:{lat:34,lon:-118},enabled:H.HAZARD_DEFAULT_ENABLED,thresholds:H.HAZARD_DEFAULT_THRESHOLDS}),false);
 assert.match(d,/default settings/);assert.match(d,/Rain: chance ≥ 10%/);assert.match(d,/Wind: speed or gust > 10 mph/);
});
