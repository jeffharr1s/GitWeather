// Tests for the "Big forces" card's pure helpers in weather-dashboard.html (Santa Ana pressure bands and
// outlook, map projection, solar-wind travel time). Slices the marked helper block and runs it in a VM.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'weather-dashboard', 'weather-dashboard.html'), 'utf8');
const start = html.indexOf('// --- big forces: pure helpers');
const end = html.indexOf('// --- end big forces helpers ---', start);
assert.ok(start >= 0 && end > start, 'could not find the big forces helper block');
const ctx = {};
vm.runInNewContext(html.slice(start, end) + '\nthis.H={santaAnaLevel,santaAnaOutlook,gustColor,bpProject,solarWindTravelHours,solarWindLevel,BP_POINTS};', ctx);
const H = ctx.H;

test('Santa Ana bands: higher pressure inland (more negative gap) means stronger wind', () => {
  assert.equal(H.santaAnaLevel(1).l, 'No Santa Ana');
  assert.equal(H.santaAnaLevel(-1.9).l, 'No Santa Ana');
  assert.equal(H.santaAnaLevel(-3).l, 'Weak offshore push');
  assert.equal(H.santaAnaLevel(-6).l, 'Moderate Santa Ana');
  assert.equal(H.santaAnaLevel(-8.8).l, 'Strong Santa Ana');
  assert.equal(H.santaAnaLevel(null).l, 'Unknown');
});

const times = Array.from({ length: 8 }, (_, i) => `2026-10-15T${String(10 + i).padStart(2, '0')}:00`);
const LAX = [1016, 1016, 1016, 1016, 1016, 1016, 1016, 1016];

test('outlook: an ongoing offshore spell reports when it eases, and the peak', () => {
  const TPH = [1024, 1026, 1028, 1025, 1021, 1018, 1017, 1016]; // gaps -8,-10,-12,-9,-5,-2,-1,0
  const o = H.santaAnaOutlook(times, LAX, TPH, 0);
  assert.equal(o.peak, -12);
  assert.equal(o.peakIdx, 2);
  assert.equal(o.untilIdx, 4, 'last hour at or below -4 mb');
  assert.equal(o.startsIdx, null);
  assert.equal(o.runsPastForecast, false);
});

test('outlook: no spell now reports when the next one starts', () => {
  const TPH = [1017, 1017, 1018, 1021, 1022, 1017, 1016, 1016]; // gaps -1,-1,-2,-5,-6,...
  const o = H.santaAnaOutlook(times, LAX, TPH, 0);
  assert.equal(o.untilIdx, null);
  assert.equal(o.startsIdx, 3);
});

test('outlook: a spell lasting to the end of the forecast is flagged', () => {
  const o = H.santaAnaOutlook(times, LAX, LAX.map(p => p + 9), 0);
  assert.equal(o.untilIdx, 7);
  assert.equal(o.runsPastForecast, true);
});

test('outlook: hours before "now" are ignored', () => {
  const TPH = [1030, 1017, 1017, 1017, 1017, 1017, 1017, 1017]; // big gap only at index 0 (the past)
  const o = H.santaAnaOutlook(times, LAX, TPH, 1);
  assert.equal(o.peak, -1);
  assert.equal(o.untilIdx, null);
  assert.equal(o.startsIdx, null);
});

test('map projection keeps every on-map point inside the drawing', () => {
  for (const p of H.BP_POINTS.filter(p => !p.offmap)) {
    const [x, y] = H.bpProject(p.lat, p.lon, 360, 230);
    assert.ok(x >= 0 && x <= 360 && y >= 0 && y <= 230, `${p.name} at ${x},${y}`);
  }
});

test('solar wind: travel time and activity level', () => {
  assert.ok(Math.abs(H.solarWindTravelHours(400) - 103.9) < 0.1); // ~4.3 days at 400 km/s
  assert.equal(H.solarWindTravelHours(0), null);
  assert.match(H.solarWindLevel(350, 2).l, /Calm/);
  assert.match(H.solarWindLevel(700, -8).l, /Stormy/);
  assert.match(H.solarWindLevel(450, -6).l, /southward field/);
});

test('gust colors step up with wind speed', () => {
  assert.deepEqual([10, 20, 35, 50].map(H.gustColor), ['#69db7c', '#ffd43b', '#ff922b', '#ff6b6b']);
});
