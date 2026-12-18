// Roadward planner: splits a driving route into days, entirely in the browser.
// Data: Nominatim (geocoding), OSRM (routes), Open-Meteo (weather). No server, no account.
(function (root) {
  'use strict';

  var OSRM = 'https://router.project-osrm.org/route/v1/driving/';
  var NOMINATIM = 'https://nominatim.openstreetmap.org/';
  var METEO = 'https://api.open-meteo.com/v1/forecast';
  var FORECAST_DAYS = 16; // Open-Meteo serves 16 days of daily forecast

  // ---------- pure helpers (tested in node) ----------

  function numDays(totalSeconds, hoursPerDay) {
    if (!(hoursPerDay > 0)) throw new Error('hours per day must be positive');
    return Math.max(1, Math.ceil(totalSeconds / (hoursPerDay * 3600) - 1e-9));
  }

  // Given route coordinates [[lon,lat],...] and per-segment durations (seconds),
  // return the coordinates where each of the nDays-1 nights should fall, splitting
  // the driving time evenly.
  function splitPoints(coords, segDurations, nDays) {
    var n = Math.min(coords.length - 1, segDurations.length);
    var total = 0, i;
    for (i = 0; i < n; i++) total += segDurations[i];
    var points = [], cum = 0, k = 1;
    for (i = 0; i < n && k < nDays; i++) {
      cum += segDurations[i];
      while (k < nDays && cum >= (total * k) / nDays) {
        points.push({ lon: coords[i + 1][0], lat: coords[i + 1][1], atSeconds: cum });
        k++;
      }
    }
    return points;
  }

  function addDays(isoDate, days) {
    var d = new Date(isoDate + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function daysBetween(fromIso, toIso) {
    return Math.round((Date.parse(toIso + 'T00:00:00Z') - Date.parse(fromIso + 'T00:00:00Z')) / 86400000);
  }

  function fmtMiles(meters) { return Math.round(meters / 1609.344).toLocaleString('en-US'); }

  function fmtDuration(seconds) {
    var m = Math.round(seconds / 60), h = Math.floor(m / 60);
    m = m % 60;
    return h ? h + ' h ' + (m < 10 ? '0' : '') + m + ' m' : m + ' m';
  }

  function fmtDate(iso) {
    return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  }

  function placeName(addr) {
    if (!addr) return null;
    var town = addr.city || addr.town || addr.village || addr.hamlet || addr.municipality;
    var region = addr.state || addr.province || addr.region || addr.country;
    if (town) return region ? town + ', ' + region : town;
    if (addr.county) return 'near ' + addr.county + (region ? ', ' + region : '');
    return null;
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function osrmUrl(points, full) {
    var path = points.map(function (p) { return p.lon.toFixed(5) + ',' + p.lat.toFixed(5); }).join(';');
    return OSRM + path + (full ? '?overview=full&geometries=geojson&annotations=duration' : '?overview=false');
  }

  function meteoUrl(p, date) {
    return METEO + '?latitude=' + p.lat.toFixed(4) + '&longitude=' + p.lon.toFixed(4) +
      '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,snowfall_sum' +
      '&temperature_unit=fahrenheit&precipitation_unit=inch&timezone=auto&start_date=' + date + '&end_date=' + date;
  }

  // ---------- network ----------

  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var lastNominatim = 0;

  async function nominatim(path) {
    // Nominatim's usage policy allows at most one request per second.
    var wait = lastNominatim + 1100 - Date.now();
    if (wait > 0) await sleep(wait);
    lastNominatim = Date.now();
    var r = await fetch(NOMINATIM + path, { headers: { 'Accept-Language': 'en' } });
    if (!r.ok) throw new Error('Nominatim answered HTTP ' + r.status);
    return r.json();
  }

  async function geocode(query) {
    var res = await nominatim('search?format=jsonv2&limit=1&addressdetails=1&q=' + encodeURIComponent(query));
    if (!res.length) throw new Error('Could not find "' + query + '". Try adding a state, like "Moab, UT".');
    var r = res[0];
    return { lat: +r.lat, lon: +r.lon, name: placeName(r.address) || r.display_name.split(',').slice(0, 2).join(','), query: query };
  }

  async function nearestTown(p) {
    var r = await nominatim('reverse?format=jsonv2&zoom=10&addressdetails=1&lat=' + p.lat.toFixed(5) + '&lon=' + p.lon.toFixed(5));
    var name = r && placeName(r.address);
    if (!name) return { lat: p.lat, lon: p.lon, name: 'a point on the route (' + p.lat.toFixed(3) + ', ' + p.lon.toFixed(3) + ')', unnamed: true };
    return { lat: +r.lat, lon: +r.lon, name: name };
  }

  async function route(points, full) {
    var url = osrmUrl(points, full);
    var r = await fetch(url);
    var j = await r.json();
    if (j.code !== 'Ok') throw new Error('No drivable route found (' + (j.message || j.code) + ').');
    j.queryUrl = url;
    return j;
  }

  async function weather(p, date, today) {
    var ahead = daysBetween(today, date);
    if (ahead < 0 || ahead >= FORECAST_DAYS) return { unavailable: true, ahead: ahead };
    var url = meteoUrl(p, date);
    try {
      var r = await fetch(url);
      var j = await r.json();
      if (!j.daily) return { error: true, url: url };
      return {
        high: j.daily.temperature_2m_max[0], low: j.daily.temperature_2m_min[0],
        rain: j.daily.precipitation_probability_max[0], snow: j.daily.snowfall_sum[0], url: url
      };
    } catch (e) { return { error: true, url: url }; }
  }

  // ---------- plan ----------

  async function buildPlan(opts, progress) {
    progress = progress || function () {};
    var today = new Date().toISOString().slice(0, 10);
    progress('Finding ' + opts.from + '…');
    var start = await geocode(opts.from);
    progress('Finding ' + opts.to + '…');
    var end = await geocode(opts.to);
    progress('Getting the route…');
    var whole = await route([start, end], true);
    var r0 = whole.routes[0];
    var days = numDays(r0.duration, opts.hours);
    var stops = [];
    if (days > 1) {
      var segs = r0.legs[0].annotation.duration;
      var pts = splitPoints(r0.geometry.coordinates, segs, days);
      for (var i = 0; i < pts.length; i++) {
        progress('Finding a town for night ' + (i + 1) + '…');
        stops.push(await nearestTown(pts[i]));
      }
    }
    var all = [start].concat(stops, [end]);
    progress('Measuring each day…');
    var dayRoute = days > 1 ? await route(all, true) : whole;
    var legs = dayRoute.routes[0].legs;
    var out = { start: start, end: end, total: whole, today: today, days: [], geometry: dayRoute.routes[0].geometry, stops: all };
    for (var d = 0; d < days; d++) {
      var date = addDays(opts.date, d);
      var from = all[d], to = all[d + 1];
      progress('Weather for ' + to.name + '…');
      out.days.push({
        n: d + 1, date: date, from: from, to: to,
        distance: legs[d].distance, duration: legs[d].duration,
        query: osrmUrl([from, to], false),
        wx: await weather(to, date, today)
      });
    }
    return out;
  }

  var api = {
    numDays: numDays, splitPoints: splitPoints, addDays: addDays, daysBetween: daysBetween,
    fmtMiles: fmtMiles, fmtDuration: fmtDuration, fmtDate: fmtDate, placeName: placeName,
    esc: esc, osrmUrl: osrmUrl, meteoUrl: meteoUrl, buildPlan: buildPlan
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Roadward = api;
})(this);
