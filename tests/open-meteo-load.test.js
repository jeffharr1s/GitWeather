const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'weather-dashboard', 'weather-dashboard.html'), 'utf8');
const omBlock = html.slice(html.indexOf('// --- OPEN-METEO LOAD CONTROL ---'), html.indexOf('// --- end Open-Meteo load control ---'));
const between = (start, end) => html.slice(html.indexOf(start), html.indexOf(end, html.indexOf(start)));

function setup() {
  let now = 1_800_000_000_000;
  const calls = [];
  const context = {
    Date: class extends Date { static now() { return now; } },
    AbortSignal,
    paused: false,
    usage: 0,
    cooldowns: [],
    isOnCooldown: () => context.paused,
    recordApiUsage(source, cost) { context.usage += cost; },
    setCooldown(source, status, minutes) { context.cooldowns.push({ source, status, minutes }); },
    cooldownReason: () => 'Open-Meteo limit reached, retrying at 2:05 PM',
    fetch: async url => { calls.push(url); return context.response(); },
    response: () => ({ ok: true, json: async () => [{ n: calls.length }] }),
  };
  vm.createContext(context);
  vm.runInContext(omBlock, context);
  return { context, calls, advance: ms => { now += ms; } };
}

test('Open-Meteo cost counts every map point and long or wide requests', () => {
  const { context } = setup();
  assert.equal(context.omCost(48, 1, 3), 48); // rain grid
  assert.equal(context.omCost(48, 2, 4), 48); // wind grid
  assert.equal(context.omCost(1, 17, 17), 3); // main 16-day forecast, 17 variables
  assert.equal(context.omCost(1, 4, 3652), 261); // 10-year archive
});

test('grid responses are reused for 29 minutes, then fetched again and counted once per fetch', async () => {
  const { context, calls, advance } = setup();
  const first = await context.fetchOmGrid('https://api.open-meteo.com/grid', 48);
  advance(28 * 60000);
  assert.equal(await context.fetchOmGrid('https://api.open-meteo.com/grid', 48), first);
  assert.equal(calls.length, 1);
  assert.equal(context.usage, 48);
  advance(60000);
  await context.fetchOmGrid('https://api.open-meteo.com/grid', 48);
  assert.equal(calls.length, 2);
  assert.equal(context.usage, 96);
});

test('a grid cached before UTC midnight is fetched again after it', async () => {
  const { context, calls, advance } = setup();
  const msToMidnight = 86400000 - (1_800_000_000_000 % 86400000);
  advance(msToMidnight - 10 * 60000); // 23:50 UTC
  await context.fetchOmGrid('https://api.open-meteo.com/grid', 48);
  advance(20 * 60000); // 00:10 UTC, still inside the reuse window
  await context.fetchOmGrid('https://api.open-meteo.com/grid', 48);
  assert.equal(calls.length, 2);
});

test('returning to the tab reloads active grids in every radar mode', () => {
  const handler = between("document.addEventListener('visibilitychange'", 'function resetRadar(');
  assert.match(handler, /if\(framesStale\)refreshRadarFrames\(\);/);
  assert.match(handler, /if\(!\(framesStale&&radarActive\.has\('precipitation_new'\)\)\)\{if\(rainFc\)loadRainFcGrid\(rainFc\);if\(windField\)loadWindGrid\(windField\)\}/);
});

test('a paused Open-Meteo sends no request and says why', async () => {
  const { context, calls } = setup();
  context.paused = true;
  await assert.rejects(context.fetchOmGrid('https://api.open-meteo.com/grid', 48), /limit reached, retrying at/);
  assert.equal(calls.length, 0);
  assert.equal(context.usage, 0);
});

test('429s pause all Open-Meteo calls: briefly for the minute limit, long for daily or hourly', async () => {
  for (const [reason, minutes] of [['Minutely API request limit exceeded. Please try again in one minute.', 2], ['Daily API request limit exceeded. Please try again tomorrow.', undefined]]) {
    const { context } = setup();
    context.response = () => ({ ok: false, status: 429, json: async () => ({ error: true, reason }) });
    await assert.rejects(context.fetchOmGrid('https://api.open-meteo.com/grid', 48), /HTTP 429/);
    assert.deepEqual({ ...context.cooldowns[0] }, { source: 'Open-Meteo', status: 429, minutes });
  }
});

test('a 200 with an unreadable body pauses Open-Meteo and is not cached', async () => {
  const { context, calls } = setup();
  context.response = () => ({ ok: true, json: async () => { throw new SyntaxError('Unexpected token <'); } });
  await assert.rejects(context.fetchOmGrid('https://api.open-meteo.com/grid', 48), /Unexpected token/);
  assert.equal(context.cooldowns[0].status, 0);
  context.response = () => ({ ok: true, json: async () => [{ ok: 1 }] });
  await context.fetchOmGrid('https://api.open-meteo.com/grid', 48);
  assert.equal(calls.length, 2);
});

