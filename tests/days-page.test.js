// Run: node tests/days-page.test.js   (reads the page's files; Claude also tries the page in a real browser)
const assert = require('assert'), fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const plan = read('plan.html'), ui = read('plan-ui.js'), home = read('index.html');

const field = /Days to get there<?[^]{0,200}?(<input[^>]*name="days"[^>]*>)/.exec(plan);
assert.ok(field, 'plan.html: no "Days to get there" field');
['name="days"', 'type="number"', 'min="1"', 'max="30"', 'placeholder="Suggest for me"'].forEach(a => assert.ok(field[1].includes(a), 'the days field needs ' + a));
assert.ok(!/required|value=/.test(field[1]), 'the days field starts empty and may stay empty');
assert.ok(/<input name="hours" type="hidden" value="7">/.test(plan) && !/Most hours a day/.test(plan), 'plan.html: hours should be a hidden field');
assert.ok(plan.indexOf('src="days.js"') > 0 && plan.indexOf('src="days.js"') < plan.indexOf('src="planner.js"'), 'plan.html: load days.js before planner.js');
assert.strictEqual((home.match(/[?;]days=2"/g) || []).length, 6, 'index.html: the six ready-made links use days=2');
assert.ok(!/hours=\d/.test(home), 'index.html: a link still uses hours');

// Run the page's own functions: cut them out of plan-ui.js by name.
const cut = name => {
  const from = ui.indexOf('  function ' + name + '('), to = ui.indexOf('\n  }\n', from);
  assert.ok(from >= 0 && to > from, 'plan-ui.js: no function ' + name);
  return ui.slice(from, to + 4);
};
const arrival = new Function('e', 'shortTime', cut('arrival') + '\nreturn arrival;')(x => String(x), s => s / 3600 + ' h');
const day = (dayNo, hours) => ({ dayNo, duration: hours * 3600 });
let html = arrival({ arrive: { day: 3, least: 2, most: 10, note: '' }, days: [day(1, 5), day(2, 6), day(3, 4), day(5, 11)] });
assert.ok(html.includes('You arrive on day 3, driving up to 6 h in a day.'), 'wrong sentence: ' + html);
assert.ok(/data-days="2"[^>]*>Get there in 2 days</.test(html) && /data-days="4"[^>]*>Get there in 4 days</.test(html), 'wrong buttons: ' + html);
html = arrival({ arrive: { day: 1, least: 1, most: 2, note: 'A note.' }, days: [day(1, 5)] });
assert.ok(html.includes('A note.') && !html.includes('data-days="0"') && html.includes('data-days="2"'), html);
html = arrival({ arrive: { day: 2, least: 1, most: 2, note: '' }, days: [day(1, 3), day(2, 3)] });
assert.ok(/data-days="1"[^>]*>Get there in 1 day</.test(html) && !html.includes('data-days="3"'), html);
assert.ok((ui.match(/arrival\(p\)/g) || []).length >= 2, 'plan-ui.js: render() does not show arrival(p)');

const link = opts => {
  let out = '';
  new Function('trip', 'history', cut('saveLink') + '\nsaveLink();')({ opts: Object.assign({ from: 'A', to: 'B', date: '2027-01-01', stay: {}, via: [] }, opts), chosen: new Set() }, { replaceState: (a, b, u) => { out = u; } });
  return new URLSearchParams(out);
};
assert.deepStrictEqual([link({ days: 3, hours: 7 }).get('days'), link({ days: 3, hours: 7 }).get('hours')], ['3', null]);
assert.deepStrictEqual([link({ days: 0, hours: 5 }).get('days'), link({ days: 0, hours: 5 }).get('hours')], [null, '5']);
// the pace setting is gone, from the form, the links and the sums
for (const f of ['plan.html', 'plan-ui.js', 'planner.js']) assert.ok(!/\bpace\b/i.test(require('fs').readFileSync(require('path').join(__dirname, '..', f), 'utf8')), f + ': still mentions the pace');
assert.ok(!('PACE' in require('../planner.js')), 'planner.js: still exports PACE');
assert.strictEqual(link({ days: 3 }).get('pace'), null);
console.log('days page tests passed');
