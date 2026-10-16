// Keep rain ETAs actionable across dashboard alerts, cards, detail views, and notifications.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'weather-dashboard', 'weather-dashboard.html'), 'utf8');
const start = html.indexOf('function rainIntensityLabel(');
const end = html.indexOf('// Squashed sparkline of the consensus rain-chance curve', start);
assert.ok(start >= 0 && end > start, 'could not find rain ETA helpers in dashboard');
const shortStart = html.indexOf('function shortEtaLabel(', end);
const shortEnd = html.indexOf('function renderRainMini(', shortStart);
assert.ok(shortStart >= 0 && shortEnd > shortStart, 'could not find compact rain ETA label helper');
const rainEtaCode = `${html.slice(start, end)}\n${html.slice(shortStart, shortEnd)}`;

function runRainEta(hourly, threshold, now) {
  const context = {
    cachedCon: { hourly: [] },
    cachedSources: [],
    fmtH: time => time,
    hourly,
    now,
    threshold,
    windDir: () => 'N',
  };
  vm.createContext(context);
  vm.runInContext(`${rainEtaCode}\nresult = rainEtaText(hourly, threshold, 0, now);`, context);
  return { eta: context.result, context };
}

test('multi-day rain ETA names the weekday, calendar date, and local time', () => {
  const now = new Date(2026, 9, 15, 22, 55);
  const hourly = Array.from({ length: 105 }, (_, i) => ({
    precip: i === 104 ? 10 : 0,
    precipAmt: 0,
  }));
  const { eta, context } = runRainEta(hourly, 20, now);

  assert.equal(eta, '10% chance Tuesday, October 20 at 6:00 AM');
  assert.equal(context.shortEtaLabel(eta), 'ETA Tuesday, October 20 at 6:00 AM');
  assert.match(context.buildRainNotifBody(
    { temp: 70, feelsLike: 70, wind: 5, windDir: 0, windGust: 5 },
    { wind: 20 },
    eta,
    null,
    null,
    0,
  ), /Rain likely Tuesday, October 20 at 6:00 AM \(10% chance\)/);
});

test('near-term rain ETA also spells out its weekday and local time', () => {
  const now = new Date(2026, 9, 15, 22, 55);
  const hourly = [{ precip: 0, precipAmt: 0 }, { precip: 60, precipAmt: 0.1 }];
  const { eta } = runRainEta(hourly, 20, now);

  assert.equal(eta, '60% chance Thursday, October 15 at 11:00 PM — moderate rain');
});