test('a request is cached under the UTC date it started on', async () => {
  const { context, calls, advance } = setup();
  const msToMidnight = 86400000 - (1_800_000_000_000 % 86400000);
  advance(msToMidnight - 1);
  context.fetch = async url => { calls.push(url); advance(5); return context.response(); };
  await context.fetchOmGrid('https://api.open-meteo.com/grid', 48); // starts 23:59:59.999, ends after midnight
  await context.fetchOmGrid('https://api.open-meteo.com/grid', 48); // new UTC day: fetches its own copy
  await context.fetchOmGrid('https://api.open-meteo.com/grid', 48); // reuses the new day's copy
  assert.equal(calls.length, 2);
});

test('timeouts and network errors pause Open-Meteo too', async () => {
  const { context } = setup();
  context.fetch = async () => { throw new Error('The operation was aborted due to timeout'); };
  await assert.rejects(context.fetchOmGrid('https://api.open-meteo.com/grid', 48), /timeout/);
  assert.equal(context.cooldowns[0].status, 0);
});

test('a burst of map moves loads each grid once, after the map is still', () => {
  const timers = [];
  const context = {
    setTimeout: (fn, ms) => { timers.push({ fn, ms, live: true }); return timers.length - 1; },
    clearTimeout: id => { if (timers[id]) timers[id].live = false; },
  };
  vm.createContext(context);
  vm.runInContext(between('const GRID_MOVE_DELAY_MS=', 'async function loadWindGrid('), context);
  const field = {};
  let loads = 0;
  for (let i = 0; i < 5; i++) context.debounceGridLoad(field, () => { loads++; });
  timers.filter(t => t.live).forEach(t => t.fn());
  assert.equal(loads, 1);
  assert.equal(timers.at(-1).ms, 800);
});

