// Regression tests for weather-dashboard/watcher/weather-watcher.js. Run: node --test tests/
// The watcher reads config.json/state.json next to itself and calls Open-Meteo + Telegram, so each
// case copies it into a throwaway temp dir and preloads a stub that replaces fetch: forecasts come
// from the case, Telegram sends are printed instead of sent. No network, no real messages.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

// GW_WATCHER lets you point the same tests at another version of the script (e.g. an old commit).
const WATCHER = process.env.GW_WATCHER || path.join(__dirname, '..', 'weather-dashboard', 'watcher', 'weather-watcher.js');
const CFG = { lat: 1, lon: 1, telegramToken: 'T', telegramChatId: 'C', rainThresholdPct: 20, windThresholdMph: 25, heatThresholdF: 95, alertCooldownMinutes: 180 };
const CALM_NOW = { time: '2026-10-07T13:20', wind_speed_10m: 5, wind_gusts_10m: 8, wind_direction_10m: 200, relative_humidity_2m: 50 };
const SANTA_ANA_NOW = { time: '2026-10-07T13:20', wind_speed_10m: 20, wind_gusts_10m: 35, wind_direction_10m: 45, relative_humidity_2m: 12 };

// Hourly slots from `start` (hour of 2026-10-07, may run past midnight), like Open-Meteo's series.
// `over` patches slots by index, e.g. {2: {precip: 40}}. Default: six slots from 1 PM.
function hourly(over = {}, { start = 13, count = 6 } = {}) {
  const base = { precip: 0, wind: 5, gust: 8, dir: 200, humidity: 50, temp: 75 };
  const col = k => Array.from({ length: count }, (_, i) => over[i]?.[k] ?? base[k]);
  const stamp = i => { const d = new Date(2026, 9, 7, start + i); const p = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:00`; };
  return {
    time: Array.from({ length: count }, (_, i) => stamp(i)),
    precipitation_probability: col('precip'), wind_speed_10m: col('wind'), wind_gusts_10m: col('gust'),
    wind_direction_10m: col('dir'), relative_humidity_2m: col('humidity'), temperature_2m: col('temp'),
  };
}

function runWatcher(forecast, state) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gw-watcher-'));
  try {
    fs.copyFileSync(WATCHER, path.join(dir, 'w.js'));
    fs.copyFileSync(path.join(path.dirname(WATCHER), 'hazard-profile.js'), path.join(dir, 'hazard-profile.js'));
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(CFG));
    if (state) fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(state));
    fs.writeFileSync(path.join(dir, 'stub.js'), `globalThis.fetch = async (url, opts) => {
      if (String(url).includes('api.telegram.org')) { console.log('SEND ' + JSON.parse(opts.body).text); return { ok: true, text: async () => '' }; }
      return { ok: true, json: async () => (${JSON.stringify(forecast)}) };
    };`);
    const r = spawnSync(process.execPath, ['-r', path.join(dir, 'stub.js'), path.join(dir, 'w.js')], { cwd: dir, encoding: 'utf8' });
    const sent = r.stdout.split('\n').filter(l => l.startsWith('SEND ')).map(l => l.slice(5));
    const savedState = fs.existsSync(path.join(dir, 'state.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')) : {};
    return { status: r.status, stderr: r.stderr, sent, stateKeys: Object.keys(savedState).sort() };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const allCooling = () => { const t = Date.now(); return { rain: t, wind: t, santaAna: t, heat: t }; };

test('calm weather sends nothing', () => {
  const r = runWatcher({ current: CALM_NOW, hourly: hourly() });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(r.sent, []);
});

test('rain at/above threshold alerts with the first matching hour', () => {
  const r = runWatcher({ current: CALM_NOW, hourly: hourly({ 2: { precip: 40 }, 4: { precip: 90 } }) });
  assert.deepStrictEqual(r.sent, ['GitWeather: Rain watch: 40% chance around 3:00 PM.']);
  assert.deepStrictEqual(r.stateKeys, ['rain']);
});

test('wind uses the larger of speed and gust', () => {
  const r = runWatcher({ current: CALM_NOW, hourly: hourly({ 1: { gust: 30 } }) });
  assert.deepStrictEqual(r.sent, ['GitWeather: Wind watch: up to 30mph around 2:00 PM.']);
});

test('Santa Ana takes priority over the generic wind alert', () => {
  const r = runWatcher({ current: SANTA_ANA_NOW, hourly: hourly({ 0: { gust: 35 } }) });
  assert.deepStrictEqual(r.sent, ['GitWeather: Santa Ana conditions active: wind 20mph (gust 35), humidity 12%.']);
  assert.deepStrictEqual(r.stateKeys, ['santaAna']);
});

test('while Santa Ana is cooling down, the generic wind alert still fires (existing behavior)', () => {
  const r = runWatcher({ current: SANTA_ANA_NOW, hourly: hourly({ 0: { gust: 35 } }) }, { santaAna: Date.now() });
  assert.deepStrictEqual(r.sent, ['GitWeather: Wind watch: up to 35mph around 1:00 PM.']);
});

test('heat at/above threshold alerts', () => {
  const r = runWatcher({ current: CALM_NOW, hourly: hourly({ 3: { temp: 99 } }) });
  assert.deepStrictEqual(r.sent, ['GitWeather: Heat watch: 99°F around 4:00 PM.']);
});

test('multiple categories send in rain, wind, heat order', () => {
  const r = runWatcher({ current: SANTA_ANA_NOW, hourly: hourly({ 0: { gust: 35, precip: 60 }, 4: { temp: 101 } }) });
  assert.deepStrictEqual(r.sent, [
    'GitWeather: Rain watch: 60% chance around 1:00 PM.',
    'GitWeather: Santa Ana conditions active: wind 20mph (gust 35), humidity 12%.',
    'GitWeather: Heat watch: 101°F around 5:00 PM.',
  ]);
  assert.deepStrictEqual(r.stateKeys, ['heat', 'rain', 'santaAna']);
});

test('active cooldowns suppress every category', () => {
  const r = runWatcher({ current: SANTA_ANA_NOW, hourly: hourly({ 0: { gust: 35, precip: 60 }, 4: { temp: 101 } }) }, allCooling());
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(r.sent, []);
});

test('expired cooldown fires again', () => {
  const old = Date.now() - (CFG.alertCooldownMinutes + 1) * 60000;
  const r = runWatcher({ current: CALM_NOW, hourly: hourly({ 2: { precip: 40 } }) }, { rain: old });
  assert.deepStrictEqual(r.sent, ['GitWeather: Rain watch: 40% chance around 3:00 PM.']);
});

// Regression: Open-Meteo's hourly series starts at local midnight. The watcher used to treat slot 0
// as "now", so every run checked 12–5 AM instead of the next 6 hours.
test('ignores hours before now (series starts at midnight)', () => {
  const r = runWatcher({ current: CALM_NOW, hourly: hourly({ 2: { precip: 90 }, 9: { temp: 120 } }, { start: 0, count: 48 }) });
  assert.deepStrictEqual(r.sent, [], 'a 2 AM rain and a 9 AM heat spike are in the past at 1:20 PM');
});

test('finds the next 6 hours from now in a midnight-based series', () => {
  const r = runWatcher({ current: CALM_NOW, hourly: hourly({ 15: { precip: 40 }, 19: { precip: 80 } }, { start: 0, count: 48 }) });
  assert.deepStrictEqual(r.sent, ['GitWeather: Rain watch: 40% chance around 3:00 PM.'], '7 PM is beyond the 6-hour window');
});

test('late evening looks past midnight into tomorrow', () => {
  const r = runWatcher({ current: { ...CALM_NOW, time: '2026-10-07T22:30' }, hourly: hourly({ 25: { gust: 40 } }, { start: 0, count: 48 }) });
  assert.deepStrictEqual(r.sent, ['GitWeather: Wind watch: up to 40mph around 1:00 AM.']);
});
