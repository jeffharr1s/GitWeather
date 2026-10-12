// Regression tests for the no-key NOAA/NWS forecast normalizer embedded in the dashboard.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'weather-dashboard', 'weather-dashboard.html'), 'utf8');
const start = html.indexOf('function nwsPrecipIn(');
const end = html.indexOf('\nfunction getIcon(', start);
assert.ok(start >= 0 && end > start, 'could not find NOAA/NWS normalizer in dashboard');
const nwsCode = html.slice(start, end);

const fixture = {
  hourly: {
    properties: {
    periods: [
      {
        startTime: '2026-10-12T09:00:00-07:00',
        temperature: 72,
        probabilityOfPrecipitation: { value: 20 },
        quantitativePrecipitation: { value: 2.54, unitCode: 'wmoUnit:mm' },
        relativeHumidity: { value: 55 },
        windSpeed: '10 mph',
        shortForecast: 'Chance Light Rain',
      },
      {
        startTime: '2026-10-12T10:00:00-07:00',
        temperature: 73,
        probabilityOfPrecipitation: { value: 60 },
        quantitativePrecipitation: { value: 12.7, unitCode: 'wmoUnit:mm' },
        relativeHumidity: { value: 58 },
        windSpeed: '12 mph',
        shortForecast: 'Light Rain',
      },
      {
        startTime: '2026-10-13T09:00:00-07:00',
        temperature: 68,
        probabilityOfPrecipitation: { value: 10 },
        quantitativePrecipitation: { value: 0, unitCode: 'wmoUnit:mm' },
        relativeHumidity: { value: 50 },
        windSpeed: '8 mph',
        shortForecast: 'Mostly Sunny',
      },
    ],
    },
  },
  grid: {
    properties: {
      quantitativePrecipitation: {
        uom: 'wmoUnit:mm',
        values: [
          { validTime: '2026-10-12T16:00:00Z/PT1H', value: 2.54 },
          { validTime: '2026-10-12T17:00:00Z/PT1H', value: 12.7 },
        ],
      },
    },
  },
};

function normalize() {
  const context = { fixture, getIcon: value => value.includes('Rain') ? '🌧️' : '☀️' };
  vm.createContext(context);
  vm.runInContext(`${nwsCode}\nresult = normNWS(fixture);`, context);
  return context.result;
}

test('NOAA/NWS normalizer maps hourly probability and millimeters to inches', () => {
  const result = normalize();
  assert.equal(result.source, 'NOAA/NWS');
  assert.equal(result.hourly.length, 3);
  assert.equal(result.hourly[0].precip, 20);
  assert.equal(result.hourly[0].precipAmt, 0.1);
  assert.equal(result.hourly[1].precipAmt, 0.5);
  assert.equal(result.hourly[0].wind, 10);
  assert.equal(result.daily[0].precip, 60);
  assert.equal(result.daily[0].precipAmt, 0.6);
});

test('NOAA/NWS is represented as a free provider in the dashboard', () => {
  assert.match(html, /API_COLORS=.*'NOAA\/NWS'/);
  assert.match(html, /fetchNWS\(userLat,userLon\)/);
  assert.match(html, /source:'NOAA\/NWS'/);
  assert.match(html, /nws:\{name:'NOAA\/NWS'.*requiresKey:false/);
});
