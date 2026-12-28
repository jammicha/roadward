// Roadward planner page: form, rendering and interaction. Planning lives in planner.js and extras.js.
(function () {
  'use strict';
  var R = window.Roadward, X = window.RoadwardExtras, e = R.esc;
  var $ = function (id) { return document.getElementById(id); };
  var f = $('f'), out = $('out'), statusEl = $('status');

  var SURPRISES = X.SURPRISES, Offline = window.RoadwardOffline, Times = window.RoadwardTimes, Road = window.RoadwardRoad;

  var trip = null;          // { plan, opts, sights, chosen:Set of titles, theme, shown:{day:n} }
  var map, layer, runNo = 0;

  function status(msg, err) { statusEl.textContent = msg || ''; statusEl.classList.toggle('err', !!err); }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (x) { return null; } }
  function miles(km) { var m = km / 1.609344; return m < 0.95 ? m.toFixed(1) : String(Math.round(m)); }
  function shortTime(sec) { return R.fmtDuration(Math.round(sec / 300) * 300).replace(' 00 m', ''); }

  // ---------- link <-> state ----------

  function readForm() {
    var d = new FormData(f);
    return { from: d.get('from').trim(), to: d.get('to').trim(), date: d.get('date'), hours: parseFloat(d.get('hours')), days: parseInt(d.get('days'), 10) || 0, sleep: d.get('sleep'), stay: {}, leave: {}, leaveat: +d.get('leaveat') || 480,
             via: readVias(), back: !!d.get('back'), toNights: Math.max(1, parseInt(d.get('tonights'), 10) || 1) };
  }

  // The traveller's own stops: one row each, with how long to stay.
  function viaRow(v) {
    var row = document.createElement('div');
    row.className = 'row via';
    row.innerHTML = '<label class="wide">Stop on the way <input class="via-town" list="towns" placeholder="Moab, UT" autocomplete="off"></label>' +
      '<label>Stay <select class="via-nights"><option value="0">Just drive through</option>' + [1, 2, 3, 4, 5, 6, 7].map(function (n) {
        return '<option value="' + n + '">' + n + (n === 1 ? ' night' : ' nights') + '</option>'; }).join('') + '</select></label>' +
      '<label class="via-way">Direction <select class="via-home"><option value="">Going there</option><option value="1">Going home</option></select></label>' +
      '<button type="button" class="via-remove">Remove</button>';
    row.querySelector('.via-town').value = v ? v.query : '';
    row.querySelector('.via-nights').value = String(v ? v.nights : 1);
    row.querySelector('.via-home').value = v && v.home ? '1' : '';
    $('vias').appendChild(row);
    return row;
  }

  function readVias() {
    return Array.from(document.querySelectorAll('.via')).map(function (row) {
      return { query: row.querySelector('.via-town').value.trim(), nights: +row.querySelector('.via-nights').value, home: f.elements.back.checked && !!row.querySelector('.via-home').value };
    }).filter(function (v) { return v.query; });
  }

  function showBack() {
    $('to-nights').hidden = !f.elements.back.checked;
    $('vias').classList.toggle('both-ways', f.elements.back.checked);
  }

  function fillForm(o) {
    ['from', 'to', 'date', 'hours', 'sleep'].forEach(function (k) { if (o[k]) f.elements[k].value = o[k]; });
    f.elements.days.value = o.days || '';
    f.elements.leaveat.value = o.leaveat || 480;
    f.elements.back.checked = !!o.back;
    f.elements.tonights.value = o.toNights || 1;
    $('vias').textContent = '';
    (o.via || []).forEach(viaRow);
    showBack();
    showSteps();
  }

  function fold(on) {
    f.hidden = on;
    $('folded').hidden = !on;
    $('keep').hidden = on || !trip;
    document.body.classList.toggle('planned', on);
    if (on && trip) {
      var p = trip.plan;
      $('folded-text').textContent = p.title + ', ' + p.totalDays + (p.totalDays === 1 ? ' day' : ' days') + ', ' + R.fmtDate(p.days[0].date);
    }
  }

  $('edit').addEventListener('click', function () { fold(false); f.focus(); });
  $('keep').addEventListener('click', function () { fillForm(trip.opts); fold(true); $('edit').focus(); });

  function showSteps() {
    var n = +f.elements.days.value || 0;
    f.querySelector('[data-step="-1"]').disabled = !n;
    f.querySelector('[data-step="1"]').disabled = n >= 30;
  }

  function stepDays(by) {
    var n = Math.max(0, Math.min(30, (+f.elements.days.value || 0) + by));
    f.elements.days.value = n === 0 ? '' : String(n);
    showSteps();
  }

  f.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-step]');
    if (b) stepDays(+b.getAttribute('data-step'));
  });
  f.elements.days.addEventListener('input', showSteps);

  $('add-via').addEventListener('click', function () { viaRow().querySelector('input').focus(); });
  $('vias').addEventListener('click', function (ev) { if (ev.target.closest('.via-remove')) { ev.target.closest('.via').remove(); $('add-via').focus(); } });
  f.elements.back.addEventListener('change', showBack);
  f.elements.from.addEventListener('change', function () { f.elements.hours.value = 7; });
  f.elements.to.addEventListener('change', function () { f.elements.hours.value = 7; });

  function saveLink() {
    var o = trip.opts, q = new URLSearchParams({ from: o.from, to: o.to, date: o.date });
    if (o.days) q.set('days', o.days); else q.set('hours', o.hours);
    if (o.sleep === 'camp') q.set('sleep', 'camp');
    if (o.leaveat && o.leaveat !== 480) q.set('leave', o.leaveat);
    Object.keys(o.stay).forEach(function (k) { q.set('night' + k, o.stay[k]); });
    Object.keys(o.leave || {}).forEach(function (k) { q.set('leave' + k, o.leave[k]); });
    o.via.forEach(function (v) { q.append('via', v.query + '|' + v.nights + (v.home ? '|home' : '')); });
    if (o.back) { q.set('back', '1'); q.set('tonights', o.toNights); }
    trip.chosen.forEach(function (t) { q.append('see', t); });
    history.replaceState(null, '', '?' + q);
  }

  // ---------- rendering ----------

  function wxText(w) {
    if (w.unavailable) return w.ahead < 0 ? 'That date has passed.' : 'The forecast comes out 16 days ahead. Open this plan again closer to the trip.';
    if (w.error) return 'The forecast did not load. Reload the page to try again.';
    var s = 'High ' + Math.round(w.high) + '°F, low ' + Math.round(w.low) + '°F';
    if (w.rain != null) s += ', ' + w.rain + '% chance of rain or snow';
    if (w.snow > 0) s += ', ' + w.snow.toFixed(1) + ' in of snow';
    return s + '.';
  }

  function chosenFor(n) {
    var p = trip.plan, d = p.days[n - 1];
    return (trip.sights || []).concat(trip.far || []).filter(function (s) {
      return trip.chosen.has(s.title) && s.idx >= d.from.idx && (s.idx < d.to.idx || n === p.days.length);
    });
  }

  function arrival(p) {
    var a = p.arrive, day = a.day, longest = 0;
    p.days.forEach(function (d) { if (d.dayNo <= day && d.duration > longest) longest = d.duration; });
    var button = function (n) { return '<button type="button" data-days="' + n + '">Get there in ' + (n === 1 ? '1 day' : n + ' days') + '</button>'; };
    var buttons = day > a.least ? button(day - 1) : '';
    if (day < a.most) buttons += button(day + 1);
    return '<div class="arrival"><p>You arrive on day ' + day + ', driving up to ' + shortTime(longest) + ' in a day.' +
      (a.note ? ' <strong>' + e(a.note) + '</strong>' : '') + '</p><div class="actions noprint">' + buttons + '</div></div>';
  }

  function render() {
    var p = trip.plan, o = trip.opts, h = '';
    var states = trip.states;
    h += '<div class="trip-head"><h2>' + e(p.title) + '</h2><ul class="facts">' +
      '<li><b>' + p.totalDays + '</b>' + (p.totalDays === 1 ? 'day' : 'days') + '</li>' +
      '<li><b>' + R.fmtMiles(p.routeDistance) + '</b>miles</li>' +
      '<li><b>' + shortTime(p.routeDuration) + '</b>of driving</li>' +
      '<li><b id="fuel-fact"></b>in fuel</li></ul>' +
      (states.length > 1 ? '<p class="states">You pass through ' + e(states.join(', ')) + '.</p>' : '') +
      '<div class="actions noprint"><button id="share" class="primary" type="button">Share this trip</button>' +
      '<button id="save" type="button">Save trip</button><button id="ics" type="button">Add to calendar</button><button id="gpx" type="button">Download GPX</button><button id="print" type="button">Print</button></div></div>';
    h += arrival(p);
    if (p.warnings.length) h += '<div class="warn"><strong>Check before you rely on this:</strong><ul>' + p.warnings.map(function (x) { return '<li>' + e(x) + '</li>'; }).join('') + '</ul></div>';
    h += '<div id="closures"><p class="states">Checking for closed roads…</p></div>';
    h += '<div id="map"></div>';
    h += '<div class="filters noprint" role="group" aria-label="Kinds of sights"><span>Show me</span>' +
      [['', 'A bit of everything'], ['quirky', 'Quirky'], ['nature', 'Nature'], ['history', 'History'], ['family', 'For kids']].map(function (t) {
        return '<button type="button" data-theme="' + t[0] + '" aria-pressed="' + (trip.theme === t[0]) + '">' + t[1] + '</button>'; }).join('') + '</div>';

    p.days.forEach(function (d, i) {
      var last = i === p.days.length - 1, n = d.n;
      h += '<article class="day"><div class="day-head"><div class="badge"><small>Day</small>' + d.dayNo + '</div><div><h3>' + e(d.from.name) + ' to ' + e(d.to.name) + '</h3>' +
        (d.via.length ? '<p>By way of ' + e(d.via.map(function (v) { return v.name; }).join(' and ')) + '</p>' : '') +
        '<p>' + R.fmtDate(d.date) + ', <a href="' + e(d.query) + '" title="See the route data">' + R.fmtMiles(d.distance) + ' miles, about ' + shortTime(d.duration) + '</a> of driving<span id="extra' + n + '"></span></p></div></div>' +
        '<ul class="brief"><li id="light' + n + '"></li><li><strong>Weather in ' + e(d.to.name.split(',')[0]) + ':</strong> ' + e(wxText(d.wx)) +
        (d.wx.url ? ' <a class="muted" href="' + e(d.wx.url) + '">Source</a>' : '') + '</li></ul>' +
        (d.wx.snow >= 0.5 || d.wx.low <= 15 ? '<p class="icy"><strong>Winter roads possible.</strong> Check for closures the morning you leave: <a href="https://www.fhwa.dot.gov/trafficinfo/">road conditions by state</a>.</p>' : '') +
        '<div class="actions noprint"><a class="btn" id="nav' + n + '" target="_blank" rel="noopener">Open day ' + d.dayNo + ' in Google Maps</a></div>' +
        '<div id="times' + n + '"></div><div id="road' + n + '"></div><div id="breaks' + n + '"></div>' +
        '<h4>Worth pulling over for</h4><div id="sights' + n + '"><p class="muted">Looking for sights…</p></div><p class="far" id="far' + n + '"></p>';
      if (!last) {
        h += '<div class="night"><h4>Sleep ' + (d.to.nights > 1 ? d.to.nights + ' nights ' : '') + 'in ' + e(d.to.name) + '</h4><div class="night-set noprint">' + swap(d, n) + stayLength(d, n) + '</div></div>' +
          '<label class="booked">What have you booked? Only this browser keeps it. <input data-booked="' + e(d.to.name) + '" value="' + e(saved('booked')[d.to.name] || '') + '" placeholder="Hotel name, confirmation number" autocomplete="off"></label>';
        if (d.to.unnamed) h += '<p class="muted">There is no listed town here. Look at the map for the nearest place to stay, or try different hours per day.</p>';
        h += '<div id="stay' + n + '"><p class="muted">Looking for ' + X.LODGING[o.sleep].noun + '…</p></div>' +
          '<h4>Dinner in ' + e(d.to.name.split(',')[0]) + '</h4><div id="eat' + n + '"><p class="muted">Looking for places to eat…</p></div>';
      }
      h += '</article>';
      if (d.free.length) {
        var a = d.free[0], z = d.free[d.free.length - 1];
        h += '<article class="day"><div class="day-head"><div class="badge"><small>' + (a === z ? 'Day' : 'Days') + '</small>' + a.dayNo + (a === z ? '' : '–' + z.dayNo) + '</div><div><h3>' +
          (a === z ? 'A free day' : d.free.length + ' free days') + ' in ' + e(d.to.name) + '</h3><p>' + R.fmtDate(a.date) + (a === z ? '' : ' to ' + R.fmtDate(z.date)) + ', no long drive</p></div></div>' +
          '<ul class="brief">' + d.free.map(function (x) { return '<li><strong>' + R.fmtDate(x.date) + ':</strong> ' + e(wxText(x.wx)) + '</li>'; }).join('') + '</ul>' +
          '<h4>Things to see nearby</h4><div id="free' + n + '"><p class="muted">Looking for sights…</p></div>' +
          '<p class="more"><a href="' + e(X.mapsSearch('things to do in ' + d.to.name)) + '" target="_blank" rel="noopener">More things to do in ' + e(d.to.name) + '</a></p></article>';
      }
    });

    h += '<section class="panel noprint"><h3>Fuel</h3><div class="fuel"><label>Miles per gallon <input id="mpg" type="number" min="5" max="150" value="' + e(store('rw-mpg') || 28) + '"></label>' +
      '<label>Price per gallon <input id="price" type="number" min="0.5" max="15" step="0.05" value="' + e(store('rw-price') || '3.40') + '"></label><output id="fuel" for="mpg price"></output></div>' +
      '<p class="muted">$3.40 is close to the US average in December 2026. Put in your own numbers and this browser remembers them.</p></section>';
    h += packing();
    h += '<section class="panel"><h3>Car bingo</h3><p>Real sights from your route, plates from the states ahead and classic roadside finds. Tap a square when you spot it.</p>' +
      '<div class="bingo" id="bingo"></div><button id="deal" class="noprint" type="button">Deal a new card</button></section>';
    h += '<section class="panel noprint" id="plates"></section>';
    out.innerHTML = h;
    drawMap();
    fuelNow();
    renderSights();
    deal();
    renderPlates();
    renderClosures(trip);
  }

  // ---------- packing list ----------

  // Remembered per trip in this browser.
  function tripKey(what) { var o = trip.opts; return 'rw-' + what + ':' + [o.from, o.to, o.date].join('|').toLowerCase(); }
  function saved(what) { try { return JSON.parse(store(tripKey(what))) || []; } catch (x) { return []; } }   // [] also reads as an empty object

  function packing() {
    var days = trip.plan.days.reduce(function (all, d) { return all.concat(d, d.free); }, []), wx = days.map(function (d) { return d.wx; }).filter(function (w) { return w.low != null && w.high != null; });
    var most = function (k, pick) { var v = wx.map(function (w) { return w[k]; }).filter(function (x) { return x != null; }); return v.length ? pick.apply(null, v) : null; };
    var done = saved('packed'), missing = days.length - wx.length;
    var groups = window.RoadwardPacking.pack({ days: days.length, nights: days.length - 1, camp: trip.opts.sleep === 'camp',
      low: most('low', Math.min), high: most('high', Math.max), rain: most('rain', Math.max), snow: most('snow', Math.max) });
    return '<section class="panel" id="packing"><h3>Packing list</h3><p>' + (!wx.length ? (days.some(function (d) { return d.wx.error; }) ? 'The forecast did not load, so this has only the basics. Reload the page to try again.' :
      'There is no forecast for your dates, so this has only the basics. Open the plan again within 16 days of the trip.') :
      'Based on a low of ' + Math.round(most('low', Math.min)) + '°F and a high of ' + Math.round(most('high', Math.max)) + '°F on your route' + (missing ? ', from the days that have a forecast' : '') + '. This browser remembers what you tick.') + '</p>' +
      '<div class="pack">' + groups.map(function (g) {
        return '<fieldset><legend>' + e(g.title) + '</legend>' + g.items.map(function (x) {
          return '<label><input type="checkbox" data-pack="' + e(x) + '"' + (done.indexOf(x) >= 0 ? ' checked' : '') + '> <span>' + e(x) + '</span></label>'; }).join('') + '</fieldset>'; }).join('') + '</div></section>';
  }

  // ---------- license plate game ----------

  function renderPlates() {
    var P = window.RoadwardPlates, found = saved('plates'), home = trip.states[0], n = P.score(found, home);
    $('plates').innerHTML = '<h3>License plate game</h3><p>Tap a state when you spot its plate. ' + (home ? 'Your start state is worth 1 point, ' : '') + 'Alaska and Hawaii 5, and every other state 2.</p>' +
      '<p aria-live="polite"><strong>' + e(P.summary(found)) + '</strong>' + (found.length ? ', ' + n + (n === 1 ? ' point' : ' points') : '') + '</p>' +
      '<div class="plates">' + P.STATES.map(function (s) {
        return '<button type="button" data-plate="' + s[0] + '" aria-pressed="' + (found.indexOf(s[0]) >= 0) + '">' + e(s[1]) + '</button>'; }).join('') + '</div>' +
      (found.length ? '<button type="button" id="plates-reset">Start over</button>' : '');
  }

  async function renderClosures(mine) {
    var links = X.roadLinks(trip.states), data = null, found = [], h = '';
    try {
      data = await X.loadClosures();
      found = await X.closures(mine.plan, data);
    } catch (err) { data = null; }
    if (trip !== mine) return;
    var covered = data ? Object.keys(data.checked).join(' ').split(' ') : [];
    var yes = trip.states.filter(function (s) { return covered.indexOf(s) >= 0; });
    if (found.length) {
      h += '<div class="warn"><strong>Closed roads on this route:</strong><ul>' + found.map(function (f) {
        var c = f.closure, d = mine.plan.days[f.day - 1];
        return '<li><b>Day ' + d.dayNo + ', ' + e(c.road) + ' in ' + e(c.state) + ', about ' + shortTime(mine.plan.T[f.from.idx] - mine.plan.T[d.from.idx]) + ' into the day:</b> listed as fully closed' + (c.end ? ' until ' + R.fmtDate(c.end.slice(0, 10)) + '.' : ' right now, with no reopening date. Check again before you leave.') + (c.text.length > 15 ? ' <span class="muted">' + e(c.text) + '</span>' : '') + ' <a href="' + e(R.googleUrl([d.from].concat(d.via, [d.to]))) + '" target="_blank" rel="noopener">Look for a way around in Google Maps</a></li>';
      }).join('') + '</ul></div>';
    }
    h += '<p class="states"><strong>Closed roads.</strong> ' + (yes.length ? (found.length ? 'This comes from' : 'We found no full closures on this route in') + ' the official road work ' + (yes.length > 1 ? 'lists' : 'list') + ' for ' + e(yes.join(', ')) +
      ', last checked ' + new Date(data.made).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) + '. ' : '') +
      (yes.length < trip.states.length ? 'We can’t check ' + e(trip.states.filter(function (s) { return yes.indexOf(s) < 0; }).join(', ')) + '. ' : '') +
      (yes.length ? 'These lists often miss storm closures, so look' : 'Look') + ' before you leave' + (links.length ? ': ' + links.map(function (r) { return '<a href="' + e(r.url) + '">' + e(r.state) + '</a>'; }).join(', ') : '') + '.</p>';
    $('closures').innerHTML = h;
  }

  function swap(d, n) {
    if (!d.to.alternatives || !d.to.alternatives.length) return '';
    return '<label class="noprint">Change town <select data-night="' + n + '"><option value="">' + e(d.to.name) + '</option>' +
      d.to.alternatives.map(function (a) { return '<option value="' + e(a.name) + '">' + e(a.name) + ' (' + shortTime(a.drive) + ')</option>'; }).join('') + '</select></label>';
  }

  function stayLength(d, n) {
    return '<label>Nights <select data-nights="' + n + '">' + [1, 2, 3, 4, 5, 6, 7].concat(d.to.nights > 7 ? [d.to.nights] : []).map(function (x) {
      return '<option' + (x === d.to.nights ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label>';
  }

  async function renderBreaks(mine) {
    var towns = await R.loadTowns({});
    if (trip !== mine) return;
    trip.plan.days.forEach(function (d) {
      var b = X.breaks(trip.plan, d, towns), h = '';
      if (b.stops.length) {
        h += '<h4>Good places for a break</h4><ul class="stays">' + b.stops.map(function (s) {
          var near = function (what) { return e(X.mapsSearch(what + ' in ' + s.name)); };
          return '<li><div><b>' + e(s.name) + '</b><small>' + shortTime(s.into) + ' into the drive</small></div><div class="links"><a href="' + near('restaurants') + '" target="_blank" rel="noopener">Food</a>' +
            '<a href="' + near('gas stations') + '" target="_blank" rel="noopener">Gas</a><a href="' + near('EV charging stations') + '" target="_blank" rel="noopener">Charging</a></div></li>';
        }).join('') + '</ul>';
      }
      if (b.gaps.length) h += '<p class="icy"><strong>Fill up first.</strong> ' + b.gaps.map(function (g) {
        return 'After ' + e(g.name) + ' the next town of 1,000 people or more is ' + e(g.next) + ', ' + R.fmtMiles(g.meters) + ' miles on.'; }).join(' ') + '</p>';
      $('breaks' + d.n).innerHTML = h;
      mine.breaks[d.n] = b.stops;
      refreshDay(d.n);
    });
  }

  function renderFree(rows) {
    trip.plan.days.forEach(function (d) {
      if (!d.free.length) return;
      var list = X.sightsAround(rows, d.to, trip.theme, 6);
      $('free' + d.n).innerHTML = list.length ? '<div class="sights">' + list.map(function (s) {
        return '<div class="sight">' + (s.thumb ? '<img src="' + e(s.thumb) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '') +
          '<div class="body"><a class="t" href="' + e(s.url) + '" target="_blank" rel="noopener">' + e(s.name) + '</a><p class="where">' + e(s.kind) + ', ' + miles(s.offKm) + ' mi away</p><p class="blurb">' + e(s.blurb) + '</p></div></div>';
      }).join('') + '</div>' : '<p class="muted">We know of no sights ' + (trip.theme ? 'of this kind ' : '') + 'within 25 miles.</p>';
      $('free' + d.n).querySelectorAll('img').forEach(function (im) { im.addEventListener('error', function () { im.remove(); }); });
    });
  }

  function renderSights() {
    if (trip.rows) renderFree(trip.rows);
    trip.plan.days.forEach(function (d) { renderDaySights(d.n); });
    drawSights();
  }

  function renderDaySights(n) {
    var box = $('sights' + n), p = trip.plan, d = p.days[n - 1];
    refreshDay(n);
    if (!trip.sights) return;
    var first = d.from.idx, lastDay = n === p.days.length, home = p.stops[0];
    var far = (trip.far || []).filter(function (s) {
      return s.idx >= first && (s.idx < d.to.idx || lastDay) && !trip.chosen.has(s.title) && R.km(home.lat, home.lon, s.lat, s.lon) > 40;
    }).slice(0, 3);
    $('far' + n).innerHTML = far.length ? '<strong>With more time:</strong> ' + far.map(function (s) {
      return '<span><a href="' + e(s.url) + '" target="_blank" rel="noopener">' + e(s.name) + '</a>, ' + miles(s.offKm) + ' mi off the route <button type="button" class="noprint" data-far="' + e(s.title) + '">Add</button></span>';
    }).join(' ') : '';
    var limit = trip.shown[n] || 6;
    var list = X.pickSights(trip.sights, p, n, trip.theme, limit), more = X.pickSights(trip.sights, p, n, trip.theme, limit + 1).length > list.length;
    chosenFor(n).forEach(function (s) { if (list.indexOf(s) < 0) list.push(s); });
    list.sort(function (a, b) { return a.idx - b.idx; });
    trip.listed[n] = list;
    if (!list.length) {
      box.innerHTML = '<p class="muted">' + (trip.sightsFailed ? 'The list of sights did not load. Reload the page to try again.' :
        trip.theme ? 'Nothing of this kind close to the road today. Try “A bit of everything”.' : 'We know of no sights close to the road today. Good day for an audiobook.') + '</p>';
      return;
    }
    box.innerHTML = '<div class="sights">' + list.map(function (s) {
      var on = trip.chosen.has(s.title), into = p.T[s.idx] - p.T[d.from.idx];
      return '<div class="sight' + (on ? ' on' : '') + '">' +
        (s.thumb ? '<img src="' + e(s.thumb) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '') +
        '<div class="body"><a class="t" href="' + e(s.url) + '" target="_blank" rel="noopener">' + e(s.name) + '</a>' +
        '<p class="where">' + e(s.kind) + ', ' + (into < 600 ? 'at the start' : d.duration - into < 900 ? 'near ' + e(d.to.name.split(',')[0]) : shortTime(into) + ' in') + ', ' + (s.offKm < 1.6 ? 'by the road' : miles(s.offKm) + ' mi off the route') + '</p>' +
        '<p class="blurb">' + e(s.blurb) + '</p>' +
        '<button type="button" class="noprint" data-see="' + e(s.title) + '" aria-pressed="' + on + '">' + (on ? 'Added' : 'Add to trip') + '</button></div></div>';
    }).join('') + '</div>' + (more ? '<p class="more noprint"><button type="button" data-more="' + n + '">Show more sights</button></p>' : '');
    box.querySelectorAll('img').forEach(function (im) { im.addEventListener('error', function () { im.remove(); }); });
  }

  // Answers to forecast addresses, so an edited trip does not ask again for a day that did not change.
  var roadSeen = {};

  // The forecast for one day's drive, fetched once and kept for the whole trip.
  function roadForecast(mine, n) {
    if (mine.road[n]) return mine.road[n];
    var p = mine.plan, d = p.days[n - 1];
    var today = new Date().toISOString().slice(0, 10);
    var to = R.addDays(d.date, 2), cap = R.addDays(today, 15);
    if (to > cap) to = cap;
    var pr = loadSights().catch(function () { return []; }).then(function (rows) {
      var pts = Road.points(p.T, p.coords, d.from.idx, d.to.idx, Road.passes(rows, p.coords, d.from.idx, d.to.idx, R.km));
      var url = Road.url(pts, d.date, to);
      if (!roadSeen[url]) {
        roadSeen[url] = fetch(url).then(function (r) {
          if (!r.ok) return null;
          return r.json();
        }).catch(function () { return null; });
      }
      return roadSeen[url].then(function (answer) {
        if (answer == null) { delete roadSeen[url]; return null; }
        return { points: pts, answer: answer };
      });
    });
    mine.road[n] = pr;
    return pr;
  }

  // Weather on the road for one day, at the times you pass each point.
  async function roadWeather(n, asked) {
    var mine = trip;
    var key = mine.roadKey[n] = JSON.stringify(asked);
    var box = $('road' + n);
    var today = new Date().toISOString().slice(0, 10);
    if (asked.date < today || R.daysBetween(today, asked.date) > 14) return;
    var fc = await roadForecast(mine, n);
    var towns = await R.loadTowns({});
    if (trip !== mine || mine.roadKey[n] !== key) return;
    if (!fc) { box.innerHTML = '<p class="muted">The forecast for the road did not load. Reload the page to try again.</p>'; return; }
    var when = Times.moments(asked, fc.points.map(function (p) { return p.into; }));
    var list = Road.dangers(fc.answer, when);
    if (!list) { box.innerHTML = '<p class="muted">The forecast for the road did not load. Reload the page to try again.</p>'; return; }
    if (!list.length) { box.innerHTML = '<p class="muted">No snow, ice, storms, fog or strong wind in the forecast. We checked about every 15 minutes of driving and at the mountain passes on our list. Check again the morning you leave.</p>'; return; }
    var round = function (ms) { return Math.round(ms / 1800000) * 1800000; };
    var fmt = function (ms) { return new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: asked.fromTz, timeZoneName: 'short' }).replace(/\u202f/g, ' '); };
    var place = function (pt) {
      if (pt.name) return e(pt.name);
      var best = null, bestD = Infinity;
      for (var i = 0; i < towns.length; i++) {
        var t = towns[i];
        if (Math.abs(t[2] - pt.lat) > 1 || Math.abs(t[3] - pt.lon) > 1.5) continue;
        var dd = R.km(pt.lat, pt.lon, t[2], t[3]);
        if (dd < bestD) { bestD = dd; best = t; }
      }
      return best ? e(best[0] + ', ' + best[1]) : e('the road');
    };
    var items = list.map(function (dg) {
      var p0 = place(fc.points[dg.first]), p1 = place(fc.points[dg.last]);
      var li = e(dg.kind) + ' around ' + e(fmt(round(when[dg.first]))) + ' near ' + p0;
      if (p0 !== p1 && round(when[dg.first]) !== round(when[dg.last])) li += ', until about ' + e(fmt(round(when[dg.last]))) + ' near ' + p1;
      return '<li>' + li + '</li>';
    }).join('');
    box.innerHTML = '<div class="icy"><strong>Weather on the road.</strong><ul>' + items + '</ul>Leaving earlier or later can change this. Check again the morning you leave.</div>';
  }

  // The day on the clock: when to leave and when you reach each stop.
  function dayTimes(n, L, det) {
    var p = trip.plan, d = p.days[n - 1];
    var fromTz = n === 1 ? p.startTz : p.days[n - 2].wx.tz, toTz = d.wx.tz;
    if (!fromTz || !toTz) return '<p class="muted">Your times for this day did not load, because the local time zone is missing. Reload the page to try again.</p>';
    if (!L) return '';
    var into = function (s) { return p.T[s.idx] - p.T[d.from.idx]; };
    var own = chosenFor(n).concat(d.via).map(into);
    var stops = (trip.breaks[n] || []).filter(function (s) {
      return !own.some(function (o) { return Math.abs(into(s) - o) < 1800; });
    }).map(function (s) { return { name: s.name, into: into(s), kind: 'break' }; })
      .concat(chosenFor(n).concat(d.via).map(function (s) { return { name: s.name, into: into(s), kind: 'stop' }; }));
    var leave = trip.opts.leave && trip.opts.leave[n] || trip.opts.leaveat || 480;
    var asked = {
      date: d.date, leave: leave, fromTz: fromTz, toTz: toTz,
      drive: d.duration, breaksMin: L.breaksMin, extraSec: det ? det.duration : 0, stops: stops,
      sunset: X.sunset(d.date, d.to.lat, d.to.lon)
    };
    var T = Times.times(asked);
    if (!T) return '';
    roadWeather(n, asked).catch(function () { /* the plan works without it */ });
    var options = Times.leaveOptions().map(function (o) {
      return '<option value="' + o[0] + '"' + (o[0] === leave ? ' selected' : '') + '>' + e(o[1]) + '</option>';
    }).join('');
    var rows = T.rows.map(function (r) {
      return '<li><b>' + e(r.time) + '</b><span>' + e(r.name) + ' <small>' + r.stay + ' minutes</small></span></li>';
    });
    rows.push('<li><b>' + e(T.arrive) + '</b><span>Arrive in ' + e(d.to.name) +
      (T.nextDay ? ' <small>after midnight</small>' : T.dark ? ' <small>after sunset</small>' : '') + '</span></li>');
    return '<h4>Your day by the clock</h4><label class="leave">Leave at <select data-leave="' + n + '">' + options + '</select></label><ul class="times">' + rows.join('') + '</ul>';
  }

  // Everything about a day that depends on the sights added to it.
  function refreshDay(n) {
    var p = trip.plan, d = p.days[n - 1], chosen = chosenFor(n), mine = trip;
    $('nav' + n).href = R.googleUrl([d.from].concat(chosen.slice(0, 9 - Math.min(9, d.via.length)).concat(d.via).sort(function (a, b) { return a.idx - b.idx; }), [d.to]));
    var show = function (det) {
      var stopCount = chosen.length + d.via.length, stopSec = stopCount * 2700;
      $('extra' + n).textContent = !chosen.length ? '' : det ? ', plus ' + R.fmtMiles(det.distance) + ' miles and ' + shortTime(det.duration) + ' for your ' + (chosen.length === 1 ? 'stop' : chosen.length + ' stops') : ', plus your stops';
      var L = X.daylight(d, n === 1 ? p.startTz : p.days[n - 2].wx.tz, stopSec + (det ? det.duration : 0)), li = $('light' + n);
      $('times' + n).innerHTML = dayTimes(n, L, det);
      if (!L) { li.hidden = true; return; }
      li.hidden = false;
      var allow = [L.breaksMin ? L.breaksMin + ' minutes of breaks' : '', stopCount ? '45 minutes at ' + (stopCount === 1 ? 'your stop' : 'each stop') : ''].filter(Boolean).join(' and ');
      li.innerHTML = '<strong>Daylight:</strong> ' + (L.dark ? 'Sunset is at ' + e(L.sunset) + ', so expect to drive some of this day in the dark.' :
        'Leave by ' + e(L.leave) + ' to arrive before sunset at ' + e(L.sunset) + (allow ? ', with ' + allow : '') + '.') +
        (L.shiftMin ? ' You ' + (L.shiftMin < 0 ? 'gain ' : 'lose ') + (Math.abs(L.shiftMin) === 60 ? 'an hour' : Math.abs(L.shiftMin) + ' minutes') + ' crossing time zones.' : '');
    };
    show(null);
    var key = chosen.map(function (s) { return s.title; }).join('|');
    trip.detourKey[n] = key;
    if (chosen.length) X.detour(p, d, chosen).then(function (det) {
      if (trip === mine && trip.detourKey[n] === key) show(det);
    }).catch(function () { /* the plain wording stays */ });
  }

  async function renderStays(mine) {
    var run = runNo, p = trip.plan, kind = trip.opts.sleep;
    for (var i = 0; i < p.days.length - 1; i++) {
      var d = p.days[i], list = null;
      try { list = await X.lodging(d.to, kind, p.coords); } catch (err) { /* handled below */ }
      if (trip !== mine || run !== runNo) return;   // a new plan is on its way and needs the lookup service
      showStays(d, list, kind, 5);
    }
  }

  // Runs after the lodging lookups, which matter more and share the one-per-second service.
  async function renderEats(mine) {
    var run = runNo, p = trip.plan;
    for (var i = 0; i < p.days.length - 1; i++) {
      var d = p.days[i], list = null;
      try { list = await X.eats(d.to, d.date); } catch (err) { /* handled below */ }
      if (trip !== mine || run !== runNo) return;   // a new plan is on its way and needs the lookup service
      showEats(d, list);
    }
  }

  function showEats(d, list) {
    var town = d.to.name, all = '<a href="' + e(X.mapsSearch('restaurants in ' + town)) + '" target="_blank" rel="noopener">See more places to eat in ' + e(town) + '</a>';
    if (!list || !list.length) {
      $('eat' + d.n).innerHTML = '<p>' + (list ? 'OpenStreetMap lists nowhere open for dinner here.' : 'The list of places did not load.') + ' ' + all + '</p>';
      return;
    }
    $('eat' + d.n).innerHTML = '<ul class="stays">' + list.slice(0, 4).map(function (s) {
      var about = [s.food && s.food.charAt(0).toUpperCase() + s.food.slice(1), s.address, s.hours && s.hours.until ? 'listed as open until ' + s.hours.until : ''].filter(Boolean).join(', ');
      return '<li><div><b>' + e(s.name) + '</b><small>' + e(about) + '</small></div><div class="links">' +
        (s.phone ? '<a href="tel:' + e(s.phone.replace(/[^+\d]/g, '')) + '">Call</a>' : '') +
        '<a href="' + e(X.mapsSearch(s.name + ', ' + (s.address || town))) + '" target="_blank" rel="noopener">Hours and reviews</a></div></li>';
    }).join('') + '</ul><p class="more">Listings can be out of date, so check that a place is open before you drive over. ' + all + '</p>';
  }

  function showStays(d, list, kind, max) {
    var box = $('stay' + d.n), town = d.to.name;
    var all = kind === 'hotel' ? '<a href="' + e(X.bookingUrl(town, d.date, d.to.nights)) + '" target="_blank" rel="noopener">See rooms and prices in ' + e(town) + ' for ' + R.fmtDate(d.date) + (d.to.nights > 1 ? ', ' + d.to.nights + ' nights' : '') + '</a>' :
      '<a href="' + e(X.mapsSearch('campgrounds near ' + town)) + '" target="_blank" rel="noopener">See campgrounds near ' + e(town) + ' on Google Maps</a>';
    if (!list || !list.length) {
      box.innerHTML = '<p>' + (list ? 'OpenStreetMap lists no ' + X.LODGING[kind].noun + ' here.' : 'The list of places did not load.') + ' ' + all + '</p>';
      return;
    }
    box.innerHTML = '<ul class="stays">' + list.slice(0, max).map(function (s) {
      var where = [s.address, s.routeKm != null ? (s.routeKm < 0.8 ? 'by the route' : miles(s.routeKm) + ' mi from the route') : ''].filter(Boolean).join(', ');
      return '<li><div><b>' + e(s.name) + '</b><small>' + e(where) + '</small></div><div class="links">' +
        (kind === 'hotel' ? '<a href="' + e(X.bookingUrl(s.name + ', ' + town, d.date, d.to.nights)) + '" target="_blank" rel="noopener">Check rooms</a>' : '') +
        (s.link ? '<a href="' + e(s.link) + '" target="_blank" rel="noopener">Website</a>' : '') +
        (s.phone ? '<a href="tel:' + e(s.phone.replace(/[^+\d]/g, '')) + '">Call</a>' : '') +
        '<a href="' + e(X.mapsSearch(s.name + ', ' + (s.address || town))) + '" target="_blank" rel="noopener">Map</a></div></li>';
    }).join('') + '</ul><p class="more">' + (list.length > max ? '<button type="button" class="noprint">Show all ' + list.length + '</button> ' : '') + all + '</p>';
    var b = box.querySelector('button');
    if (b) b.addEventListener('click', function () { showStays(d, list, kind, 100); });
  }

  function fuelNow() {
    var mpg = parseFloat($('mpg').value), price = parseFloat($('price').value);
    if (!(mpg > 0) || !(price > 0)) return;
    var c = X.fuel(trip.plan.routeDistance, mpg, price);
    $('fuel').textContent = 'About $' + Math.round(c.cost) + ' for ' + Math.round(c.gallons) + ' gallons';
    $('fuel-fact').textContent = '$' + Math.round(c.cost);
  }

  function deal() {
    var titles = [];
    Object.keys(trip.listed).forEach(function (n) { trip.listed[n].forEach(function (s) { if (s.name.length < 38) titles.push(s.name); }); });
    $('bingo').innerHTML = X.bingo(titles, trip.states).map(function (c) {
      return '<button type="button" aria-pressed="' + (c === 'FREE') + '">' + e(c) + '</button>'; }).join('');
  }

  // ---------- map ----------

  function pin(cls, text, size) { return L.divIcon({ className: 'pin ' + cls, html: text, iconSize: [size, size] }); }

  function drawMap() {
    if (!window.L) { $('map').remove(); return; }
    if (map) map.remove();
    map = L.map('map', { scrollWheelZoom: false });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap contributors' }).addTo(map);
    var p = trip.plan, line = L.geoJSON(p.geometry, { style: { color: '#0b5d3b', weight: 5, opacity: 0.85 } }).addTo(map);
    p.stops.forEach(function (s, i) {
      var end = i === 0 || i === p.stops.length - 1;
      L.marker([s.lat, s.lon], { icon: pin(end ? 'end' : '', end ? (i ? 'B' : 'A') : String(p.days[i - 1].dayNo), 28), zIndexOffset: i ? 1000 : 1001 })
        .bindPopup(e((i === 0 ? (p.back ? 'Start and end: ' : 'Start: ') : end ? 'End: ' : 'Day ' + p.days[i - 1].dayNo + ', sleep in ') + s.name)).addTo(map);
    });
    layer = L.layerGroup().addTo(map);
    map.fitBounds(line.getBounds(), { padding: [24, 24] });
  }

  function drawSights() {
    if (!layer) return;
    layer.clearLayers();
    Object.keys(trip.listed).forEach(function (n) {
      trip.listed[n].forEach(function (s) {
        var on = trip.chosen.has(s.title);
        L.marker([s.lat, s.lon], { icon: pin('see', '', on ? 22 : 14) }).bindPopup('<a href="' + e(s.url) + '" target="_blank" rel="noopener">' + e(s.name) + '</a><br>' + e(s.kind)).addTo(layer);
      });
    });
  }

  // ---------- interaction ----------

  function download(name, type, text) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  async function share(btn) {
    var title = trip.plan.title;
    try {
      if (navigator.share && matchMedia('(pointer:coarse)').matches) { await navigator.share({ title: title, url: location.href }); return; }
      await navigator.clipboard.writeText(location.href);
      btn.textContent = 'Link copied';
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      window.prompt('Copy this link:', location.href);
    }
    setTimeout(function () { btn.textContent = 'Share this trip'; }, 2500);
  }

  out.addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (!b || !trip) return;
    var slug = trip.plan.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (b.id === 'share') share(b);
    else if (b.id === 'save') saveTrip(b);
    else if (b.id === 'print') window.print();
    else if (b.id === 'deal') deal();
    else if (b.id === 'plates-reset') { store(tripKey('plates'), '[]'); renderPlates(); }
    else if (b.dataset.plate) {
      store(tripKey('plates'), JSON.stringify(window.RoadwardPlates.toggle(saved('plates'), b.dataset.plate)));
      renderPlates();
      out.querySelector('[data-plate="' + b.dataset.plate + '"]').focus({ preventScroll: true });
    }
    else if (b.id === 'gpx') download(slug + '.gpx', 'application/gpx+xml', X.gpx(trip.plan, allChosen()));
    else if (b.id === 'ics') {
      var by = {};
      trip.plan.days.forEach(function (d) { by[d.n] = chosenFor(d.n); });
      download(slug + '.ics', 'text/calendar', X.ics(trip.plan, by, location.href, saved('booked')));
    } else if (b.dataset.theme !== undefined) {
      trip.theme = b.dataset.theme;
      out.querySelectorAll('[data-theme]').forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
      renderSights();
    } else if (b.dataset.more) {
      trip.shown[b.dataset.more] = (trip.shown[b.dataset.more] || 6) + 6;
      renderDaySights(+b.dataset.more); drawSights();
    } else if (b.dataset.see) {
      var t = b.dataset.see, card = b.closest('.sight'), on = !trip.chosen.has(t);
      if (on) trip.chosen.add(t); else trip.chosen.delete(t);
      card.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
      b.textContent = on ? 'Added' : 'Add to trip';
      refreshDay(+card.closest('[id^=sights]').id.slice(6));
      saveLink(); drawSights();
    } else if (b.dataset.far) {
      var n = +b.closest('.far').id.slice(3);
      trip.chosen.add(b.dataset.far);
      renderDaySights(n); saveLink(); drawSights();
    } else if (b.dataset.days) {
      var copy = Object.assign({}, trip.opts, { days: +b.dataset.days, stay: {} });
      fillForm(copy);
      run(copy, trip.chosen);
    } else if (b.closest('.bingo')) {
      b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
    }
  });

  function allChosen() { return (trip.sights || []).concat(trip.far || []).filter(function (s) { return trip.chosen.has(s.title); }); }

  out.addEventListener('change', function (ev) {
    var item = ev.target.dataset.pack;
    if (item) {
      var done = saved('packed').filter(function (x) { return x !== item; });
      store(tripKey('packed'), JSON.stringify(ev.target.checked ? done.concat(item) : done));
      return;
    }
    if (ev.target.dataset.booked) {
      var notes = Object.assign({}, saved('booked'));
      notes[ev.target.dataset.booked] = ev.target.value.trim();
      store(tripKey('booked'), JSON.stringify(notes));
      return;
    }
    if (ev.target.dataset.leave) {
      var day = +ev.target.dataset.leave;
      if (!trip.opts.leave) trip.opts.leave = {};
      trip.opts.leave[day] = +ev.target.value;
      saveLink();
      refreshDay(day);
      var sel = $('times' + day).querySelector('select');
      if (sel) sel.focus();
      return;
    }
    if (ev.target.dataset.nights) { setNights(+ev.target.dataset.nights, +ev.target.value); return; }
    var n = +ev.target.dataset.night;
    if (!n || !ev.target.value) return;
    var o = trip.opts, stay = {};
    // Later nights depend on this one, so they are chosen again.
    trip.plan.days.slice(0, n - 1).forEach(function (d) { stay[d.n] = d.to.name; });
    stay[n] = ev.target.value;
    run(Object.assign({}, o, { stay: stay }), trip.chosen, n);
  });

  out.addEventListener('input', function (ev) {
    if (ev.target.id !== 'mpg' && ev.target.id !== 'price') return;
    store('rw-' + ev.target.id, ev.target.value);
    fuelNow();
  });

  // Staying longer in a town the planner picked turns it into one of the traveller's own stops.
  function setNights(n, nights) {
    var d = trip.plan.days[n - 1], o = Object.assign({}, trip.opts, { stay: {}, via: trip.opts.via.map(function (v) { return Object.assign({}, v); }) });
    if (o.days && d.dayNo < trip.plan.arrive.day) o.days = trip.plan.arrive.day + nights - d.to.nights;
    if (d.to.turn) o.toNights = nights;
    else if (d.to.own != null) o.via[d.to.own].nights = nights;
    else {
      var turn = trip.plan.stops.filter(function (s) { return s.turn; })[0], home = !!turn && d.to.idx > turn.idx;
      var before = trip.plan.days.reduce(function (all, x) { return all.concat(x.via, x.to); }, []).filter(function (s) { return s.own != null && s.idx < d.to.idx; });
      var place = before.length ? Math.max.apply(null, before.map(function (s) { return s.own; })) + 1 : 0;
      o.via.splice(place, 0, { query: d.to.name, nights: nights, home: home });
    }
    trip.plan.days.slice(0, n - 1).forEach(function (x) { if (x.to.own == null && !x.to.turn) o.stay[x.n] = x.to.name; });
    fillForm(o);
    run(o, trip.chosen, n);
  }

  // ---------- saved trips (this browser only) ----------

  function savedTrips() { try { return JSON.parse(store('rw-trips')) || []; } catch (x) { return []; } }

  function isSaved() {
    var id = tripKey('trip'), list = savedTrips();
    for (var i = 0; i < list.length; i++) if (list[i].id === id && Offline.sameTrip(list[i].url, location.search)) return true;
    return false;
  }

  function saveTrip(btn) {
    var p = trip.plan, last = p.days[p.days.length - 1], url = location.search, id = tripKey('trip');
    var list = savedTrips().filter(function (t) { return t.id !== id; });
    list.unshift({ id: id, url: url, title: p.title, from: p.days[0].date, to: last.date, days: p.totalDays });
    store('rw-trips', JSON.stringify(list.slice(0, 30)));
    btn.textContent = savedTrips().some(function (t) { return t.id === id && t.url === url; }) ? 'Saved' : 'Could not save';
    setTimeout(function () { btn.textContent = 'Save trip'; }, 2500);
    showSaved();
    Offline.forget(id).then(function () { return Offline.keep(id); }).catch(function () { /* the trip is saved either way */ });
  }

  function showSaved() {
    var list = savedTrips(), box = $('saved');
    box.hidden = !list.length;
    box.innerHTML = '<h3>Your saved trips</h3><ul class="stays">' + list.map(function (t) {
      return '<li><div><b><a href="plan.html' + e(t.url) + '">' + e(t.title) + '</a></b><small>' + R.fmtDate(t.from) + (t.to !== t.from ? ' to ' + R.fmtDate(t.to) : '') + '</small></div>' +
        '<div class="links"><button type="button" data-forget="' + e(t.id) + '">Delete</button></div></li>'; }).join('') + '</ul><p class="muted">Saved in this browser only, and they open without a signal. Some phones clear them after a week without a visit, so keep the link from “Share this trip” too.</p>';
  }

  $('saved').addEventListener('click', function (ev) {
    var id = ev.target.dataset.forget;
    if (!id) return;
    store('rw-trips', JSON.stringify(savedTrips().filter(function (t) { return t.id !== id; })));
    showSaved();
    Offline.forget(id).catch(function () { /* the listing is gone either way */ });
  });

  function showOffline() { $('offline').hidden = navigator.onLine; }
  showOffline();
  window.addEventListener('online', showOffline);
  window.addEventListener('offline', showOffline);
  Offline.start();

  var sightRows = null;
  function loadSights() {
    if (!sightRows) sightRows = fetch('sights-us.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(function (x) { sightRows = null; throw x; });
    return sightRows;
  }

  async function run(opts, chosen, keepNight) {
    var me = ++runNo, btn = $('go'), rows = loadSights();
    rows.catch(function () { /* reported on the page */ });
    btn.disabled = $('surprise').disabled = true;
    statusEl.classList.toggle('floating', !!keepNight);
    if (!keepNight) { out.innerHTML = ''; trip = null; $('keep').hidden = true; }   // stops lookups still running for the old trip
    try {
      var outlines = fetch('states-us.json').then(function (r) { return r.json(); }).catch(function () { return {}; });
      var plan = await R.buildPlan(Object.assign({ beds: function (stop, coords) { return X.countStays(stop, opts.sleep, coords); } }, opts), status);
      if (me !== runNo) return;
      status('');
      trip = { plan: plan, states: X.statesCrossed(plan.coords, await outlines), opts: opts, sights: null, chosen: new Set(chosen || []), theme: trip && keepNight ? trip.theme : '', shown: {}, listed: {}, detourKey: {}, breaks: {}, road: {}, roadKey: {} };
      var mine = trip;
      saveLink();
      render();
      fold(true);
      if (!keepNight) window.scrollTo(0, 0);
      if (keepNight) { var s = out.querySelector('[data-night="' + keepNight + '"]'); if (s) { s.scrollIntoView({ block: 'center' }); s.focus({ preventScroll: true }); } }
      renderBreaks(mine).catch(function () { /* the plan works without them */ });
      renderStays(mine).then(function () { if (trip === mine && me === runNo) return renderEats(mine); }).
        then(function () { if (trip === mine && me === runNo && isSaved()) return Offline.keep(tripKey('trip')); }).
        catch(function () { /* the plan works without the copies */ });
      try { mine.rows = await rows; mine.sights = X.sightsForPlan(mine.rows, plan); mine.far = X.bigDetours(await rows, plan.coords); } catch (x) { mine.sights = []; mine.sightsFailed = true; }
      if (trip === mine) { renderSights(); deal(); }
    } catch (err) {
      if (me !== runNo) return;
      status(err.message || 'Something went wrong. Please try again in a minute.', true);
      if (!keepNight) fold(false);
    } finally { if (me === runNo) btn.disabled = $('surprise').disabled = false; }
  }

  f.addEventListener('submit', function (ev) { ev.preventDefault(); run(readForm()); });

  var lastSurprise = '';
  function typedTrip() {
    return [f.elements.from.value, f.elements.to.value].concat(readVias().map(function (v) { return v.query; })).join(' ').trim();
  }
  function calmSurprise() {
    delete $('surprise').dataset.sure;
    $('surprise').textContent = 'Surprise me';
  }
  function surprise() {
    calmSurprise();
    var s, now = f.elements.to.value;
    do s = SURPRISES[Math.floor(Math.random() * SURPRISES.length)]; while (s[1] === now);
    f.elements.from.value = s[0]; f.elements.to.value = s[1]; f.elements.hours.value = s[2]; f.elements.days.value = '';
    showSteps();
    $('vias').textContent = '';
    lastSurprise = typedTrip();
    run(readForm());
  }
  function askSurprise() {
    var typed = typedTrip();
    if (typed && typed !== lastSurprise && !$('surprise').dataset.sure) {
      $('surprise').dataset.sure = '1';
      $('surprise').textContent = 'Replace the trip you typed?';
      $('surprise').focus();
      return;
    }
    surprise();
  }
  $('surprise').addEventListener('click', askSurprise);
  $('surprise').addEventListener('blur', calmSurprise);

  // ---------- open from a link ----------

  function usualLeave() {
    var v = q.get('days') || q.get('hours') ? q.get('leave') : store('rw-leave');
    var n = +v;
    return v && n >= 240 && n <= 1200 && n % 30 === 0 ? n : 480;
  }

  var q = new URLSearchParams(location.search), today = new Date().toISOString().slice(0, 10);
  ['from', 'to', 'hours', 'days'].forEach(function (k) { if (q.get(k)) f.elements[k].value = q.get(k); });
  f.elements.date.value = q.get('date') || R.addDays(today, 7);
  showSteps();
  f.elements.leaveat.innerHTML = Times.leaveOptions().map(function (o) { return '<option value="' + o[0] + '">' + o[1] + '</option>'; }).join('');
  f.elements.leaveat.value = usualLeave();
  f.elements.leaveat.addEventListener('change', function () { store('rw-leave', f.elements.leaveat.value); });
  if (q.get('sleep') === 'camp') f.elements.sleep.value = 'camp';
  if (q.get('back')) { f.elements.back.checked = true; f.elements.tonights.value = Math.max(1, parseInt(q.get('tonights'), 10) || 1); }
  q.getAll('via').forEach(function (v) { var m = v.split('|'); viaRow({ query: m[0], nights: Math.min(14, parseInt(m[1], 10) || 0), home: m[2] === 'home' }); });
  showBack();
  showSaved();
  if (q.get('surprise')) surprise();
  else if (q.get('from') && q.get('to')) {
    var o = readForm();
    q.forEach(function (v, k) { var m = /^night(\d+)$/.exec(k); if (m) o.stay[m[1]] = v; });
    q.forEach(function (v, k) { var m = /^leave(\d+)$/.exec(k); if (m) { var x = +v; if (x >= 240 && x <= 1200) o.leave[m[1]] = x; } });
    run(o, q.getAll('see'));
  }
})();
