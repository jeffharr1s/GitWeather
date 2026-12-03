// Current conditions popups: charts open on 6 hours and widen up to a week.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'weather-dashboard', 'weather-dashboard.html'), 'utf8');
const cut = (a, b) => {
  const i = html.indexOf(a), j = html.indexOf(b, i);
  assert.ok(i >= 0 && j > i, `could not find ${a}`);
  return html.slice(i, j);
};
const code = cut('// --- CURRENT CONDITIONS POPUP RANGE', '// --- end popup range ---');
const helpers = cut('function hourStartMs(', '\n') + '\n' + cut('function fmtH(', '\n');

function setup(sources = []) {
  const els = {};
  const el = () => {
    const classes = new Set(), attrs = {};
    return { children: [], attrs, textContent: '', classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: c => classes.has(c) },
      setAttribute(k, v) { attrs[k] = v; }, appendChild(c) { this.children.push(c); } };
  };
  let chip;
  const ctx = vm.createContext({
    cachedSources: sources,
    buildToggles: (_id, _s, fn) => { chip = fn; },
    document: { createElement: el, getElementById: id => els[id] },
  });
  vm.runInContext(helpers + '\n' + code, ctx);
  return { ctx, els, el, clickChip: () => chip() };
}
const hours = n => Array(n).fill({});

test('opens on 6 hours; the other buttons widen it, with the pressed button marked', () => {
  const { ctx, els, el } = setup();
  els.r = el();
  const drawn = [];
  ctx.buildRangeButtons('r', h => drawn.push(h));
  const btns = els.r.children;
  assert.deepEqual(btns.map(b => b.textContent), ['6 hours', '12 hours', '1 day', '2 days', 'Week']);
  assert.deepEqual(drawn, [7]);
  assert.equal(btns[0].attrs['aria-pressed'], 'true');
  btns.slice(1).forEach(b => b.onclick());
  assert.deepEqual(drawn, [7, 13, 24, 48, 168]);
  assert.deepEqual(btns.map(b => b.classList.contains('btn-active')), [false, false, false, false, true]);
});

test('6 hours runs from the current hour to 6 hours ahead, across midnight', () => {
  const { ctx } = setup();
  const now = new Date(2026, 11, 2, 21, 40).getTime(), h0 = new Date(2026, 11, 2, 21).getTime();
  const list = Array.from({ length: 48 }, (_, i) => ({ timestamp: h0 + i * 3600000 }));
  const got = ctx.entriesInRange(list, 7, now);
  assert.equal(got[0].timestamp, h0);
  assert.equal(got.at(-1).timestamp, h0 + 6 * 3600000);
  assert.equal(ctx.rangeCoverageText([{ source: 'A', hourly: hours(7) }], 7), '');
});

test('turning a source off keeps the chosen range', () => {
  const { ctx, els, el, clickChip } = setup([{ source: 'NOAA/NWS', hourly: hours(156) }]);
  els.windRangeModal = el(); els.windRangeNote = el();
  const drawn = [];
  ctx.startDetailChart('wind', h => drawn.push(h));
  els.windRangeModal.children[4].onclick();
  clickChip();
  assert.deepEqual(drawn, [7, 168, 168]);
  assert.match(els.windRangeNote.textContent, /NOAA\/NWS 6 days/);
});

test('coverage note names the sources that run out before the range does', () => {
  const { ctx } = setup();
  const src = [{ source: 'Open-Meteo', hourly: hours(18) }, { source: 'NOAA/NWS', hourly: hours(156) }];
  assert.equal(ctx.rangeCoverageText([src[1]], 48), '');
  assert.match(ctx.rangeCoverageText(src, 24), /ends early: Open-Meteo 18 h\. /);
});

test('AQI/UV entries start at the current hour and stop at the range end', () => {
  const { ctx } = setup();
  const now = new Date(2026, 11, 2, 6, 40).getTime(), h0 = new Date(2026, 11, 2, 6).getTime();
  const list = Array.from({ length: 100 }, (_, i) => ({ timestamp: h0 + (i - 10) * 3600000 }));
  assert.equal(ctx.entriesInRange(list, 24, now).length, 24);
  assert.equal(ctx.entriesInRange(list, 24, now)[0].timestamp, h0);
  assert.equal(ctx.entriesInRange(list, 168, now).length, 90);
  assert.equal(ctx.rangeHourLabel(h0, 24), '6am');
  assert.equal(ctx.rangeHourLabel(h0, 48), 'Wed 6am');
});

test('all six chart popups use the range buttons and pass the hours to their chart', () => {
  for (const [name, fn] of [['precip', 'renderPrecipChart'], ['wind', 'renderWindChart'], ['temp', 'renderTempChart'], ['humidity', 'renderHumidityChart']])
    assert.match(html, new RegExp(`startDetailChart\\('${name}',h=>${fn}\\([^)]*,h\\)`));
  assert.match(html, /buildRangeButtons\('aqiRangeModal'/);
  assert.match(html, /buildRangeButtons\('uvRangeModal'/);
});

for (const [n, dots] of [[7, 3], [13, 3], [24, 0]]) test(`humidity chart ${dots ? 'marks' : 'does not mark'} each of ${n} points`, () => {
  let cfg;
  const hum = Array.from({ length: 60 }, (_, i) => ({ humidity: i }));
  vm.runInNewContext(cut('function renderHumidityChart(', '\nfunction renderOutlook(') + `\nrenderHumidityChart('c','t','k',${n})`, {
    API_COLORS: {}, charts: {}, cachedCon: { hourly: hum }, cachedSources: [{ source: 'A', hourly: hum }],
    getActive: () => ['A'], hourLabels: k => Array(k).fill(''), document: { getElementById: () => ({}) },
    Chart: class { constructor(_c, c) { cfg = c; } },
  });
  assert.equal(cfg.data.datasets[0].data.length, n);
  assert.equal(cfg.data.datasets[0].pointRadius, dots);
});

test('humidity chart cuts every line to the chosen hours', () => {
  let cfg;
  const hum = Array.from({ length: 60 }, (_, i) => ({ humidity: i }));
  vm.runInNewContext(cut('function renderHumidityChart(', '\nfunction renderOutlook(') + "\nrenderHumidityChart('c','t','k',24)", {
    API_COLORS: {}, charts: {}, cachedCon: { hourly: hum }, cachedSources: [{ source: 'A', hourly: hum }, { source: 'B', hourly: hum }],
    getActive: () => ['A', 'B', 'Consensus'], hourLabels: n => Array(n).fill(''), document: { getElementById: () => ({}) },
    Chart: class { constructor(_c, c) { cfg = c; } },
  });
  assert.equal(cfg.data.labels.length, 24);
  assert.deepEqual(Array.from(cfg.data.datasets, d => d.data.length), [24, 24, 24]);
});

test('AQI and UV say when their forecast ends before the range', () => {
  const { ctx } = setup();
  const now = new Date(2026, 11, 2, 6, 40).getTime(), h0 = new Date(2026, 11, 2, 6).getTime();
  const list = Array.from({ length: 48 }, (_, i) => ({ timestamp: h0 + i * 3600000 }));
  assert.equal(ctx.rangeEndText('UV', list, 48, now), '');
  assert.equal(ctx.rangeEndText('UV', list, 168, now), 'The UV forecast ends Fri 5am.');
  assert.equal(ctx.rangeEndText('UV', [], 168, now), '');
  assert.match(html, /uvRangeNote'\)\.textContent=rangeEndText\('UV',all,hours\)/);
});
