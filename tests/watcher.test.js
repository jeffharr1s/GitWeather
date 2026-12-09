// Regression tests for the PC watcher's default behavior: with no imported hazards.json it must still watch
// every hazard using the shared defaults and the location in config.json (wind > 10 mph, rain >= 10%, ...).
// Each case copies the watcher into a temp dir and preloads a stub: Open-Meteo/NWS/Telegram are faked and the
// radar read is replaced, so there is no network and no real message. Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const DIR = path.join(__dirname, '..', 'weather-dashboard', 'watcher');
const FILES = ['weather-watcher.js', 'hazard-profile.js', 'background-radar.js', 'storm-radar-math.js'];
// Old config thresholds are deliberately present: they must no longer decide what alerts.
const CFG = { lat: 1.5, lon: 2.5, telegramToken: 'T', telegramChatId: 'C', rainThresholdPct: 20, windThresholdMph: 25, heatThresholdF: 95, alertCooldownMinutes: 180 };
const NOW = Date.UTC(2026, 9, 7, 20, 20);
const BASE = Math.floor(NOW / 3600000) * 3600;

// Seven hourly slots starting at the current hour. `over` patches slots by index, e.g. {2: {rain: 40}}.
function hourly(over = {}, startOffset = 0) {
  const d = { rain: 0, wind: 5, gust: 8, uv: 1, temp: 70, aqi: 20 };
  const col = k => Array.from({ length: 7 }, (_, i) => over[i]?.[k] ?? d[k]);
  return {
    time: Array.from({ length: 7 }, (_, i) => BASE + (i + startOffset) * 3600),
    precipitation_probability: col('rain'), wind_speed_10m: col('wind'), wind_gusts_10m: col('gust'),
    uv_index: col('uv'), apparent_temperature: col('temp'), us_aqi: col('aqi'),
  };
}

function runWatcher(hours, state) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gw-watcher-'));
  try {
    for (const name of FILES) fs.copyFileSync(path.join(DIR, name), path.join(dir, name));
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(CFG));
    if (state) fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(state));
    fs.writeFileSync(path.join(dir, 'stub.js'), `
      const Module = require('module'), load = Module._load;
      Module._load = function (id, ...a) { return id === './background-radar' ? { readRadar: async () => ({ assessment: { state: 'clear' }, latest: ${NOW} }) } : load.call(this, id, ...a); };
      Date.now = () => ${NOW};
      globalThis.fetch = async (url, opts) => {
        url = String(url);
        if (url.includes('api.telegram.org')) { console.log('SEND ' + JSON.parse(opts.body).text); return { ok: true, text: async () => '' }; }
        if (url.includes('api.weather.gov')) return { ok: true, json: async () => ({ features: [] }) };
        console.log('GET ' + url);
        return { ok: true, json: async () => ({ hourly: ${JSON.stringify(hours)} }) };
      };`);
    const r = spawnSync(process.execPath, ['-r', path.join(dir, 'stub.js'), path.join(dir, 'weather-watcher.js')], { cwd: dir, encoding: 'utf8' });
    const lines = r.stdout.split('\n');
    const sent = lines.filter(l => l.startsWith('SEND ')).map(l => l.slice(5));
    const gets = lines.filter(l => l.startsWith('GET ')).map(l => l.slice(4));
    const savedState = fs.existsSync(path.join(dir, 'state.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')) : {};
    return { status: r.status, stderr: r.stderr, sent, gets, savedState };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
const only = (r, re) => r.sent.filter(t => re.test(t));

test('calm weather sends nothing', () => {
  const r = runWatcher(hourly());
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(r.sent, []);
});

test('uses the location from config.json when no profile is imported', () => {
  const r = runWatcher(hourly());
  assert.ok(r.gets.length >= 2 && r.gets.every(u => u.includes('latitude=1.5&longitude=2.5')), r.gets.join('\n'));
});

test('rain alerts from a 10% chance (not 9%), ignoring the old 20% config value', () => {
  assert.deepStrictEqual(only(runWatcher(hourly({ 2: { rain: 9 } })), /Rain/), []);
  const r = runWatcher(hourly({ 2: { rain: 10 } }));
  assert.strictEqual(r.sent.length, 1);
  assert.match(r.sent[0], /^GitWeather: Rain chance 10% around /);
});

test('wind alerts above 10 mph by speed or gust, ignoring the old 25 mph config value', () => {
  assert.deepStrictEqual(runWatcher(hourly({ 1: { wind: 10, gust: 10 } })).sent, []);
  assert.match(runWatcher(hourly({ 1: { wind: 11 } })).sent[0], /Wind 11 mph; gusts 8 mph/);
  assert.match(runWatcher(hourly({ 1: { gust: 18 } })).sent[0], /gusts 18 mph/);
});

test('heat, cold, UV and air quality alert at their default levels', () => {
  assert.match(runWatcher(hourly({ 3: { temp: 95 } })).sent[0], /Heat alert: feels like 95/);
  assert.match(runWatcher(hourly({ 3: { temp: 32 } })).sent[0], /Cold alert: feels like 32/);
  assert.match(runWatcher(hourly({ 3: { uv: 6 } })).sent[0], /UV index 6/);
  assert.match(runWatcher(hourly({ 3: { aqi: 101 } })).sent[0], /US AQI 101/);
});

test('several hazards send one message each', () => {
  const r = runWatcher(hourly({ 0: { gust: 30, rain: 60 }, 4: { temp: 101 } }));
  assert.strictEqual(r.sent.length, 3);
});

test('active cooldowns suppress repeats; an expired cooldown fires again', () => {
  const first = runWatcher(hourly({ 2: { rain: 40 } }));
  assert.strictEqual(first.sent.length, 1);
  assert.deepStrictEqual(runWatcher(hourly({ 2: { rain: 40 } }), first.savedState).sent, []);
  const old = JSON.parse(JSON.stringify(first.savedState));
  for (const k of Object.keys(old.hazardAlerts)) old.hazardAlerts[k] = NOW - (CFG.alertCooldownMinutes + 1) * 60000;
  assert.strictEqual(runWatcher(hourly({ 2: { rain: 40 } }), old).sent.length, 1);
});

// Regression: hours before now must never count (a model series can start earlier than the current hour).
test('ignores hours that are already past', () => {
  const r = runWatcher(hourly({ 0: { rain: 90, gust: 60, temp: 120 } }, -3));
  assert.deepStrictEqual(only(r, /Rain|Wind|Heat/), []);
});
