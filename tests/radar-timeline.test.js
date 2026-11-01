const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'weather-dashboard', 'weather-dashboard.html'), 'utf8');
const timeline = html.slice(html.indexOf('const RADAR_PAST_MINUTES='), html.indexOf('async function loadRainFcGrid('));
const now = new Date(2026, 9, 31, 10, 23).getTime();
const hour = 3600000;

function setup() {
  const base = Math.floor(now / hour) * hour;
  const nodes = { radarSlider: {}, radarTimeLabel: {}, radarTimeOverlay: {} };
  const layers = { 0: { opacity: 0.75, setOpacity(v) { this.opacity = v; } } };
  const context = {
    Date: class extends Date { static now() { return now; } },
    document: { getElementById: id => nodes[id] },
    rainviewerFrames: [{ time: (base - 2 * hour) / 1000 }, { time: base / 1000 }],
    rainviewerLayerCache: layers,
    rainFc: { canvas: { style: {} }, grid: { t0: base / 1000, hours: Array(49) } },
    windField: { grid: { t0: base / 1000 } },
    setRainviewerFrameIndex(i) { context.frame = i; layers[0].setOpacity(0.75); },
    setRainFcTime(t) { context.forecastHour = t; },
    setWindTime(t) { context.windHour = t; },
  };
  vm.createContext(context);
  vm.runInContext(html.slice(html.indexOf('function setRadarTimeLabel('), html.indexOf('function getOrCreateFrameLayer(')), context);
  vm.runInContext(timeline, context);
  return { context, nodes, layers, base };
}

test('exact 12-hour window is -2h through +10h, including midnight and rollover', () => {
  const { context } = setup();
  for (const time of [now, new Date(2026, 9, 31, 0, 25).getTime(), now + hour]) {
    const start = context.radarTimelineTimestamp(-120, time);
    const end = context.radarTimelineTimestamp(600, time);
    assert.equal(end - start, 12 * hour);
    assert.equal(start, Math.floor(time / hour) * hour - 2 * hour);
    assert.equal(end, Math.floor(time / hour) * hour + 10 * hour);
  }
});

test('scrubbing switches observed radar to future model rain and back without stale layers', () => {
  const { context, nodes, layers } = setup();
  context.setRadarTimelineTime(-120);
  assert.equal(context.frame, 0);
  assert.equal(context.windHour, -2);
  assert.equal(context.rainFc.canvas.style.display, 'none');
  assert.match(nodes.radarTimeLabel.textContent, /observed radar/);
  context.setRadarTimelineTime(600);
  assert.equal(nodes.radarSlider.value, 600);
  assert.equal(layers[0].opacity, 0);
  assert.equal(context.rainFc.canvas.style.display, '');
  assert.equal(context.forecastHour, 10);
  assert.equal(context.windHour, 10);
  assert.match(nodes.radarTimeLabel.textContent, /\+10h model forecast/);
  assert.equal(nodes.radarTimeLabel.textContent, nodes.radarTimeOverlay.textContent);
  context.setRadarTimelineTime(0);
  assert.equal(context.frame, 1);
  assert.equal(context.rainFc.canvas.style.display, 'none');
});

test('missing radar and forecast coverage are explicit, never clamped to stale data', () => {
  const { context, nodes, layers } = setup();
  context.rainviewerFrames = [];
  context.setRadarTimelineTime(-120);
  assert.equal(layers[0].opacity, 0);
  assert.match(nodes.radarTimeLabel.textContent, /radar unavailable/);
  context.rainFc.grid = null;
  context.setRadarTimelineTime(600);
  assert.match(nodes.radarTimeLabel.textContent, /rain forecast unavailable/);
  context.rainFc.grid = { t0: now / 1000, hours: [0, 1] };
  context.setRadarTimelineTime(600);
  assert.equal(context.forecastHour, undefined);
  assert.equal(context.rainFc.canvas.style.display, 'none');
});

test('playback reaches +10h then loops to -2h even without observed frames', () => {
  const { context, nodes } = setup();
  context.currentRadarType = 'precipitation_new';
  context.rainviewerFrames = [];
  context.preloadRainviewerFrames = () => {};
  context.setInterval = fn => { context.tick = fn; return 1; };
  vm.runInContext(html.slice(html.indexOf('function startRadarPlayback('), html.indexOf('// --- RENDER ---')), context);
  context.setRadarTimelineTime(590);
  context.startRadarPlayback();
  context.tick();
  assert.equal(nodes.radarSlider.value, 600);
  context.tick();
  assert.equal(nodes.radarSlider.value, -120);
});

