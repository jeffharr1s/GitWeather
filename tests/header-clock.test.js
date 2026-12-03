// Header: live clock with the weekday and full date under it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'weather-dashboard', 'weather-dashboard.html'), 'utf8');
const start = html.indexOf('function updateHeaderClock(');
const end = html.indexOf('updateHeaderClock();setInterval', start);
assert.ok(start >= 0 && end > start, 'could not find updateHeaderClock');

test('the date shows weekday, month, day and year, and rolls over with the clock at midnight', () => {
  assert.ok(html.includes('id="headerClock"') && html.includes('id="headerDate"'));
  const els = { headerClock: {}, headerDate: {} };
  const ctx = { document: { getElementById: id => els[id] }, Date };
  vm.runInNewContext(html.slice(start, end), ctx);
  ctx.updateHeaderClock(new Date(2026, 11, 31, 23, 59, 59));
  assert.match(els.headerClock.textContent, /^11:59:59\sPM$/);
  assert.equal(els.headerDate.textContent, 'Thursday, December 31, 2026');
  ctx.updateHeaderClock(new Date(2027, 0, 1, 0, 0, 0));
  assert.match(els.headerClock.textContent, /^12:00:00\sAM$/);
  assert.equal(els.headerDate.textContent, 'Friday, January 1, 2027');
});
