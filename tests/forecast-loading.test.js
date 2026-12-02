// Behavior tests for v1.10.0 forecast loading: parallel source requests, saved copies across
// reloads, the Visual Crossing fallback, and the NWS warnings banner. Runs the real block from the
// dashboard (between its FORECAST LOADING markers) in a vm context with stubbed providers.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'weather-dashboard', 'weather-dashboard.html'), 'utf8');
const start = html.indexOf('// --- FORECAST LOADING');
const end = html.indexOf('// --- end forecast loading ---', start);
assert.ok(start >= 0 && end > start, 'could not find the forecast loading block');
const block = html.slice(start, end);

const NOON = new Date(2026, 11, 2, 12, 0, 0).getTime(); // local noon, far from midnight
const MIN = 60000;
const SOURCES = ['Visual Crossing', 'OpenWeatherMap', 'Tomorrow.io', 'Open-Meteo', 'NOAA/NWS'];

function fixedDate(now) {
  return class extends Date {
    constructor(...a) { if (a.length) super(...a); else super(now); }
    static now() { return now; }
  };
}

function makeStorage(throwOnSet = false) {
  const m = new Map();
  return {
    map: m,
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { if (throwOnSet) throw new Error('QuotaExceededError'); m.set(k, String(v)); },
  };
}

// Builds a context where every provider fetcher is recorded and resolves on demand.
function setup({ now = NOON, keys = { vc: 'k', owm: 'k', tio: 'k' }, cooldowns = {}, throwOnSet = false } = {}) {
  const started = [];
  const pending = {};
  const ctx = {
    Date: fixedDate(now), Math, JSON, String, Number, Set, Map, Promise, Array, Object, isNaN,
    localStorage: makeStorage(throwOnSet),
    AbortSignal: { timeout: ms => ({ timeoutMs: ms }) },
    fetch: (url, opts) => { started.push('alerts'); ctx.lastFetch = { url, opts }; return Promise.resolve({ ok: true, json: async () => ctx.alertsJson }); },
    alertsJson: { features: [] },
    userLat: '33.8', userLon: '-117.8',
    logs: [], log: (lvl, src, msg) => ctx.logs.push(`${lvl} ${src}: ${msg}`),
    getKeys: () => keys,
    apiCooldown: { ...cooldowns },
    isOnCooldown: s => !!ctx.apiCooldown[s],
    checkUsageBudget: () => true,
    PROVIDER_COST: { vc: { perCycle: 360 }, owm: { perCycle: 3 }, tio: { perCycle: 1 } },
    cooldownCalls: [], setCooldown: (s, st) => ctx.cooldownCalls.push([s, st]),
    extractHttpStatus: m => { const x = /HTTP (\d+)/.exec(m); return x ? +x[1] : 0; },
    cachedSources: [], cachedCon: null, cachedAqi: null, forecastTime: '',
    consensus: s => ({ n: s.length }), ts: () => 'now',
    fetchAQI: async () => ({ aqi: 1 }),
    document: { getElementById: () => ctx.alertsEl }, alertsEl: { innerHTML: '', querySelectorAll: () => [] },
  };
  const fetcher = name => () => { started.push(name); return new Promise((res, rej) => { pending[name] = { res, rej }; }); };
  Object.assign(ctx, {
    fetchVC: fetcher('Visual Crossing'), fetchOWM: fetcher('OpenWeatherMap'), fetchTIO: fetcher('Tomorrow.io'),
    fetchOM: fetcher('Open-Meteo'), fetchNWS: fetcher('NOAA/NWS'),
  });
  for (const [fn, src] of [['normVC', 'Visual Crossing'], ['normOWM', 'OpenWeatherMap'], ['normTIO', 'Tomorrow.io'], ['normOM', 'Open-Meteo'], ['normNWS', 'NOAA/NWS']]) {
    ctx[fn] = raw => ({ source: src, raw });
  }
  vm.createContext(ctx);
  vm.runInContext(block, ctx);
  const save = (source, ageMin, data = { saved: source }, extra = {}) =>
    ctx.localStorage.setItem(ctx.srcSavedKey(source), JSON.stringify({ ts: now - ageMin * MIN, lat: ctx.userLat, lon: ctx.userLon, data, ...extra }));
  const resolveAll = () => { for (const n of Object.keys(pending)) pending[n].res({ live: n }); };
  return { ctx, started, pending, save, resolveAll };
}
const settle = () => new Promise(r => setImmediate(r));
const names = ctx => ctx.cachedSources.map(s => s.source).sort();

