const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'weather-dashboard', 'weather-dashboard.html'), 'utf8');
const start = html.indexOf('// --- event window helpers ---');
const end = html.indexOf('// --- end event window helpers ---');
const ctx = {};
vm.runInNewContext(html.slice(start, end) + '\nthis.H={eventWindow,whenPhrase,eventTimingText,unifySantaAna};', ctx);
const H = ctx.H;

test('eventWindow: none, now, later, gap bridging, runs past forecast', () => {
  assert.strictEqual(H.eventWindow([1, 2, 3], 25).state, 'none');
  const now = H.eventWindow([30, 30, 10, 10, 10], 25);
  assert.deepStrictEqual([now.state, now.startIdx, now.endIdx], ['now', 0, 1]);
  const later = H.eventWindow([0, 0, 30, 10, 30, 10, 10, 10], 25);
  assert.deepStrictEqual([later.state, later.startIdx, later.endIdx], ['later', 2, 4]);
  assert.strictEqual(H.eventWindow([0, 30, 30], 25).runsPastForecast, true);
});

test('whenPhrase gives day, clock and relative time', () => {
  const now = new Date(2026, 9, 16, 8, 44, 0);
  assert.strictEqual(H.whenPhrase(6, now), 'today at 2:00 PM (in about 5 hours)');
  assert.match(H.whenPhrase(1, now), /today at 9:00 AM \(in about 16 minutes\)/);
  assert.match(H.whenPhrase(20, now), /^tomorrow at 4:00 AM/);
  assert.match(H.whenPhrase(80, now), /^Monday, October 19/);
});

test('eventTimingText wording', () => {
  const now = new Date(2026, 9, 16, 8, 44, 0);
  assert.match(H.eventTimingText({ state: 'now', startIdx: 0, endIdx: 5, runsPastForecast: false }, 'High winds', now), /^High winds now, ending around today at 2:00 PM/);
  assert.match(H.eventTimingText({ state: 'later', startIdx: 2, endIdx: 5, runsPastForecast: false }, 'Rain', now), /^Rain starting today at 10:00 AM/);
  assert.strictEqual(H.eventTimingText({ state: 'none' }, 'Rain', now), '');
});

test('unifySantaAna combines surface and pressure gradient', () => {
  assert.strictEqual(H.unifySantaAna('none', -10.5), 'active');
  assert.strictEqual(H.unifySantaAna('none', -3), 'possible');
  assert.strictEqual(H.unifySantaAna('none', 1), 'none');
  assert.strictEqual(H.unifySantaAna('active', null), 'active');
  assert.strictEqual(H.unifySantaAna('possible', null), 'possible');
});
