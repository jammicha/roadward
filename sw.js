// Lets Roadward open without a signal. Always asks the network first, so pages and data stay
// current, and falls back to the last copy. Trips someone saves get a cache of their own
// (filled by plan-ui.js), so they stay after the recent copies are cleared out.
'use strict';
var RECENT = 'rw-recent', KEEP = 200, SLOW = 6000;
var SHELL = ['./', 'index.html', 'plan.html', 'site.css', 'plan.css', 'planner.js', 'extras.js', 'packing.js', 'plates.js', 'towns-input.js', 'plan-ui.js',
  'towns-us.json', 'states-us.json', 'sights-us.json', 'vendor/leaflet/leaflet.css', 'vendor/leaflet/leaflet.js', 'vendor/overpass/overpass-latin-wght-normal.woff2'];
var DATA = ['router.project-osrm.org', 'nominatim.openstreetmap.org', 'api.open-meteo.com', 'raw.githubusercontent.com'];

self.addEventListener('install', function (ev) {
  self.skipWaiting();
  ev.waitUntil(caches.open('rw-shell').then(function (c) { return c.addAll(SHELL); }));
});
self.addEventListener('activate', function (ev) { ev.waitUntil(self.clients.claim()); });

function stored(req, own) { return caches.match(req, { ignoreVary: true, ignoreSearch: own }); }

async function trim() {
  var c = await caches.open(RECENT), keys = await c.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - KEEP)).map(function (k) { return c.delete(k); }));
}

async function answer(ev, own) {
  var req = ev.request, copy = await stored(req, own), timer;
  var live = fetch(req).then(function (r) {
    if (r.ok) {
      var keep = r.clone();
      ev.waitUntil(caches.open(own ? 'rw-shell' : RECENT).then(function (c) { return c.put(own ? req.url.split('?')[0] : req, keep); }).then(own ? null : trim).catch(function () { /* storage is full */ }));
    }
    return r;
  });
  if (!copy) return live;
  // With a copy at hand, a failing or very slow connection isn't worth waiting for.
  var slow = new Promise(function (ok) { timer = setTimeout(function () { ok(copy); }, SLOW); });
  return Promise.race([live.then(function (r) { return r.ok ? r : copy; }, function () { return copy; }), slow]).finally(function () { clearTimeout(timer); });
}

self.addEventListener('fetch', function (ev) {
  var url = new URL(ev.request.url), own = url.origin === location.origin && url.pathname.indexOf(new URL('./', location).pathname) === 0;
  if (ev.request.method === 'GET' && (own || DATA.indexOf(url.hostname) >= 0)) ev.respondWith(answer(ev, own));
});