test('every request gets a 10 s time limit and keeps its own options', () => {
  const { ctx } = setup();
  ctx.fetchWithTimeout('https://x', { headers: { A: 1 } });
  assert.equal(ctx.lastFetch.opts.signal.timeoutMs, 10000);
  assert.deepEqual(ctx.lastFetch.opts.headers, { A: 1 });
});

test('all five sources and the warnings check start before any of them answers', async () => {
  const { ctx, started, resolveAll } = setup();
  const done = ctx.fetchForecastData(true, false);
  await settle();
  assert.deepEqual([...started].sort(), ['NOAA/NWS', 'Open-Meteo', 'OpenWeatherMap', 'Tomorrow.io', 'Visual Crossing', 'alerts']);
  resolveAll();
  assert.equal(await done, true);
  assert.deepEqual(names(ctx), [...SOURCES].sort());
  assert.equal(ctx.forecastTime, 'now');
});

test('a source that fails or times out is dropped while the others still load', async () => {
  const { ctx, pending, resolveAll } = setup();
  const done = ctx.fetchForecastData(true, false);
  await settle();
  pending['OpenWeatherMap'].rej(new Error('The operation was aborted due to timeout'));
  pending['NOAA/NWS'].rej(new Error('HTTP 503'));
  delete pending['OpenWeatherMap']; delete pending['NOAA/NWS'];
  resolveAll();
  assert.equal(await done, true);
  assert.deepEqual(names(ctx), ['Open-Meteo', 'Tomorrow.io', 'Visual Crossing']);
  assert.deepEqual(ctx.cooldownCalls, [['OpenWeatherMap', 500], ['NOAA/NWS', 0]]);
});

test('a page load with fresh saved copies sends no forecast requests', async () => {
  const { ctx, started, save } = setup();
  SOURCES.forEach(s => save(s, 10));
  assert.equal(await ctx.fetchForecastData(true, true), true);
  assert.deepEqual(started, ['alerts']); // only the warnings check goes out
  assert.deepEqual(names(ctx), [...SOURCES].sort());
  assert.match(ctx.forecastTime, /^data from /);
});

test('copies past their limit are fetched again (30 min; Visual Crossing 3 h)', async () => {
  const { ctx, started, save, resolveAll } = setup();
  save('Open-Meteo', 31); save('NOAA/NWS', 29); save('Visual Crossing', 170); save('Tomorrow.io', 45);
  const done = ctx.fetchForecastData(true, true);
  await settle();
  assert.deepEqual([...started].sort(), ['Open-Meteo', 'OpenWeatherMap', 'Tomorrow.io', 'alerts']);
  resolveAll();
  await done;
  assert.deepEqual(names(ctx), [...SOURCES].sort());
});

test('a manual Refresh fetches every source again except a Visual Crossing copy under 3 h', async () => {
  const { ctx, started, save, resolveAll } = setup();
  SOURCES.forEach(s => save(s, 10));
  const done = ctx.fetchForecastData(true, false);
  await settle();
  assert.ok(!started.includes('Visual Crossing'));
  assert.deepEqual([...started].sort(), ['NOAA/NWS', 'Open-Meteo', 'OpenWeatherMap', 'Tomorrow.io', 'alerts']);
  resolveAll();
  await done;
  assert.equal(ctx.cachedSources.find(s => s.source === 'Visual Crossing').raw.saved, 'Visual Crossing');
});

