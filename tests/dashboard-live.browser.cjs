const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = process.argv[2] || '.';
const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.end(fs.readFileSync(path.join(root, 'weather-dashboard/weather-dashboard.html')));
});
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch();
  try {
    for (const width of [1480, 375]) {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      await context.addInitScript(() => {
        localStorage.setItem('wk_lat', '33.7879');
        localStorage.setItem('wk_lon', '-117.8531');
      });
      const page = await context.newPage();
      const errors = [], consoleErrors = [], failed = [], cancelled = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
      page.on('requestfailed', r => {
        const failure={url:r.url().split('?')[0],reason:r.failure()?.errorText};
        if(failure.reason==='net::ERR_ABORTED'&&failure.url.includes('tilecache.rainviewer.com/'))cancelled.push(failure);
        else failed.push(failure);
      });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => typeof radarMap !== 'undefined' && radarMap, { timeout: 30000 });
      // Capture transports and mute audio; the data, map and user controls remain real.
      await page.evaluate(() => { stormSay = () => {}; stormPush = () => {}; });
      await page.locator('#stormTopBtn').click();
      await page.waitForFunction(() => storm?.hazardTs > 0 && storm?.airTs > 0, { timeout: 20000 });
      await page.locator('#stormPanel > details > summary').click();
      const windEnabled = await page.locator('#stormPref-wind').isChecked();
      const aqiEnabled = await page.locator('#stormPref-aqi').isChecked();
      const threshold = await page.locator('#stormThreshold-windMph').inputValue();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      const hazards = await page.locator('#stormHazards').innerText();
      await page.keyboard.press('Escape');
      const exited = await page.evaluate(() => storm === null);
      if (errors.length || consoleErrors.length || failed.length || overflow || !windEnabled || !aqiEnabled || threshold !== '10' || !exited) process.exitCode = 1;
      console.log(JSON.stringify({ width, errors, consoleErrors, failed, overflow, windEnabled, aqiEnabled, threshold, exited, cancelledTileRequests:cancelled.length, hazards }));
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
})().catch(e => { console.error(e); server.close(); process.exitCode = 1; });
