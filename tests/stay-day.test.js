// Run: node tests/stay-day.test.js   (step 2)
const assert = require('assert'), F = require('./stay-fixture.js'), P = require('../stay-places.js');
const D = require('../stay-day.js');
const o = { base: F.base, reach: 90, theme: '', kids: false, drop: [], drive: (a, b) => Math.round(P.guess(a, b)), food: F.food(), towns: F.towns };
const all = P.shortlist(F.places(), o, 60), at = n => all.find(p => p.name === n), wed = '2027-06-16', mon = '2027-06-14';

const name = x => x && x.name, diner = o.food[0];
assert.strictEqual(name(D.eat(F.base, wed, 720, 45, o, [])), 'Main Street Diner'); assert.strictEqual(name(D.eat(F.base, wed, 1080, 60, o, [])), 'Night Grill'); assert.strictEqual(name(D.eat(F.base, wed, 1260, 60, o, [])), 'Night Grill');
assert.strictEqual(D.eat(F.base, wed, 400, 45, o, []), null, 'nothing is open'); assert.strictEqual(name(D.eat(F.base, '2027-06-20', 720, 45, o, [diner])), 'Lake Cafe', 'Sunday: the taco stand is shut and you already ate at the diner');

const day = (names, iso, more) => { const w = D.best(names.map(at), iso, Object.assign({}, o, more)); return w && { rows: F.rows(w.rows), end: Math.round(w.end), drive: Math.round(w.drive) }; };
assert.deepStrictEqual(day(['Town Museum', 'Blue Falls', 'Old Mill'], wed), {"rows":["605 see Town Museum","698 lunch Taco Stand","768 see Blue Falls","842 see Old Mill"],"end":902,"drive":40});
assert.strictEqual(day(['Town Museum'], mon), null, 'closed on Mondays');
assert.deepStrictEqual(day(['Little Zoo', 'Lake State Park'], wed), {"rows":["577 see Lake State Park","701 lunch Lake Cafe","791 see Little Zoo"],"end":941,"drive":73});
assert.deepStrictEqual(day(['Big City Aquarium', 'Big City Art Museum', 'Riverside Garden'], wed), {"rows":["627 see Big City Art Museum","722 lunch City Noodles","787 see Big City Aquarium","915 see Riverside Garden"],"end":975,"drive":187});
const forced = D.walk([at('Town Museum')], mon, Object.assign({ force: true }, o)); assert.strictEqual(forced.rows[0].shut, true, 'chosen by hand: planned anyway, and marked');

const dates = ['2027-06-14', '2027-06-15', '2027-06-16'], choose = (weather, pool) => { const c = D.chooseDays(pool || all, dates, Object.assign({}, o, { weather })); return [c.groups.map(g => g && g.list.map(p => p.name)), c.left.map(p => p.name)]; };
assert.deepStrictEqual(choose({}), [[["Red Canyon National Park"],["Big City Aquarium","Big City Art Museum","Riverside Garden"],["Little Zoo","Town Museum","Blue Falls","Old Mill"]], ["Lake State Park","Splash Town","Plain Park","Strike Bowling"]]);
const noMuseum = all.filter(p => p.name !== 'Town Museum');   // it is open on one of these days only, which decides everything
['2027-06-15', '2027-06-16'].forEach((d, i) => assert.ok(choose({ [d]: { rain: 80 } }, noMuseum)[0][i + 1].includes('Big City Aquarium'), 'the rainy day is the museum day: ' + d));
console.log('stay-day tests passed');