test('live answers are saved for the next load (NWS trimmed to its rain amounts)', async () => {
  const { ctx, pending } = setup({ keys: {} });
  const done = ctx.fetchForecastData(true, false);
  await settle();
  pending['Open-Meteo'].res({ hourly: [1] });
  pending['NOAA/NWS'].res({ hourly: { p: 1 }, grid: { properties: { quantitativePrecipitation: { values: [2] }, temperature: { big: 1 } } } });
  await done;
  const nws = JSON.parse(ctx.localStorage.getItem(ctx.srcSavedKey('NOAA/NWS')));
  assert.deepEqual(nws.data, { hourly: { p: 1 }, grid: { properties: { quantitativePrecipitation: { values: [2] } } } });
  assert.equal(nws.lat, '33.8');
  assert.deepEqual(JSON.parse(ctx.localStorage.getItem(ctx.srcSavedKey('Open-Meteo'))).data, { hourly: [1] });
});

test('saved copies are ignored for another location, a previous day, the future or bad data', () => {
  const { ctx, save } = setup();
  save('Open-Meteo', 5, { a: 1 }, { lat: '40.0' });
  assert.equal(ctx.loadSavedSource('Open-Meteo', 30), null);
  save('Open-Meteo', 5);
  assert.ok(ctx.loadSavedSource('Open-Meteo', 30));
  const tomorrowMorning = new Date(2026, 11, 3, 0, 5).getTime();
  save('Tomorrow.io', 0);
  assert.equal(ctx.loadSavedSource('Tomorrow.io', 24 * 60, tomorrowMorning), null); // crossed midnight
  save('NOAA/NWS', -5); // saved "in the future" (clock changed)
  assert.equal(ctx.loadSavedSource('NOAA/NWS', 30), null);
  ctx.localStorage.setItem(ctx.srcSavedKey('OpenWeatherMap'), '{broken');
  assert.equal(ctx.loadSavedSource('OpenWeatherMap', 30), null);
});

test('a full browser storage only logs; the forecast still loads', async () => {
  const { ctx, resolveAll } = setup({ keys: {}, throwOnSet: true });
  const done = ctx.fetchForecastData(true, false);
  await settle();
  resolveAll();
  assert.equal(await done, true);
  assert.ok(ctx.logs.some(l => /browser storage full/.test(l)));
});

test('auto-refresh keeps Visual Crossing from a copy up to 12 h old, never spending its cap', async () => {
  for (const [age, expected] of [[5 * 60, true], [13 * 60, false]]) {
    const { ctx, started, save, resolveAll } = setup({ keys: { vc: 'k' } });
    save('Visual Crossing', age);
    const done = ctx.fetchForecastData(false, false);
    await settle();
    assert.ok(!started.includes('Visual Crossing'));
    resolveAll();
    await done;
    assert.equal(ctx.cachedSources.some(s => s.source === 'Visual Crossing'), expected, `age ${age} min`);
  }
});

test('using a saved copy does not clear that source\'s cooldown (e.g. a rejected key)', async () => {
  const { ctx, save, resolveAll } = setup({ keys: { vc: 'k' }, cooldowns: { 'Visual Crossing': { httpStatus: 401 } } });
  save('Visual Crossing', 30);
  const done = ctx.fetchForecastData(true, true);
  await settle();
  resolveAll();
  await done;
  assert.ok(ctx.apiCooldown['Visual Crossing'], 'cooldown kept');
  assert.ok(ctx.cachedSources.some(s => s.source === 'Visual Crossing'));
});

