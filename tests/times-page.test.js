// Run: node tests/times-page.test.js   (runs the page's own functions with a made-up trip; Claude also tries it in a real browser)
const assert = require('assert'), fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const plan = read('plan.html'), ui = read('plan-ui.js'), css = read('plan.css');
const has = (s, t, why) => assert.ok(s.includes(t), why || 'missing: ' + t);

assert.ok(plan.indexOf('<script src="day-times.js"></script>') > 0 && plan.indexOf('<script src="day-times.js"></script>') < plan.indexOf('src="plan-ui.js"'), 'plan.html: load day-times.js before plan-ui.js');
has(read('sw.js'), "'day-times.js'", 'sw.js: keep day-times.js for use without a signal');
has(css, '.times li'); has(ui, 'Times = window.RoadwardTimes');
const cut = name => { const a = Math.max(ui.indexOf('  function ' + name + '('), ui.indexOf('  async function ' + name + '(')), b = ui.indexOf('\n  }\n', a); assert.ok(a >= 0 && b > a, 'plan-ui.js: no function ' + name); return ui.slice(a, b + 4); };

const Times = require('../day-times.js');
const T = Array.from({ length: 11 }, (_, i) => i * 3600);   // point i is i hours from the start
const days = [
  { n: 1, date: '2027-01-05', from: { idx: 0 }, to: { name: 'Mid <b>, KS', idx: 5, lat: 39, lon: -99 }, via: [], duration: 5 * 3600, wx: { tz: 'America/Chicago' } },
  { n: 2, date: '2027-01-06', from: { idx: 5 }, to: { name: 'End, CO', idx: 10, lat: 39, lon: -105 }, via: [{ name: 'Own, CO', idx: 8 }], duration: 5 * 3600, wx: { tz: 'America/Denver' } }];
const make = (leave, breaks = {}, sights = {}) => {
  const trip = { plan: { days, T, startTz: 'America/Chicago' }, opts: { leave }, breaks };
  const f = new Function('trip', 'e', 'Times', 'X', 'chosenFor', 'roadWeather', cut('dayTimes') + '\nreturn dayTimes;');
  return f(trip, s => String(s).replace(/</g, '&lt;'), Times, { sunset: () => new Date('2027-01-06T23:59:00Z') }, n => sights[n] || [], async (n, o) => { asked = [n, o]; });
};
let asked = null;
const L = { breaksMin: 30 }, rows = h => [...h.matchAll(/<li><b>([^<]*)<\/b><span>(.*?)<\/span><\/li>/g)].map(m => m[1] + '|' + m[2]);

let h = make({}, { 1: [{ name: 'Tea, KS', idx: 2 }] }, { 1: [{ name: 'Fort', idx: 3 }] })(1, L, { duration: 600 });
has(h, '<h4>Your day by the clock</h4>'); has(h, 'data-leave="1"');
has(h, '<option value="480" selected>8:00 AM</option>', 'leave at 8:00 AM unless the traveller chose another time');
assert.strictEqual((h.match(/<option /g) || []).length, 33);
assert.deepStrictEqual(rows(h), ['10:00 AM|Tea, KS <small>30 minutes</small>', '11:40 AM|Fort <small>45 minutes</small>', '2:25 PM|Arrive in Mid &lt;b>, KS']);
h = make({ 2: 570 })(2, L, null);   // starts in the zone where day 1 ended; the traveller's own drive-through town is a stop
has(h, '<option value="570" selected>9:30 AM</option>');
assert.deepStrictEqual(rows(h), ['12:30 PM CST|Own, CO <small>45 minutes</small>', '2:45 PM MST|Arrive in End, CO']);
has(make({ 2: 900 })(2, L, null), 'Arrive in End, CO <small>after sunset</small>');
has(make({ 2: 1200 })(2, L, null), 'Arrive in End, CO <small>after midnight</small>');
assert.strictEqual(make({})(1, null, null), '', 'nothing to show without time zones');

// a break within half an hour's drive of an own stop is left out, but its minutes still count
h = make({}, { 1: [{ name: 'Near, KS', idx: 3 }, { name: 'Far, KS', idx: 1 }] }, { 1: [{ name: 'Fort', idx: 3 }] })(1, L, null);
assert.deepStrictEqual(rows(h), ['9:00 AM|Far, KS <small>30 minutes</small>', '11:30 AM|Fort <small>45 minutes</small>', '2:15 PM|Arrive in Mid &lt;b>, KS'], 'a break in the same place as an own stop is listed twice');
// without a time zone, say why there are no times
days[1].wx = {};
assert.strictEqual(make({})(2, null, null), '<p class="muted">Your times for this day did not load, because the local time zone is missing. Reload the page to try again.</p>');
days[1].wx = { tz: 'America/Denver' };
assert.ok(/\.leave\s*\{[^}]*max-width:\s*12em/.test(css), 'plan.css: .leave needs max-width:12em');

const link = leave => { let out = ''; new Function('trip', 'history', cut('saveLink') + '\nsaveLink();')({ opts: { from: 'A', to: 'B', date: '2027-01-01', days: 2, pace: 'limit', stay: {}, via: [], leave }, chosen: new Set() }, { replaceState: (a, b, u) => { out = u; } }); return out; };
has(link({ 2: 570 }), 'leave2=570'); assert.ok(!/leave/.test(link({})) && !/leave/.test(link(undefined)));
has(cut('readForm'), 'leave: {}');
has(ui, "'<div id=\"times' + n + '\"></div>", 'render(): no place for the times');
has(cut('refreshDay'), "$('times' + n).innerHTML = dayTimes(n, L, det)");
has(cut('renderBreaks'), 'breaks[d.n] = b.stops'); has(cut('renderBreaks'), 'refreshDay(d.n)');
has(ui, 'breaks: {}'); has(ui, 'dataset.leave'); has(ui, '/^leave(\\d+)$/');
make({ 1: 570 }, { 1: [{ name: 'Tea, KS', idx: 2 }] })(1, L, { duration: 600 });
if (ui.includes('Road = window.RoadwardRoad')) assert.deepStrictEqual([asked[0], asked[1].leave, asked[1].extraSec, asked[1].stops.length, asked[1].fromTz], [1, 570, 600, 1, 'America/Chicago'], 'dayTimes gives roadWeather what it gave Times.times');
console.log('times page tests passed');
