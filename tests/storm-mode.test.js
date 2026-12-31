// Storm Mode: reading radar colors, tracking rain, and deciding what to announce.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'weather-dashboard', 'weather-dashboard.html'), 'utf8');
const start = html.indexOf('// STORM-MATH-START'), end = html.indexOf('// STORM-MATH-END');
assert.ok(start >= 0 && end > start, 'could not find the storm math block');
const S = vm.runInNewContext(html.slice(start, end) + ';({stormDbz,stormRain,stormMotion,stormAssess,stormTalk,stormNewTalk})');
const N = 240, MIN = 60000, T0 = 1e12;

// Irregular showers, each [x miles east, y miles north, x radius, y radius].
function frame(t, cells) {
  const dbz = new Float32Array(N * N).fill(-99);
  for (const [cx, cy, rx = 5, ry = 3] of cells) for (let j = 0; j < N * N; j++) {
    const x = (j % N + 0.5) / 2 - 60 - cx, y = 60 - (Math.floor(j / N) + 0.5) / 2 - cy;
    const r = Math.hypot(x / rx, y / ry) * (1 + 0.15 * Math.sin(3 * Math.atan2(y, x)));
    if (r < 1) dbz[j] = Math.max(dbz[j], 45 - 22 * r);
  }
  return { t, dbz };
}
// A shower moving e mph east and n mph north, at (x, y) now.
const movie = (x, y, e, n) => [20, 10, 0].map(m => frame(T0 - m * MIN, [[x - e * m / 60, y - n * m / 60]]));
const assess = frames => S.stormAssess(frames.at(-1).dbz, S.stormMotion(frames));
const app = dist => ({ state: 'approaching', dist, bearing: 265, dbz: 25, mph: 20, eta: dist * 3 });
const here = { state: 'here', dist: 0, bearing: 0, dbz: 30 }, clear = { state: 'clear' };

test('NOAA legend colors decode to radar strength', () => {
  assert.equal(S.stormDbz(255, 255, 255, 0), -99);
  assert.equal(S.stormDbz(14, 214, 20, 255), 22.5);
  assert.equal(S.stormDbz(94, 173, 207, 255), 12.5);
  assert.equal(S.stormDbz(253, 223, 2, 255), 37.5);
});

test('specks and weak echoes are ignored', () => {
  const f = frame(T0, []);
  f.dbz[100] = 40; f.dbz[101] = 40;
  for (let j = 5000; j < 5100; j++) f.dbz[j] = 15;
  assert.equal(S.stormRain(f.dbz).length, 0);
  assert.equal(S.stormAssess(f.dbz, null).state, 'clear');
});

test('a small connected echo at the selected location is not filtered out', () => {
  const f = frame(T0, []), center = 120 * N + 120;
  f.dbz[center] = f.dbz[center - 1] = 30;
  assert.equal(S.stormAssess(f.dbz, null).state, 'here');
  f.dbz[center - 1] = -99;
  assert.equal(S.stormAssess(f.dbz, null).state, 'clear');
});

test('a shower heading at the user gets direction, speed, distance and arrival', () => {
  const a = assess(movie(-20, 0, 30, 0));
  assert.equal(a.state, 'approaching');
  assert.ok(Math.abs(a.mph - 30) < 4, `mph ${a.mph}`);
  assert.ok(Math.abs(a.dist - 15) < 1.5, `dist ${a.dist}`);
  assert.ok(Math.abs(a.eta - 30) < 5, `eta ${a.eta}`);
  assert.equal(a.lo, undefined);
  assert.equal(a.hi, undefined);
  assert.ok(Math.abs(a.bearing - 270) < 20, `bearing ${a.bearing}`);
});

test('diagonal motion works and north is up', () => {
  const m = S.stormMotion(movie(-15, 15, 24, -24));
  assert.ok(Math.abs(m.vx * 60 - 24) < 4 && Math.abs(m.vy * 60 + 24) < 4, JSON.stringify(m));
});

test('a shower passing by is a miss, as is one moving away', () => {
  assert.equal(assess(movie(-20, 20, 30, 0)).state, 'miss');
  assert.equal(assess(movie(20, 0, 30, 0)).state, 'miss');
});