test('NWS warnings: drop expired, test and cancelled; most severe first; one per event', () => {
  const { ctx } = setup();
  const f = p => ({ properties: { status: 'Actual', messageType: 'Alert', ...p } });
  const later = new Date(NOON + 6 * 60 * MIN).toISOString(), earlier = new Date(NOON - MIN).toISOString();
  const picked = ctx.pickNwsAlerts({ features: [
    f({ event: 'Wind Advisory', severity: 'Moderate', ends: later }),
    f({ event: 'Red Flag Warning', severity: 'Severe', ends: later }),
    f({ event: 'Red Flag Warning', severity: 'Severe', ends: later, headline: 'duplicate' }),
    f({ event: 'Heat Advisory', severity: 'Moderate', ends: earlier }),
    f({ event: 'Test Message', status: 'Test' }),
    f({ event: 'Flood Watch', messageType: 'Cancel' }),
    f({ event: 'Special Weather Statement', severity: 'Minor', expires: later }),
  ] }, NOON);
  assert.deepEqual(picked.map(p => p.event), ['Red Flag Warning', 'Wind Advisory', 'Special Weather Statement']);
  assert.ok(!picked.some(p => p.headline === 'duplicate'));
  assert.equal(ctx.pickNwsAlerts(null).length, 0);
});

test('NWS banner escapes provider text, links to weather.gov and shows at most three', () => {
  const { ctx } = setup();
  assert.equal(ctx.nwsAlertsHtml([], 1, 2), '');
  const a = { event: '<img src=x onerror=alert(1)>', severity: 'Severe', headline: 'H & "q"', description: '<b>d</b>', instruction: 'Go' };
  const out = ctx.nwsAlertsHtml([a], '33.8', '-117.8');
  assert.ok(!out.includes('<img'), 'event escaped');
  assert.ok(out.includes('&lt;img src=x'));
  assert.ok(out.includes('H &amp; &quot;q&quot;'));
  assert.ok(out.includes('&lt;b&gt;d&lt;/b&gt;'));
  assert.ok(out.includes('class="alert-banner nws severe active"'));
  assert.ok(out.includes('https://forecast.weather.gov/MapClick.php?lat=33.8&lon=-117.8'));
  const many = ['A', 'B', 'C', 'D', 'E'].map(e => ({ event: e, severity: 'Minor' }));
  const outMany = ctx.nwsAlertsHtml(many, 1, 2);
  assert.equal((outMany.match(/alert-banner nws/g) || []).length, 3);
  assert.match(outMany, /\+2 more/);
  assert.match(outMany, /nws advisory/);
});

test('the warnings check renders into the page, and a failed check keeps the last result', async () => {
  const { ctx } = setup();
  ctx.alertsJson = { features: [{ properties: { event: 'Wind Advisory', severity: 'Moderate', status: 'Actual', messageType: 'Alert' } }] };
  await ctx.loadNwsAlerts();
  assert.match(ctx.lastFetch.url, /alerts\/active\?point=33\.8,-117\.8$/);
  assert.match(ctx.alertsEl.innerHTML, /NWS: Wind Advisory/);
  ctx.fetch = () => Promise.resolve({ ok: false, status: 500 });
  await ctx.loadNwsAlerts();
  assert.match(ctx.alertsEl.innerHTML, /NWS: Wind Advisory/);
  assert.ok(ctx.logs.some(l => /Could not check for warnings \(HTTP 500\)/.test(l)));
});

test('saved NWS and Tomorrow.io copies drop hours that have passed, so they line up with now', async () => {
  const { ctx, save } = setup({ keys: { tio: 'k' } });
  const iso = h => new Date(2026, 11, 2, h, 0, 0).toISOString();
  save('NOAA/NWS', 5, { hourly: { properties: { periods: [11, 12, 13].map(h => ({ startTime: iso(h) })) } }, grid: null });
  save('Tomorrow.io', 5, { timelines: { hourly: [11, 12, 13].map(h => ({ time: iso(h) })), daily: [1] } });
  save('Open-Meteo', 5);
  await ctx.fetchForecastData(true, true);
  const raw = src => ctx.cachedSources.find(s => s.source === src).raw;
  assert.deepEqual(raw('NOAA/NWS').hourly.properties.periods.map(p => p.startTime), [iso(12), iso(13)]);
  assert.deepEqual(raw('Tomorrow.io').timelines.hourly.map(p => p.time), [iso(12), iso(13)]);
  assert.equal(raw('Tomorrow.io').timelines.daily.length, 1);
  // the stored copy itself is untouched
  const stored = JSON.parse(ctx.localStorage.getItem(ctx.srcSavedKey('NOAA/NWS')));
  assert.equal(stored.data.hourly.properties.periods.length, 3);
});

