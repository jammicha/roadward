// Run: node tests/day-times.test.js
const assert = require('assert');
const T = require('../day-times.js'), X = require('../extras.js');
const H = 3600, C = 'America/Chicago', M = 'America/Denver', P = 'America/Phoenix';
const base = { date: '2027-01-05', leave: 480, fromTz: C, toTz: C, drive: 6 * H, breaksMin: 45, extraSec: 0, stops: [], sunset: null };
const run = o => T.times({ ...base, ...o });

// no stops: 8:00 + 6 h driving + 45 minutes of breaks
assert.deepStrictEqual(run({}), { rows: [], arrive: '2:45 PM', dark: false, nextDay: false });

// breaks share the break time, and each stop makes everything after it later; the list comes back in driving order
const stops = [{ name: 'B', into: 4 * H, kind: 'break' }, { name: 'Museum', into: 3 * H, kind: 'stop' }, { name: 'A', into: 2 * H, kind: 'break' }];
const before = JSON.stringify(stops);
assert.deepStrictEqual(run({ stops, breaksMin: 30 }).rows, [{ name: 'A', time: '10:00 AM', stay: 15 }, { name: 'Museum', time: '11:15 AM', stay: 45 }, { name: 'B', time: '1:00 PM', stay: 15 }]);
assert.strictEqual(run({ stops, breaksMin: 30 }).arrive, '3:15 PM');
assert.strictEqual(JSON.stringify(stops), before, 'the list it was given must not change');

// detours are shared by the traveller's own stops, and counted before reaching each one
let t = run({ breaksMin: 0, extraSec: 1200, stops: [{ name: 'X', into: H, kind: 'stop' }, { name: 'Y', into: 2 * H, kind: 'stop' }] });
assert.deepStrictEqual(t.rows.map(r => r.time), ['9:10 AM', '11:05 AM']);
assert.strictEqual(t.arrive, '3:50 PM');

// 45 minutes over 2 breaks is 22.5 each: shown as 25, counted as 22.5
t = run({ stops: [{ name: 'A', into: 2 * H, kind: 'break' }, { name: 'B', into: 4 * H, kind: 'break' }] });
assert.deepStrictEqual([t.rows[0].stay, t.rows[1].time, t.arrive], [25, '12:25 PM', '2:45 PM']);

// clock change on the way: every time names its zone, stops in the zone of the start, arrival in the zone of the end
t = run({ toTz: M, stops: [{ name: 'A', into: 2 * H, kind: 'break' }] });
assert.deepStrictEqual([t.rows[0].time, t.arrive], ['10:00 AM CST', '1:45 PM MST']);
assert.strictEqual(run({ fromTz: M, toTz: P }).arrive, '2:45 PM', 'Denver and Phoenix have the same time in winter');
assert.strictEqual(run({ date: '2027-07-05', fromTz: M, toTz: P }).arrive, '1:45 PM MST', 'but not in summer');
assert.strictEqual(run({ date: '2027-03-14' }).arrive, '2:45 PM', 'the day the clocks change');

// after dark, and after midnight
const sunset = new Date('2027-01-05T23:00:00Z');   // 5:00 PM in Chicago
assert.deepStrictEqual([run({ sunset }).dark, run({ sunset, leave: 630 }).dark], [false, true]);
assert.deepStrictEqual([run({ leave: 1200 }).arrive, run({ leave: 1200 }).nextDay], ['2:45 AM', true]);

assert.strictEqual(run({ fromTz: null }), null);
assert.strictEqual(run({ toTz: undefined }), null);

const L = T.leaveOptions();
assert.deepStrictEqual([L.length, L[0], L[8], L[17], L[32]], [33, [240, '4:00 AM'], [480, '8:00 AM'], [750, '12:30 PM'], [1200, '8:00 PM']]);

// dinner hours that make no sense are not shown: "11:00-09:00" is a typing error, not a place open until 9 AM
assert.deepStrictEqual(X.dinnerHours('Mo-Su 11:00-09:00', '2027-01-05'), { open: true, until: null });
assert.deepStrictEqual(X.dinnerHours('Mo-Su 17:00-02:00', '2027-01-05'), { open: true, until: '2 AM' });
console.log('day times tests passed');
