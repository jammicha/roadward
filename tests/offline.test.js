// Run: node tests/offline.test.js   (offline.js with a pretend browser)
const assert = require('assert');
const boxes = {}, asked = [], waits = [], res = (body, ok = true) => ({ body, ok, clone() { return res(body, ok); } });
let observer, registered = '', watching;
global.window = {
  navigator: { onLine: true, serviceWorker: { register: async f => { registered = f; } } },
  PerformanceObserver: function (f) { observer = f; this.observe = o => { watching = o; }; },
  setTimeout: (f, ms) => { waits.push(ms); setImmediate(f); },
  fetch: async u => { asked.push(u); if (/broken/.test(u)) throw new TypeError('no'); return res('fetched', !/busy/.test(u)); },
  caches: {
    open: async n => { const b = boxes[n] = boxes[n] || {}; return { match: async (u, o) => { assert.ok(o && o.ignoreVary, 'match needs ignoreVary: true'); return b[u]; }, put: async (u, r) => { b[u] = r; } }; },
    match: async (u, o) => { assert.ok(o && o.ignoreVary, 'match needs ignoreVary: true'); for (const n in boxes) if (boxes[n][u]) return boxes[n][u]; },
    delete: async n => delete boxes[n]
  }
};
const O = require('../offline.js');

(async () => {
  assert.ok(O.sameTrip('?a=1&b=2', '?b=2&a=1'));
  assert.ok(O.sameTrip('a=1', '?a=1'));
  assert.ok(!O.sameTrip('?a=1&b=2', '?a=1&b=3'));
  assert.ok(!O.sameTrip('?a=1', '?a=1&see=x'));
  // trips saved before the pace setting went away still have it in their address
  assert.ok(O.sameTrip('?a=1&pace=limit&b=2', '?b=2&a=1') && O.sameTrip('?a=1', '?pace=over10&a=1') && O.sameTrip('?pace=limit', ''));
  assert.ok(!O.sameTrip('?a=1&pace=limit', '?a=2') && !O.sameTrip('?a=1&apace=2', '?a=1') && !O.sameTrip('?a=1&see=pace=x', '?a=1'));

  O.start();
  assert.strictEqual(registered, 'sw.js');
  assert.deepStrictEqual(watching, { type: 'resource', buffered: true });
  const route = 'https://router.project-osrm.org/route/1', town = 'https://nominatim.openstreetmap.org/search?q=1', wx = 'https://api.open-meteo.com/1', roads = 'https://raw.githubusercontent.com/closures.json';
  observer({ getEntries: () => [route, town, wx, roads, route, 'https://tile.openstreetmap.org/1.png', 'https://jammicha.github.io/roadward/plan.html'].map(name => ({ name })) });

  boxes['rw-recent'] = { [route]: res('recent route'), [wx]: res('recent weather') };
  assert.strictEqual(await O.keep('rw-trip:x'), true);
  assert.deepStrictEqual(Object.keys(boxes['rw-trip:x']).sort(), [route, town, wx, roads].sort());
  assert.strictEqual(boxes['rw-trip:x'][route].body, 'recent route');
  assert.deepStrictEqual(asked, [town, roads], 'only ask again for what has no copy, one at a time');
  assert.deepStrictEqual(waits, [1100], 'after asking nominatim, wait 1100 ms');
  assert.strictEqual(await O.keep('rw-trip:x'), true);
  assert.strictEqual(asked.length, 2, 'a second time, everything is there already');

  O.note('https://api.open-meteo.com/broken'); O.note('https://api.open-meteo.com/busy');
  assert.strictEqual(await O.keep('rw-trip:x'), false, 'false when something is missing');
  assert.strictEqual(Object.keys(boxes['rw-trip:x']).length, 4, 'a failed answer is never kept');
  await O.forget('rw-trip:x');
  assert.ok(!boxes['rw-trip:x'] && boxes['rw-recent']);

  window.navigator.onLine = false;
  assert.strictEqual(await O.keep('rw-trip:y'), false);
  assert.ok(!boxes['rw-trip:y'], 'without a signal, do nothing');
  window.navigator.onLine = true;
  delete window.caches; delete window.PerformanceObserver; delete window.navigator.serviceWorker;   // an old browser
  O.start();
  assert.strictEqual(await O.keep('rw-trip:z'), false);
  await O.forget('rw-trip:z');
  console.log('offline tests passed');
})().catch(e => { console.error(e.stack); process.exit(1); });
