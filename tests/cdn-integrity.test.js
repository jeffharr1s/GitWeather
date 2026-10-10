// Regression test: every library the dashboard loads from a CDN must carry an integrity fingerprint
// (SRI) and crossorigin="anonymous", so the browser refuses a tampered file. Offline: checks the tags
// exist and are well-formed, not that they match the live files (see tests/check-cdn-online.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

// GW_HTML lets you point the check at another copy of the page.
const html = fs.readFileSync(process.env.GW_HTML || path.join(__dirname, '..', 'weather-dashboard', 'weather-dashboard.html'), 'utf8');
const attr = (tag, name) => (tag.match(new RegExp(`\\b${name}="([^"]*)"`)) || [])[1];
const cdnTags = [
  ...html.matchAll(/<script\b[^>]*\bsrc="https?:\/\/[^"]+"[^>]*>/g),
  ...html.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="https?:\/\/[^"]+"[^>]*>/g),
].map(m => m[0]).filter(t => !/fonts\.googleapis\.com/.test(t)); // Google Fonts CSS varies per browser; SRI can't apply

test('found the expected CDN libraries', () => {
  const urls = cdnTags.map(t => attr(t, 'src') || attr(t, 'href'));
  for (const lib of ['chart.umd.js', 'leaflet.min.js', 'leaflet.min.css', 'satellite.min.js']) {
    assert.ok(urls.some(u => u.endsWith(lib)), `missing ${lib} in ${urls.join(', ')}`);
  }
});

for (const tag of cdnTags) {
  const url = attr(tag, 'src') || attr(tag, 'href');
  test(`has a valid integrity fingerprint: ${url}`, () => {
    assert.match(attr(tag, 'integrity') || '', /^sha(256|384|512)-[A-Za-z0-9+/]+={0,2}$/);
    assert.strictEqual(attr(tag, 'crossorigin'), 'anonymous');
    assert.match(url, /@?\d+\.\d+\.\d+/, 'URL must pin an exact version, or the fingerprint will break on upgrade');
  });
}
