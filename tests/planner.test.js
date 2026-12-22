// Offline unit tests for planner.js. Run: node tests/planner.test.js
const assert = require('assert');
const R = require('../planner.js');

assert.strictEqual(R.numDays(3600 * 15.9, 9), 2);
assert.strictEqual(R.numDays(3600 * 7, 7), 1);

// A straight 10-hour route east along 40N, 10 segments of 1 h / 100 km.
const coords = Array.from({ length: 11 }, (_, i) => [-100 + i * 1.17, 40]);
const cum = R.cumulative(Array(10).fill(3600), Array(10).fill(100000), 1);
assert.strictEqual(cum.T[10], 36000);

// Towns: one on the route near the midpoint, one big town slightly further, one far off.
const towns = [['Mid', 'NE', 40.0, -94.15, 0], ['Bigton', 'NE', 40.01, -93.0, 1], ['Faraway', 'KS', 39.0, -94.15, 1]];
const near = R.townsNearRoute(towns, coords, 8);
assert.deepStrictEqual(near.map(t => t.name).sort(), ['Bigton, NE', 'Mid, NE']);

// 2 days at 6 h max: the town at the exact midpoint wins over a big town 1 h past it.
let stops = R.chooseStops(near, cum.T, 2, 6 * 3600);
assert.strictEqual(stops.length, 1);
assert.strictEqual(stops[0].name, 'Mid, NE');
// Without Mid, the big town 1 h past the midpoint is still within the 6 h limit both days.
stops = R.chooseStops(near.filter(t => t.name !== 'Mid, NE'), cum.T, 2, 6 * 3600);
assert.strictEqual(stops[0].name, 'Bigton, NE');
// At 5 h max it would make day 1 run 6 h, so it is rejected and the night falls back.
stops = R.chooseStops(near.filter(t => t.name !== 'Mid, NE'), cum.T, 2, 5 * 3600);
assert.ok(stops[0].fallback);
// No towns at all: falls back to an even split point.
stops = R.chooseStops([], cum.T, 2, 6 * 3600);
assert.ok(stops[0].fallback && stops[0].idx === 5);

// Typed towns resolve from the list only when there is one clear match.
const list = [['Moab', 'UT', 38.57, -109.55, 1], ['St. Louis', 'MO', 38.6, -90.2, 1], ['Twin', 'OH', 1, 1, 0], ['Twin', 'OH', 2, 2, 0]];
assert.strictEqual(R.findTown(list, 'moab, utah').name, 'Moab, UT');
assert.strictEqual(R.findTown(list, 'Saint Louis, MO, USA').name, 'St. Louis, MO');
assert.strictEqual(R.findTown(list, 'Twin, OH'), null);
assert.strictEqual(R.findTown(list, 'Moab'), null);

// A town the traveller picked is used when it fits, and ignored when it does not.
stops = R.chooseStops(near, cum.T, 2, 6 * 3600, { 1: 'Bigton, NE' });
assert.ok(stops[0].name === 'Bigton, NE' && stops[0].pinned);
assert.deepStrictEqual(stops[0].alternatives.map(a => a.name), ['Mid, NE']);
stops = R.chooseStops(near, cum.T, 2, 5 * 3600, { 1: 'Bigton, NE' });
assert.ok(!stops[0].pinned && stops[0].name === 'Mid, NE');

// A town with nowhere to stay loses to one further from the even split.
stops = R.chooseStops(near.map(t => Object.assign({}, t, { beds: t.name === 'Mid, NE' ? 0 : 5 })), cum.T, 2, 6 * 3600);
assert.strictEqual(stops[0].name, 'Bigton, NE');

// Sanity warnings catch slow days, over-limit days and mismatched totals.
const day = (n, mi, h, extra) => ({ n, distance: mi * 1609.344, duration: h * 3600, to: Object.assign({ name: 'X', offKm: 0 }, extra) });
let w = R.sanityWarnings({ routeDistance: 600 * 1609.344, days: [day(1, 300, 5), day(2, 300, 5)] }, 9);
assert.deepStrictEqual(w, []);
w = R.sanityWarnings({ routeDistance: 600 * 1609.344, days: [day(1, 300, 10), day(2, 330, 5)] }, 9);
assert.ok(w.some(x => /over your 9-hour limit/.test(x)));
assert.ok(w.some(x => /averages 30 mph|add up to/.test(x)));
w = R.sanityWarnings({ routeDistance: 100 * 1609.344, days: [day(1, 100, 6)] }, 9);
assert.ok(w.some(x => /averages 17 mph/.test(x)));

assert.strictEqual(R.addDays('2026-12-31', 1), '2027-01-01');
assert.strictEqual(R.fmtDuration(26878), '7 h 28 m');
assert.strictEqual(R.esc('<a "x">'), '&lt;a &quot;x&quot;&gt;');
console.log('planner unit tests passed');
