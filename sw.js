// Roadward service worker. The browser runs this apart from the page, and
// every request the page makes goes through here. It always asks the network
// first, so the site stays current, and uses the last copy when that fails.
'use strict';

var RECENT = 'rw-recent';
var KEEP = 200;
var SLOW = 6000;
var SHELL_CACHE = 'rw-shell';
var SHELL = [
  './',
  'index.html',
  'plan.html',
  'site.css',
  'plan.css',
  'days.js',
  'day-times.js',
  'road-weather.js',
  'planner.js',
  'extras.js',
  'packing.js',
  'plates.js',
  'towns-input.js',
  'here.js',
  'offline.js',
  'plan-ui.js',
  'towns-us.json',
  'states-us.json',
  'sights-us.json',
  'vendor/leaflet/leaflet.css',
  'vendor/leaflet/leaflet.js',
  'vendor/overpass/overpass-latin-wght-normal.woff2'
];
var DATA = [
  'router.project-osrm.org',
  'nominatim.openstreetmap.org',
  'api.open-meteo.com',
  'raw.githubusercontent.com'
];

function store(clone, own, url, request) {
  return caches.open(own ? SHELL_CACHE : RECENT).then(function (cache) {
    if (own) return cache.put(url.origin + url.pathname, clone);
    return cache.put(request, clone).then(function () {
      return cache.keys().then(function (keys) {
        var old = keys.slice(0, Math.max(0, keys.length - KEEP));
        return Promise.all(old.map(function (k) { return cache.delete(k); }));
      });
    });
  }).catch(function () {});
}

async function answer(ev, own) {
  var url = new URL(ev.request.url);
  var copy = await caches.match(ev.request, { ignoreVary: true, ignoreSearch: own });
  var net = fetch(ev.request);
  function keep(r, fallback) {
    if (!r.ok) return fallback;
    ev.waitUntil(store(r.clone(), own, url, ev.request));
    return r;
  }
  if (!copy) {
    var r = await net;
    if (r.ok) ev.waitUntil(store(r.clone(), own, url, ev.request));
    return r;
  }
  var timer = null;
  try {
    return await Promise.race([
      net.then(function (r) { return keep(r, copy); }, function () { return copy; }),
      new Promise(function (resolve) {
        timer = setTimeout(function () { resolve(copy); }, SLOW);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('install', function (ev) {
  self.skipWaiting();
  ev.waitUntil(caches.open(SHELL_CACHE).then(function (cache) {
    return cache.addAll(SHELL);
  }));
});

self.addEventListener('activate', function (ev) {
  ev.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', function (ev) {
  if (ev.request.method !== 'GET') return;
  var url = new URL(ev.request.url);
  var own = url.origin === location.origin &&
    url.pathname.indexOf(new URL('./', location).pathname) === 0;
  if (!own && DATA.indexOf(url.hostname) === -1) return;
  ev.respondWith(answer(ev, own));
});