test('rain headed here wins over closer rain that will miss', () => {
  const a = assess([20, 10, 0].map(m => frame(T0 - m * MIN, [[-25 - m / 2, 0], [4 - m / 2, 14]])));
  assert.equal(a.state, 'approaching');
  assert.ok(a.dist > 18, `dist ${a.dist}`);
});

test('overhead rain, stationary rain, one frame, no frames and unrelated frames', () => {
  assert.equal(assess(movie(0, 0, 20, 0)).state, 'here');
  assert.equal(assess(movie(-15, 0, 0, 0)).state, 'nearby');
  const one = [frame(T0, [[-15, 0]])];
  assert.equal(S.stormMotion(one), null);
  assert.equal(assess(one).state, 'nearby');
  assert.equal(S.stormMotion([]), null);
  assert.equal(S.stormMotion([frame(T0 - 10 * MIN, [[50, 50]]), frame(T0, [[-40, -40]])]), null);
});

test('slow rain more than 90 minutes out gets no countdown', () => {
  const a = assess(movie(-30, 0, 12, 0));
  assert.equal(a.state, 'nearby');
  assert.equal(a.eta, undefined);
});

test('radar age is taken off the arrival time', () => {
  const frames = movie(-20, 0, 30, 0), m = S.stormMotion(frames);
  const fresh = S.stormAssess(frames.at(-1).dbz, m, 0), old = S.stormAssess(frames.at(-1).dbz, m, 6);
  assert.ok(Math.abs(fresh.eta - old.eta - 6) < 1e-6);
});

test('each mile is announced once; a jump says only the newest; pushes only at 10, 5, 1 and arrival', () => {
  const s = S.stormNewTalk(), said = [], pushed = [];
  let now = T0;
  s.lastSpoke = T0;
  for (const d of [24, 19, 14, 9.6, 9.4, 8.8, 5.6, 3.2, 3.3, 1.9, 0.9]) {
    const o = S.stormTalk(s, app(d), now += MIN);
    if (o.say) said.push(d);
    if (o.push) pushed.push(d);
  }
  assert.deepEqual(said, [19, 14, 9.6, 8.8, 5.6, 3.2, 1.9, 0.9]);
  assert.deepEqual(pushed, [9.6, 3.2, 0.9]);
  const o = S.stormTalk(s, here, now += MIN);
  assert.match(o.say, /Radar detects.*selected location/);
  assert.ok(o.push);
  assert.equal(S.stormTalk(s, here, now += MIN).say, null);
});

test('wording: umbrella inside 5 miles, singular mile, compass words', () => {
  const s = S.stormNewTalk();
  assert.match(S.stormTalk(s, app(4.8), T0).say, /5 miles away, in about 14 minutes, from the west\. Get your umbrella\./);
  assert.match(S.stormTalk(s, app(0.9), T0 + MIN).say, /1 mile away.*Get ready/);
});

test('a status is spoken every 15 minutes when nothing else was said', () => {
  const s = S.stormNewTalk();
  assert.match(S.stormTalk(s, clear, T0).say, /No rain detected on radar within 60 miles/);
  assert.equal(S.stormTalk(s, clear, T0 + 14 * MIN).say, null);
  assert.ok(S.stormTalk(s, clear, T0 + 15 * MIN).say);
});

test('a storm that turns away is announced after two readings; wobbling back sends no repeat push', () => {
  const s = S.stormNewTalk(), miss = { state: 'miss', dist: 7, bearing: 300, dbz: 30, mph: 20 };
  assert.ok(S.stormTalk(s, app(7.9), T0).push);
  assert.equal(S.stormTalk(s, miss, T0 + MIN).say, null);
  assert.match(S.stormTalk(s, miss, T0 + 2 * MIN).say, /likely to miss/);
  const back = S.stormTalk(s, app(7), T0 + 3 * MIN);
  assert.ok(back.say);
  assert.equal(back.push, false);
});

test('rain passing is announced after 10 dry minutes and ends after 30', () => {
  const s = S.stormNewTalk();
  let passedAt = null, endAt = null;
  S.stormTalk(s, here, T0);
  for (let m = 1; m <= 40 && !endAt; m++) {
    const o = S.stormTalk(s, clear, T0 + m * MIN);
    if (o.say && /no longer detects/.test(o.say)) passedAt = m;
    if (o.end) endAt = m;
  }
  assert.equal(passedAt, 10);
  assert.equal(endAt, 30);
});