test('the Visual Crossing fallback works across midnight, starting from today', async () => {
  const sixAm = new Date(2026, 11, 3, 6, 0, 0).getTime();
  const { ctx, save, resolveAll } = setup({ now: sixAm, keys: { vc: 'k' } });
  save('Visual Crossing', 8 * 60, { days: [{ datetime: '2026-12-02' }, { datetime: '2026-12-03' }, { datetime: '2026-12-04' }] });
  const done = ctx.fetchForecastData(false, false);
  await settle();
  resolveAll();
  await done;
  const vc = ctx.cachedSources.find(s => s.source === 'Visual Crossing');
  assert.ok(vc, 'Visual Crossing kept from its 8 h old copy');
  assert.deepEqual(vc.raw.days.map(d => d.datetime), ['2026-12-03', '2026-12-04']);
});

test('an NWS warning is re-checked against its end time every minute without a new request', () => {
  assert.match(html, /setInterval\(renderNwsAlerts,60000\)/);
  const { ctx } = setup();
  ctx.nwsAlerts = [];
  vm.runInContext("nwsAlerts=[{event:'Wind Advisory',severity:'Moderate',ends:new Date(Date.now()-60000).toISOString()}]", ctx);
  ctx.renderNwsAlerts();
  assert.equal(ctx.alertsEl.innerHTML, '');
});

test('the "updated" label ignores a Visual Crossing copy kept on purpose, but shows older copies of the rest', async () => {
  const { ctx, save, resolveAll } = setup();
  save('Visual Crossing', 120);
  const done = ctx.fetchForecastData(true, false);
  await settle();
  resolveAll();
  await done;
  assert.equal(ctx.forecastTime, 'now');

  const reload = setup();
  SOURCES.forEach(s => reload.save(s, 10));
  await reload.ctx.fetchForecastData(true, true);
  assert.match(reload.ctx.forecastTime, /^data from /);
});

test('a change of location mid-request: answers are saved under the old place and not shown for the new one', async () => {
  const { ctx, pending, resolveAll } = setup({ keys: {} });
  ctx.cachedCon = null;
  const done = ctx.fetchForecastData(true, false);
  await settle();
  ctx.userLat = '40.0'; ctx.userLon = '-105.0'; // the user picked another ZIP
  pending['Open-Meteo'].res({ om: 'old place' });
  resolveAll();
  assert.equal(await done, false); // nothing cached yet, and the old answers are discarded
  assert.equal(ctx.cachedCon, null);
  assert.equal(ctx.localStorage.getItem(ctx.srcSavedKey('Open-Meteo')), null); // not saved: the slot belongs to the new place
  assert.ok(ctx.logs.some(l => /discarded the answers for the old location/.test(l)));
});

test('the in-memory Visual Crossing fallback is also limited to 12 h', async () => {
  for (const [ageMin, expected] of [[11 * 60, true], [13 * 60, false]]) {
    const { ctx, resolveAll } = setup({ keys: { vc: 'k' } });
    vm.runInContext(`vcDataTs=Date.now()-${ageMin * MIN}`, ctx);
    ctx.cachedSources = [{ source: 'Visual Crossing', mem: true }];
    const done = ctx.fetchForecastData(false, false);
    await settle();
    resolveAll();
    await done;
    assert.equal(ctx.cachedSources.some(s => s.source === 'Visual Crossing'), expected, `age ${ageMin} min`);
  }
});