test('forecast grid refresh keeps selected absolute time when its base hour changes', () => {
  const { context, base } = setup();
  context.rainFc.grid.t0 = (base - hour) / 1000;
  context.windField.grid.t0 = (base - hour) / 1000;
  context.setRadarTimelineTime(600);
  assert.equal(context.forecastHour, 11);
  assert.equal(context.windHour, 11);
});

test('ten-minute forecast steps have compact, readable labels', () => {
  const { context, nodes } = setup();
  context.setRadarTimelineTime(10);
  assert.match(nodes.radarTimeLabel.textContent, /\+10m model forecast/);
  context.setRadarTimelineTime(70);
  assert.match(nodes.radarTimeLabel.textContent, /\+1h 10m model forecast/);
});

test('wind interpolation and arrows index history without shifting the current forecast', () => {
  const { context } = setup();
  context.sampleWindCell = (_grid, cell) => cell;
  vm.runInContext(html.slice(html.indexOf('function sampleWindGrid('), html.indexOf('function sampleWindCell(')), context);
  const grid = { pastHours: 2, hours: Array.from({ length: 27 }, (_, i) => ({ u: i, v: i * 2 })) };
  assert.equal(context.sampleWindGrid(grid, 0, 0, -2).u, 0);
  assert.equal(context.sampleWindGrid(grid, 0, 0, 0).u, 2);
  assert.equal(context.sampleWindGrid(grid, 0, 0, 10.5).u, 12.5);
  assert.equal(context.sampleWindGrid(grid, 0, 0, 24).u, 26);
});

test('failed or malformed rain grids clear stale imagery and explicitly report unavailable', async () => {
  for (const kind of ['http', 'incomplete', 'missing-value', 'misaligned']) {
    const { context, nodes, base } = setup();
    context.currentRadarType = 'precipitation_new';
    context.RAIN_FC_HOURS = 48;
    context.log = () => {};
    const bounds = { pad() { return this; }, getSouth: () => 0, getNorth: () => 1, getWest: () => 0, getEast: () => 1 };
    context.radarMap = { getBounds: () => bounds };
    const times = [base / 1000, base / 1000 + 3600];
    const data = Array.from({ length: kind === 'incomplete' ? 1 : 108 }, () => ({
      hourly: { time: [...times], precipitation: [0, 1] },
    }));
    if (kind === 'missing-value') data[0].hourly.precipitation[1] = null;
    if (kind === 'misaligned') data[0].hourly.time[1] += 3600;
    context.fetch = async () => ({ ok: kind !== 'http', status: 503, json: async () => data });
    const rf = context.rainFc;
    rf.token = 0;
    rf.t = 0;
    rf.tmp = {};
    rf.canvas.width = 100;
    rf.canvas.height = 100;
    rf.ctx = { clearRect() { context.cleared = true; } };
    context.setRadarTimelineTime(600);
    vm.runInContext(html.slice(html.indexOf('async function loadRainFcGrid('), html.indexOf('function startRainFc(')), context);
    await context.loadRainFcGrid(rf);
    assert.equal(rf.grid, null, kind);
    assert.equal(context.cleared, true, kind);
    assert.match(nodes.radarTimeLabel.textContent, /rain forecast unavailable/, kind);
  }
});

test('Rain/Now/All/Monitor use the combined timeline; optional forecast controls remain', () => {
  assert.match(html, /id="radarSlider"[^>]*min="-120" max="600" value="0" step="10"/);
  assert.match(html, /slider\.min=currentRadarType==='precipitation_new'\?-RADAR_PAST_MINUTES:-180/);
  assert.match(html, /slider\.max=currentRadarType==='precipitation_new'\?RADAR_FUTURE_MINUTES:180/);
  assert.match(html, /rainviewerFrames=\[\.\.\.\(d\.radar\?\.past\|\|\[\]\)\]/);
  assert.match(html, /hourly=wind_speed_10m,wind_direction_10m&past_days=1/);
  assert.match(html, /current tiles only; does not follow the timeline/);
});
