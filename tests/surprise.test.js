// Run: node tests/surprise.test.js   (step 5: "Surprise me" asks before it replaces a typed trip)
const assert = require('assert'), fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), plan = read('plan.html'), ui = read('plan-ui.js'), css = read('plan.css');
const has = (s, t, why) => assert.ok(s.includes(t), why || 'missing: ' + t);
const cut = name => { const a = Math.max(ui.indexOf('  function ' + name + '('), ui.indexOf('  async function ' + name + '(')), b = ui.indexOf('\n  }\n', a); assert.ok(a >= 0 && b > a, 'plan-ui.js: no function ' + name); return ui.slice(a, b + 4); };
const home = read('index.html');
has(plan, '</form>\n<p class="surprise">No plans yet? <button id="surprise" type="button">Surprise me</button></p>'); has(home, '</form>\n<p class="surprise">No plans yet? <a href="plan.html?surprise=1">Surprise me</a></p>');
assert.ok(!/name="surprise"/.test(home), 'index.html: take the old button out of the form'); has(css, '.planned .surprise'); has(read('site.css'), '.surprise {');
has(ui, "if (q.get('surprise')) surprise();", 'the link from the home page must not ask'); has(ui, "$('surprise').addEventListener('click', askSurprise)"); has(ui, "$('surprise').addEventListener('blur', calmSurprise)");

const mk = (from, to, vias = []) => {
  const f = { elements: { from: { value: from }, to: { value: to }, hours: {}, days: { value: '4' } } }, btn = { dataset: {}, textContent: 'Surprise me', focused: 0, focus() { this.focused++; } }, runs = [], v = { list: vias };
  const api = new Function('f', '$', 'SURPRISES', 'readVias', 'showSteps', 'run', 'readForm', "var lastSurprise = '';\n" + ['typedTrip', 'calmSurprise', 'surprise', 'askSurprise'].map(cut).join('') + 'return { askSurprise, calmSurprise, surprise };')(
    f, id => id === 'surprise' ? btn : { set textContent(x) { v.list = []; } }, [['A', 'B', 5], ['C', 'D', 6]], () => v.list.map(q => ({ query: q })), () => {}, o => runs.push(o), () => [f.elements.from.value, f.elements.to.value, f.elements.hours.value, f.elements.days.value].join('|'));
  return Object.assign({ f, btn, runs, v }, api);
};
let s = mk('', ''); s.askSurprise(); assert.strictEqual(s.runs.length, 1, 'an empty form: no question'); assert.ok(['A|B|5|', 'C|D|6|'].includes(s.runs[0]), s.runs[0]);
s.askSurprise(); assert.strictEqual(s.runs.length, 2, 'another surprise after a surprise: no question');
for (const args of [['Moab, UT', ''], ['', 'Moab, UT'], ['', '', ['Moab, UT']]]) {
  s = mk(...args); s.askSurprise(); assert.deepStrictEqual([s.runs.length, s.btn.textContent, s.f.elements.from.value], [0, 'Replace the trip you typed?', args[0]]);
  assert.strictEqual(s.btn.focused, 1, 'Safari does not focus a tapped button, so focus it, or leaving it goes unnoticed');
  s.calmSurprise(); assert.strictEqual(s.btn.textContent, 'Surprise me'); s.askSurprise(); assert.strictEqual(s.runs.length, 0, 'ask again after leaving the button');
  s.askSurprise(); assert.deepStrictEqual([s.runs.length, s.btn.textContent, s.v.list], [1, 'Surprise me', []]);
}
s = mk('', ''); s.askSurprise(); s.f.elements.to.value = 'Moab, UT'; s.askSurprise(); assert.strictEqual(s.runs.length, 1, 'typing over a surprise makes it a typed trip');
s = mk('Moab, UT', ''); s.surprise(); assert.strictEqual(s.runs.length, 1);
console.log('surprise tests passed');
