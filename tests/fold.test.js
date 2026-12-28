// Run: node tests/fold.test.js   (step 2: the form folds to one line above a finished plan)
const assert = require('assert'), fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), plan = read('plan.html'), ui = read('plan-ui.js'), css = read('plan.css');
const has = (s, t, why) => assert.ok(s.includes(t), why || 'missing: ' + t);
const cut = name => { const a = Math.max(ui.indexOf('  function ' + name + '('), ui.indexOf('  async function ' + name + '(')), b = ui.indexOf('\n  }\n', a); assert.ok(a >= 0 && b > a, 'plan-ui.js: no function ' + name); return ui.slice(a, b + 4); };
has(plan, '<div id="folded" class="planner folded noprint" hidden><b id="folded-text"></b><button id="edit" type="button">Edit</button></div>\n<form id="f" class="planner" tabindex="-1">');
has(plan, '<button id="keep" type="button" hidden>Keep this plan</button>');
has(css, '.folded {'); has(css, '.planned .hero');

const mk = trip => {
  const els = { folded: { hidden: true }, 'folded-text': { textContent: '' }, keep: { hidden: true } }, f = { hidden: false }, planned = [];
  const fold = new Function('f', '$', 'trip', 'document', 'R', cut('fold') + '\nreturn fold;')(f, id => els[id], trip, { body: { classList: { toggle: (c, on) => { assert.strictEqual(c, 'planned'); planned.push(on); } } } }, require('../planner.js'));
  return { fold, els, f, planned };
};
const trip = { plan: { title: 'Kansas City, MO to Moab, UT', totalDays: 3, days: [{ date: '2027-01-04' }] } };
let s = mk(trip); s.fold(true);
assert.deepStrictEqual([s.f.hidden, s.els.folded.hidden, s.els.keep.hidden, s.planned, s.els['folded-text'].textContent], [true, false, true, [true], 'Kansas City, MO to Moab, UT, 3 days, Mon, Jan 4']);
s.fold(false); assert.deepStrictEqual([s.f.hidden, s.els.folded.hidden, s.els.keep.hidden, s.planned], [false, true, false, [true, false]], 'open again, with a way back to the plan');
s = mk({ plan: Object.assign({}, trip.plan, { totalDays: 1 }) }); s.fold(true); has(s.els['folded-text'].textContent, ', 1 day, Mon');
s = mk(null); s.fold(false); assert.strictEqual(s.els.keep.hidden, true, 'no plan: nothing to go back to');

// run(): fold after a plan, never after a failure of a new one
const go = async (fails, keepNight, old) => {
  const log = [], el = () => ({ disabled: false, hidden: false, classList: { toggle() {} } }), els = {}, $ = id => els[id] = els[id] || el();
  const p = { days: [], coords: [] }, R = { buildPlan: async () => { if (fails) throw new Error('no'); return p; } }, X = { statesCrossed: () => [], sightsForPlan: () => [], bigDetours: () => [], countStays() {} };
  const state = { trip: old, runNo: 0 }, out = { innerHTML: '', querySelector: () => null }, nop = () => {}, later = async () => {};
  const names = { state, $, R, X, out, statusEl: el(), loadSights: async () => [], status: (m, err) => { if (err) log.push('error'); }, fetch: async () => ({ json: async () => ({}) }), saveLink: nop, render: () => log.push('render'), fold: on => log.push('fold ' + on), window: { scrollTo: (x, y) => log.push('top ' + x + y) }, renderBreaks: later, renderStays: later, renderEats: later, isSaved: () => false, Offline: {}, tripKey: nop, renderSights: nop, deal: nop };
  await new Function(...Object.keys(names), 'with (state) {' + cut('run') + 'return run; }')(...Object.values(names))({}, [], keepNight);
  log.push(els.keep && els.keep.hidden ? 'keep hidden' : 'keep shown'); return log;
};
(async () => {
  assert.deepStrictEqual(await go(false, 0, null), ['render', 'fold true', 'top 00', 'keep hidden']);
  assert.deepStrictEqual(await go(false, 2, { theme: '' }), ['render', 'fold true', 'keep shown'], 'changing one town must not jump to the top');
  assert.deepStrictEqual(await go(true, 0, { theme: '' }), ['error', 'fold false', 'keep hidden'], 'a failed plan opens the form again');
  assert.deepStrictEqual(await go(true, 2, { theme: '' }), ['error', 'keep shown'], 'a failed change of town keeps the old plan and the folded form');
  has(ui, "$('edit').addEventListener('click'"); has(ui, "$('keep').addEventListener('click'"); has(ui, 'fillForm(trip.opts); fold(true);', 'Keep this plan: put the plan\'s own answers back, then fold');
  console.log('fold tests passed');
})().catch(e => { console.error(e.stack); process.exit(1); });