test('warnings for a previous location are never shown for the new one', async () => {
  const { ctx } = setup();
  const json = { features: [{ properties: { event: 'Red Flag Warning', severity: 'Severe', status: 'Actual', messageType: 'Alert' } }] };
  // late answer: the request started at the old place, the location changed before it returned
  let release;
  ctx.fetch = () => new Promise(r => { release = () => r({ ok: true, json: async () => json }); });
  const late = ctx.loadNwsAlerts();
  ctx.userLat = '40.0';
  release(); await late;
  assert.equal(ctx.alertsEl.innerHTML, '');
  // a shown warning, then a failed check after moving: cleared, not kept
  ctx.userLat = '33.8';
  ctx.fetch = () => Promise.resolve({ ok: true, json: async () => json });
  await ctx.loadNwsAlerts();
  assert.match(ctx.alertsEl.innerHTML, /Red Flag Warning/);
  ctx.userLat = '40.0';
  ctx.fetch = () => Promise.resolve({ ok: false, status: 503 });
  await ctx.loadNwsAlerts();
  assert.equal(ctx.alertsEl.innerHTML, '');
});

test('the minute check leaves the banner alone when nothing changed (an open Details stays open)', async () => {
  const { ctx } = setup();
  let writes = 0, html = '';
  ctx.alertsEl = { querySelectorAll: () => [], get innerHTML() { return html; }, set innerHTML(v) { writes++; html = v; } };
  ctx.alertsJson = { features: [{ properties: { event: 'Wind Advisory', severity: 'Moderate', status: 'Actual', messageType: 'Alert' } }] };
  await ctx.loadNwsAlerts();
  assert.equal(writes, 1);
  ctx.renderNwsAlerts(); ctx.renderNwsAlerts();
  assert.equal(writes, 1);
});

