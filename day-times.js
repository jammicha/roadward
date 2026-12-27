// day-times.js - turns a day's drive into clock times: the "Leave at" choices
// and a list of when you reach each stop and arrive. Plain browser JavaScript.
(function (root) { 'use strict';

  // Minutes a zone is ahead of UTC at a moment.
  function zoneOffset(tz, date) {
    var p = {};
    new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
      .formatToParts(date).forEach(function (x) { p[x.type] = +x.value; });
    return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - date.getTime()) / 60000);
  }

  function fmt(ms, tz, named) {
    return new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz, timeZoneName: named ? 'short' : undefined })
      .replace(/\u202f/g, ' ');
  }

  function round5(ms) { return Math.round(ms / 300000) * 300000; }

  // The moment of departure, in milliseconds: the leave time read in the origin's zone.
  function startTime(o) {
    var y = +o.date.slice(0, 4), mo = +o.date.slice(5, 7), d = +o.date.slice(8, 10);
    var t0 = Date.UTC(y, mo - 1, d, 0, 0) + o.leave * 60000;
    var t1 = t0 - zoneOffset(o.fromTz, new Date(t0)) * 60000;
    return t0 - zoneOffset(o.fromTz, new Date(t1)) * 60000;
  }

  function times(o) {
    if (!o.fromTz || !o.toTz) return null;
    var start = startTime(o);

    var stops = (o.stops || []).slice().sort(function (a, b) { return a.into - b.into; });
    var own = stops.filter(function (s) { return s.kind === 'stop'; });
    var brk = stops.filter(function (s) { return s.kind === 'break'; });
    var ownMin = own.length ? (o.extraSec || 0) / own.length / 60 : 0;
    var brkMin = brk.length ? (o.breaksMin || 0) / brk.length : 0;

    var end = start + ((o.drive || 0) + (o.extraSec || 0)) * 1000 + ((o.breaksMin || 0) + 45 * own.length) * 60000;

    var atEnd = function (tz) {
      return new Intl.DateTimeFormat('en-US', { hourCycle: 'h23', hour: 'numeric', minute: '2-digit', timeZone: tz }).format(new Date(end));
    };
    var named = atEnd(o.fromTz) !== atEnd(o.toTz);

    var rows = [], late = 0;
    stops.forEach(function (s) {
      if (s.kind === 'stop') late += ownMin;
      var stay = s.kind === 'stop' ? 45 : Math.round(brkMin / 5) * 5;
      rows.push({ name: s.name, time: fmt(round5(start + s.into * 1000 + late * 60000), o.fromTz, named), stay: stay });
      late += s.kind === 'stop' ? 45 : brkMin;
    });
    return {
      rows: rows,
      arrive: fmt(round5(end), o.toTz, named),
      dark: !!(o.sunset && end > o.sunset.getTime()),
      nextDay: new Intl.DateTimeFormat('en-CA', { timeZone: o.toTz }).format(new Date(end)) !== o.date
    };
  }

  // The moment you pass each of a list of driving seconds from the start, in
  // milliseconds, not rounded: the start, plus the drive, plus the time lost at every
  // stop you have already passed.
  function moments(o, list) {
    if (!o.fromTz) return null;
    var start = startTime(o);
    var stops = (o.stops || []).slice().sort(function (a, b) { return a.into - b.into; });
    var own = stops.filter(function (s) { return s.kind === 'stop'; });
    var brk = stops.filter(function (s) { return s.kind === 'break'; });
    var ownMin = own.length ? (o.extraSec || 0) / own.length / 60 : 0;
    var brkMin = brk.length ? (o.breaksMin || 0) / brk.length : 0;
    return list.map(function (sec) {
      var lost = 0;
      stops.forEach(function (s) {
        if (s.into < sec) lost += s.kind === 'stop' ? 45 + ownMin : brkMin;
      });
      return start + sec * 1000 + lost * 60000;
    });
  }

  // Every half hour from 4:00 AM to 8:00 PM as [minutes, label] pairs.
  function leaveOptions() {
    var out = [];
    for (var m = 240; m <= 1200; m += 30) {
      var h = Math.floor(m / 60), min = m % 60, ap = h < 12 ? 'AM' : 'PM';
      out.push([m, (h % 12 || 12) + ':' + (min ? ('0' + min).slice(-2) : '00') + ' ' + ap]);
    }
    return out;
  }

  var api = { times: times, moments: moments, leaveOptions: leaveOptions };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RoadwardTimes = api;
})(typeof window !== 'undefined' ? window : this);