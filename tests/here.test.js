// Run: node tests/here.test.js   (step 1: "Use my location")
const assert = require('assert'), fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), has = (s, t, why) => assert.ok(s.includes(t), why || 'missing: ' + t);
const H = require('../here.js');
const towns = [['Near', 'KS', 39, -95, 0], ['Nearer', 'MO', 39.1, -94.6, 0], ['East', 'MO', 39.1, -94.2, 1], ['Far', 'TX', 31, -100, 1]];
assert.strictEqual(H.nearest(towns, 39.12, -94.62), 'Nearer, MO');
assert.strictEqual(H.nearest(towns, 39.01, -94.95), 'Near, KS');
assert.strictEqual(H.nearest(towns, 39.1, -94.42), 'Nearer, MO', 'a degree of longitude is shorter than a degree of latitude');
assert.strictEqual(H.nearest(towns, 39.1, -93.7), 'East, MO', '43 km away still counts');
assert.strictEqual(H.nearest(towns, 39.1, -93.5), '', 'a town 50 km away or more does not count');
assert.strictEqual(H.nearest([], 39, -95), '');

for (const page of ['plan.html', 'index.html']) {
  const s = read(page);
  has(s, '<div class="wide"><label>Start <input name="from" list="towns" required placeholder="Kansas City, MO" autocomplete="off"></label><button id="here" class="here" type="button" hidden>Use my location</button><small id="here-note" role="status"></small></div>', page + ': the start box and its button');
  const a = s.indexOf('<script src="here.js"></script>'); assert.ok(a > s.indexOf('<script src="planner.js"></script>') && s.indexOf('<script src="planner.js"></script>') > 0, page + ': load here.js after planner.js');
}
has(read('sw.js'), "'here.js'", 'sw.js: keep here.js for use without a signal'); has(read('site.css'), '.here {'); has(read('site.css'), '#here-note {'); has(read('site.css'), '[hidden] { display:none !important; }');
assert.ok(!/how long you like to drive/.test(read('index.html')), 'index.html: the text still asks how long you like to drive');

for (const page of ['plan.html', 'index.html']) has(read(page), '“Use my location” sends your position, rounded to about a mile, to Nominatim to find your town.', page + ': say what is sent');
for (const page of ['plan.html', 'index.html']) assert.ok(read(page).indexOf('“Use my location” sends') > read(page).indexOf('<footer'), page + ': say it in the footer, not in a tooltip');
has(read('here.js'), 'window.Roadward.cityAt');

const setup = (geo, load, city = async () => '') => {
  const el = { btn: { hidden: true, disabled: false, addEventListener: (t, fn) => { assert.strictEqual(t, 'click'); el.click = fn; } }, note: { textContent: '' }, input: { value: 'Old', dispatchEvent: ev => { el.event = [ev.type, ev.bubbles]; } } };
  H.start({ getElementById: id => ({ here: el.btn, 'here-note': el.note })[id], querySelector: q => { assert.strictEqual(q, 'input[name=from]'); return el.input; } }, geo, load, city);
  return el;
};
const tick = () => new Promise(setImmediate);
const asked = [], R = require('../planner.js');
(async () => {
  // planner.js, cityAt: the city someone is in, when it is on our list
  const real = globalThis.fetch, list = [['Kansas City', 'MO', 39.1, -94.58, 1], ['Westwood', 'KS', 39.04, -94.62, 0], ['St. Louis', 'MO', 38.6, -90.2, 1]];
  const answers = [{ city: 'Kansas City', state: 'Missouri', 'ISO3166-2-lvl4': 'US-MO', country_code: 'us' }, { county: 'Trego County', state: 'Kansas', 'ISO3166-2-lvl4': 'US-KS', country_code: 'us' }, undefined];
  globalThis.fetch = async u => { asked.push(new URL(u)); return { ok: true, status: 200, json: async () => ({ address: answers[asked.length - 1] }) }; };
  assert.strictEqual(await R.cityAt(list, 39.05123, -94.55987), 'Kansas City, MO');
  assert.deepStrictEqual(['lat', 'lon', 'zoom'].map(k => asked[0].searchParams.get(k)), ['39.05', '-94.56', '10'], 'send the position rounded to two decimals'); assert.ok(asked[0].pathname.endsWith('/reverse'));
  assert.strictEqual(await R.cityAt(list, 38.9, -99.9), '', 'a county is not a town'); assert.strictEqual(await R.cityAt(list, 38.9, -99.9), '', 'no address');
  globalThis.fetch = real;

  let ok, bad, opts; const geo = { getCurrentPosition: (a, b, c) => { ok = a; bad = b; opts = c; } };
  let el = setup(undefined, async () => towns); assert.ok(el.btn.hidden, 'a browser without locations keeps the button hidden');
  el = setup(geo, async () => towns); assert.ok(!el.btn.hidden && !ok, 'show the button, and ask for the location only after a press');
  el.click(); assert.ok(el.btn.disabled); assert.strictEqual(el.note.textContent, 'Finding the nearest town…'); assert.strictEqual(opts.timeout, 10000);
  ok({ coords: { latitude: 39.12, longitude: -94.62 } }); await tick();
  assert.deepStrictEqual([el.input.value, el.note.textContent, el.btn.disabled, el.event], ['Nearer, MO', '', false, ['change', true]]);
  el.click(); bad({ code: 1 }); await tick();
  assert.deepStrictEqual([el.input.value, el.note.textContent, el.btn.disabled], ['Nearer, MO', 'Your location is not available. Type your start instead.', false]);
  el.click(); ok({ coords: { latitude: 60, longitude: 0 } }); await tick();
  assert.deepStrictEqual([el.input.value, el.note.textContent, el.btn.disabled], ['Nearer, MO', 'There is no town near you on our list. Type your start instead.', false]);
  el = setup(geo, async () => { throw new Error('x'); }); el.click(); ok({ coords: { latitude: 39, longitude: -95 } }); await tick();
  assert.deepStrictEqual([el.input.value, el.note.textContent, el.btn.disabled], ['Old', 'The list of towns did not load. Type your start instead.', false]);
  // the city wins over the nearest town. Without an answer, the nearest town is used.
  const where = { coords: { latitude: 39.12, longitude: -94.62 } }, args = [];
  el = setup(geo, async () => towns, async (...a) => { args.push(a); return 'Kansas City, MO'; }); el.click(); ok(where); await tick();
  assert.deepStrictEqual([el.input.value, el.note.textContent, el.btn.disabled, args], ['Kansas City, MO', '', false, [[towns, 39.12, -94.62]]]);
  el = setup(geo, async () => towns, async () => { throw new Error('busy'); }); el.click(); ok(where); await tick(); assert.deepStrictEqual([el.input.value, el.note.textContent, el.btn.disabled], ['Nearer, MO', '', false]);
  el = setup(geo, async () => towns, async () => assert.fail('nowhere near a town: do not ask')); el.click(); ok({ coords: { latitude: 60, longitude: 0 } }); await tick(); assert.strictEqual(el.input.value, 'Old');
  const wait = globalThis.setTimeout; let limit = 0; globalThis.setTimeout = (fn, ms) => { limit = ms; return wait(fn, 0); };
  el = setup(geo, async () => towns, () => new Promise(() => {})); el.click(); ok(where); await new Promise(r => wait(r, 30)); globalThis.setTimeout = wait;
  assert.deepStrictEqual([el.input.value, limit], ['Nearer, MO', 5000], 'after 5 seconds without an answer, use the nearest town');
  console.log('here tests passed');
})().catch(e => { console.error(e.stack); process.exit(1); });
