// Roadward extras: places to stay, sights along the drive, daylight, fuel, and take-along files.
// Works on the plan that planner.js builds. Data: Nominatim/OpenStreetMap (lodging),
// sights-us.json (Wikipedia and Wikidata, built by tools/build-sights.py).
(function (root) {
  'use strict';

  var R = typeof module !== 'undefined' && module.exports ? require('./planner.js') : root.Roadward;
  function photoUrl(path) { return 'https://' + (path.indexOf('/thumb/') > 0 ? 'thumb' : 'upload') + '.wikimedia.org/wikipedia/' + path; }

  // ---------- places to stay ----------

  var LODGING = {
    hotel: { phrases: ['hotel', 'motel'], types: ['hotel', 'motel', 'guest_house', 'hostel'], km: 12, noun: 'hotels and motels' },
    camp: { phrases: ['camp site', 'caravan site'], types: ['camp_site', 'caravan_site'], km: 35, noun: 'campgrounds' }
  };
  var NOT_LODGING = /\b(retirement|senior|assisted|manufactured home|mobile home|apartments?|sign|closed|former|abandoned|office|famcamp|scout|overflow|overnight)\b/i;

  function viewbox(p, km) {
    var dLat = km / 111, dLon = dLat / Math.max(0.2, Math.cos(p.lat * Math.PI / 180));
    return [p.lon - dLon, p.lat + dLat, p.lon + dLon, p.lat - dLat].map(function (x) { return x.toFixed(4); }).join(',');
  }

  function webUrl(u) {
    if (!u) return null;
    u = String(u).split(';')[0].trim();
    if (!/^https?:\/\//i.test(u)) u = /^[\w-]+(\.[\w-]+)+(\/|$)/.test(u) ? 'https://' + u : '';
    return /^https?:\/\/[^\s"'<>]+$/i.test(u) && !/yahoo\.com|facebook\.com|yelp\.com/i.test(u) ? u : null;
  }

  // Small places let their web addresses lapse and strangers take them over, and a page can't
  // check that from the browser. So only link sites run by hotel and campground chains or governments;
  // for the rest the map link leads to the current details.
  var TRUSTED = /(^|\.)(marriott|hilton|hyatt|ihg|wyndhamhotels|choicehotels|bestwestern|radissonhotels|motel6|redroof|extendedstayamerica|woodspring|drury|druryhotels|laquinta|sonesta|redlion|omnihotels|fourseasons|accor|cobblestonestay|staycobblestone|myplacehotels|koa|thousandtrails|recreation|reserveamerica)\.(com|gov)$|\.gov$|\.(state|parks)\.[a-z]{2}\.us$|\.gc\.ca$/i;

  function trustedSite(u) {
    try { return u && TRUSTED.test(new URL(u).hostname) ? u : null; } catch (e) { return null; }
  }

  // Turns raw Nominatim rows into a short, clean list: real, named places only, one row per
  // place, the ones with a website or phone first (a sign the listing is maintained),
  // then the ones closest to the route.
  function cleanLodging(rows, kind, stop, coords) {
    var seen = [], out = [];
    rows.forEach(function (r) {
      var x = r.extratags || {}, name = (r.name || '').trim(), a = r.address || {};
      if (!name || LODGING[kind].types.indexOf(r.type) < 0 || NOT_LODGING.test(name)) return;
      if (x.access === 'private' || x.disused === 'yes' || x['disused:tourism']) return;
      var p = { name: name, type: r.type.replace('_', ' '), lat: +r.lat, lon: +r.lon,
                site: webUrl(x.website || x['contact:website'] || x.url), phone: (x.phone || x['contact:phone'] || '').split(';')[0].trim() || null,
                address: [[a.house_number, a.road].filter(Boolean).join(' '), a.city || a.town || a.village].filter(Boolean).join(', ') };
      if (seen.some(function (s) { return R.km(s.lat, s.lon, p.lat, p.lon) < 0.25 && sameName(s.name, p.name); })) return;
      seen.push(p);
      p.townKm = R.km(stop.lat, stop.lon, p.lat, p.lon);
      p.routeKm = coords ? distanceToRoute(p, coords, stop.idx) : null;
      p.link = trustedSite(p.site);
      p.score = (p.site ? 0 : 6) + (p.phone ? 0 : 2) + (p.routeKm == null ? p.townKm : p.routeKm);
      out.push(p);
    });
    return out.sort(function (x, y) { return x.score - y.score; });
  }

  function sameName(a, b) {
    var f = function (s) { return s.toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ')[0]; };
    return f(a) === f(b);
  }

  // Distance to the nearest part of the route within about 60 km of the stop.
  function distanceToRoute(p, coords, idx) {
    var best = Infinity;
    [1, -1].forEach(function (step) {
      for (var i = idx; i >= 0 && i < coords.length; i += step) {
        var c = coords[i];
        best = Math.min(best, R.km(p.lat, p.lon, c[1], c[0]));
        if (R.km(coords[idx][1], coords[idx][0], c[1], c[0]) > 60) break;
      }
    });
    return best;
  }

  var found = {};   // lookups already made on this page
  // Raw Nominatim rows around a stop, one search per phrase until enough(rows) says to stop.
  async function lookup(kind, phrases, km, stop, enough) {
    var key = 'rw-stay:' + kind + ':' + stop.lat.toFixed(3) + ',' + stop.lon.toFixed(3), rows = found[key] || null;
    try { rows = rows || JSON.parse(sessionStorage.getItem(key)); } catch (e) { /* private mode */ }
    if (rows) return rows;
    rows = [];
    for (var i = 0; i < phrases.length; i++) {
      if (i && enough(rows)) break;   // spare the free service another search
      rows = rows.concat(await R.nominatim('search?format=jsonv2&extratags=1&addressdetails=1&bounded=1&limit=40&q=' +
        encodeURIComponent(phrases[i]) + '&viewbox=' + viewbox(stop, km)));
    }
    found[key] = rows;
    try { sessionStorage.setItem(key, JSON.stringify(rows)); } catch (e) { /* full or blocked */ }
    return rows;
  }

  async function lodging(stop, kind, coords) {
    var L = LODGING[kind];
    return cleanLodging(await lookup(kind, L.phrases, L.km, stop, function (rows) {
      return cleanLodging(rows, kind, stop, coords).filter(function (x) { return x.site; }).length >= 8;
    }), kind, stop, coords);
  }

  async function countStays(stop, kind, coords) { return (await lodging(stop, kind || 'hotel', coords)).length; }

  function bookingUrl(what, checkin, nights) {
    return 'https://www.booking.com/searchresults.html?ss=' + encodeURIComponent(what) + '&checkin=' + checkin +
      '&checkout=' + R.addDays(checkin, nights || 1) + '&group_adults=2&no_rooms=1';
  }

  function mapsSearch(q) { return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q); }

  // ---------- dinner ----------

  var CHAINS = /^(applebee|arby|bob evans|bojangles|bonefish|buffalo wild|burger king|carl'?s jr|carrabba|cheddar'?s|cheesecake factory|chick-fil|chili'?s|chipotle|ci-?ci'?s|cracker barrel|culver|dairy queen|del taco|denny|domino|dunkin|firehouse subs|five guys|freddy'?s|golden corral|hardee|hooters|huddle house|ihop|jack in the box|jersey mike|jimmy john|kfc|krispy|little caesar|logan'?s road|long john|longhorn steak|mcdonald|mcalister|noodles & co|o'?charley|olive garden|outback|panda express|panera|papa john|papa murphy|pei wei|perkins|pizza hut|pizza ranch|popeye|qdoba|raising cane|red lobster|red robin|ruby tuesday|shoney|sizzler|smashburger|sonic|starbucks|steak ?['n]+ ?shake|subway|taco bell|taco john|texas roadhouse|tgi friday|village inn|waffle house|wendy|whataburger|wingstop|zaxby)/i;
  var CHAIN_SITE = /^https?:\/\/(locations?|restaurants|stores?)\.|store-locator/i;
  var DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

  // Reads plain OpenStreetMap opening hours for 6:30 PM on a date: { open, until }, or null
  // when they are missing or use rules we don't read (holidays, seasons, sunset).
  function dinnerHours(text, isoDate) {
    if (!text) return null;
    var day = new Date(isoDate + 'T12:00:00Z').getUTCDay(), spans = null, rules = text.split(';');
    for (var i = 0; i < rules.length; i++) {
      var rule = rules[i].trim();
      if (!rule || /^PH (off|closed)$/i.test(rule)) continue;
      if (rule === '24/7') { spans = [[0, 1440]]; continue; }
      var m = /^((?:Mo|Tu|We|Th|Fr|Sa|Su)(?:\s*[-,]\s*(?:Mo|Tu|We|Th|Fr|Sa|Su))*)?\s*(off|closed|\d{1,2}:\d\d\s*-\s*\d{1,2}:\d\d(?:\s*,\s*\d{1,2}:\d\d\s*-\s*\d{1,2}:\d\d)*)$/i.exec(rule);
      if (!m) return null;
      var on = !m[1] || m[1].replace(/\s/g, '').split(',').some(function (r) {
        var ends = r.split('-').map(function (d) { return DAYS.indexOf(d); }), a = ends[0], b = ends[ends.length - 1];
        return a <= b ? day >= a && day <= b : day >= a || day <= b;
      });
      if (!on) continue;
      spans = /^(off|closed)$/i.test(m[2]) ? [] : m[2].split(',').map(function (s) {
        var t = s.trim().split(/\s*-\s*/).map(function (x) { return +x.split(':')[0] * 60 + +x.split(':')[1]; });
        return [t[0], t[1] <= t[0] ? t[1] + 1440 : t[1]];
      });
    }
    var now = (spans || []).filter(function (s) { return s[0] <= 1110 && s[1] > 1110; })[0];
    if (!now) return { open: false };
    var h = Math.floor(now[1] / 60) % 24, min = now[1] % 60;
    return { open: true, until: now[1] - now[0] >= 1440 || now[1] > 1440 + 300 ? null : h === 0 && !min ? 'midnight' : (h % 12 || 12) + (min ? ':' + ('0' + min).slice(-2) : '') + (h < 12 ? ' AM' : ' PM') };
  }

  // Places for dinner near a stop: local kitchens before chains, and places listed as open at
  // dinner time and kept up to date (a website, hours or a phone) before the rest.
  function cleanEats(rows, stop, isoDate) {
    var out = [];
    rows.forEach(function (r) {
      var x = r.extratags || {}, name = (r.name || '').trim(), a = r.address || {};
      if (!name || ['restaurant', 'fast_food'].indexOf(r.type) < 0 || /\b(closed|former)\b/i.test(name)) return;
      if (x.access === 'private' || x.disused === 'yes' || x['disused:amenity']) return;
      var site = webUrl(x.website || x['contact:website'] || x.url), hours = dinnerHours(x.opening_hours, isoDate);
      if (hours && !hours.open) return;
      var p = { name: name, lat: +r.lat, lon: +r.lon, hours: hours, chain: !!x.brand || CHAINS.test(name) || CHAIN_SITE.test(site || ''),
                phone: (x.phone || x['contact:phone'] || '').split(';')[0].trim() || null,
                food: (x.cuisine || '').split(';').slice(0, 2).map(function (c) { return c.trim().replace(/_/g, ' '); }).filter(Boolean).join(', '),
                address: [[a.house_number, a.road].filter(Boolean).join(' '), a.city || a.town || a.village].filter(Boolean).join(', ') };
      if (out.some(function (s) { return s.name.toLowerCase() === name.toLowerCase(); })) return;
      p.townKm = R.km(stop.lat, stop.lon, p.lat, p.lon);
      p.score = (p.chain ? 20 : 0) + (site ? 0 : 5) + (hours ? 0 : 2) + (p.phone ? 0 : 1) + (/breakfast|coffee|donut|ice cream/.test(p.food) ? 4 : 0) + p.townKm;
      out.push(p);
    });
    return out.sort(function (p, q) { return p.score - q.score; });
  }

  async function eats(stop, isoDate) {
    return cleanEats(await lookup('eat', ['restaurant', 'fast food'], 8, stop, function (rows) { return cleanEats(rows, stop, isoDate).length >= 3; }), stop, isoDate);
  }

  // ---------- breaks ----------

  var LONG_GAP = 75 * 1609.344, GAP_KM = 10;   // a town within about 6 miles of the road counts as on the way

  // Towns to stop in about every two hours of a day's drive, and stretches of 75 miles or more
  // without a town of 1,000 people near the road, where it pays to fill up first.
  function breaks(plan, day, towns) {
    var T = plan.T, D = plan.D, i0 = day.from.idx, t0 = T[i0], count = Math.max(0, Math.ceil(day.duration / 7800) - 1);
    var around = R.townsNearRoute(towns, plan.coords.slice(i0, day.to.idx + 1), GAP_KM).map(function (t) { return Object.assign(t, { idx: t.idx + i0 }); })
      .sort(function (a, b) { return a.idx - b.idx; });
    var near = around.filter(function (t) { return t.offKm <= 4; });
    var stops = [], gaps = [];
    for (var k = 1; k <= count; k++) {
      var want = day.duration * k / (count + 1), best = null, bestScore = Infinity;
      near.forEach(function (t) {
        var into = T[t.idx] - t0, off = Math.abs(into - want) / 60, score = off - (t.big ? 12 : 0) + t.offKm * 3;
        if (off > 35 || into < 1800 || day.duration - into < 1800 || stops.some(function (s) { return into - s.into < 3000; })) return;
        if (score < bestScore) { bestScore = score; best = t; }
      });
      if (best) stops.push({ name: best.name, lat: best.lat, lon: best.lon, idx: best.idx, into: T[best.idx] - t0, big: best.big });
    }
    var last = day.from;
    around.concat([day.to]).forEach(function (t) {
      if (D[t.idx] - D[last.idx] >= LONG_GAP) gaps.push({ name: last.name, meters: D[t.idx] - D[last.idx], next: t.name });
      last = t;
    });
    return { stops: stops, gaps: gaps };
  }

  // ---------- sights ----------

  var THEMES = {
    quirky: ['Roadside oddity', 'Giant statue', 'Ghost town', 'Attraction', 'Crater'],
    nature: ['National park', 'National monument', 'State park', 'Waterfall', 'Natural arch', 'Cave', 'Canyon', 'Hot spring', 'Dunes', 'Rock formation', 'Mountain pass', 'Garden', 'Lookout', 'Crater'],
    history: ['Historic site', 'Memorial', 'Battlefield', 'Fort', 'Monument', 'Lighthouse', 'Covered bridge', 'Ghost town', 'Heritage railway', 'Train museum', 'National monument'],
    family: ['Museum ship', 'Zoo', 'Aquarium', 'Amusement park', 'Water park', 'Science museum', 'Planetarium', 'Train museum', 'Aviation museum', 'Car museum', 'Heritage railway', 'Roadside oddity']
  };
  var MAX_SIGHT_KM = 13;   // about 8 miles off the route

  function sightFrom(row, idx, offKm) {
    return { title: row[0], name: row[0].replace(/ \([^()\d]*\)$/, ''), kind: row[1], lat: row[2], lon: row[3], views: row[4], blurb: row[5],
             thumb: row[6] ? photoUrl(row[6]) : null, url: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(row[0].replace(/ /g, '_')), idx: idx, offKm: offKm };
  }

  // All sights close to the route, in driving order.
  function sightsNearRoute(rows, coords) {
    var asTowns = rows.map(function (r) { return [r[0], '', r[2], r[3], 0, r]; });
    var byName = {};
    rows.forEach(function (r) { byName[r[0] + ', '] = r; });
    return R.townsNearRoute(asTowns, coords, MAX_SIGHT_KM)
      .map(function (t) { return sightFrom(byName[t.name], t.idx, t.offKm); })
      .sort(function (a, b) { return a.idx - b.idx; });
  }

  // On a round trip most sights are near the road both ways. Keep the best ones for the way out
  // and leave the rest for the way home, so neither direction runs dry.
  function sightsForPlan(rows, plan) {
    var turn = plan.stops.filter(function (s) { return s.turn; })[0];
    if (!turn) return sightsNearRoute(rows, plan.coords);
    var out = sightsNearRoute(rows, plan.coords.slice(0, turn.idx + 1)), home = sightsNearRoute(rows, plan.coords.slice(turn.idx)), first = {}, later = {};
    plan.days.forEach(function (d) { if (d.to.idx <= turn.idx) pickSights(out, plan, d.n, '', 6).forEach(function (s) { first[s.title] = true; }); });
    home = home.filter(function (s) { s.idx += turn.idx; return !first[s.title] && (later[s.title] = true); });
    return out.filter(function (s) { return !later[s.title]; }).concat(home);
  }

  // The best sights within about 25 miles of a place, for days without a drive.
  function sightsAround(rows, place, theme, max) {
    return rows.map(function (r) { return sightFrom(r, 0, R.km(place.lat, place.lon, r[2], r[3])); })
      .filter(function (s) { return s.offKm < 40 && (!theme || THEMES[theme].indexOf(s.kind) >= 0); })
      .sort(function (a, b) { return (Math.log(b.views + 10) - b.offKm * 0.03) - (Math.log(a.views + 10) - a.offKm * 0.03); }).slice(0, max);
  }

  var DETOUR_KM = 60, FAMOUS = 6000, FAMOUS_PARK = 2500;   // about 37 miles; monthly page views in winter
  var BIG_KINDS = ['National park', 'National monument', 'Memorial', 'Canyon', 'Crater', 'Dunes', 'Waterfall', 'Cave', 'State park', 'Roadside oddity', 'Natural arch', 'Historic site', 'Battlefield'];

  // Famous outdoor places too far off the road for a quick stop but worth knowing about, best first.
  function bigDetours(rows, coords) {
    var by = {}, big = rows.filter(function (r) { return r[4] >= (/^National/.test(r[1]) ? FAMOUS_PARK : FAMOUS) && BIG_KINDS.indexOf(r[1]) >= 0; });
    big.forEach(function (r) { by[r[0] + ', '] = r; });
    return R.townsNearRoute(big.map(function (r) { return [r[0], '', r[2], r[3], 0]; }), coords, DETOUR_KM)
      .filter(function (t) { return t.offKm > MAX_SIGHT_KM; })
      .map(function (t) { return sightFrom(by[t.name], t.idx, t.offKm); })
      .sort(function (a, b) { return b.views - a.views; });
  }

  // The best few sights for one day: popular, close to the road, spread over the drive and
  // varied. Skips the first 25 km of the trip (home turf). theme narrows the kinds.
  function pickSights(sights, plan, dayNo, theme, max) {
    var d = plan.days[dayNo - 1], T = plan.T, t0 = T[d.from.idx], span = Math.max(1, d.duration), home = plan.stops[0];
    var pool = sights.filter(function (s) {
      if (s.idx < d.from.idx || s.idx >= d.to.idx + (dayNo === plan.days.length ? 1 : 0)) return false;
      if (R.km(home.lat, home.lon, s.lat, s.lon) < 25) return false;
      return !theme || THEMES[theme].indexOf(s.kind) >= 0;
    });
    var picked = [], kinds = {}, bins = {};
    while (picked.length < max && pool.length) {
      var best = null, bestScore = -Infinity;
      pool.forEach(function (s) {
        var bin = Math.min(4, Math.floor((T[s.idx] - t0) / span * 5));
        var score = Math.log(s.views + 10) - s.offKm * 0.12 - (kinds[s.kind] || 0) * 0.9 - (bins[bin] || 0) * 1.1 +
          (s.kind === 'Roadside oddity' ? 1.2 : 0) + (s.thumb ? 1.5 : 0) - (/^(Dam|Monument|Mountain pass)$/.test(s.kind) ? 0.8 : 0);
        if (score > bestScore) { bestScore = score; best = s; best.bin = bin; }
      });
      picked.push(best);
      kinds[best.kind] = (kinds[best.kind] || 0) + 1;
      bins[best.bin] = (bins[best.bin] || 0) + 1;
      pool = pool.filter(function (s) { return s !== best && R.km(s.lat, s.lon, best.lat, best.lon) > 0.4; });
    }
    return picked.sort(function (a, b) { return a.idx - b.idx; });
  }

  // Exact miles and minutes a day gains when the chosen sights are driven to.
  async function detour(plan, day, chosen) {
    if (!chosen.length) return { distance: 0, duration: 0 };
    var through = day.via || [], order = function (a, b) { return a.idx - b.idx; };
    var via = [day.from].concat(chosen.concat(through).sort(order), [day.to]);
    var both = [await R.route([day.from].concat(through, [day.to]), false), await R.route(via, false)];
    return {
      distance: Math.max(0, both[1].routes[0].distance - both[0].routes[0].distance),
      duration: Math.max(0, both[1].routes[0].duration - both[0].routes[0].duration) * plan.speedFactor
    };
  }

  // ---------- daylight ----------

  // Sunset as a Date (UTC instant), or null when the sun doesn't set that day. Standard sunrise equation, good to a few minutes.
  function sunset(isoDate, lat, lon) {
    var rad = Math.PI / 180;
    var n = Math.round(Date.parse(isoDate + 'T12:00:00Z') / 86400000 + 2440587.5 - 2451545.0 + 0.0008);
    var J = n - lon / 360, M = (357.5291 + 0.98560028 * J) % 360;
    var C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
    var L = (M + C + 180 + 102.9372) % 360;
    var noon = 2451545.0 + J + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * L * rad);
    var sinD = Math.sin(L * rad) * Math.sin(23.44 * rad), cosD = Math.cos(Math.asin(sinD));
    var cosH = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * sinD) / (Math.cos(lat * rad) * cosD);
    if (cosH < -1 || cosH > 1) return null;
    return new Date((noon + Math.acos(cosH) / rad / 360 - 2440587.5) * 86400000);
  }

  function clock(date, tz) {
    return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz, timeZoneName: 'short' });
  }

  function zoneOffset(tz, date) {
    var p = {};
    new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
      .formatToParts(date).forEach(function (x) { p[x.type] = +x.value; });
    return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - date.getTime()) / 60000);
  }

  // When to leave to arrive before sunset, allowing 15 minutes of breaks per 2 hours driven
  // plus any extra seconds (detours, time at sights). Null without time zones.
  function daylight(day, fromTz, extraSec) {
    var toTz = day.wx && day.wx.tz, set = sunset(day.date, day.to.lat, day.to.lon);
    if (!toTz || !fromTz || !set) return null;
    var breaks = Math.floor(day.duration / 7200) * 900;
    var leave = new Date(Math.floor((set.getTime() - (day.duration + breaks + (extraSec || 0)) * 1000) / 300000) * 300000);
    var shift = zoneOffset(toTz, set) - zoneOffset(fromTz, set);
    var hour = +new Intl.DateTimeFormat('en-US', { timeZone: fromTz, hourCycle: 'h23', hour: 'numeric' }).format(leave);
    var sameDay = new Intl.DateTimeFormat('en-CA', { timeZone: fromTz }).format(leave) === day.date;
    return { sunset: clock(set, toTz), leave: clock(leave, fromTz), breaksMin: breaks / 60, shiftMin: shift, dark: !sameDay || hour < 6 };
  }

  // ---------- road closures ----------

  // Full closures from the states' own feeds, collected every two hours by tools/build-closures.py.
  var CLOSURES = 'https://raw.githubusercontent.com/jammicha/roadward/live-data/closures.json';

  async function loadClosures() {
    var r = await fetch(CLOSURES);
    if (!r.ok) throw new Error('closures: HTTP ' + r.status);
    var data = await r.json();
    if (Date.now() - Date.parse(data.made) > 12 * 3600000) throw new Error('closures: out of date');
    return data;
  }

  // Points every 100 m or so along a line (at most 300), with its length in km.
  function sample(pts) {
    var len = 0, out = [pts[0]], i;
    for (i = 1; i < pts.length; i++) len += R.km(pts[i - 1][1], pts[i - 1][0], pts[i][1], pts[i][0]);
    var gap = Math.max(0.1, len / 300);
    for (i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i], n = Math.ceil(R.km(a[1], a[0], b[1], b[0]) / gap);
      for (var k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
    }
    return { pts: out, km: len };
  }

  var ON_ROAD_KM = 0.04, HEADING = { northbound: [0, 1], southbound: [0, -1], eastbound: [1, 0], westbound: [-1, 0] };

  // Closures that lie along the route (not ones on a road that only crosses it), in the direction
  // driven, on the day they are reached. Each has the plan day and its stretch of the route.
  // Goes day by day, because a round trip drives the same road twice.
  function closuresOnRoute(list, plan) {
    return plan.days.reduce(function (all, day) { return all.concat(closuresOnDay(list, plan, day)); }, []);
  }

  function closuresOnDay(list, plan, day) {
    var coords = plan.coords, D = plan.D, cell = 0.02, grid = {};
    // The day's straight pieces by map square, so each closure only looks at the ones close by.
    for (var i = day.from.idx; i < day.to.idx; i++) {
      var a = coords[i], b = coords[i + 1];
      for (var x = Math.floor(Math.min(a[0], b[0]) / cell - 0.05); x <= Math.floor(Math.max(a[0], b[0]) / cell + 0.05); x++)
        for (var y = Math.floor(Math.min(a[1], b[1]) / cell - 0.05); y <= Math.floor(Math.max(a[1], b[1]) / cell + 0.05); y++)
          (grid[x + ':' + y] = grid[x + ':' + y] || []).push(i);
    }
    function onRoute(p) {   // { at: metres along the route, idx } or null
      var best = null, near = grid[Math.floor(p[0] / cell) + ':' + Math.floor(p[1] / cell)] || [];
      near.forEach(function (i) {
        var a = coords[i], b = coords[i + 1], kx = 111.32 * Math.cos(p[1] * Math.PI / 180), ky = 110.57;
        var dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky, px = (p[0] - a[0]) * kx, py = (p[1] - a[1]) * ky, L = dx * dx + dy * dy;
        var t = L ? Math.max(0, Math.min(1, (px * dx + py * dy) / L)) : 0, off = Math.hypot(px - t * dx, py - t * dy);
        if (off <= ON_ROAD_KM && (!best || off < best.off)) best = { off: off, idx: i, at: D[i] + t * (D[i + 1] - D[i]) };
      });
      return best;
    }
    var out = [];
    list.forEach(function (c) {
      var line = sample(c.pts), hits = line.pts.map(onRoute).filter(Boolean);
      if (hits.length < 2) return;
      hits.sort(function (p, q) { return p.at - q.at; });
      var first = hits[0], last = hits[hits.length - 1], shared = (last.at - first.at) / 1000;
      if (shared < 0.03 || shared < Math.min(0.25, line.km * 0.5)) return;
      if (shared > line.km * 1.5 + 0.1) return;                                                  // crosses the route twice
      if (c.pts.length > 2 && hits.length < 0.4 * line.pts.length * Math.min(1, shared / line.km)) return;
      var from = coords[first.idx], to = coords[last.idx + 1], h = HEADING[c.dir];
      if (h) {
        var ex = (to[0] - from[0]) * Math.cos(from[1] * Math.PI / 180), ny = to[1] - from[1];
        if ((ex * h[0] + ny * h[1]) / (Math.hypot(ex, ny) || 1) < -0.3) return;                  // the other side of the road
      }
      if (c.start.slice(0, 10) > day.date || (c.end && c.end < day.date + 'T14:00')) return;
      if (out.some(function (o) { return o.closure.road === c.road && Math.abs(o.from.at - first.at) < 2000; })) return;
      out.push({ closure: c, day: day.n, from: first, to: last });
    });
    return out.sort(function (p, q) { return p.from.at - q.from.at; });
  }

  // Does a closure's road name fit what the route drives there? Numbers decide when both have them.
  function sameRoad(closed, driven) {
    var nums = function (s) { return s.match(/\d+/g) || []; };
    var words = function (s) { return (s.toLowerCase().match(/[a-z]{3,}/g) || []).filter(function (w) { return !/^(road|street|avenue|ave|drive|highway|hwy|route|north|south|east|west|old|the)$/.test(w); }); };
    var share = function (f) { var a = f(closed), b = f(driven); return a.some(function (x) { return b.indexOf(x) >= 0; }); };
    if (!driven.trim() || share(nums) || share(words)) return true;
    return false;
  }

  // Frontage roads run beside highways, so ask the router which road the route is on at each match.
  async function closures(plan, data) {
    var found = closuresOnRoute(data.closures, plan), out = [];
    for (var i = 0; i < found.length && out.length < 10; i++) {
      var f = found[i], a = plan.coords[f.from.idx], b = plan.coords[f.to.idx + 1];
      try {
        var r = await R.route([{ lon: a[0], lat: a[1] }, { lon: b[0], lat: b[1] }], false, true), driven = '';
        r.routes[0].legs[0].steps.forEach(function (s) { driven += ' ' + (s.ref || '') + ' ' + (s.name || ''); });
        if (!sameRoad(f.closure.road, driven)) continue;
      } catch (e) { /* keep it: a needless check beats a missed closure */ }
      out.push(f);
    }
    return out;
  }

  // ---------- trip facts ----------

  function inside(rings, lon, lat) {
    var odd = false;
    rings.forEach(function (r) {
      for (var i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
        if ((r[i + 1] > lat) !== (r[j + 1] > lat) && lon < (r[j] - r[i]) * (lat - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) odd = !odd;
      }
    });
    return odd;
  }

  // States and provinces in driving order, from their outlines (states-us.json), checked every
  // 2 km. Two checks in a row are needed, so a border road doesn't add a state you never enter.
  function statesCrossed(coords, outlines) {
    var out = [], run = null, last = null;
    coords.forEach(function (c, i) {
      if (last && i !== coords.length - 1 && R.km(last[1], last[0], c[1], c[0]) < 2) return;
      last = c;
      var st = run && inside(outlines[run], c[0], c[1]) ? run :
        Object.keys(outlines).filter(function (k) { return inside(outlines[k], c[0], c[1]); })[0] || null;
      if (st && st === run && out[out.length - 1] !== st && out.indexOf(st) < 0) out.push(st);
      run = st;
    });
    return out;
  }

  // Each US state's page of official road-condition links. Canadian provinces have none here.
  var CANADA = ['BC', 'AB', 'SK', 'MB', 'ON', 'QC', 'NB', 'NS', 'PE', 'NL', 'YT', 'NT', 'NU'];
  function roadLinks(states) {
    return states.filter(function (s) { return CANADA.indexOf(s) < 0; }).map(function (s) {
      return { state: s, url: 'https://www.fhwa.dot.gov/trafficinfo/' + s.toLowerCase() + '.htm' };
    });
  }

  function fuel(meters, mpg, price) {
    var gal = meters / 1609.344 / mpg;
    return { gallons: gal, cost: gal * price };
  }

  // ---------- take-along files ----------

  function xml(s) { return R.esc(s); }

  function gpx(plan, chosen) {
    var pts = plan.stops.map(function (s, i) {
      return { lat: s.lat, lon: s.lon, name: (i === 0 ? 'Start: ' : i === plan.stops.length - 1 ? 'End: ' : 'Sleep: ') + s.name };
    }).concat(chosen.map(function (s) { return { lat: s.lat, lon: s.lon, name: s.title }; }));
    var line = plan.coords.filter(function (c, i) { return i % 5 === 0 || i === plan.coords.length - 1; });
    return '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Roadward" xmlns="http://www.topografix.com/GPX/1/1">\n' +
      pts.map(function (p) { return '<wpt lat="' + p.lat + '" lon="' + p.lon + '"><name>' + xml(p.name) + '</name></wpt>'; }).join('\n') +
      '\n<trk><name>' + xml(plan.title) + '</name><trkseg>\n' +
      line.map(function (c) { return '<trkpt lat="' + c[1] + '" lon="' + c[0] + '"/>'; }).join('\n') + '\n</trkseg></trk>\n</gpx>\n';
  }

  function icsText(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }

  // Calendar lines may hold at most 75 octets; longer ones continue on a line starting with a space.
  function fold(line) {
    var out = '', len = 0;
    Array.from(line).forEach(function (ch) {
      var b = ch.codePointAt(0) < 0x80 ? 1 : ch.codePointAt(0) < 0x800 ? 2 : ch.codePointAt(0) < 0x10000 ? 3 : 4;
      if (len + b > 74) { out += '\r\n '; len = 1; }
      out += ch; len += b;
    });
    return out;
  }

  function ics(plan, chosenByDay, pageUrl, booked) {
    var stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Roadward//Trip planner//EN'];
    plan.days.forEach(function (d) {
      var sights = (chosenByDay[d.n] || []).map(function (s) { return s.title; });
      var note = R.fmtMiles(d.distance) + ' miles, about ' + R.fmtDuration(d.duration) + ' of driving.' +
        (sights.length ? '\nStops: ' + sights.join(', ') + '.' : '') + (booked && booked[d.to.name] ? '\nBooked: ' + booked[d.to.name] : '') + '\n' + pageUrl;
      lines.push('BEGIN:VEVENT', 'UID:' + d.date + '-' + d.to.lat.toFixed(4) + d.to.lon.toFixed(4) + '@roadward', 'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + d.date.replace(/-/g, ''), 'DTEND;VALUE=DATE:' + R.addDays(d.date, 1).replace(/-/g, ''),
        'SUMMARY:' + icsText('Drive ' + d.from.name + ' to ' + d.to.name), 'LOCATION:' + icsText(d.to.name), 'DESCRIPTION:' + icsText(note), 'END:VEVENT');
      if (d.to.nights > 1) lines.push('BEGIN:VEVENT', 'UID:' + d.date + '-stay-' + d.to.lat.toFixed(4) + d.to.lon.toFixed(4) + '@roadward', 'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + R.addDays(d.date, 1).replace(/-/g, ''), 'DTEND;VALUE=DATE:' + R.addDays(d.date, d.to.nights).replace(/-/g, ''),
        'SUMMARY:' + icsText('In ' + d.to.name), 'LOCATION:' + icsText(d.to.name), 'DESCRIPTION:' + icsText(pageUrl), 'END:VEVENT');
    });
    return lines.concat('END:VCALENDAR').map(fold).join('\r\n') + '\r\n';
  }

  // ---------- car bingo ----------

  var SPOT = ['Water tower', 'Red barn', 'Train', 'Horses', 'Hay bales', 'Wind turbine', 'Motorhome', 'Police car', 'Bridge over a river', 'Diner sign',
    'Yellow car', 'Dog in a car', 'Tractor', 'Cows', 'Motorcycle', 'Church steeple', 'Flagpole', 'Billboard for food', 'Car with a bike rack', 'Hawk or eagle',
    'Rest area', 'Gas under your guess', 'School bus', 'Old pickup', 'Tunnel or overpass', 'Someone waving', 'Car carrier', 'Grain silo', 'Antique shop', 'Funny town name'];

  // A 5x5 card: 4 squares are real sights on this trip, some are license plates from the states ahead.
  function bingo(sightTitles, states, random) {
    random = random || Math.random;
    var shuffle = function (a) {
      a = a.slice();
      for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
      return a;
    };
    var special = shuffle(sightTitles).slice(0, 4).concat(shuffle(states).slice(0, 4).map(function (s) { return s + ' license plate'; }));
    var cells = shuffle(special.concat(shuffle(SPOT).slice(0, 24 - special.length)));
    cells.splice(12, 0, 'FREE');
    return cells;
  }

  // Trips for "Surprise me" and the home page. Every one is planned for real by tests/live-check.js.
  var SURPRISES = [
    ['Las Vegas, NV', 'Moab, UT', 5], ['Chicago, IL', 'Nashville, TN', 5], ['San Francisco, CA', 'Portland, OR', 6],
    ['Denver, CO', 'Rapid City, SD', 5], ['New Orleans, LA', 'Savannah, GA', 5], ['Phoenix, AZ', 'Santa Fe, NM', 5],
    ['Boston, MA', 'Bar Harbor, ME', 4], ['Minneapolis, MN', 'Bozeman, MT', 7], ['Dallas, TX', 'Marfa, TX', 5]
  ];

  var api = { SURPRISES: SURPRISES, photoUrl: photoUrl, lodging: lodging, eats: eats, breaks: breaks, sightsForPlan: sightsForPlan, sightsAround: sightsAround, loadClosures: loadClosures, closures: closures, closuresOnRoute: closuresOnRoute, sameRoad: sameRoad, cleanEats: cleanEats, dinnerHours: dinnerHours, countStays: countStays, cleanLodging: cleanLodging, LODGING: LODGING, bookingUrl: bookingUrl, mapsSearch: mapsSearch, webUrl: webUrl, trustedSite: trustedSite,
    sightsNearRoute: sightsNearRoute, bigDetours: bigDetours, pickSights: pickSights, THEMES: THEMES, detour: detour, sunset: sunset, daylight: daylight,
    statesCrossed: statesCrossed, roadLinks: roadLinks, fuel: fuel, gpx: gpx, ics: ics, bingo: bingo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RoadwardExtras = api;
})(this);
