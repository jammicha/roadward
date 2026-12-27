// Offline unit tests for extras.js. Run: node tests/extras.test.js
const assert = require('assert');
const X = require('../extras.js');

// ---- lodging: junk is dropped, duplicates merge, maintained listings near the route come first
const row = (name, type, lat, lon, extratags) => ({ name, type, lat, lon, extratags, address: { road: 'Main St', town: 'Testville' } });
const coords = Array.from({ length: 101 }, (_, i) => [-101 + i * 0.02, 40]);
const stop = { lat: 40, lon: -100, idx: 50 };
const list = X.cleanLodging([
  row('Far Inn', 'hotel', 40.09, -100, { website: 'https://far.example' }),
  row('No Contact Motel', 'motel', 40.001, -100, {}),
  row('Good Hotel', 'hotel', 40.01, -100, { website: 'https://good.example', phone: '+1 555-0100;+1 555-0101' }),
  row('Good Hotel & Suites', 'hotel', 40.0101, -100, {}),
  row('Pawnee Retirement Hotel', 'hotel', 40, -100, {}),
  row('', 'hotel', 40, -100, {}),
  row('Hotel Cafe', 'cafe', 40, -100, {}),
], 'hotel', stop, coords);
assert.deepStrictEqual(list.map(x => x.name), ['Good Hotel', 'No Contact Motel', 'Far Inn']);
assert.strictEqual(list[0].phone, '+1 555-0100');
assert.ok(Math.abs(list[0].routeKm - 1.11) < 0.05);
assert.strictEqual(X.webUrl('javascript:alert(1)'), null);
assert.strictEqual(X.webUrl('www.example.com/x'), 'https://www.example.com/x');
assert.strictEqual(X.webUrl('https://a.example/"onclick="x'), null);
assert.strictEqual(X.trustedSite('https://www.hilton.com/en/hotels/x/'), 'https://www.hilton.com/en/hotels/x/');
assert.ok(X.trustedSite('https://stateparks.utah.gov/x'));
['https://www.goodlifeonthebricks.com/', 'https://hilton.com.evil.example/', 'https://nothilton.com/', null].forEach(u => assert.strictEqual(X.trustedSite(u), null));
assert.ok(X.bookingUrl('Hampton, Rawlins, WY', '2026-12-31').includes('checkout=2027-01-01'));

// ---- dinner: opening hours are read for 6:30 PM on the day (Dec 28, 2026 is a Monday), unknown rules give null
const hours = (t, d = '2026-12-28') => X.dinnerHours(t, d);
assert.deepStrictEqual(hours('Mo-Th,Su 11:00-21:00; Fr,Sa 11:00-22:30'), { open: true, until: '9 PM' });
assert.deepStrictEqual(hours('Mo-Th,Su 11:00-21:00; Fr,Sa 11:00-22:30', '2027-01-01'), { open: true, until: '10:30 PM' });
assert.deepStrictEqual(hours('Tu-Su 11:00-21:00'), { open: false });
assert.deepStrictEqual(hours('11:00-22:00; Mo off'), { open: false });
assert.deepStrictEqual(hours('Mo-Su 06:00-14:30'), { open: false });
assert.deepStrictEqual(hours('Mo-Fr 11:00-15:00, 16:30-00:00; PH off'), { open: true, until: 'midnight' });
assert.deepStrictEqual(hours('Fr-Mo 17:00-02:00'), { open: true, until: '2 AM' });
assert.deepStrictEqual(hours('24/7'), { open: true, until: null });
[undefined, 'sunrise-sunset', 'Apr-Oct 11:00-21:00', 'Mo-Fr 11:00+'].forEach(t => assert.strictEqual(hours(t), null));

// ---- dinner: local places before chains, closed that evening dropped, duplicates merged
assert.deepStrictEqual(X.cleanEats([
  row("Applebee's", 'restaurant', 40, -100, { website: 'https://a.example', opening_hours: '24/7', phone: '1' }),
  row('Bare Listing', 'restaurant', 40, -100, {}),
  row('Closed Mondays', 'restaurant', 40, -100, { opening_hours: 'Tu-Su 11:00-21:00' }),
  row('Good Kitchen', 'restaurant', 40.01, -100, { website: 'https://g.example', cuisine: 'steak_house;american' }),
  row('good kitchen', 'restaurant', 40.01, -100, {}),
  row('Good Hotel', 'hotel', 40, -100, {}),
], stop, '2026-12-28').map(x => x.name + '|' + x.food), ['Good Kitchen|steak house, american', 'Bare Listing|', "Applebee's|"]);

