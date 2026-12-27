// Run: node tests/road-weather.test.js
const assert = require('assert');
const W = require('../road-weather.js'), Times = require('../day-times.js');
const H = 3600;

// points: the start, then the first route point at least 15 minutes of driving after the last one taken, and always the end
const T = Array.from({ length: 41 }, (_, i) => 1000 + i * 600), coords = T.map((_, i) => [-100 + i / 10, 39 + i / 100]);   // a point every 10 minutes
let p = W.points(T, coords, 0, 12);
assert.deepStrictEqual(p.map(x => x.into), [0, 1200, 2400, 3600, 4800, 6000, 7200]);
assert.deepStrictEqual([p[1].lat.toFixed(2), p[1].lon.toFixed(2)], ['39.02', '-99.80']);
assert.deepStrictEqual(W.points(T, coords, 20, 25).map(x => x.into), [0, 1200, 2400, 3000], 'counted from the start of the day, and the end only once');
assert.deepStrictEqual(W.points(T, coords, 3, 5).map(x => x.into), [0, 1200]);

assert.deepStrictEqual(W.points(T.map((_, i) => i * 900), coords, 0, 2).map(x => x.into), [0, 900, 1800]);
// passes on the way are always checked, by name. No place is taken twice.
p = W.points(T, coords, 0, 6, [{ idx: 5, name: 'High Pass' }, { idx: 4, name: 'Low Pass' }]);
assert.deepStrictEqual(p.map(x => [x.into, x.name || '']), [[0, ''], [1200, ''], [2400, 'Low Pass'], [3000, 'High Pass'], [3600, '']]);
assert.deepStrictEqual([p[3].lat.toFixed(2), p[3].lon.toFixed(2)], ['39.05', '-99.50']);

// passes: sights of the kind "Mountain pass" within 3 km of the day's road, at the closest route point, in driving order
const km = require('../planner.js').km, sight = (name, kind, lat, lon) => [name, kind, lat, lon, 50, 'About it.', ''];
const rows = [sight('Late Pass', 'Mountain pass', 39.2, -98), sight('Fort', 'Fort', 39.05, -99.5), sight('Early Pass', 'Mountain pass', 39.07, -99.5), sight('Far Pass', 'Mountain pass', 39.09, -99.5), sight('Tomorrow Pass', 'Mountain pass', 39.35, -96.5)];
assert.deepStrictEqual(W.passes(rows, coords, 0, 30, km), [{ idx: 5, name: 'Early Pass' }, { idx: 20, name: 'Late Pass' }]);
assert.deepStrictEqual(W.passes(rows, coords, 30, 40, km), [{ idx: 35, name: 'Tomorrow Pass' }]);
assert.deepStrictEqual(W.passes([], coords, 0, 30, km), []);

const u = new URL(W.url([{ lat: 39.123, lon: -100.456 }, { lat: 40, lon: -101 }], '2027-01-05', '2027-01-07')), q = k => u.searchParams.get(k);
assert.strictEqual(u.origin + u.pathname, 'https://api.open-meteo.com/v1/forecast');
assert.deepStrictEqual([q('latitude'), q('longitude')], ['39.12,40.00', '-100.46,-101.00']);
assert.deepStrictEqual(q('hourly').split(',').sort(), ['precipitation_probability', 'snowfall', 'temperature_2m', 'weather_code', 'wind_gusts_10m']);
assert.deepStrictEqual([q('temperature_unit'), q('wind_speed_unit'), q('precipitation_unit'), q('timeformat'), q('timezone')], ['fahrenheit', 'mph', 'inch', 'unixtime', 'GMT']);
assert.deepStrictEqual([q('start_date'), q('end_date')], ['2027-01-05', '2027-01-07']);

// dangers: the service gives each hour's figures for the hour before it, so 9:20 reads the 10:00 entry and 9:00 the 9:00 entry
const t0 = Date.UTC(2027, 0, 5) / 1000, calm = { temp: 50, chance: 5, snow: 0, gust: 10, code: 1 };
const place = at => { const h = Array.from({ length: 24 }, (_, i) => ({ ...calm, ...(at && at[i]) })); return { hourly: { time: h.map((_, i) => t0 + i * H),
  temperature_2m: h.map(x => x.temp), precipitation_probability: h.map(x => x.chance), snowfall: h.map(x => x.snow), wind_gusts_10m: h.map(x => x.gust), weather_code: h.map(x => x.code) } }; };
