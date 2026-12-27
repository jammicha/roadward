// Run: node tests/offline-page.test.js   (reads the page's files; Claude also tries it in a real browser without a signal)
const assert = require('assert'), fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const plan = read('plan.html'), home = read('index.html'), ui = read('plan-ui.js');
const at = (s, t, why) => { const i = s.indexOf(t); assert.ok(i >= 0, why || 'missing: ' + t); return i; };

assert.ok(at(plan, '<script src="offline.js"></script>') < at(plan, '<script src="plan-ui.js"></script>'), 'plan.html: load offline.js before plan-ui.js');
assert.ok(at(plan, '<p id="offline" class="icy" hidden><strong>You’re offline.</strong> Saved trips still open from this device. The weather and road closures may be out of date, and links to other sites won’t work.</p>') < at(plan, '<section id="saved"'), 'plan.html: the notice goes above the saved trips');
assert.ok(at(home, '<script src="offline.js"></script>') < at(home, '<script>window.RoadwardOffline.start();</script>'));

const cut = name => { const a = ui.indexOf('  function ' + name + '('), b = ui.indexOf('\n  }\n', a); assert.ok(a >= 0 && b > a, 'plan-ui.js: no function ' + name); return ui.slice(a, b + 4); };
const list = [{ id: 'rw-trip:x', url: '?from=A&hours=4&pace=limit' }];
const isSaved = (id, search) => new Function('tripKey', 'savedTrips', 'Offline', 'location', cut('isSaved') + '\nreturn isSaved();')(w => 'rw-' + w + ':' + id, () => list, { sameTrip: (a, b) => a.split(/[?&]/).sort().join() === b.split(/[?&]/).sort().join() }, { search });
assert.deepStrictEqual([isSaved('x', '?from=A&pace=limit&hours=4'), isSaved('x', '?from=A&pace=limit&hours=5'), isSaved('y', '?from=A&hours=4&pace=limit')], [true, false, false]);

// Pressing Save clears the trip's old copies first, then keeps the new ones.
(async () => {
  const done = [], btn = {}, store = {};
  const trip = { plan: { title: 'A to B', totalDays: 1, days: [{ date: '2027-01-01' }] } };
  const Offline = { forget: async id => { await null; done.push('forget ' + id); }, keep: async id => { done.push('keep ' + id); return true; }, sameTrip: (a, b) => a === b };
  new Function('trip', 'location', 'tripKey', 'savedTrips', 'store', 'setTimeout', 'showSaved', 'Offline', 'btn', cut('isSaved') + cut('saveTrip') + '\nsaveTrip(btn);')(
    trip, { search: '?from=A' }, w => 'rw-' + w + ':x', () => JSON.parse(store.t || '[]'), (k, v) => { store.t = v; }, () => {}, () => {}, Offline, btn);
  await new Promise(setImmediate);
  assert.strictEqual(btn.textContent, 'Saved');
  assert.deepStrictEqual(done, ['forget rw-trip:x', 'keep rw-trip:x']);

  at(ui, 'Offline = window.RoadwardOffline'); at(ui, 'Offline.start()');
  at(ui, 'Offline.forget(id)'); at(ui, "Offline.keep(tripKey('trip'))", 'run(): keep a saved trip again once its lists have loaded');
  assert.ok(/addEventListener\('online'/.test(ui) && /addEventListener\('offline'/.test(ui), 'show and hide the notice when the signal changes');
  at(ui, 'Saved in this browser only, and they open without a signal. Some phones clear them after a week without a visit, so keep the link from “Share this trip” too.');

  // Without a signal, a lookup neither waits its turn nor tries again.
  const R = require('../planner.js'); let asked = 0;
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true });
  global.fetch = async () => ({ ok: true, status: 200, json: async () => [] });
  let t = Date.now(); for (let i = 0; i < 5; i++) await R.nominatim('search?q=' + i);
  assert.ok(Date.now() - t < 500, 'planner.js: lookups still wait their turn without a signal');
  global.fetch = async () => { asked++; throw new TypeError('Failed to fetch'); };
  t = Date.now(); await assert.rejects(R.nominatim('search?q=x'));
  assert.ok(asked === 1 && Date.now() - t < 500, 'planner.js: tried again without a signal');
  console.log('offline page tests passed');
})().catch(e => { console.error(e.stack); process.exit(1); });
