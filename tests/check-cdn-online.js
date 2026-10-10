// Online check (not part of `node --test`, needs internet): downloads each CDN library the dashboard
// uses and confirms its integrity fingerprint still matches. Run: node tests/check-cdn-online.js
// Exit code 1 + the correct value for any mismatch; use with README "Troubleshooting".
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const html = fs.readFileSync(path.join(__dirname, '..', 'weather-dashboard', 'weather-dashboard.html'), 'utf8');
const tags = [...html.matchAll(/<(?:script|link)\b[^>]*\bintegrity="([^"]+)"[^>]*>/g)];

(async () => {
  let bad = 0;
  for (const [tag, integrity] of tags) {
    const url = (tag.match(/\b(?:src|href)="([^"]+)"/) || [])[1];
    const algo = integrity.split('-')[0];
    const res = await fetch(url);
    if (!res.ok) { console.log(`FAIL  ${url}\n      HTTP ${res.status}`); bad++; continue; }
    const actual = `${algo}-${crypto.createHash(algo).update(Buffer.from(await res.arrayBuffer())).digest('base64')}`;
    if (actual === integrity) console.log(`OK    ${url}`);
    else { console.log(`FAIL  ${url}\n      page has: ${integrity}\n      file is:  ${actual}`); bad++; }
  }
  console.log(bad ? `${bad} mismatch(es)` : `All ${tags.length} fingerprints match.`);
  process.exit(bad ? 1 : 0);
})();
