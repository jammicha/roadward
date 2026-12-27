// Live check of the planner against the real OSRM, Nominatim and Open-Meteo services.
// Run: node tests/live-check.js   (needs network; takes about 2 minutes)
// Reference hours are typical published drive times without traffic (approximate).
const assert = require('assert');
const R = require('../planner.js');
const TOWNS = require('../towns-us.json');
const realFetch = global.fetch;
global.fetch = (u, o = {}) => realFetch(u, { ...o, headers: { ...(o.headers || {}), 'User-Agent': 'roadward-live-check (github.com/jammicha/roadward)' } });

const CASES = [
  { from: 'Kansas City, MO', to: 'Salt Lake City, UT', hours: 9, refHours: 16.5, days: 2 },
  { from: 'Kansas City, MO', to: 'Salt Lake City, UT', hours: 7, refHours: 16.5, days: 3 },
  { from: 'Chicago, IL', to: 'Denver, CO', hours: 8, refHours: 14.25, days: 2 },
  { from: 'Atlanta, GA', to: 'Orlando, FL', hours: 4, refHours: 6.4, days: 2 },
  { from: 'Austin, TX', to: 'Marfa, TX', hours: 4, refHours: 6.6, days: 2 },
  { from: 'Denver, CO', to: 'Estes Park, CO', hours: 7, refHours: 1.5, days: 1 },
  // 10% over the limit: 16.5 / 1.1 = 15 h, which fits 2 days at 7.5 h.
  { from: 'Kansas City, MO', to: 'Salt Lake City, UT', hours: 7.5, pace: 'over10', refHours: 15, days: 2 },
];

(async () => {
  const date = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  let failures = 0;
  for (const c of CASES) {
    const label = `${c.from} -> ${c.to} @ ${c.hours} h/day`;
    try {
      const p = await R.buildPlan({ from: c.from, to: c.to, date, hours: c.hours, pace: c.pace, towns: TOWNS });
      const secs = p.days.reduce((a, d) => a + d.duration, 0), miles = p.days.reduce((a, d) => a + d.distance, 0) / 1609.344;
      const ratio = secs / 3600 / c.refHours;
      console.log(`${label}: ${p.days.length} days, ${Math.round(miles)} mi, ${(secs / 3600).toFixed(1)} h (ref ${c.refHours} h, x${ratio.toFixed(2)}) via ${p.stops.slice(1, -1).map(s => s.name).join(' / ') || 'no overnight'}`);
      assert.ok(ratio > 0.9 && ratio < 1.15, `total time ${(secs / 3600).toFixed(1)} h is not within -10%/+15% of ${c.refHours} h`);
      assert.strictEqual(p.days.length, c.days, `expected ${c.days} days`);
      assert.ok(Math.abs(miles * 1609.344 - p.routeDistance) < 1609, 'daily miles do not add up to the route');
      p.days.forEach(d => {
        const mph = (d.distance / 1609.344) / (d.duration / 3600);
        assert.ok(d.duration <= c.hours * 3600 * 1.01, `day ${d.n} is over the hour limit`);
        if (d.duration > 3600) assert.ok(mph > 40 && mph < (c.pace === 'over10' ? 85 : 75), `day ${d.n} averages ${mph.toFixed(0)} mph`);
      });
      p.stops.slice(1, -1).forEach(s => {
        assert.ok(!s.unnamed && !/^near |point on the route/.test(s.name), `night stop "${s.name}" is not a town`);
        assert.ok(s.offKm < 8, `${s.name} is ${s.offKm.toFixed(1)} km off the route`);
      });
      assert.ok(p.days.some(d => d.wx.high != null), 'no weather came back');
      assert.deepStrictEqual(p.warnings.filter(w => !/off the route/.test(w)), [], 'unexpected warnings');
    } catch (e) {
      failures++;
      console.error(`FAIL ${label}: ${e.message}`);
    }
  }
  for (const [from, to, days, expected] of [['Kansas City, MO', 'Salt Lake City, UT', 3, 3], ['Kansas City, MO', 'Salt Lake City, UT', 4, 4], ['New York, NY', 'Los Angeles, CA', 2, 5], ['Denver, CO', 'Estes Park, CO', 3, 1]]) {
    try {   // a chosen number of days
      const p = await R.buildPlan({ from, to, date, days, towns: TOWNS }), h = p.days.map(d => d.duration / 3600);
      console.log(`${from} -> ${to} in ${days} days: ${h.map((x, i) => `${x.toFixed(1)} h to ${p.days[i].to.name}`).join(', ')}. ${p.arrive.note}`);
      assert.strictEqual(p.arrive.day, expected);
      assert.strictEqual(!!p.arrive.note, days !== expected);
      assert.ok(Math.max(...h) < 1.35 * h.reduce((a, b) => a + b) / h.length, 'one day is much longer than the others');
      assert.ok(p.stops.slice(1, -1).every(s => !s.unnamed), 'a night has no town');
    } catch (e) {
      failures++;
      console.error(`FAIL ${from} -> ${to} in ${days} days: ${e.message}`);
    }
  }
  try {   // own stops, several nights and the drive home
    const p = await R.buildPlan({ from: 'Kansas City, MO', to: 'Moab, UT', date, hours: 7, towns: TOWNS, back: true, toNights: 3,
      via: [{ query: 'Denver, CO', nights: 2 }, { query: 'Leadville, CO', nights: 0 }, { query: 'Santa Fe, NM', nights: 1, home: true }] });
    console.log(`round trip: ${p.totalDays} days, ${p.days.map(d => `day ${d.dayNo} to ${d.to.name}`).join(', ')}`);
    const names = p.stops.map(s => s.name), denver = p.days.find(d => d.to.name === 'Denver, CO'), moab = p.days.find(d => d.to.name === 'Moab, UT');
    assert.ok(names[0] === 'Kansas City, MO' && names[names.length - 1] === 'Kansas City, MO');
    assert.ok(names.indexOf('Denver, CO') < names.indexOf('Moab, UT') && names.indexOf('Moab, UT') < names.indexOf('Santa Fe, NM'), 'stops are out of order');
    assert.deepStrictEqual([denver.free.length, moab.free.length], [1, 2]);
    assert.deepStrictEqual(moab.via.map(v => v.name), ['Leadville, CO']);
    p.days.forEach((d, i) => {
      assert.strictEqual(R.addDays(date, d.dayNo - 1), d.date);
      if (i) assert.strictEqual(d.dayNo, p.days[i - 1].dayNo + p.days[i - 1].to.nights);
      assert.ok(d.duration <= 7 * 3600 * 1.01, `day ${d.dayNo} is over the hour limit`);
    });
    assert.deepStrictEqual(p.warnings.filter(w => !/off the route/.test(w)), []);
  } catch (e) { failures++; console.error('FAIL round trip: ' + e.message); }
  if (failures) { console.error(`${failures} of ${CASES.length + 1} live checks failed`); process.exit(1); }
  console.log(`all ${CASES.length + 1} live checks passed`);
})();
