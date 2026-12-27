// Run: node tests/days-plan.test.js   (made-up road and towns, no network)
const assert = require('assert');
const R = require('../planner.js');

// A straight road along latitude 39 from longitude -100 to -84, one hour of driving per degree, with a town every half degree.
const towns = [];
for (let i = 0; i <= 32; i++) towns.push([`Town${i}`, 'KS', 39, -100 + i / 2, 0]);
const town = lon => `Town${(lon + 100) * 2}, KS`;
const json = o => ({ ok: true, status: 200, json: async () => o });
global.fetch = async url => {
  if (/open-meteo/.test(url)) return json({ timezone: 'America/Chicago', daily: { time: [] } });
  assert.ok(/osrm/.test(url), 'unexpected request: ' + url);
  const pts = /driving\/([^?]+)/.exec(url)[1].split(';').map(p => +p.split(',')[0]), coords = [[pts[0], 39]], legs = [];
  for (let i = 1; i < pts.length; i++) {
    const steps = Math.round(Math.abs(pts[i] - pts[i - 1]) * 10), dir = Math.sign(pts[i] - pts[i - 1]);
    for (let s = 1; s <= steps; s++) coords.push([+(pts[i - 1] + dir * s / 10).toFixed(4), 39]);
    legs.push({ duration: steps * 360 / R.SPEED_FACTOR, distance: steps * 8600, annotation: { duration: Array(steps).fill(360 / R.SPEED_FACTOR), distance: Array(steps).fill(8600) } });
  }
  const total = k => legs.reduce((a, l) => a + l[k], 0);
  return json({ code: 'Ok', waypoints: pts.map(p => ({ location: [p, 39] })), routes: [{ duration: total('duration'), distance: total('distance'), geometry: { type: 'LineString', coordinates: coords }, legs }] });
};
const date = new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10);
const plan = o => R.buildPlan({ from: town(-100), to: town(-84), date, towns, ...o });
const hours = p => p.days.map(d => d.duration / 3600);

(async () => {
  let p = await plan({ days: 4 });                       // 16 hours in 4 days
  assert.strictEqual(p.totalDays, 4);
  assert.ok(Math.max(...hours(p)) < 5.3, 'the days are not evenly shared: ' + hours(p));
  assert.deepStrictEqual(p.arrive, { day: 4, least: 2, most: 10, note: '' });

  p = await plan({ days: 1 });                           // too few: the plan takes 2 and says why
  assert.strictEqual(p.arrive.day, 2);
  assert.ok(/^Getting there in 1 day would mean about 16 hours/.test(p.arrive.note));
  assert.deepStrictEqual(p.warnings.filter(w => /limit/.test(w)), []);

  p = await plan({ days: 5, via: [{ query: town(-92), nights: 2 }] });   // the extra night at the stop is one of the 5 days
  assert.deepStrictEqual([p.arrive.day, p.arrive.note, p.days.length], [5, '', 4]);

  p = await plan({ days: 3, back: true, toNights: 2 });  // 3 days there, 2 nights, and 3 days home
  assert.deepStrictEqual([p.arrive.day, p.days.length, p.totalDays], [3, 6, 7]);

  p = await plan({ hours: 9 });                          // old links with hours a day still work the same way
  assert.deepStrictEqual([p.totalDays, p.arrive.day, p.arrive.note], [2, 2, '']);
  p = await plan({});                                    // neither given: about 7 hours a day
  assert.strictEqual(p.totalDays, 3);
  console.log('days plan tests passed');
})().catch(e => { console.error(e.stack); process.exit(1); });
