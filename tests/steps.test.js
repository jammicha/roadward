// Run: node tests/steps.test.js   (step 3: plus and minus buttons for the days)
const assert = require('assert'), fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), plan = read('plan.html'), ui = read('plan-ui.js'), css = read('plan.css');
const has = (s, t, why) => assert.ok(s.includes(t), why || 'missing: ' + t);
const cut = name => { const a = Math.max(ui.indexOf('  function ' + name + '('), ui.indexOf('  async function ' + name + '(')), b = ui.indexOf('\n  }\n', a); assert.ok(a >= 0 && b > a, 'plan-ui.js: no function ' + name); return ui.slice(a, b + 4); };
has(plan, '<div class="days" role="group" aria-label="Days to get there"><label for="days">Days to get there</label><div class="stepper"><button type="button" data-step="-1" aria-label="Fewer days">−</button><input id="days" name="days" type="number" min="1" max="30" inputmode="numeric" placeholder="Suggest for me"><button type="button" data-step="1" aria-label="More days">+</button></div></div>');
has(plan, '<label class="sleep">Sleep in'); has(css, '.stepper {'); has(css, '.stepper input::placeholder');
const less = {}, more = {}, f = { elements: { days: { value: '' } }, querySelector: q => ({ '[data-step="-1"]': less, '[data-step="1"]': more })[q] };
const { stepDays, showSteps } = new Function('f', cut('showSteps') + cut('stepDays') + 'return { stepDays, showSteps };')(f);
const at = () => [String(f.elements.days.value), less.disabled, more.disabled];
showSteps(); assert.deepStrictEqual(at(), ['', true, false]);
stepDays(1); assert.deepStrictEqual(at(), ['1', false, false]);
stepDays(1); assert.deepStrictEqual(at(), ['2', false, false]);
stepDays(-1); stepDays(-1); assert.deepStrictEqual(at(), ['', true, false], 'one day less than 1 is "Suggest for me"');
stepDays(-1); assert.deepStrictEqual(at(), ['', true, false]);
f.elements.days.value = '29'; stepDays(1); assert.deepStrictEqual(at(), ['30', false, true]); stepDays(1); assert.deepStrictEqual(at(), ['30', false, true]);
has(cut('fillForm'), 'showSteps()', 'fillForm(): update the buttons'); has(ui, "f.elements.days.addEventListener('input', showSteps)"); has(ui, '[data-step]');
assert.ok(ui.lastIndexOf('showSteps();') > ui.indexOf("q.get('sleep')") - 400, 'update the buttons after a link fills in the form');
console.log('steps tests passed');
