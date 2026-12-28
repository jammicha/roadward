// Keeps the answers a saved trip needs in a cache of its own, so the trip
// opens without a signal. The service worker only keeps the 200 newest
// answers; a saved trip's cache stays until the trip is deleted.
(function (root) { 'use strict';

var DATA = [
  'router.project-osrm.org',
  'nominatim.openstreetmap.org',
  'api.open-meteo.com',
  'raw.githubusercontent.com'
];
var seen = [];

function note(url) {
  if (typeof url !== 'string') return;
  for (var i = 0; i < DATA.length; i++) {
    if (url.indexOf('https://' + DATA[i] + '/') === 0 && seen.indexOf(url) === -1) {
      seen.push(url);
      return;
    }
  }
}

function start() {
  var nav = root.navigator;
  if (nav && nav.serviceWorker) {
    try {
      var p = nav.serviceWorker.register('sw.js');
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }
  if (root.PerformanceObserver) {
    var po = new root.PerformanceObserver(function (list) {
      var entries = list.getEntries();
      for (var i = 0; i < entries.length; i++) note(entries[i].name);
    });
    po.observe({ type: 'resource', buffered: true });
  }
}

function stripPace(list) {
  var out = [];
  for (var i = 0; i < list.length; i++) {
    var part = list[i];
    if (part === '' || part.indexOf('pace=') === 0) continue;
    out.push(part);
  }
  return out;
}

function sameTrip(a, b) {
  var pa = stripPace(String(a == null ? '' : a).replace(/^\?/, '').split('&'));
  var pb = stripPace(String(b == null ? '' : b).replace(/^\?/, '').split('&'));
  if (pa.length !== pb.length) return false;
  pa.sort();
  pb.sort();
  for (var i = 0; i < pa.length; i++) if (pa[i] !== pb[i]) return false;
  return true;
}

function wait(ms) {
  return new Promise(function (done) { root.setTimeout(done, ms); });
}

async function keep(id) {
  var nav = root.navigator;
  if (!root.caches || (nav && nav.onLine === false)) return false;
  var cache = await root.caches.open(id);
  var list = seen.slice();
  var missing = false;
  for (var i = 0; i < list.length; i++) {
    var url = list[i];
    var have = await cache.match(url, { ignoreVary: true });
    if (have) continue;
    var answer = await root.caches.match(url, { ignoreVary: true });
    if (!answer) {
      try { answer = await root.fetch(url); } catch (e) { answer = null; }
      if (url.indexOf('https://nominatim.openstreetmap.org/') === 0) await wait(1100);
    }
    if (answer && answer.ok) {
      try { await cache.put(url, answer.clone()); } catch (e) { missing = true; }
    } else {
      missing = true;
    }
  }
  return !missing;
}

async function forget(id) {
  if (!root.caches) return;
  try { await root.caches.delete(id); } catch (e) {}
}

var api = { start: start, note: note, sameTrip: sameTrip, keep: keep, forget: forget };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.RoadwardOffline = api;
})(typeof window !== 'undefined' ? window : this);