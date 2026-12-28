// Roadward planner: splits a driving route into days, entirely in the browser.
// Data: Nominatim (geocoding), OSRM (routes), Open-Meteo (weather). No server, no account.
(function (root) {
  'use strict';

  var OSRM = 'https://router.project-osrm.org/route/v1/driving/';
  var NOMINATIM = 'https://nominatim.openstreetmap.org/';
  var METEO = 'https://api.open-meteo.com/v1/forecast';
  var WX_FIELDS = '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,snowfall_sum&temperature_unit=fahrenheit&precipitation_unit=inch&timezone=auto';
  var FORECAST_DAYS = 16; // Open-Meteo serves 16 days of daily forecast

  // ---------- pure helpers (tested in node) ----------

  // OSRM's public car profile drives at 80% of posted limits, so its times run long.
  // Checked Dec 21, 2026 on 9 US routes against typical published drive times: real
  // driving took 0.80-0.93 of OSRM's time (median about 0.83). 0.87 errs on the long side, so a day rarely runs over your limit.
  var SPEED_FACTOR = 0.87;
  var MAX_TOWN_KM = 8;      // a night's town must be within ~5 miles of the route

  var Days = typeof require === 'function' ? require('./days.js') : root.RoadwardDays;

  function numDays(totalSeconds, hoursPerDay) {
    if (!(hoursPerDay > 0)) throw new Error('hours per day must be positive');
    return Math.max(1, Math.ceil(totalSeconds / (hoursPerDay * 3600) - 1e-9));
  }

  // Cumulative time and distance at each route vertex (length n+1).
  function cumulative(segDur, segDist, factor) {
    var T = [0], D = [0];
    for (var i = 0; i < segDur.length; i++) {
      T.push(T[i] + segDur[i] * factor);
      D.push(D[i] + segDist[i]);
    }
    return { T: T, D: D };
  }

  function km(lat1, lon1, lat2, lon2) {
    var p = Math.PI / 180, a = Math.sin((lat2 - lat1) * p / 2), b = Math.sin((lon2 - lon1) * p / 2);
    return 12742 * Math.asin(Math.sqrt(a * a + Math.cos(lat1 * p) * Math.cos(lat2 * p) * b * b));
  }

  // Towns ([name, state, lat, lon, big]) within maxKm of the route, each with the
  // index of its nearest route vertex and its distance off the route.
  function townsNearRoute(towns, coords, maxKm) {
    var cell = 0.1, grid = {};
    towns.forEach(function (t) {
      var key = Math.floor(t[2] / cell) + ':' + Math.floor(t[3] / cell);
      (grid[key] = grid[key] || []).push(t);
    });
    var best = new Map(), last = null;
    var dLat = maxKm / 110; // degrees; a degree of latitude is about 111 km
    for (var i = 0; i < coords.length; i++) {
      var lon = coords[i][0], lat = coords[i][1];
      if (last && km(lat, lon, last[1], last[0]) < 1 && i !== coords.length - 1) continue;
      last = coords[i];
      var dLon = dLat / Math.max(0.2, Math.cos(lat * Math.PI / 180));
      var r0 = Math.floor((lat - dLat) / cell), r1 = Math.floor((lat + dLat) / cell);
      var c0 = Math.floor((lon - dLon) / cell), c1 = Math.floor((lon + dLon) / cell);
      for (var r = r0; r <= r1; r++) for (var c = c0; c <= c1; c++) {
        var list = grid[r + ':' + c];
        if (!list) continue;
        for (var j = 0; j < list.length; j++) {
          var t = list[j], d = km(lat, lon, t[2], t[3]);
          if (d > maxKm) continue;
          var prev = best.get(t);
          if (!prev || d < prev.offKm) best.set(t, { name: t[0] + ', ' + t[1], lat: t[2], lon: t[3], big: !!t[4], idx: i, offKm: d });
        }
      }
    }
    return Array.from(best.values());
  }

  // Pick one town per night. Each day must stay within the hour limit and leave the
  // rest of the trip doable in the remaining days; among those, prefer the town
  // closest to an even split, then bigger towns (more likely to have lodging),
  // then towns right on the route. A night with no listed town gets an even split
  // point instead, marked fallback, for the caller to name.
  // pins maps a night number to a town the traveller chose; it is used when it fits.
  // Every returned stop carries the other towns that would also have worked that night.
  function chooseStops(cands, T, days, limitSec, pins) {
    var total = T[T.length - 1], prevT = 0, stops = [];
    for (var k = 1; k < days; k++) {
      var left = days - k + 1, target = prevT + (total - prevT) / left, best = null, bestScore = Infinity, fits = [];
      for (var i = 0; i < cands.length; i++) {
        var c = cands[i], t = T[c.idx];
        if (t <= prevT + 0.25 * (total - prevT) / left) continue;
        if (t - prevT > limitSec * 1.001) continue;
        if (total - t > (days - k) * limitSec * 1.001) continue;
        var score = Math.abs(t - target) / 60 - (c.big ? 30 : 0) + c.offKm * 3 + bedsPenalty(c.beds);
        fits.push({ c: c, score: score });
        if (score < bestScore) { bestScore = score; best = c; }
      }
      var pin = pins && pins[k] && fits.filter(function (f) { return f.c.name === pins[k]; })[0];
      if (pin) best = pin.c;
      if (!best) best = { fallback: true, idx: splitIndex(T, prevT, 1 / left), offKm: 0 };
      stops.push(Object.assign({}, best, { pinned: !!pin, alternatives: alternatives(fits, best, T, prevT) }));
      prevT = T[best.idx];
    }
    return stops;
  }

  // Minutes of detour from the ideal split that a town with few places to stay is worth.
  // beds is how many places to stay a live lookup found; towns not looked up yet are neutral.
  function bedsPenalty(beds) {
    if (beds == null) return 0;
    return beds === 0 ? 240 : beds < 3 ? 60 : beds < 5 ? 15 : 0;
  }

  // Up to 8 other towns for a night, in driving order, at least 10 minutes apart.
  function alternatives(fits, best, T, prevT) {
    var out = [];
    fits.filter(function (f) { return f.c.beds !== 0; }).sort(function (a, b) { return (b.c.big - a.c.big) || (a.score - b.score); }).forEach(function (f) {
      if (out.length >= 8 || Math.abs(T[f.c.idx] - T[best.idx]) < 600) return;
      if (out.some(function (o) { return Math.abs(T[o.idx] - T[f.c.idx]) < 600; })) return;
      out.push(f.c);
    });
    return out.sort(function (a, b) { return a.idx - b.idx; }).map(function (c) {
      return { name: c.name, idx: c.idx, drive: T[c.idx] - prevT };
    });
  }

  // Index along the route where an even split of the remaining time falls.
  function splitIndex(T, fromT, fraction) {
    var total = T[T.length - 1], target = fromT + (total - fromT) * fraction;
    for (var i = 0; i < T.length; i++) if (T[i] >= target) return i;
    return T.length - 1;
  }

  // Plausibility checks; each returns a sentence a traveller can act on.
  function sanityWarnings(plan, hours) {
    var w = [];
    plan.days.forEach(function (d) {
      var no = d.dayNo || d.n;
      var mph = (d.distance / 1609.344) / (d.duration / 3600);
      if (d.duration > hours * 3600 * 1.05) w.push('Day ' + no + ' runs ' + fmtDuration(d.duration) + ', over your ' + hours + '-hour limit.');
      if (d.duration > 1200 && (mph < 25 || mph > 80)) w.push('Day ' + no + ' averages ' + Math.round(mph) + ' mph, which looks wrong. Check the route before relying on it.');
      if (d.to.offKm > 5) w.push(d.to.name + ' is about ' + Math.round(d.to.offKm / 1.609) + ' mi off the route; allow a few extra minutes to reach it.');
      if (d.to.unnamed && d.n < plan.days.length) w.push('No town was found at the end of day ' + no + ' (' + d.to.name + '). Check the map for the nearest place to stay.');
    });
    var sum = plan.days.reduce(function (a, d) { return a + d.distance; }, 0);
    var direct = plan.routeDistance;
    if (direct && Math.abs(sum - direct) / direct > 0.03) w.push('The daily drives add up to ' + fmtMiles(sum) + ' mi but the route is ' + fmtMiles(direct) + ' mi.');
    return w;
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

  function osrmUrl(points, full, steps) {
    var path = points.map(function (p) { return p.lon.toFixed(5) + ',' + p.lat.toFixed(5); }).join(';');
    return OSRM + path + (full ? '?overview=full&geometries=geojson&annotations=duration,distance' : '?overview=false' + (steps ? '&steps=true' : ''));
  }

  function googleUrl(points) {
    var f = function (p) { return p.lat.toFixed(5) + ',' + p.lon.toFixed(5); };
    var u = 'https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=' + f(points[0]) + '&destination=' + f(points[points.length - 1]);
    if (points.length > 2) u += '&waypoints=' + encodeURIComponent(points.slice(1, -1).map(f).join('|'));
    return u;
  }

  function meteoUrl(p, date) {
    return METEO + '?latitude=' + p.lat.toFixed(4) + '&longitude=' + p.lon.toFixed(4) +
      WX_FIELDS + '&start_date=' + date + '&end_date=' + date;
  }

  // ---------- network ----------

  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var lastNominatim = 0;

  // One request at a time, in the order asked.
  var queue = Promise.resolve();
  function nominatim(path) {
    var mine = queue.then(function () { return askNominatim(path); });
    queue = mine.catch(function () { /* the caller hears about it */ });
    return mine;
  }

  async function askNominatim(path) {
    // Nominatim keeps answers for everyone, and one first asked for by a script (our own checks, say) is kept without
    // the header browsers insist on. An address only this page uses keeps those copies out of the way.
    if (typeof window !== 'undefined') path += '&from=roadward';
    var off = typeof navigator !== 'undefined' && navigator.onLine === false;
    // Nominatim's usage policy allows at most one request per second.
    if (!off) {
      var wait = lastNominatim + 1100 - Date.now();
      if (wait > 0) await sleep(wait);
    }
    lastNominatim = Date.now();
    var r = null;
    for (var attempt = 0; attempt < 3; attempt++) {
      if (attempt) await sleep(2500 * attempt);
      // When the service is busy its answer often can't be read by a page, so fetch fails outright.
      try { r = await fetch(NOMINATIM + path, { headers: { 'Accept-Language': 'en' } }); } catch (e) { r = null; }
      lastNominatim = Date.now();
      // Without a signal a failed lookup is not worth waiting for, so don't try again.
      if (!r) { if (off) break; continue; }
      if (r.status !== 429 && r.status < 500) break;
    }
    if (!r || r.status === 429 || r.status === 629) throw new Error('The free place-lookup service is busy. Please try again in a minute.');
    if (!r.ok) throw new Error('Nominatim answered HTTP ' + r.status);
    return r.json();
  }

  // Changing one night's town re-plans the trip; remembered answers keep that instant.
  var memo = {};
  function remember(key, make) {
    if (!memo[key]) memo[key] = make().catch(function (e) { delete memo[key]; throw e; });
    return memo[key];
  }

  var STATES = { alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT', delaware: 'DE',
    'district of columbia': 'DC', florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY',
    louisiana: 'LA', maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO', montana: 'MT',
    nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND',
    ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX',
    utah: 'UT', vermont: 'VT', virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY', alberta: 'AB', 'british columbia': 'BC',
    manitoba: 'MB', 'new brunswick': 'NB', 'nova scotia': 'NS', ontario: 'ON', quebec: 'QC', saskatchewan: 'SK' };

  // "Moab, UT" or "Moab, Utah" from the town list, without asking the lookup service.
  // Null unless exactly one town (or one well-known town) fits, so odd input still gets a real lookup.
  function findTown(towns, query) {
    var m = /^\s*([^,]+?)\s*,\s*([^,]+?)\s*(?:,\s*(?:USA?|Canada)\s*)?$/i.exec(query);
    if (!m) return null;
    var name = m[1].toLowerCase().replace(/^saint /, 'st. '), st = STATES[m[2].toLowerCase()] || m[2].toUpperCase();
    var hits = towns.filter(function (t) { return t[1] === st && t[0].toLowerCase().replace(/^saint /, 'st. ') === name; });
    if (hits.length > 1) hits = hits.filter(function (t) { return t[4]; });
    return hits.length === 1 ? { lat: hits[0][2], lon: hits[0][3], name: hits[0][0] + ', ' + hits[0][1], query: query } : null;
  }

  function geocode(query) { return remember('geo:' + query.toLowerCase(), function () { return geocodeNow(query); }); }

  async function geocodeNow(query) {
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

  // The city someone is in, when it is on our list: ask Nominatim for the address at that point,
  // and keep it only when it names one of the towns we know. The position is rounded to two
  // decimals (about a mile) so an exact location is never sent.
  async function cityAt(towns, lat, lon) {
    var r = await nominatim('reverse?format=jsonv2&zoom=10&addressdetails=1&lat=' + lat.toFixed(2) + '&lon=' + lon.toFixed(2));
    var name = r && placeName(r.address);
    var t = name && findTown(towns, name);
    return t ? t.name : '';
  }

  function route(points, full, steps) {
    var url = osrmUrl(points, full, steps);
    return remember('route:' + url, function () { return routeNow(url); });
  }

  async function routeNow(url) {
    var r = await fetch(url);
    var j = await r.json();
    if (j.code !== 'Ok') throw new Error('No drivable route found (' + (j.message || j.code) + ').');
    j.queryUrl = url;
    return j;
  }

  // A weather request that hangs must not hold up the whole plan.
  function quickFetch(url) { return fetch(url, AbortSignal.timeout ? { signal: AbortSignal.timeout(5000) } : {}); }

  // The whole 16-day forecast for a place, asked for once, so changing a trip doesn't ask again.
  function forecast(p) {
    var url = METEO + '?latitude=' + p.lat.toFixed(4) + '&longitude=' + p.lon.toFixed(4) + WX_FIELDS + '&forecast_days=' + FORECAST_DAYS;
    return remember('wx:' + url, async function () {
      for (var attempt = 0; attempt < 3; attempt++) {
        if (attempt) await sleep(1000 * attempt);  // retry: the free API sometimes drops a request
        var r = null, j = null;
        try { r = await quickFetch(url); j = await r.json(); } catch (e) { /* try again */ }
        if (j && j.daily) return j;
        if (r && r.status === 429) break;   // over the service's limit: asking again only makes it worse
      }
      throw new Error('no forecast');
    });
  }

  async function weather(p, date, today) {
    var ahead = daysBetween(today, date), url = meteoUrl(p, date), j;
    if (ahead < 0 || ahead >= FORECAST_DAYS) return { unavailable: true, ahead: ahead, tz: await timezone(p) };
    try { j = await forecast(p); } catch (e) { return { error: true, url: url, tz: await timezone(p) }; }
    var i = j.daily.time.indexOf(date), day = function (k) { return j.daily[k][i]; };
    if (i < 0 || day('temperature_2m_max') == null || day('temperature_2m_min') == null) return { unavailable: true, ahead: ahead, tz: j.timezone };
    return { high: day('temperature_2m_max'), low: day('temperature_2m_min'), rain: day('precipitation_probability_max'), snow: day('snowfall_sum'), tz: j.timezone, url: url };
  }

  // The IANA time zone at a place, or null. Used for local leave-by times.
  function timezone(p) {
    var url = METEO + '?latitude=' + p.lat.toFixed(2) + '&longitude=' + p.lon.toFixed(2) + '&daily=sunset&forecast_days=1&timezone=auto';
    return remember('tz:' + url, async function () {
      for (var attempt = 0; attempt < 3; attempt++) {
        if (attempt) await sleep(1000 * attempt);  // retry: the free API sometimes drops a request
        var r = null;
        try { r = await quickFetch(url); var tz = (await r.json()).timezone; if (tz) return tz; } catch (e) { /* try again */ }
        if (r && r.status === 429) break;
      }
      throw new Error('no time zone');   // not remembered, so the next plan asks again
    }).catch(function () { return null; });
  }

  // ---------- plan ----------

  var townsCache = null;
  async function loadTowns(opts) {
    if (opts.towns) return opts.towns;
    if (!townsCache) townsCache = fetch(opts.townsUrl || 'towns-us.json').then(function (r) { return r.json(); }).catch(function () { return []; });
    return townsCache;
  }

  // One stretch of the route between two places the traveller asked to sleep (or the ends of the
  // trip). Returns its overnight picks with idx counted from the start of the whole route.
  // n0 is how many nights come before it, so opts.stay keeps counting over the whole trip.
  async function planStretch(known, coords, T, i0, i1, opts, n0, progress, days) {
    var part = coords.slice(i0, i1 + 1), t = T.slice(i0, i1 + 1).map(function (x) { return x - T[i0]; });
    var pins = {}, total = t[t.length - 1], fixed = days != null;
    var limit = fixed ? total / days * 1.3 : (opts.hours || 7) * 3600;
    if (!fixed) days = numDays(total, opts.hours || 7);
    if (days < 2) return [];
    Object.keys(opts.stay || {}).forEach(function (k) { pins[k - n0] = opts.stay[k]; });
    progress('Finding towns along the route…');
    var cands = townsNearRoute(known, part, MAX_TOWN_KM);
    var misses = function (p) { return p.filter(function (s) { return s.fallback; }).length; };
    var choose = function () {
      var a = chooseStops(cands, t, days, limit, pins);
      if (!misses(a)) return a;
      var more = fixed ? chooseStops(cands, t, days, limit * 1.3, pins)
        : chooseStops(cands, t, days + 1, limit, pins);
      return misses(more) < misses(a) ? more : a;
    };
    var picks = choose();
    // Look up lodging in each chosen town. One with little or nothing gets a penalty and the nights are chosen again.
    for (var tries = 0; opts.beds && tries < 4 + 2 * days; tries++) {
      var next = picks.filter(function (s) { return !s.fallback && !s.pinned && s.beds == null; })[0];
      if (!next) break;
      progress('Checking for places to stay in ' + next.name + '…');
      var found = null;
      try { found = await opts.beds(next, part); } catch (e) { /* the page reports it later */ }
      if (found == null) break;
      cands.forEach(function (c) { if (c.name === next.name && c.idx === next.idx) c.beds = found; });
      picks = choose();
    }
    for (var k = 0; k < picks.length; k++) {
      if (picks[k].fallback) {
        var c = part[picks[k].idx];
        progress('Naming the stop for night ' + (n0 + k + 1) + '…');
        var near = await nearestTown({ lat: c[1], lon: c[0] });
        picks[k] = { name: near.name, lat: c[1], lon: c[0], idx: picks[k].idx, offKm: 0, unnamed: true, alternatives: [] };
      }
      picks[k].idx += i0;
      picks[k].nights = 1;
    }
    return picks;
  }

  // opts.via: the traveller's own stops in driving order, [{ query, nights, home }]; 0 nights means
  // drive through, home means on the way back.
  // opts.back: drive home again after opts.toNights nights at the destination.
  async function buildPlan(opts, progress) {
    progress = progress || function () {};
    var today = new Date().toISOString().slice(0, 10), known = await loadTowns(opts);
    var find = async function (q) { progress('Finding ' + q + '…'); return findTown(known, q) || geocode(q); };
    var start = await find(opts.from), via = [];
    for (var v = 0; v < (opts.via || []).length; v++) {
      if (opts.via[v].home && !opts.back) continue;
      via.push(Object.assign({}, await find(opts.via[v].query), { nights: opts.via[v].nights, home: opts.via[v].home, own: v }));
    }
    var end = await find(opts.to), points = [start].concat(via.filter(function (p) { return !p.home; }));
    if (opts.back) points.push(Object.assign({}, end, { nights: Math.max(1, opts.toNights || 1), turn: true }));
    else points.push(end);
    if (opts.back) points = points.concat(via.filter(function (p) { return p.home; }), [start]);
    for (var q = 1; q < points.length; q++) {
      if (km(points[q].lat, points[q].lon, points[q - 1].lat, points[q - 1].lon) < 1) throw new Error(points[q].name + ' is in the trip twice in a row. Please change one of them.');
    }
    progress('Getting the route…');
    var whole = await route(points, true), r0 = whole.routes[0], coords = r0.geometry.coordinates;
    var factor = SPEED_FACTOR, dur = [], dist = [], at = [0];
    r0.legs.forEach(function (l) {
      dur = dur.concat(l.annotation.duration); dist = dist.concat(l.annotation.distance);
      at.push(dur.length);
    });
    var cum = cumulative(dur, dist, factor), T = cum.T, D = cum.D;
    var drives = [[], []], resting = 0, way = 0, since = 0, share = [], fit = null;
    for (var pi = 1; pi < points.length; pi++) {
      var pnt = points[pi], pLast = pi === points.length - 1;
      if (!pLast && !pnt.nights) continue;
      drives[way].push(T[at[pi]] - T[since]);
      since = at[pi];
      if (pnt.turn) way = 1;
      else if (way === 0 && !pLast) resting += pnt.nights - 1;
    }
    var lim = Days.limits(drives[0], resting);
    if (opts.days) {
      fit = Days.fit(drives[0], resting, opts.days);
      share = fit.share.concat(Days.home(fit.share, drives[1]));
    }
    var all = [{ name: start.name, lat: start.lat, lon: start.lon, idx: 0, offKm: 0 }], passing = [];
    for (var i = 1; i < points.length; i++) {
      var pt = points[i], last = i === points.length - 1;
      var stop = { name: pt.name, lat: pt.lat, lon: pt.lon, idx: at[i], offKm: 0, nights: last ? 0 : pt.nights, own: pt.own, turn: pt.turn, alternatives: [] };
      if (!last && !pt.nights) { passing.push(stop); continue; }
      var before = all[all.length - 1];
      all = all.concat(await planStretch(known, coords, T, before.idx, stop.idx, opts, all.length - 1, progress, share.shift()), [stop]);
    }
    var out = { start: start, end: end, back: !!opts.back, title: start.name + ' to ' + end.name + (opts.back ? ' and back' : ''), total: whole, today: today, days: [],
                geometry: r0.geometry, stops: all, routeDistance: r0.distance, routeDuration: T[T.length - 1], speedFactor: factor, coords: coords, T: T, D: D };
    progress('Checking the weather for each stop…');
    var startTz = timezone(start), dayNo = 1;
    for (var d = 0; d < all.length - 1; d++) {
      var date = addDays(opts.date, dayNo - 1), from = all[d], to = all[d + 1];
      var through = passing.filter(function (p) { return p.idx > from.idx && p.idx < to.idx; });
      out.days.push({
        n: d + 1, dayNo: dayNo, date: date, from: from, to: to, via: through,   // n counts driving days, dayNo calendar days
        distance: D[to.idx] - D[from.idx], duration: T[to.idx] - T[from.idx],
        query: osrmUrl([from].concat(through, [to]), false),
        wx: weather(to, date, today), free: []   // free: days spent there without a drive
      });
      for (var x = 1; x < to.nights; x++) out.days[d].free.push({ dayNo: dayNo + x, date: addDays(date, x), wx: weather(to, addDays(date, x), today) });
      dayNo += Math.max(1, to.nights || 0);
    }
    out.totalDays = dayNo - 1;
    var arriveDay = out.days[out.days.length - 1].dayNo;
    for (var q2 = 0; q2 < out.days.length; q2++) {
      if (out.days[q2].to.turn) { arriveDay = out.days[q2].dayNo; break; }
    }
    out.arrive = { day: arriveDay, least: lim.least, most: lim.most, note: fit ? fit.note : '' };
    await Promise.all(out.days.map(async function (d) {
      d.wx = await d.wx;
      for (var i = 0; i < d.free.length; i++) d.free[i].wx = await d.free[i].wx;
    }));
    out.startTz = await startTz;
    out.warnings = sanityWarnings(out, opts.days ? Infinity : (opts.hours || 7));
    return out;
  }

  var api = {
    numDays: numDays, addDays: addDays, daysBetween: daysBetween,
    fmtMiles: fmtMiles, fmtDuration: fmtDuration, fmtDate: fmtDate, placeName: placeName,
    esc: esc, osrmUrl: osrmUrl, meteoUrl: meteoUrl, googleUrl: googleUrl, buildPlan: buildPlan,
    cumulative: cumulative, townsNearRoute: townsNearRoute, chooseStops: chooseStops, km: km, findTown: findTown, loadTowns: loadTowns, cityAt: cityAt, nominatim: nominatim, route: route,
    splitIndex: splitIndex, sanityWarnings: sanityWarnings, SPEED_FACTOR: SPEED_FACTOR
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Roadward = api;
})(this);