test('grids, radar frames, monitor and auto-refresh skip their timers while the tab is hidden', () => {
  assert.match(html, /wf\.timer=setInterval\(\(\)=>\{if\(!document\.hidden\)loadWindGrid\(wf\)\},OM_GRID_REFRESH_MS\)/);
  assert.match(html, /rf\.timer=setInterval\(\(\)=>\{if\(!document\.hidden\)loadRainFcGrid\(rf\)\},OM_GRID_REFRESH_MS\)/);
  assert.match(html, /radarAutoTimer=setInterval\(\(\)=>\{if\(!document\.hidden\)refreshRadarFrames\(\)\},600000\)/);
  assert.match(html, /setInterval\(async\(\)=>\{if\(document\.hidden\)return;await refreshAll\(\)/);
  assert.match(between('async function autoRefreshTick(', 'function toggleAutoRefresh('), /if\(document\.hidden\)\{scheduleNextAutoRefresh\(\);return\}/);
  assert.match(html, /document\.addEventListener\('visibilitychange'/);
});

test('map moves use the debounced loader and every Open-Meteo caller is metered', () => {
  assert.match(html, /wf\.onMoveEnd=\(\)=>\{[^}]*debounceGridLoad\(wf,loadWindGrid\)\}/);
  assert.match(html, /rf\.onMoveEnd=\(\)=>\{[^}]*debounceGridLoad\(rf,loadRainFcGrid\)\}/);
  assert.match(between('async function loadWindGrid(', 'function startWindField('), /fetchOmGrid\([^;]*omCost\(rows\*cols,2,4\)\)/);
  assert.match(between('async function loadRainFcGrid(', 'function startRainFc('), /fetchOmGrid\([^;]*omCost\(rows\*cols,1,3\)\)/);
  assert.match(between('async function fetchBigForces(', 'async function renderBigForces('), /recordApiUsage\('Open-Meteo',omCost\(pts\.length,7,3\)\+1\)/);
  assert.match(html, /'Open-Meteo':\{daily:10000,/);
});

test('cooldown reasons are plain language and the notice lists only active cooldowns', () => {
  const context = { apiCooldown: {}, document: { getElementById: () => context.el }, el: { innerHTML: 'old' } };
  vm.createContext(context);
  vm.runInContext(between('function cooldownReason(', 'function extractHttpStatus('), context);
  const until = Date.now() + 30 * 60000;
  context.apiCooldown['Open-Meteo'] = { until, httpStatus: 429 };
  context.apiCooldown['NOAA/NWS'] = { until, httpStatus: 0 };
  context.apiCooldown['Tomorrow.io'] = { until: Date.now() - 1, httpStatus: 429 };
  assert.match(context.cooldownReason('Open-Meteo'), /^Open-Meteo limit reached, retrying at \d{1,2}:\d{2} [AP]M$/);
  assert.match(context.cooldownReason('NOAA/NWS'), /^NOAA\/NWS didn't respond, retrying at/);
  assert.equal(context.cooldownReason('Tomorrow.io'), '');
  context.renderSourceNotice();
  assert.match(context.el.innerHTML, /Open-Meteo limit reached/);
  assert.doesNotMatch(context.el.innerHTML, /Tomorrow\.io/);
  vm.runInContext('apiCooldown={}', context);
  context.renderSourceNotice();
  assert.equal(context.el.innerHTML, '');
});

test('a later, shorter failure never shortens an active pause', () => {
  const context = { apiCooldown: {}, API_LIMITS: { 'Open-Meteo': { cooldownMin: 5, note: '' } }, log() {}, renderSourceNotice() {} };
  vm.createContext(context);
  vm.runInContext(between('function setCooldown(', 'function isOnCooldown('), context);
  context.setCooldown('Open-Meteo', 429);
  const daily = context.apiCooldown['Open-Meteo'].until;
  context.setCooldown('Open-Meteo', 0);
  assert.equal(context.apiCooldown['Open-Meteo'].until, daily);
  assert.equal(context.apiCooldown['Open-Meteo'].httpStatus, 429);
});

test('Big forces Open-Meteo timeouts and unreadable bodies start the shared pause, NOAA ones do not', async () => {
  const body = between('  const j=async u=>{', "  // Open-Meteo pressure/wind");
  const run = async (url, fetchImpl) => {
    const context = { cooldowns: [], AbortSignal, OM_TIMEOUT_MS: 10000, fetch: fetchImpl, omFailed: async () => { throw new Error('HTTP'); } };
    context.setCooldown = (s, st) => context.cooldowns.push(st);
    vm.createContext(context);
    vm.runInContext(body.replace('const j=', 'globalThis.j='), context);
    await assert.rejects(context.j(url));
    return context.cooldowns;
  };
  const timeout = async () => { throw new Error('timeout'); };
  const badJson = async () => ({ ok: true, json: () => Promise.reject(new SyntaxError('bad')) });
  assert.deepEqual(await run('https://api.open-meteo.com/v1/forecast', timeout), [0]);
  assert.deepEqual(await run('https://marine-api.open-meteo.com/v1/marine', badJson), [0]);
  assert.deepEqual(await run('https://services.swpc.noaa.gov/x.json', timeout), []);
});

test('debug log escapes provider error text', () => {
  const el = { innerHTML: '', scrollTop: 0, scrollHeight: 0 };
  const context = { debugLog: [], errorCount: 0, document: { getElementById: id => (id === 'debugLog' ? el : null) } };
  vm.createContext(context);
  vm.runInContext(html.match(/function log\(level,source,msg,detail\)\{[\s\S]*?\n\}\n/)[0], context);
  context.log('err', 'Open-Meteo', 'Grid fetch failed', 'HTTP 429 — <img src=x onerror=alert(1)>');
  assert.doesNotMatch(el.innerHTML, /<img/);
  assert.match(el.innerHTML, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('a pause set seconds later by a shorter failure keeps the longer expiry', () => {
  let now = 1_800_000_000_000;
  const context = { Date: class extends Date { static now() { return now; } }, apiCooldown: {}, API_LIMITS: { 'Open-Meteo': { cooldownMin: 5, note: '' } }, log() {}, renderSourceNotice() {} };
  vm.createContext(context);
  vm.runInContext(between('function setCooldown(', 'function isOnCooldown('), context);
  context.setCooldown('Open-Meteo', 429); // daily limit: 60 min
  const daily = context.apiCooldown['Open-Meteo'].until;
  now += 5000;
  context.setCooldown('Open-Meteo', 0); // timeout 5 s later: 5 min
  assert.equal(context.apiCooldown['Open-Meteo'].until, daily);
  context.setCooldown('Open-Meteo', 429, 2); // per-minute limit: 2 min
  assert.equal(context.apiCooldown['Open-Meteo'].until, daily);
});

test('a rain grid rejected as incomplete is fetched again on the next load', async () => {
  const { context, calls } = setup();
  Object.assign(context, {
    RAIN_FC_HOURS: 48, currentRadarType: 'rain_fc', log() {}, setRadarTimeLabel() {}, setRadarTimelineTime() {}, setRainFcTime() {},
    radarMap: { getBounds: () => ({ pad() { return this; }, getSouth: () => 0, getNorth: () => 1, getWest: () => 0, getEast: () => 1 }) },
  });
  context.response = () => ({ ok: true, json: async () => [{ hourly: { time: [0], precipitation: [0] } }] }); // 1 point, not 48
  vm.runInContext(between('async function loadRainFcGrid(', 'function startRainFc('), context);
  const rf = { token: 0, t: 0, stopped: false, grid: 'old', tmp: {}, canvas: {}, ctx: { clearRect() {} } };
  await context.loadRainFcGrid(rf);
  assert.equal(rf.grid, null);
  await context.loadRainFcGrid(rf);
  assert.equal(calls.length, 2); // the rejected grid was not served from the cache
});

test('Big forces reuses full data for 20 minutes but missing Open-Meteo data for only 2', async () => {
  for (const [omWorks, reuseUntilMin] of [[true, 20], [false, 2]]) {
    let now = 1_800_000_000_000, requests = 0;
    const context = {
      Date: class extends Date { static now() { return now; } }, AbortSignal, OM_TIMEOUT_MS: 10000,
      BP_POINTS: [{ k: 'home' }, { k: 'lax', lat: 1, lon: 2 }], userLat: 3, userLon: 4, cachedCon: null,
      isOnCooldown: () => !omWorks, recordApiUsage() {}, omCost: () => 1, setCooldown() {}, omFailed: async () => {}, log() {}, windDir: () => 'N',
      fetch: async () => { requests++; return { ok: true, json: async () => [{}] }; },
    };
    vm.createContext(context);
    vm.runInContext(between("let bpTab='santaana'", 'async function renderBigForces(').replace('let bpTab', 'var bpTab').replace(',bpCache=', ';var bpCache='), context);
    await context.fetchBigForces();
    const first = requests;
    now += (reuseUntilMin - 1) * 60000;
    await context.fetchBigForces();
    assert.equal(requests, first, `reused within ${reuseUntilMin} min`);
    now += 2 * 60000;
    await context.fetchBigForces();
    assert.ok(requests > first, `refetched after ${reuseUntilMin} min`);
  }
});

test('a late, older grid response never replaces or evicts a newer cached copy', async () => {
  const { context, calls, advance } = setup();
  const pending = [];
  context.fetch = url => { calls.push(url); return new Promise(resolve => pending.push(resolve)); };
  const older = context.fetchOmGrid('https://api.open-meteo.com/grid', 48);
  advance(1000);
  const newer = context.fetchOmGrid('https://api.open-meteo.com/grid', 48);
  pending[1]({ ok: true, json: async () => [{ v: 'newer' }] });
  await newer;
  pending[0]({ ok: true, json: async () => [{ v: 'older' }] });
  const olderData = await older;
  context.forgetOmGrid('https://api.open-meteo.com/grid', olderData); // older load rejects its own data
  const again = await context.fetchOmGrid('https://api.open-meteo.com/grid', 48);
  assert.equal(again[0].v, 'newer');
  assert.equal(calls.length, 2);
});

test('the end of an Open-Meteo pause reloads what it blanked, once, when the tab is visible', () => {
  const timers = [];
  const context = {
    apiCooldown: {}, API_LIMITS: { 'Open-Meteo': { cooldownMin: 5, note: '' } }, log() {}, renderSourceNotice() {},
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout() {},
    omResume() {}, omResumeTimer: null,
  };
  vm.createContext(context);
  vm.runInContext(between('function setCooldown(', 'function isOnCooldown('), context);
  context.setCooldown('Open-Meteo', 429, 2);
  assert.equal(timers.length, 1);
  // until - Date.now() + 1 s; a busy machine can lose a few ms between the two clock reads
  assert.ok(timers[0].ms <= 2 * 60000 + 1000 && timers[0].ms > 2 * 60000 + 900, String(timers[0].ms));
  context.setCooldown('NOAA/NWS', 0);
  assert.equal(timers.length, 1); // only Open-Meteo schedules a resume

  const loads = [];
  const resume = {
    document: { hidden: false }, renderSourceNotice() {}, renderBigForces: f => loads.push('big' + f),
    loadRainFcGrid: () => loads.push('rain'), loadWindGrid: () => loads.push('wind'),
    rainFc: { grid: null }, windField: { grid: {} }, bpCache: { data: { wind: null, marine: {} } },
  };
  vm.createContext(resume);
  vm.runInContext(html.match(/function omResume\(\)\{[\s\S]*?\n\}/)[0], resume);
  resume.omResume();
  assert.deepEqual(loads, ['rain', 'bigtrue']); // wind already had a grid
  resume.document.hidden = true;
  resume.omResume();
  assert.equal(loads.length, 2);
});