const ms = h => (t0 + h * H) * 1000, all = x => Object.fromEntries(Array.from({ length: 24 }, (_, i) => [i, x]));
assert.deepStrictEqual(W.dangers([place({ 10: { snow: 0.3 } })], [ms(9 + 1 / 3)]), [{ kind: 'Snow', first: 0, last: 0 }]);
assert.deepStrictEqual(W.dangers([place({ 9: { snow: 0.3 } })], [ms(9)]), [{ kind: 'Snow', first: 0, last: 0 }]);
assert.deepStrictEqual(W.dangers([place({ 9: { snow: 0.3 } })], [ms(9 + 1 / 3)]), []);
// which kind, worst first
const kind = x => { const d = W.dangers([place(all(x))], [ms(5)]); return d.length ? d[0].kind : ''; };
[56, 57, 66, 67].forEach(code => assert.strictEqual(kind({ code, snow: 1 }), 'Freezing rain'));
assert.strictEqual(kind({ snow: 0.1, temp: 20, chance: 90 }), 'Snow');
assert.strictEqual(kind({ snow: 0.05, temp: 32, chance: 40 }), 'Snow or ice');
assert.strictEqual(kind({ temp: 32, chance: 39 }), ''); assert.strictEqual(kind({ temp: 33, chance: 90 }), '');
assert.strictEqual(kind({ code: 95, gust: 60 }), 'Thunderstorms'); assert.strictEqual(kind({ code: 99 }), 'Thunderstorms');
assert.strictEqual(kind({ code: 45, gust: 60 }), 'Fog'); assert.strictEqual(kind({ code: 48 }), 'Fog');
assert.strictEqual(kind({ gust: 45 }), 'Strong wind'); assert.strictEqual(kind({ gust: 44 }), '');
// the same kind at points in a row is one entry
const snow = place(all({ snow: 1 })), wind = place(all({ gust: 50 })), fine = place(), five = [1, 2, 3, 4, 5].map(ms);
assert.deepStrictEqual(W.dangers([fine, snow, snow, wind, snow], five), [{ kind: 'Snow', first: 1, last: 2 }, { kind: 'Strong wind', first: 3, last: 3 }, { kind: 'Snow', first: 4, last: 4 }]);
assert.deepStrictEqual(W.dangers([snow, fine, snow], five.slice(0, 3)).length, 2);
assert.deepStrictEqual(W.dangers(snow, [ms(5)]), [{ kind: 'Snow', first: 0, last: 0 }], 'for one place the service answers without a list');
// hours that are missing: never say the road is clear
const empty = place(all({ temp: null }));
assert.strictEqual(W.dangers([fine, fine], [ms(5), ms(30)]), null);
assert.strictEqual(W.dangers([fine, empty], [ms(5), ms(5)]), null);
assert.strictEqual(W.dangers([fine], [ms(5), ms(6)]), null);
assert.deepStrictEqual(W.dangers([snow, empty, snow], five.slice(0, 3)), [{ kind: 'Snow', first: 0, last: 0 }, { kind: 'Snow', first: 2, last: 2 }], 'but still warn about what is known');

// moments, in day-times.js: when you pass each point of the drive
const o = { date: '2027-01-05', leave: 480, fromTz: 'America/Chicago', toTz: 'America/Denver', drive: 6 * H, breaksMin: 30, extraSec: 1200, sunset: null,
  stops: [{ name: 'B', into: 4 * H, kind: 'break' }, { name: 'Fort', into: 3 * H, kind: 'stop' }, { name: 'A', into: 2 * H, kind: 'break' }] };
const at = Date.parse('2027-01-05T14:00:00Z'), min = 60000;   // 8:00 AM in Chicago
assert.deepStrictEqual(Times.moments(o, [0, 2 * H, 2.5 * H, 3 * H, 3.5 * H, 6 * H]).map(m => (m - at) / min), [0, 120, 165, 195, 290, 455]);
assert.deepStrictEqual(Times.moments({ ...o, stops: [], breaksMin: 45 }, [H]).map(m => (m - at) / min), [60]);
assert.strictEqual(Times.moments({ ...o, fromTz: null }, [0]), null);
console.log('road weather tests passed');