// ---- sights: near the route only, in order, spread out, theme respected, home turf skipped
const rows = [
  ['Home Museum', 'Museum', 40, -101, 9e5, '', ''], ['Big Ball', 'Roadside oddity', 40.01, -100.4, 500, 'A ball.', 'commons/a.jpg'],
  ['Old Fort', 'Fort', 40.02, -99.9, 800, '', ''], ['Remote Falls', 'Waterfall', 41, -100, 9e5, '', ''], ['State Park', 'State park', 39.97, -99.5, 700, '', '']];
const near = X.sightsNearRoute(rows, coords);
assert.deepStrictEqual(near.map(s => s.title), ['Home Museum', 'Big Ball', 'Old Fort', 'State Park']);
const T = coords.map((_, i) => i * 100);
const plan = { T, stops: [{ lat: 40, lon: -101 }], days: [{ n: 1, from: { idx: 0 }, to: { idx: 100 }, duration: 10000 }] };
assert.deepStrictEqual(X.pickSights(near, plan, 1, '', 6).map(s => s.title), ['Big Ball', 'Old Fort', 'State Park']);
assert.deepStrictEqual(X.pickSights(near, plan, 1, 'history', 6).map(s => s.title), ['Old Fort']);

// ---- famous places further out are offered separately, less-known ones are not
assert.deepStrictEqual(X.bigDetours([['Famous Park', 'National park', 40.3, -100, 90000, '', ''], ['Quiet Park', 'State park', 40.3, -100, 300, '', ''],
  ['Roadside Park', 'National park', 40.01, -100, 90000, '', '']], coords).map(s => s.title), ['Famous Park']);

// ---- closures: only on the road driven, in the direction driven, on the day
const D = coords.map((_, i) => i * 1703.6);
const roadTrip = { coords, D, days: [{ n: 1, date: '2026-12-28', from: { idx: 0 }, to: { idx: 50 } }, { n: 2, date: '2026-12-29', from: { idx: 50 }, to: { idx: 100 } }] };
const shut = (road, dir, pts, start = '2026-12-01T00:00:00+00:00', end = '2027-02-01T00:00:00+00:00') => ({ road, dir, pts, start, end, text: '', state: 'KS' });
const along = [[-99.51, 40.0001], [-99.49, 40.0001]];
assert.deepStrictEqual(X.closuresOnRoute([
  shut('US 1', 'eastbound', along), shut('US 1', 'westbound', along), shut('Crossing Rd', 'northbound', [[-99.8, 39.99], [-99.8, 40.01]]),
  shut('Beside Rd', 'eastbound', along.map(p => [p[0], 40.002])), shut('Over', 'eastbound', along, undefined, '2026-12-20T00:00:00+00:00'),
  shut('Later', 'eastbound', along, '2026-12-30T00:00:00+00:00'), shut('Open-ended', 'eastbound', [[-100.6, 40], [-100.5, 40]], undefined, null)], roadTrip)
  .map(f => f.closure.road + ' day ' + f.day), ['Open-ended day 1', 'US 1 day 2']);
assert.ok(X.sameRoad('I-35', ' I 35 ') && X.sameRoad('Kilpatrick Bridge Rd', ' Kilpatrick Bridge Road') && X.sameRoad('Anything', '  '));
assert.ok(!X.sameRoad('Outer Rd 5', ' I 70 '));

// ---- closures on a round trip: the same road counts on both days, each in its own direction
const there = coords.slice(0, 51), loop = there.concat(there.slice(0, 50).reverse());
const roundTrip = { coords: loop, D: loop.map((_, i) => i * 1703.6), days: [{ n: 1, date: '2026-12-28', from: { idx: 0 }, to: { idx: 50 } }, { n: 2, date: '2026-12-29', from: { idx: 50 }, to: { idx: 100 } }] };
const early = [[-100.6, 40.0001], [-100.5, 40.0001]];
assert.deepStrictEqual(X.closuresOnRoute([shut('US 1', 'eastbound', early), shut('US 2', 'westbound', early)], roundTrip).map(f => f.closure.road + ' day ' + f.day), ['US 1 day 1', 'US 2 day 2']);

