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
  if (failures) { console.error(`${failures} of ${CASES.length} live checks failed`); process.exit(1); }
  console.log(`all ${CASES.length} live checks passed`);
})();