test('a second shower after the first is tracked and pushed again', () => {
  const s = S.stormNewTalk();
  S.stormTalk(s, here, T0);
  for (let m = 1; m <= 20; m++) S.stormTalk(s, clear, T0 + m * MIN);
  const o = S.stormTalk(s, app(9), T0 + 21 * MIN);
  assert.ok(o.say && o.push);
  assert.equal(o.end, false);
  assert.match(S.stormTalk(s, here, T0 + 22 * MIN).say, /Radar detects/);
});

test('stale radar is said once, stops the countdown and does not count as dry time', () => {
  const s = S.stormNewTalk();
  S.stormTalk(s, here, T0);
  assert.match(S.stormTalk(s, clear, T0 + MIN, true).say, /not updating/);
  for (let m = 2; m <= 40; m++) assert.equal(S.stormTalk(s, app(2), T0 + m * MIN, true).say, null);
  const o = S.stormTalk(s, clear, T0 + 41 * MIN);
  assert.equal(o.end, false);
  assert.ok(!/no longer detects/.test(o.say || ''));
});

test('page wiring: button, panel, exit path, slow pulse and reduced motion', () => {
  assert.match(html, /id="stormBtn" onclick="toggleStormMode\(\)"/);
  assert.match(html, /id="ref-all"[^\n]*\n<button class="btn" id="stormTopBtn" onclick="toggleStormMode\(\)"/);
  assert.match(html, /ac\.resume\(\)\.catch\(/);
  assert.match(html, /const APP_VERSION='2\.3\.0'/);
  assert.match(html, /id="stormPanel"/);
  assert.match(html, /if\(!on\)\{stopRadarMonitor\(\);stopStormMode\(\)\}/);
  assert.match(html, /animation:stormPulse 2s/);
  assert.match(html, /prefers-reduced-motion:reduce\)\{\.storm-panel/);
});

// Page functions around a fake page, up to the radar's own Escape handler.
function page() {
  const from = html.indexOf('let storm=null;'), to = html.indexOf("document.addEventListener('keydown'", from);
  assert.ok(from >= 0 && to > from);
  const els = {}, calls = { push: [], full: [] };
  const ctx = {
    Math, Date, Promise, setTimeout, calls, els, notificationsEnabled: false, navigator: {}, window: {},
    document: { hidden: false, addEventListener() {}, getElementById: id => (els[id] ||= { dataset: {} }) },
    log() {}, sendPushover: (a, b) => calls.push.push(b), sendTelegram: b => calls.push.push(b),
    toggleRadarFullscreen: on => { calls.full.push(on); },
  };
  vm.createContext(ctx);
  vm.runInContext(html.slice(start, end) + html.slice(from, to), ctx);
  vm.runInContext("storm={voice:false,said:'real reading',frames:[],startTs:Date.now(),next:Date.now(),hint:''}", ctx);
  return ctx;
}

test('Test alert sends the messages but keeps the last real reading', () => {
  const ctx = page();
  vm.runInContext('testStormAlert()', ctx);
  assert.equal(vm.runInContext('storm.said', ctx), 'real reading');
  assert.equal(ctx.calls.push.length, 2);
});

test('the automatic shutdown stays visible on both buttons', () => {
  const ctx = page();
  vm.runInContext('stormHandle(storm,{say:null,push:false,end:true})', ctx);
  assert.deepEqual(ctx.calls.full, [false]);
  assert.match(ctx.els.stormBtn.textContent, /off: no radar rain/);
  assert.match(ctx.els.stormTopBtn.textContent, /off: no radar rain/);
});

test('a wake lock granted after Storm Mode ended is released', async () => {
  const ctx = page();
  let grant, released = false;
  ctx.navigator.wakeLock = { request: () => new Promise(r => { grant = r; }) };
  const pending = vm.runInContext('stormWake()', ctx);
  vm.runInContext('storm=null', ctx);
  grant({ release() { released = true; } });
  await pending;
  assert.ok(released);
});

test('rain remains the main readout when forecast hazards are active', () => {
  const ctx = page();
  vm.runInContext("storm.prefs={rain:true};storm.hazards=[{key:'wind'}];storm.a={state:'clear'};renderStorm()", ctx);
  assert.match(ctx.els.stormBig.textContent, /NO RAIN DETECTED/);
  vm.runInContext("storm.prefs.rain=false;renderStorm()", ctx);
  assert.match(ctx.els.stormBig.textContent, /WIND ALERT/);
});

test('changing location hides the old radar distance while the new scan loads', () => {
  const ctx = page();
  ctx.userLat = 34; ctx.userLon = -118;
  ctx.windDir = () => 'W';
  vm.runInContext("storm.lat=33;storm.lon=-117;storm.prefs={rain:true};storm.a={state:'nearby',dist:4,bearing:270,mph:null};renderStorm()", ctx);
  assert.match(ctx.els.stormBig.textContent, /UPDATING RADAR LOCATION/);
  assert.doesNotMatch(ctx.els.stormBig.textContent, /4/);
});

test('device location is requested only on demand and updates the dashboard', async () => {
  const ctx = page(), calls = [];
  ctx.navigator.geolocation = { getCurrentPosition(success, failure, options) {
    calls.push(options); success({ coords: { latitude: 33.123456, longitude: -117.123456, accuracy: 18.2 } });
  } };
  ctx.changeLocation = async (...args) => { calls.push(args); };
  vm.runInContext('stormTick=()=>{};stormUseDeviceLocation()', ctx);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls[0].enableHighAccuracy, true);
  assert.deepEqual(calls[1], ['33.12346', '-117.12346', 'Device location (accuracy ±19 m)']);
  assert.match(ctx.els.stormLocationStatus.textContent, /saved/);
});

