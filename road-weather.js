// road-weather.js - reads the forecast along a day's drive and finds the hours of
// snow, ice, storms, fog or strong wind on the road. Plain browser JavaScript.
(function (root) { 'use strict';

  // Places to check along the day: the start, then each point at least 15 minutes of
  // driving past the last one taken, and always the end. `extra`, when given, is a list
  // of { idx, name } route points that are always in the result, by name. The result is
  // in driving order and no route point is in it twice.
  function points(T, coords, i0, i1, extra) {
    var byIdx = {}, idxs = [];
    function add(i, name) {
      if (byIdx[i] === undefined) {
        var p = { into: T[i] - T[i0], lat: coords[i][1], lon: coords[i][0] };
        if (name) p.name = name;
        byIdx[i] = p;
        idxs.push(i);
      } else if (name) {
        byIdx[i].name = name;
      }
    }
    var take = i0;
    add(i0);
    while (take < i1) {
      var next = -1;
      for (var i = take + 1; i <= i1; i++) {
        if (T[i] >= T[take] + 900) { next = i; break; }
      }
      take = next < 0 ? i1 : next;
      add(take);
    }
    if (extra) {
      for (var j = 0; j < extra.length; j++) add(extra[j].idx, extra[j].name);
    }
    idxs.sort(function (a, b) { return a - b; });
    return idxs.map(function (i) { return byIdx[i]; });
  }

  // The mountain passes on one day's road: sights whose kind is exactly "Mountain pass"
  // within 3 km of the route, each at its closest route point, sorted by idx.
  function passes(rows, coords, i0, i1, km) {
    var out = [];
    for (var r = 0; r < rows.length; r++) {
      if (!rows[r] || rows[r][1] !== 'Mountain pass') continue;
      var best = -1, bestD = Infinity;
      for (var i = i0; i <= i1; i++) {
        if (Math.abs(coords[i][1] - rows[r][2]) > 0.1) continue;
        var d = km(rows[r][2], rows[r][3], coords[i][1], coords[i][0]);
        if (d < bestD) { bestD = d; best = i; }
      }
      if (best >= 0 && bestD < 3) out.push({ idx: best, name: rows[r][0] });
    }
    out.sort(function (a, b) { return a.idx - b.idx; });
    return out;
  }

  function url(points, from, to) {
    var lat = points.map(function (p) { return p.lat.toFixed(2); }).join(',');
    var lon = points.map(function (p) { return p.lon.toFixed(2); }).join(',');
    return 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
      '&hourly=temperature_2m,precipitation_probability,snowfall,wind_gusts_10m,weather_code' +
      '&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timeformat=unixtime&timezone=GMT' +
      '&start_date=' + from + '&end_date=' + to;
  }

  // The hourly entry you pass at: the first time at or after the moment, in seconds.
  function idxAt(h, passMs) {
    var t = h.time, sec = passMs / 1000;
    for (var i = 0; i < t.length; i++) if (t[i] >= sec) return i;
    return -1;
  }

  // The danger at one point, or null when it is calm, or undefined when the hour is unknown.
  function kindAt(entry, passMs) {
    if (!entry || !entry.hourly) return undefined;
    var h = entry.hourly, idx = idxAt(h, passMs);
    if (idx < 0) return undefined;
    var temp = h.temperature_2m[idx];
    if (temp == null) return undefined;
    var code = h.weather_code[idx], snow = h.snowfall[idx];
    var chance = h.precipitation_probability[idx], gust = h.wind_gusts_10m[idx];
    if (code === 56 || code === 57 || code === 66 || code === 67) return 'Freezing rain';
    if (snow >= 0.1) return 'Snow';
    if (chance >= 40 && temp <= 32) return 'Snow or ice';
    if (code >= 95) return 'Thunderstorms';
    if (code === 45 || code === 48) return 'Fog';
    if (gust >= 45) return 'Strong wind';
    return null;
  }

  function dangers(answer, times) {
    var arr = Array.isArray(answer) ? answer : [answer];
    var out = [], cur = null, anyUnknown = false;
    for (var i = 0; i < times.length; i++) {
      var kind = kindAt(arr[i], times[i]);
      if (kind === undefined) { anyUnknown = true; cur = null; continue; }
      if (kind) {
        if (cur && cur.kind === kind) cur.last = i;
        else { cur = { kind: kind, first: i, last: i }; out.push(cur); }
      } else cur = null;
    }
    if (!out.length && anyUnknown) return null;
    return out;
  }

  var api = { points: points, url: url, dangers: dangers, passes: passes };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RoadwardRoad = api;
})(typeof window !== 'undefined' ? window : this);