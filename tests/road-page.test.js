// Run: node tests/road-page.test.js   (runs the page's own functions with a made-up trip; Claude also tries it in a real browser)
const assert = require('assert'), fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const plan = read('plan.html'), ui = read('plan-ui.js');
const has = (s, t, why) => assert.ok(s.includes(t), why || 'missing: ' + t);
const i = plan.indexOf('<script src="road-weather.js"></script>');
assert.ok(i > 0 && i < plan.indexOf('src="plan-ui.js"'), 'plan.html: load road-weather.js before plan-ui.js');
has(read('sw.js'), "'road-weather.js'", 'sw.js: keep road-weather.js for use without a signal');
has(read('plan.css'), '.icy ul'); has(ui, 'Road = window.RoadwardRoad'); has(ui, "<div id=\"road' + n + '\"></div>"); has(ui, 'road: {}, roadKey: {}'); has(ui, 'var roadSeen = {};');
const cut = name => { const a = Math.max(ui.indexOf('  function ' + name + '('), ui.indexOf('  async function ' + name + '(')), b = ui.indexOf('\n  }\n', a); assert.ok(a >= 0 && b > a, 'plan-ui.js: no function ' + name); return ui.slice(a, b + 4); };

const Road = require('../road-weather.js'), Times = require('../day-times.js'), R = require('../planner.js');
const today = new Date().toISOString().slice(0, 10), towns = [['Alpha', 'KS', 39, -100, 0], ['Beta <b>', 'KS', 39, -98, 0], ['Far', 'TX', 30, -98, 0]];
const setup = (ahead, bad, ok = true, sights = []) => {
  const date = R.addDays(today, ahead), T = Array.from({ length: 9 }, (_, k) => k * 1800), coords = T.map((_, k) => [-100 + k / 4, 39]);   // 4 hours, Alpha to Beta, with a route point every half hour
  const trip = { plan: { T, coords, days: [{ n: 1, date, from: { idx: 0 }, to: { idx: 8 } }] }, road: {}, roadKey: {} }, box = { innerHTML: '' }, urls = [];
  const fetch = async u => { urls.push(u); const q = new URL(u).searchParams, t0 = Date.parse(q.get('start_date')) / 1000, time = Array.from({ length: 72 }, (_, k) => t0 + k * 3600);
    return { ok, json: async () => q.get('latitude').split(',').map((_, k) => ({ hourly: { time, temperature_2m: time.map(() => 50), precipitation_probability: time.map(() => 0), snowfall: time.map(() => bad(k) ? 1 : 0), wind_gusts_10m: time.map(() => 5), weather_code: time.map(() => 1) } })) }; };
  const state = { trip, roadSeen: {} }, loadSights = async () => { if (sights) return sights; throw new Error('no sights'); };
  const run = new Function('state', '$', 'fetch', 'Road', 'Times', 'R', 'e', 'loadSights', 'with (state) {' + cut('roadForecast') + cut('roadWeather') + 'return roadWeather; }')(
    state, id => { assert.strictEqual(id, 'road1'); return box; }, fetch, Road, Times, Object.assign({}, R, { loadTowns: async () => towns }), s => String(s).replace(/</g, '&lt;'), loadSights);
  const asked = (leave, stops = []) => ({ date, leave, fromTz: 'America/Phoenix', toTz: 'America/Phoenix', drive: 14400, breaksMin: 30, extraSec: 0, stops, sunset: null });
  return { run, asked, box, urls, state, date };
};
(async () => {
  let s = setup(2, k => true);   // a point every half hour
  await s.run(1, s.asked(480));
  assert.strictEqual(s.box.innerHTML, '<div class="icy"><strong>Weather on the road.</strong><ul><li>Snow around 8:00 AM MST near Alpha, KS, until about 12:00 PM MST near Beta &lt;b>, KS</li></ul>Leaving earlier or later can change this. Check again the morning you leave.</div>');
  assert.strictEqual(new URL(s.urls[0]).searchParams.get('start_date') + new URL(s.urls[0]).searchParams.get('end_date'), s.date + R.addDays(s.date, 2));
  await s.run(1, s.asked(615, [{ name: 'x', into: 3600, kind: 'break' }]));
  has(s.box.innerHTML, 'Snow around 10:30 AM MST near Alpha, KS, until about 3:00 PM MST near'); // 10:15 and 2:45, to the nearest half hour
  assert.strictEqual(s.urls.length, 1, 'another leaving time must not ask the service again');

  // an edit makes a new trip: a day that did not change reuses its answer, a day that did asks again
  const again = () => Object.assign({}, s.state.trip, { road: {}, roadKey: {} });
  s.state.trip = again(); await s.run(1, s.asked(480));
  has(s.box.innerHTML, 'Snow around 8:00 AM'); assert.strictEqual(s.urls.length, 1, 'the same day in an edited trip must not ask the service again');
  s.state.trip = again(); s.state.trip.plan = Object.assign({}, s.state.trip.plan, { days: [{ n: 1, date: s.date, from: { idx: 0 }, to: { idx: 6 } }] });
  await s.run(1, s.asked(480)); assert.strictEqual(s.urls.length, 2, 'a changed day needs its own forecast');
  s = setup(2, () => true, false); await s.run(1, s.asked(480)); s.state.trip = again(); await s.run(1, s.asked(480));
  assert.strictEqual(s.urls.length, 2, 'a failed answer must not be reused');

  s = setup(2, k => k === 0); await s.run(1, s.asked(480));
  has(s.box.innerHTML, '<li>Snow around 8:00 AM MST near Alpha, KS</li>', 'one place: no "until"');
  s = setup(2, () => false); await s.run(1, s.asked(480));
  assert.strictEqual(s.box.innerHTML, '<p class="muted">No snow, ice, storms, fog or strong wind in the forecast. We checked about every 15 minutes of driving and at the mountain passes on our list. Check again the morning you leave.</p>');
  // a pass is checked and named, even between the other points; without the sights the rest still works
  s = setup(2, k => k === 1, true, [['Icy <Pass>', 'Mountain pass', 39.01, -99.75, 50, '', '']]); await s.run(1, s.asked(480));
  has(s.box.innerHTML, '<li>Snow around 8:30 AM MST near Icy &lt;Pass></li>', 'name the pass, not the nearest town');
  // two places less than half an hour apart round to the same time: no "until"
  s = setup(2, k => k === 1 || k === 2, true, [['High Pass', 'Mountain pass', 39.01, -99.75, 50, '', '']]); s.state.trip.plan.T = [0, 1800, 2700, 5400, 7200, 9000, 10800, 12600, 14400]; await s.run(1, s.asked(465));
  has(s.box.innerHTML, '<ul><li>Snow around 8:30 AM MST near High Pass</li></ul>', 'same rounded time, so no "until": ' + s.box.innerHTML);
  s = setup(2, k => k === 0, true, null); await s.run(1, s.asked(480));
  has(s.box.innerHTML, '<li>Snow around 8:00 AM MST near Alpha, KS</li>');
  s = setup(2, () => true, false); await s.run(1, s.asked(480));
  assert.strictEqual(s.box.innerHTML, '<p class="muted">The forecast for the road did not load. Reload the page to try again.</p>');
  s = setup(14, () => false); await s.run(1, s.asked(480));
  assert.strictEqual(new URL(s.urls[0]).searchParams.get('end_date'), R.addDays(today, 15), 'the forecast ends 15 days from today');
  for (const ahead of [-1, 15]) { s = setup(ahead, () => true); await s.run(1, s.asked(480)); assert.deepStrictEqual([s.urls.length, s.box.innerHTML], [0, ''], 'no forecast for that date'); }

  s = setup(2, k => true);   // a slower, older call must not overwrite a newer one, or a new trip
  const old = s.run(1, s.asked(480)), now = s.run(1, s.asked(600)); await old; await now;
  has(s.box.innerHTML, '10:00 AM'); s = setup(2, k => true); const gone = s.run(1, s.asked(480)); s.state.trip = {}; await gone;
  assert.strictEqual(s.box.innerHTML, '');
  console.log('road page tests passed');
})().catch(e => { console.error(e.stack); process.exit(1); });
