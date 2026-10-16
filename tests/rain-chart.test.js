// Verify the precipitation chart overlays the hourly consensus amount with rain probabilities.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'weather-dashboard', 'weather-dashboard.html'), 'utf8');
const start = html.indexOf('function renderPrecipChart(');
const end = html.indexOf('\nfunction renderWindChart(', start);
assert.ok(start >= 0 && end > start, 'could not find renderPrecipChart in dashboard');
const renderPrecipChart = html.slice(start, end);

function renderChart(amounts) {
  let chartConfig;
  const context = {
    API_COLORS: { 'Open-Meteo': '#f0c000', Consensus: '#aa88ee' },
    Chart: class {
      constructor(_canvas, config) {
        chartConfig = config;
      }
    },
    cachedCon: { hourly: amounts.map((precipAmt, i) => ({ time: `${i}:00`, precipAmt, precip: 10 })) },
    cachedSources: [{
      source: 'Open-Meteo',
      hourly: amounts.map(() => ({ precip: 10 })),
    }],
    charts: {},
    document: { getElementById: () => ({}) },
    fmtH: time => time,
    hourLabels: n => Array.from({ length: n }, (_, i) => `${i}:00`),
    renderForecastOverviews: () => {},
    getActive: () => ['Open-Meteo', 'Consensus'],
  };
  vm.runInNewContext(`${renderPrecipChart}\nrenderPrecipChart('canvas', 'toggles', 'rain');`, context);
  return chartConfig;
}

test('hourly rainfall appears as blue inch-per-hour bars beside probability lines', () => {
  const config = renderChart([0.1, 0.5, 1]);
  const amount = config.data.datasets[0];

  assert.equal(amount.type, 'bar');
  assert.equal(amount.label, 'Expected rain (in/hr)');
  assert.equal(amount.yAxisID, 'rainAmount');
  assert.deepEqual(Array.from(amount.data), [0.1, 0.5, 1]);
  assert.equal(amount.backgroundColor, 'rgba(59,130,246,0.38)');
  assert.equal(config.options.scales.y.max, 100);
  assert.equal(config.options.scales.rainAmount.max, 1);
  assert.equal(config.options.scales.rainAmount.ticks.stepSize, 0.1);
  assert.equal(config.options.plugins.tooltip.callbacks.label({
    dataset: amount,
    parsed: { y: 0.1 },
  }), 'Expected rain (in/hr): 0.10 in');
  assert.equal(config.options.plugins.tooltip.callbacks.label({
    dataset: config.data.datasets[1],
    parsed: { y: 10 },
  }), 'Open-Meteo: 10%');
});

test('hourLabels carry the weekday so multi-day axes are not ambiguous', () => {
  const start = html.indexOf('function hourLabels(');
  const end = html.indexOf('function fmtH(', start);
  const ctx = {};
  vm.runInNewContext(`${html.slice(start, end)}\nthis.out = hourLabels(3, new Date(2026, 9, 16, 22, 30));`, ctx);
  assert.deepEqual(Array.from(ctx.out), ['Fri 10pm', 'Fri 11pm', 'Sat 12am']);
});

test('rain amount axis expands to keep heavier hourly forecasts visible', () => {
  const config = renderChart([0.1, 1.21]);
  assert.equal(config.options.scales.rainAmount.max, 1.3);
  assert.equal(config.options.scales.rainAmount.ticks.stepSize, undefined);
});