test('Storm Mode displays the latest scan rather than looping older radar', () => {
  const ctx = page(), displayed = [];
  ctx.radarMap = {};
  ctx.setRadarTimeLabel = text => displayed.push(text);
  ctx.L = { imageOverlay(url) { displayed.push(url); return { addTo() { return { _url: url }; } }; } };
  vm.runInContext("storm.frames=[{t:Date.now()-600000,url:'old'},{t:Date.now(),url:'latest'}];storm.box={bounds:[]};stormLoop();stormLoop()", ctx);
  assert.equal(displayed[0], 'latest');
  assert.match(displayed.at(-1), /latest/);
  assert.equal(displayed.includes('old'), false);
});

test('device location denial and late callbacks do not change the dashboard', () => {
  const ctx = page(); let failure, success;
  ctx.navigator.geolocation = { getCurrentPosition(ok, bad) { success = ok; failure = bad; } };
  ctx.changeLocation = () => assert.fail('location must not be changed');
  vm.runInContext('stormUseDeviceLocation()', ctx);
  failure({ code: 1 });
  assert.match(ctx.els.stormLocationStatus.textContent, /permission denied/);
  vm.runInContext('storm=null', ctx);
  success({ coords: { latitude: 33, longitude: -117, accuracy: 20 } });
});

const pushes = dists => {
  const s = S.stormNewTalk();
  return dists.filter((d, i) => S.stormTalk(s, d === null ? clear : app(d), T0 + i * MIN).push);
};
test('a farther-out replacement shower gets its own messages; showers trading places do not repeat them', () => {
  assert.deepEqual(pushes([4, 15, 10, 5]), [4, 10, 5]);
  assert.deepEqual(pushes([4, null, 15, 14, 9.5, 4.5]), [4, 9.5, 4.5]);
  assert.deepEqual(pushes([4, 15, 4, 15, 4, 15, 4]), [4]);
});

test('time asleep or suspended does not count as dry', () => {
  const s = S.stormNewTalk();
  S.stormTalk(s, here, T0);
  const o = S.stormTalk(s, clear, T0 + 40 * MIN);
  assert.equal(o.end, false);
  assert.ok(!/no longer detects/.test(o.say || ''));
  let end = null;
  for (let m = 41; m <= 80 && !end; m++) if (S.stormTalk(s, clear, T0 + m * MIN).end) end = m;
  assert.equal(end, 70);
});

test('rain ending does not stop wind or other enabled hazard monitoring',()=>{
 const ctx=page();
 vm.runInContext("storm.prefs={rain:true,wind:true};stormHandle(storm,{say:null,push:false,end:true})",ctx);
 assert.deepEqual(ctx.calls.full,[]);
});
