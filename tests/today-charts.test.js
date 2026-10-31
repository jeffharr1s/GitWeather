const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'weather-dashboard', 'weather-dashboard.html'), 'utf8');
const code = html.slice(html.indexOf('function todayChartWindow('), html.indexOf('function renderPrecipChart('));
const hour = 3600000;

function setup(now = new Date(2026, 9, 30, 10, 23)) {
  const base = new Date(now);
  base.setMinutes(0, 0, 0);
  const model = Array.from({ length: 30 }, (_, i) => ({
    timestamp: +base + (i - 3) * hour, temp: 60 + i, precip: 20, precipAmt: 0.1, wind: 5,
  }));
  const context = {
    cachedCon: { hourly: Array.from({ length: 25 }, (_, i) => ({ temp: 80 + i, precip: 40, precipAmt: 0.2, wind: 10 })) },
    cachedSources: [{ source: 'Open-Meteo', chartHourly: model }],
    lastForecastFetchTs: +now,
    charts: {},
    document: { getElementById: () => ({}) },
    getThresholds: () => ({ wind: 23 }),
    Chart: class { constructor(_canvas, config) { Object.assign(this, config); } destroy() {} },
  };
  vm.createContext(context);
  vm.runInContext(code, context);
  return { context, now };
}

test('10 AM shows exactly 8 AM to 8 PM, with model history and consensus forecast', () => {
  const { context, now } = setup();
  const win = context.todayChartWindow(now);
  assert.equal(win.times.length, 13);
  assert.equal(new Date(win.times[0]).getHours(), 8);
  assert.equal(new Date(win.times[12]).getHours(), 20);
  assert.equal(win.times[12] - win.times[0], 12 * hour);
  assert.deepEqual(Array.from(win.points.slice(0, 3), h => h.temp), [61, 62, 80]);
  assert.equal(win.points[12].temp, 90);
});

test('midnight includes yesterday and late evening continues into tomorrow', () => {
  for (const [current, firstDay, firstHour, lastDay, lastHour] of [
    [0, 29, 22, 30, 10], [23, 30, 21, 31, 9],
  ]) {
    const { context, now } = setup(new Date(2026, 9, 30, current, 25));
    const win = context.todayChartWindow(now);
    assert.deepEqual([new Date(win.times[0]).getDate(), new Date(win.times[0]).getHours(),
      new Date(win.times[12]).getDate(), new Date(win.times[12]).getHours()],
    [firstDay, firstHour, lastDay, lastHour]);
    assert.ok(win.points.every(Boolean));
  }
});

test('hourly rollover advances the window without backdating forecast values', () => {
  const { context } = setup();
  const win = context.todayChartWindow(new Date(2026, 9, 30, 11, 0));
  assert.equal(new Date(win.times[0]).getHours(), 9);
  assert.equal(new Date(win.times[12]).getHours(), 21);
  assert.equal(win.points[2].temp, 81);
});

test('summary stays aligned to the cached forecast when the hour advances', () => {
  const { context } = setup();
  const helpers = html.slice(html.indexOf('// --- event window helpers ---'), html.indexOf('// --- end event window helpers ---'));
  vm.runInContext(helpers, context);
  vm.runInContext(html.slice(html.indexOf('function todayOutlookHtml('), html.indexOf('function renderTodaySummary(')), context);
  const summary = context.todayOutlookHtml(new Date(2026, 9, 30, 11, 0));
  assert.match(summary.line, /^<b>81°<\/b> now/);
});

test('missing history stays null; Open-Meteo extends a short forecast past midnight', () => {
  const { context, now } = setup();
  context.cachedSources = [];
  assert.deepEqual(Array.from(context.todayChartWindow(now).points.slice(0, 2)), [null, null]);
  const late = setup(new Date(2026, 9, 30, 23));
  late.context.cachedCon.hourly = [{ temp: 80 }];
  assert.equal(late.context.todayChartWindow(late.now).points[3].temp, 64);
});

test('Today charts use short horizontal labels, no provider legends and the same exact window', () => {
  const { context, now } = setup();
  for (const kind of ['temp', 'precip', 'wind']) {
    context.renderTodayChart(kind, now);
    const chart = context.charts[kind + 'Today'];
    assert.equal(chart.data.labels.length, 13);
    assert.equal(chart.data.labels[0], '8 AM');
    assert.equal(chart.data.labels[12], '8 PM');
    assert.equal(chart.options.plugins.legend.display, false);
    assert.equal(chart.options.scales.x.ticks.maxRotation, 0);
    assert.equal(chart.options.scales.x.ticks.maxTicksLimit, 7);
    assert.ok(chart.data.datasets.every(d => d.data.length === 13));
    assert.equal(chart.data.datasets.length, kind === 'temp' ? 1 : 2);
  }
  const rain = context.charts.precipToday;
  assert.equal(rain.data.datasets[0].yAxisID, 'rainAmount');
  assert.equal(rain.options.scales.y.max, 100);
  assert.equal(rain.options.scales.rainAmount.max, 1);
  assert.equal(rain.options.plugins.tooltip.callbacks.label({
    dataset: rain.data.datasets[0], parsed: { y: 0.2 },
  }), 'Expected rain: 0.2 in/hr');
});

test('Open-Meteo preserves timestamped history and excludes yesterday from daily forecasts', () => {
  const { context } = setup();
  const NativeDate = Date;
  context.Date = class extends NativeDate {
    constructor(...args) { super(...(args.length ? args : [2026, 9, 30, 10, 23])); }
  };
  context.omWMO = () => 'sun';
  const times = ['2026-10-29T23:00', '2026-10-30T08:00', '2026-10-30T10:00', '2026-10-31T00:00'];
  const fixture = {
    hourly: { time: times, temperature_2m: [50, 60, 70, 55], wind_speed_10m: [2, 3, 4, 5],
      relative_humidity_2m: [40, 40, 40, 40], wind_gusts_10m: [5, 6, 7, 8], wind_direction_10m: [0, 0, 0, 0],
      precipitation_probability: [0, null, 20, 10], precipitation: [0, null, 0.2, 0.1] },
    daily: { time: ['2026-10-29', '2026-10-30', '2026-10-31'], temperature_2m_max: [70, 80, 75],
      temperature_2m_min: [50, 60, 55], precipitation_probability_max: [0, 20, 10],
      wind_speed_10m_max: [5, 6, 7], wind_gusts_10m_max: [8, 9, 10], wind_direction_10m_dominant: [0, 0, 0] },
  };
  vm.runInContext(html.slice(html.indexOf('function normOM('), html.indexOf('function nwsPrecipIn(')), context);
  const result = context.normOM(fixture);
  assert.equal(result.chartHourly.length, 4);
  assert.equal(result.chartHourly[1].timestamp, +new Date(2026, 9, 30, 8));
  assert.equal(result.chartHourly[1].precip, null);
  assert.equal(result.chartHourly[1].precipAmt, null);
  assert.deepEqual(Array.from(result.hourly, h => h.time), ['10:00']);
  assert.deepEqual(Array.from(result.daily, d => d.date), ['2026-10-30', '2026-10-31']);
  assert.match(html, /past_days=1&forecast_days=16/);
});

test('weekday and window are updated with the charts without fetching new data', () => {
  assert.match(html, /<h2>Today <span id="todayWeekday"/);
  assert.match(html, /getElementById\('todayWeekday'\)\.textContent=now\.toLocaleDateString/);
  assert.match(html, /setInterval\(updateTodayCharts,60000\)/);
});
