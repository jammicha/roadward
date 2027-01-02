// Run: node tests/stay-page.test.js   (steps 5 to 7)
const assert = require('assert'), fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ui = read('stay-ui.js'), R = require('../planner.js'), P = require('../stay-places.js'), S = require('../stay.js');
const cut = name => { const a = Math.max(ui.indexOf('\n  function ' + name + '('), ui.indexOf('\n  async function ' + name + '(')) + 1, b = ui.indexOf('\n', a), one = ui.slice(a, b); if (a > 0 && /\}\s*$/.test(one)) return one + '\n'; const c = ui.indexOf('\n  }\n', a); assert.ok(a > 0 && c > a, 'stay-ui.js: no function ' + name); return ui.slice(a, c + 4); };
const X = { mapsSearch: q => 'maps:' + q, photoUrl: p => 'photo:' + p };
const get = (names, trip, give) => new Function('R', 'P', 'S', 'X', 'e', 'trip', names.map(cut).join('\n') + '\nreturn ' + give + ';')(R, P, S, X, R.esc, trip, give);
assert.ok(R.weather && R.geocode, 'planner.js exports weather and geocode');

// the link holds the whole plan
const { toLink, fromLink } = get(['toLink', 'fromLink', 'ownPlace'], null, '{ toLink: toLink, fromLink: fromLink }');
const o = { base: 'Moab, UT', home: 'Denver, CO', date: '2027-06-14', nights: 3, theme: 'nature', reach: 60, kids: true, picks: { '2027-06-15': ['Arches & more', 'Mesa Arch'], '2027-06-16': [] }, drop: ['Diner'], own: [{ name: 'Aunt Jo', lat: 38.5, lon: -109.5 }] };
const again = fromLink(new URLSearchParams(toLink(o))); assert.deepStrictEqual(Object.assign({}, again, { own: again.own.map(p => ({ name: p.name, lat: p.lat, lon: p.lon })) }), o); assert.strictEqual(again.own[0].own, true); assert.strictEqual(again.own[0].kind, 'Your own stop');
assert.strictEqual(toLink({ base: 'Moab, UT', home: '', date: '2027-06-14', nights: 2, theme: '', reach: 90, kids: false, picks: {}, drop: [], own: [] }), '?base=Moab%2C+UT&date=2027-06-14&nights=2', 'nothing extra in a plain link');
const odd = fromLink(new URLSearchParams('base=X&nights=99&own=a|b|c&own=bad&onbad=1')); assert.deepStrictEqual([odd.nights, odd.own, odd.picks, odd.reach], [7, [], {}, 90]);

// wording
const w = get(['clock', 'span', 'hoursLine', 'food'], null, '{ clock: clock, span: span, hoursLine: hoursLine, food: food }');
assert.deepStrictEqual([0, 543, 722, 1439, 1500].map(w.clock), ['12:00 AM', '9:05 AM', '12:00 PM', '12:00 AM', '1:00 AM']); assert.deepStrictEqual([2, 44, 60, 97].map(w.span), ['5 min', '45 min', '1 hr', '1 hr 35 min']);
assert.strictEqual(w.hoursLine({ hours: '' }, '2027-06-14'), 'Check the hours before you go.'); assert.strictEqual(w.hoursLine({ hours: 'Mo off; Tu-Su 10:00-12:00,13:00-17:00' }, '2027-06-14'), 'Listed as closed that day.'); assert.strictEqual(w.hoursLine({ hours: '10:00-12:00,13:00-17:00' }, '2027-06-14'), 'Open 10:00 AM to 12:00 PM and 1:00 PM to 5:00 PM.'); assert.strictEqual(w.hoursLine({ hours: '24/7' }, '2027-06-14'), 'Open all day.'); assert.strictEqual(w.hoursLine({ hours: '', own: true }, '2027-06-14'), '');
assert.strictEqual(w.food('pizza;italian;pasta'), 'pizza and italian');

// one line of the agenda
const place = { name: 'Tom & <b>Jo</b>', kind: 'Park', lat: 1, lon: 2, blurb: 'Nice.', article: 'Tom_x', hours: '', inside: ['Arch'], door: 'South Gate', thumb: 'a.jpg' }, all = ['row', 'line', 'links', 'mapLink', 'clock', 'span', 'hoursLine', 'food'], row = get(all, { o: {}, base: { name: 'Moab, UT' }, home: { name: 'Denver, CO' }, go: {} }, 'row');
const day = { date: '2027-06-15', kind: 'full' }, html = row({ type: 'see', place, start: 600, end: 690, drive: 20 }, day);
['10:00 AM', 'Tom &amp; &lt;b&gt;Jo&lt;/b&gt;', 'Nice.', 'Look for Arch.', 'Start at South Gate.', '20 min drive.', 'Allow 1 hr 30 min.', 'photo:a.jpg', 'data-swap="2027-06-15"', 'data-drop=', 'https://en.wikipedia.org/wiki/Tom_x'].forEach(t => assert.ok(html.includes(t), 'missing: ' + t)); assert.ok(!html.includes('<b>Jo'), 'names are escaped'); assert.ok(!html.includes('Probably closed'));
assert.ok(row({ type: 'see', place, start: 600, end: 690, drive: 0, shut: true }, day).includes('Probably closed then')); assert.ok(row({ type: 'dinner', place: null, start: 1080 }, day).includes('Dinner at your place')); assert.ok(row({ type: 'lunch', place: null, start: 720 }, day).includes('Picnic lunch')); assert.strictEqual(row({ type: 'back', start: 1, end: 3, drive: 2 }, day), '', 'no line for a two-minute drive back'); assert.ok(row({ type: 'leave', start: 480 }, { kind: 'arrive' }).includes('Leave Denver, CO'));

// changing a day keeps the others
const seeRow = n => ({ type: 'see', place: { name: n } }), trip = { o: { picks: { a: ['kept'] } }, plan: { days: [{ date: 'a', rows: [seeRow('x')] }, { date: 'b', rows: [seeRow('y'), { type: 'lunch', place: { name: 'L' } }, seeRow('z')] }] } };
get(['pin', 'seen'], trip, 'pin')(); assert.deepStrictEqual(trip.o.picks, { a: ['kept'], b: ['y', 'z'] });

// the page and the rest of the site
const page = read('stay.html'), order = ['planner.js', 'extras.js', 'packing.js', 'towns-input.js', 'stay-places.js', 'stay-day.js', 'stay.js', 'stay-data.js', 'stay-ui.js'].map(f => page.indexOf('<script src="' + f + '">')); assert.ok(order.every((x, i) => x > 0 && (!i || x > order[i - 1])), 'scripts in order');
const sw = read('sw.js'); ['stay.html', 'stay.css', 'stay-places.js', 'stay-day.js', 'stay.js', 'stay-data.js', 'stay-ui.js'].forEach(f => assert.ok(sw.includes("'" + f + "'"), 'sw.js SHELL: ' + f));
['index.html', 'plan.html'].forEach(f => assert.ok(read(f).includes('<a href="stay.html">Plan a stay</a>'), f + ' links to it in the menu')); assert.ok(read('sitemap.xml').includes('/stay.html'));
const home = read('index.html'); assert.ok(home.includes('action="stay.html"') && home.includes('name="base"'), 'the home page has the second form'); assert.ok(home.indexOf('action="plan.html"') < home.indexOf('action="stay.html"'));
console.log('stay-page tests passed');
