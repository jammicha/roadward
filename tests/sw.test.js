// Run: node tests/sw.test.js   (runs sw.js with a pretend browser cache and network)
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), BASE = 'https://jammicha.github.io/roadward/';
const boxes = {}, on = {};
const res = (body, ok = true) => ({ body, ok, clone() { return res(body, ok); } });
const key = r => new URL(typeof r === 'string' ? r : r.url, BASE).href;
const find = (box, r, o = {}) => { const cut = u => o.ignoreSearch ? u.split('?')[0] : u, k = Object.keys(box).find(u => cut(u) === cut(key(r))); return k && box[k]; };
const open = async n => { const b = boxes[n] = boxes[n] || {}; return {
  addAll: async l => l.forEach(u => { b[key(u)] = res('first copy'); }), put: async (r, v) => { delete b[key(r)]; b[key(r)] = v; }, match: async (r, o) => find(b, r, o),
  keys: async () => Object.keys(b).map(url => ({ url })), // Town lookups vary by language, and a browser deletes such an answer only when given the stored request, not its address.
  delete: async r => !(typeof r === 'string' && /nominatim/.test(r)) && delete b[key(r)] }; };
let net, slow = false;
const self = { addEventListener: (n, f) => { on[n] = f; }, skipWaiting() {}, clients: { claim() {} } };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), { self, URL, Promise, console, location: new URL(BASE + 'sw.js'), fetch: r => net(r), clearTimeout() {},
  setTimeout: (f, ms) => { assert.strictEqual(ms, 6000); if (slow) setImmediate(f); return 1; },
  caches: { open, match: async (r, o) => { for (const n of Object.keys(boxes)) { const hit = find(boxes[n], r, o); if (hit) return hit; } } } });
const fire = async (name, request) => {
  let answer = null; const jobs = [];
  on[name]({ request, respondWith: p => { answer = p; }, waitUntil: p => jobs.push(p) });
  const out = answer && await answer; await new Promise(setImmediate); await Promise.all(jobs); return out;
};
const get = url => fire('fetch', { url, method: 'GET' });

(async () => {
  await fire('install'); await fire('activate');
  const shell = Object.keys(boxes['rw-shell']);
  assert.ok(shell.includes(BASE), "keep './', the home page");
  shell.filter(u => u !== BASE).forEach(u => assert.ok(fs.existsSync(path.join(ROOT, u.slice(BASE.length))), 'no such file: ' + u));
  for (const page of ['plan.html', 'index.html']) {
    const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
    const used = [...html.matchAll(/<script src="([^"]+)"|<link rel="stylesheet" href="([^"]+)"/g)].map(m => m[1] || m[2]);
    [page, ...used].forEach(f => assert.ok(shell.includes(BASE + f), 'not kept: ' + f));
  }
  ['towns-us.json', 'states-us.json', 'sights-us.json', 'offline.js', 'vendor/overpass/overpass-latin-wght-normal.woff2'].forEach(f => assert.ok(shell.includes(BASE + f), 'not kept: ' + f));

  net = async () => res('new');                                             // with a signal: always the newest
  assert.strictEqual((await get(BASE + 'plan.html?from=A&to=B')).body, 'new');
  assert.strictEqual(boxes['rw-shell'][BASE + 'plan.html'].body, 'new', 'the newest page is kept, without the part after ?');
  const api = 'https://router.project-osrm.org/route/v1/driving/1,2;3,4';
  assert.strictEqual((await get(api + '?steps=true')).body, 'new');
  assert.strictEqual(boxes['rw-recent'][api + '?steps=true'].body, 'new');

  net = async () => { throw new TypeError('Failed to fetch'); };            // without one: the last copy
  assert.strictEqual((await get(BASE + 'plan.html?from=C')).body, 'new');
  assert.strictEqual((await get(api + '?steps=true')).body, 'new');
  await assert.rejects(get(api + '?steps=false'), 'a different question has no copy');
  net = async () => res('busy', false);                                     // an error answer never replaces a copy
  assert.strictEqual((await get(api + '?steps=true')).body, 'new');
  assert.strictEqual(boxes['rw-recent'][api + '?steps=true'].body, 'new');
  assert.strictEqual((await get(api + '?other')).body, 'busy', 'with no copy, hand over the answer as it is');
  net = () => new Promise(() => {}); slow = true;                           // no answer in 6 seconds
  assert.strictEqual((await get(api + '?steps=true')).body, 'new');
  slow = false;

  net = async () => res('new');                                             // left alone
  assert.strictEqual(await get('https://tile.openstreetmap.org/1/2/3.png'), null);
  assert.strictEqual(await get('https://jammicha.github.io/other-site/'), null);
  assert.strictEqual(await fire('fetch', { url: BASE + 'x', method: 'POST' }), null);

  for (let i = 0; i < 230; i++) await get('https://api.open-meteo.com/v1/forecast?day=' + i);   // only the 200 newest stay
  const left = Object.keys(boxes['rw-recent']);
  assert.ok(left.length === 200 && left[199].endsWith('day=229') && !left.includes(api + '?steps=true'), 'rw-recent holds ' + left.length);
  for (let i = 0; i < 230; i++) await get('https://nominatim.openstreetmap.org/search?q=' + i);
  assert.strictEqual(Object.keys(boxes['rw-recent']).length, 200, 'old town lookups are never cleared: give cache.delete the stored request itself');
  console.log('sw tests passed');
})().catch(e => { console.error(e.stack); process.exit(1); });