// ---- breaks: about every two hours, bigger towns preferred, and long empty stretches named
const drive = { coords, D: coords.map((_, i) => i * 3600), T: coords.map((_, i) => i * 160) };
const wholeDay = { from: { name: 'A', idx: 0 }, to: { name: 'B', idx: 100 }, duration: 16000 };
const b = X.breaks(drive, wholeDay, [['Small', 'KS', 40, -100.34, 0], ['Big', 'KS', 40, -100.3, 1], ['Off', 'KS', 40.07, -99.7, 1]]);
assert.deepStrictEqual(b.stops.map(x => x.name), ['Big, KS']);   // Off is too far from the road for a quick stop
assert.deepStrictEqual(b.gaps.map(g => g.name + ' > ' + g.next), ['Off, KS > B']);
assert.deepStrictEqual(X.breaks(drive, { ...wholeDay, duration: 7000 }, []).stops, []);

// ---- calendar: the days spent in one place and what was booked
const cal = X.ics({ days: [{ n: 1, date: '2026-12-28', from: { name: 'A' }, to: { name: 'B, UT', lat: 1, lon: 1, nights: 3 }, distance: 1, duration: 60 }] }, {}, 'https://x.example', { 'B, UT': 'Inn 42' }).replace(/\r\n /g, '');
assert.ok(cal.includes('Booked: Inn 42') && cal.includes('SUMMARY:In B\\, UT') && cal.includes('DTSTART;VALUE=DATE:20261229\r\nDTEND;VALUE=DATE:20261231'));
assert.ok(X.bookingUrl('X', '2026-12-31', 3).includes('checkout=2027-01-03'));

// ---- sunset against published times (Open-Meteo: Cheyenne Dec 22, 2026 is 4:34 PM MST = 23:34 UTC)
assert.ok(Math.abs(X.sunset('2026-12-22', 41.11, -104.81) - Date.parse('2026-12-22T23:34:00Z')) < 3 * 60000);
assert.strictEqual(X.sunset('2026-06-21', 71.3, -156.8), null);
const light = X.daylight({ date: '2026-12-22', duration: 5 * 3600, to: { lat: 41.11, lon: -104.81 }, wx: { tz: 'America/Denver' } }, 'America/Chicago', 0);
assert.strictEqual(light.leave, '12:00 PM CST');  // 5:34 PM CST minus 5 h driving and 30 min of breaks
assert.strictEqual(light.shiftMin, -60);
assert.strictEqual(light.dark, false);

// ---- states: real outlines. I-80 passes just north of Colorado at Julesburg without entering it.
const OUT = require('../states-us.json');
const line = (...pts) => pts.slice(1).flatMap((b, i) => Array.from({ length: 200 }, (_, k) => [pts[i][0] + (b[0] - pts[i][0]) * k / 200, pts[i][1] + (b[1] - pts[i][1]) * k / 200]));
assert.deepStrictEqual(X.statesCrossed(line([-101.7, 41.12], [-102.3, 41.08], [-103, 41.14], [-104.8, 41.13]), OUT), ['NE', 'WY']);
assert.deepStrictEqual(X.statesCrossed(line([-90.08, 30.0], [-89.3, 30.38], [-88.1, 30.66]), OUT), ['LA', 'MS', 'AL']);
assert.strictEqual(Object.keys(OUT).length >= 62, true);

assert.deepStrictEqual(X.roadLinks(['AZ', 'BC']), [{ state: 'AZ', url: 'https://www.fhwa.dot.gov/trafficinfo/az.htm' }]);

// ---- fuel, calendar, GPX, bingo
assert.ok(Math.abs(X.fuel(1609.344 * 280, 28, 3.5).cost - 35) < 1e-6);
const day = { n: 1, date: '2026-12-31', from: { name: 'A, KS' }, to: { name: 'B, CO', lat: 1, lon: 2 }, distance: 1609344, duration: 3600 };
const ics = X.ics({ days: [day] }, { 1: [{ title: 'Ünusual; place, ' + 'x'.repeat(90) }] }, 'https://e.example');
assert.ok(ics.includes('DTEND;VALUE=DATE:20270101') && ics.includes('\\;'));
assert.ok(ics.split('\r\n').every(l => Buffer.byteLength(l) <= 75));
const gpx = X.gpx({ stops: [{ lat: 1, lon: 2, name: 'A & B' }], coords, start: { name: 'A' }, end: { name: 'B' } }, []);
assert.ok(gpx.includes('A &amp; B') && gpx.includes('</gpx>'));
const card = X.bingo(['S1', 'S2'], ['KS', 'CO']);
assert.strictEqual(card.length, 25);
assert.strictEqual(new Set(card).size, 25);
assert.strictEqual(card[12], 'FREE');
console.log('extras unit tests passed');
