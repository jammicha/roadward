// Run: node tests/leave.test.js   (step 4: a usual leaving time)
const assert = require('assert'), fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), plan = read('plan.html'), ui = read('plan-ui.js'), css = read('plan.css');
const has = (s, t, why) => assert.ok(s.includes(t), why || 'missing: ' + t);
const cut = name => { const a = Math.max(ui.indexOf('  function ' + name + '('), ui.indexOf('  async function ' + name + '(')), b = ui.indexOf('\n  }\n', a); assert.ok(a >= 0 && b > a, 'plan-ui.js: no function ' + name); return ui.slice(a, b + 4); };
has(plan, '<label>Leave at <select name="leaveat"></select></label>'); assert.ok(plan.indexOf('name="date"') < plan.indexOf('name="leaveat"') && plan.indexOf('name="leaveat"') < plan.indexOf('name="days"'), 'plan.html: put it between the first day and the number of days');
has(cut('readForm'), "leaveat: +d.get('leaveat') || 480"); has(cut('fillForm'), 'f.elements.leaveat.value = o.leaveat || 480');
const link = opts => { let out = ''; new Function('trip', 'history', cut('saveLink') + '\nsaveLink();')({ opts: Object.assign({ from: 'A', to: 'B', date: '2027-01-01', days: 2, stay: {}, via: [], leave: {} }, opts), chosen: new Set() }, { replaceState: (a, b, u) => { out = u; } }); return new URLSearchParams(out); };
assert.strictEqual(link({ leaveat: 420 }).get('leave'), '420'); assert.strictEqual(link({ leaveat: 480 }).get('leave'), null, '8 AM stays out of the address, so trips saved earlier still match'); assert.strictEqual(link({}).get('leave'), null);
assert.deepStrictEqual([link({ leaveat: 420, leave: { 2: 600 } }).get('leave'), link({ leaveat: 420, leave: { 2: 600 } }).get('leave2')], ['420', '600']);

// a day's own time wins over the usual time, which wins over 8 AM
const day = opts => { let asked; const trip = { opts, breaks: {}, plan: { T: [0, 3600], startTz: 'America/Chicago', days: [{ from: { idx: 0 }, to: { idx: 1, name: 'B' }, via: [], wx: { tz: 'America/Chicago' }, duration: 3600, date: '2027-01-01' }] } };
  new Function('trip', 'chosenFor', 'Times', 'X', 'roadWeather', 'e', cut('dayTimes') + 'return dayTimes;')(trip, () => [], { times: a => { asked = a; return null; } }, { sunset: () => null }, async () => {}, String)(1, { breaksMin: 0 }, null); return asked.leave; };
assert.deepStrictEqual([day({ leaveat: 420, leave: { 1: 600 } }), day({ leaveat: 420, leave: {} }), day({ leaveat: 420 }), day({ leave: {} })], [600, 420, 420, 480]);

const usual = (search, kept) => new Function('q', 'store', cut('usualLeave') + 'return usualLeave();')(new URLSearchParams(search), (k, v) => { assert.deepStrictEqual([k, v], ['rw-leave', undefined]); return kept; });
assert.strictEqual(usual('?from=A&to=B&days=2&leave=420', '600'), 420, 'a plan keeps its own time');
assert.strictEqual(usual('?from=A&to=B&days=2', '600'), 480, 'a shared or saved plan without a time leaves at 8');
assert.strictEqual(usual('?from=A&to=B&hours=7', '600'), 480);
assert.strictEqual(usual('', '600'), 600, 'a new plan starts with the time chosen last'); assert.strictEqual(usual('?from=A&to=B', '600'), 600, 'also from the home page'); assert.strictEqual(usual('', null), 480);
for (const bad of ['x', '3', '421', '1230', '-60', '']) assert.strictEqual(usual('?days=2&leave=' + bad, null), 480, 'not one of the times in the list: ' + bad); assert.strictEqual(usual('', '77'), 480);
has(ui, "f.elements.leaveat.addEventListener('change'"); has(ui, "store('rw-leave', f.elements.leaveat.value)"); has(ui, 'f.elements.leaveat.value = usualLeave()'); assert.ok(ui.indexOf('f.elements.leaveat.innerHTML = Times.leaveOptions()') > 0 && ui.indexOf('f.elements.leaveat.innerHTML') < ui.indexOf('f.elements.leaveat.value = usualLeave()'), 'fill the list before choosing from it');
console.log('leave tests passed');
