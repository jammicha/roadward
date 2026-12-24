// Live check of lodging, sights and swapping towns on the "Surprise me" trips, with the real services.
// Run: node tests/live-extras.js [first] [count]   (needs network; about 10 seconds a trip)
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const R = require('../planner.js');
const X = require('../extras.js');
const TOWNS = require('../towns-us.json');
const SIGHTS = JSON.parse(fs.readFileSync(path.join(__dirname, '../sights-us.json'), 'utf8'));
const realFetch = global.fetch;
global.fetch = (u, o = {}) => realFetch(u, { ...o, headers: { ...(o.headers || {}), 'User-Agent': 'roadward-live-check (github.com/jammicha/roadward)' } });

(async () => {
  const first = +(process.argv[2] || 0), trips = X.SURPRISES.slice(first, first + +(process.argv[3] || 99));
  const date = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  let failures = 0;
  for (const [from, to, hours] of trips) {
    try {
      const opts = { from, to, hours, date, pace: 'limit', stay: {}, towns: TOWNS, beds: (stop, coords) => X.countStays(stop, 'hotel', coords) };
      const p = await R.buildPlan(opts), sights = X.sightsNearRoute(SIGHTS, p.coords);
      console.log(`\n${from} -> ${to}: ${p.days.length} days, ${R.fmtMiles(p.routeDistance)} mi, states ${X.statesCrossed(p.coords, require('../states-us.json')).join(' ')}`);
      assert.deepStrictEqual(p.warnings.filter(w => !/off the route/.test(w)), [], 'unexpected warnings');
      let total = 0, lit = 0;
      for (const d of p.days) {
        const seen = X.pickSights(sights, p, d.n, '', 6);
        total += seen.length;
        console.log(`  day ${d.n} to ${d.to.name}, ${R.fmtDuration(d.duration)}: ${seen.map(s => `${s.title} [${s.kind}]`).join('; ')}`);
        const light = X.daylight(d, d.n === 1 ? p.startTz : p.days[d.n - 2].wx.tz, 0);
        if (light) lit++; else console.log('    no time zone came back, so no daylight line');
        if (d.n === p.days.length) continue;
        const stays = await X.lodging(d.to, 'hotel', p.coords);
        console.log(`    sleep: ${stays.length} places: ${stays.slice(0, 5).map(s => s.name).join('; ')}`);
        assert.ok(stays.length >= 3, `only ${stays.length} places to stay in ${d.to.name}`);
        const eats = await X.eats(d.to, d.date);
        console.log(`    dinner: ${eats.length} places: ${eats.slice(0, 4).map(x => `${x.name} (${x.food || '?'}${x.hours && x.hours.until ? ', until ' + x.hours.until : ''})`).join('; ')}`);
        assert.ok(eats.length >= 1, `nowhere to eat in ${d.to.name}`);
      }
      assert.ok(total >= 3 * p.days.length, `only ${total} sights over ${p.days.length} days`);
      assert.ok(lit || p.days.every(d => d.wx.error), 'no daylight on any day');
      const alt = p.days.length > 1 && p.stops[1].alternatives[0];
      if (alt) {
        const q = await R.buildPlan({ ...opts, stay: { 1: alt.name } });
        assert.strictEqual(q.stops[1].name, alt.name, 'the chosen town was not used');
        assert.strictEqual(q.days.length, p.days.length, 'changing the town added a day');
      }
    } catch (e) { failures++; console.error(`FAIL ${from} -> ${to}: ${e.message}`); }
  }
  if (process.env.CI) {  // photos are linked straight from Wikimedia, so make sure those links work
    const some = SIGHTS.filter(r => r[6]).filter((r, i, all) => i % Math.floor(all.length / 6) === 0);
    for (const r of some) {
      let res;
      for (let i = 0; i < 4 && (!res || res.status === 429); i++) {
        await new Promise(ok => setTimeout(ok, 2000 + 8000 * i));
        res = await fetch(X.photoUrl(r[6]));
      }
      if (!res.ok || !/^image\//.test(res.headers.get('content-type'))) { failures++; console.error(`FAIL photo for ${r[0]}: HTTP ${res.status} ${X.photoUrl(r[6])}`); }
    }
    console.log(`\nchecked ${some.length} photos`);
  }
  if (failures) { console.error(`\n${failures} checks failed`); process.exit(1); }
  console.log(`\nall checks passed on ${trips.length} trips`);
})();
