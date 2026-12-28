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

const setup = (geo, load) => {
  const el = { btn: { hidden: true, disabled: false, addEventListener: (t, fn) => { assert.strictEqual(t, 'click'); el.click = fn; } }, note: { textContent: '' }, input: { value: 'Old', dispatchEvent: ev => { el.event = [ev.type, ev.bubbles]; } } };
  H.start({ getElementById: id => ({ here: el.btn, 'here-note': el.note })[id], querySelector: q => { assert.strictEqual(q, 'input[name=from]'); return el.input; } }, geo, load);
  return el;
};
const tick = () => new Promise(setImmediate);
(async () => {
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
  console.log('here tests passed');
})().catch(e => { console.error(e.stack); process.exit(1); });