test('start-up loaders have time limits too (space weather, launches, ISS, history, ENSO)', () => {
  for (const url of ['noaa-planetary-k-index.json', 'xray-flares-7-day.json', 'observed-solar-cycle-indices.json', 'll.thespacedevs.com', 'celestrak.org/NORAD', 'archive-api.open-meteo.com', 'ENSO_PROXY_URL']) {
    // every request to this URL goes through fetchWithTimeout (comments mentioning it don't count)
    let calls = 0;
    for (let i = html.indexOf(url); i >= 0; i = html.indexOf(url, i + 1)) {
      const before = html.slice(Math.max(0, i - 80), i);
      if (!/fetch\w*\(`?'?(https:\/\/[\w./-]*)?$/.test(before)) continue;
      calls++;
      assert.match(before, /fetchWithTimeout\(`?'?(https:\/\/[\w./-]*)?$/, url);
    }
    assert.ok(calls > 0, `no request found for ${url}`);
  }
  assert.match(html, /archive-api[^\n]*,\{\},SLOW_FETCH_TIMEOUT_MS\)/);
});

test('changing location drops the in-memory Visual Crossing fallback', () => {
  assert.match(html, /async function changeLocation\(lat,lon,cityLabel\)\{[\s\S]{0,300}vcDataTs=0;/);
});

test('a late answer for the old location never replaces the new location\'s saved copy', async () => {
  const { ctx, pending, save } = setup({ keys: {} });
  const done = ctx.fetchForecastData(true, false);
  await settle();
  ctx.userLat = '40.0'; ctx.userLon = '-105.0';
  save('Open-Meteo', 1, { om: 'new place' }); // the new location's load already saved its copy
  pending['Open-Meteo'].res({ om: 'old place' });
  pending['NOAA/NWS'].res({});
  await done;
  assert.equal(ctx.loadSavedSource('Open-Meteo', 30).data.om, 'new place');
});

test('the banner memo is per element, so a replaced element is filled in again', async () => {
  const { ctx } = setup();
  ctx.alertsJson = { features: [{ properties: { event: 'Wind Advisory', severity: 'Moderate', status: 'Actual', messageType: 'Alert' } }] };
  await ctx.loadNwsAlerts();
  assert.match(ctx.alertsEl.innerHTML, /Wind Advisory/);
  ctx.alertsEl = { innerHTML: '', querySelectorAll: () => [] }; // e.g. the page skeleton was rebuilt
  ctx.renderNwsAlerts();
  assert.match(ctx.alertsEl.innerHTML, /Wind Advisory/);
});

test('a load discarded by a location change reports failure even with an old forecast in memory', async () => {
  const { ctx, pending, resolveAll } = setup({ keys: {} });
  ctx.cachedCon = { old: true };
  let normCalls = 0;
  const realNorm = ctx.normOM;
  ctx.normOM = raw => { normCalls++; return realNorm(raw); };
  vm.runInContext('lastForecastFetchTs=0', ctx);
  const done = ctx.fetchForecastData(true, false);
  await settle();
  ctx.userLat = '40.0';
  pending['Open-Meteo'].res({ om: 'old place' });
  resolveAll();
  assert.equal(await done, false); // auto-refresh then skips its redraw
  assert.deepEqual(ctx.cachedCon, { old: true });
  assert.equal(normCalls, 0); // late answer never normalized (Open-Meteo's sets UV/cloud)
});

test('only the newest warnings check may change the banner', async () => {
  const { ctx } = setup();
  const answer = ev => ({ ok: true, json: async () => ({ features: ev ? [{ properties: { event: ev, severity: 'Moderate', status: 'Actual', messageType: 'Alert' } }] : [] }) });
  const resolvers = [];
  ctx.fetch = () => new Promise(r => resolvers.push(r));
  const first = ctx.loadNwsAlerts();
  const second = ctx.loadNwsAlerts();
  resolvers[1](answer('Red Flag Warning')); await second; // newer check: a new warning
  resolvers[0](answer(null)); await first; // older check arrives late with none
  assert.match(ctx.alertsEl.innerHTML, /Red Flag Warning/);
});

test('section Refresh buttons skip their redraw when the location changed while loading', async () => {
  const { ctx } = setup();
  ctx.fetchForecastData = async () => true;
  assert.equal(await ctx.fetchForecastHere(), true);
  ctx.fetchForecastData = async () => { ctx.userLat = '40.0'; return true; }; // ZIP changed mid-refresh
  assert.equal(await ctx.fetchForecastHere(), false);
  // every forecast redraw in the Refresh handlers is gated on it
  const handlers = html.slice(html.indexOf('// --- PER-SECTION REFRESH FUNCTIONS ---'), html.indexOf('async function refreshHistorical('));
  assert.equal((handlers.match(/await fetchForecastData\(/g) || []).length, 0);
  assert.equal((handlers.match(/const here=await fetchForecastHere\(\);\n  if\(here&&/g) || []).length, 7);
  const all = html.slice(html.indexOf('async function refreshAll('), html.indexOf("log('ok','Dashboard','Refresh all"));
  assert.match(all, /const here=await fetchForecastHere\(\);\n    if\(here&&cachedCon\)/);
});

test('Refresh all leaves location-dependent cards to the location change (Big forces would redraw old metrics)', () => {
  const all = html.slice(html.indexOf('async function refreshAll('), html.indexOf("log('ok','Dashboard','Refresh all — single fetch"));
  const guard = all.indexOf('if(!here){'), bigForces = all.indexOf('renderBigForces(true)');
  assert.ok(guard > 0 && bigForces > guard, 'renderBigForces runs only after the location check');
  assert.match(html, /async function changeLocation[\s\S]{0,2500}renderBigForces\(true\)/); // the change draws it instead
});

test('a live success clears its provider pause as soon as it arrives, not after the slowest source', async () => {
  const { ctx, pending } = setup({ keys: { tio: 'k' } });
  const done = ctx.fetchForecastData(true, false);
  await settle();
  ctx.apiCooldown['Tomorrow.io'] = { httpStatus: 500 }; // an earlier failure
  pending['Tomorrow.io'].res({ ok: 1 });
  await settle();
  assert.equal(ctx.apiCooldown['Tomorrow.io'], undefined); // cleared while Open-Meteo/NWS still pending
  ctx.apiCooldown['Tomorrow.io'] = { httpStatus: 429 }; // a parallel refresh records a new pause
  pending['Open-Meteo'].res({}); pending['NOAA/NWS'].res({});
  await done;
  assert.ok(ctx.apiCooldown['Tomorrow.io'], 'the later pause is not wiped when the batch finishes');
});
