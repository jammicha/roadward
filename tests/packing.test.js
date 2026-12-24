// Run: node tests/packing.test.js
const assert = require('assert');
const { pack } = require('../packing.js');
const base = { days: 1, nights: 0, camp: false, low: 60, high: 70, rain: 0, snow: 0 };
const list = t => pack({ ...base, ...t });
const items = t => list(t).flatMap(g => g.items);
const titles = t => list(t).map(g => g.title);
const has = (t, x) => assert.ok(items(t).includes(x), 'missing: ' + x);
const not = (t, x) => assert.ok(!items(t).includes(x), 'should not be there: ' + x);
assert.deepStrictEqual(titles({}), ['Car', 'Snacks and water', 'Fun']);
assert.strictEqual(items({}).length, 6);
assert.deepStrictEqual(titles({ days: 3, nights: 2, camp: true }), ['Car', 'Clothes', 'Snacks and water', 'Camping', 'Fun']);
has({ days: 3, nights: 2 }, 'Clothes for 3 days');
has({ days: 2, nights: 1 }, "Swimsuit, in case there's a pool"); not({}, "Swimsuit, in case there's a pool");
has({ low: 25 }, 'Blankets'); not({ low: 26 }, 'Blankets'); has({ snow: 0.1 }, 'Small shovel');
has({ low: 25 }, 'Ice scraper and snow brush'); has({ snow: 1 }, 'Tire chains, where the law asks for them');
has({ low: 45 }, 'Warm coat'); not({ low: 46 }, 'Warm coat'); has({ low: 32 }, 'Hat and gloves'); not({ low: 33 }, 'Hat and gloves');
has({ high: 80 }, 'Sun hat and sunscreen'); not({ high: 79 }, 'Sun hat and sunscreen'); has({ rain: 40 }, 'Rain jacket'); not({ rain: 39 }, 'Rain jacket');
has({ high: 90 }, 'Extra gallon of water'); has({ low: 25 }, 'Extra gallon of water'); not({ high: 89 }, 'Extra gallon of water');
assert.ok(!titles({ camp: true }).includes('Camping'));
has({ camp: true, nights: 1, days: 2, low: 40 }, 'Extra warm layer for sleeping'); not({ camp: true, nights: 1, days: 2, low: 41 }, 'Extra warm layer for sleeping');
const none = { low: null, high: null, rain: null, snow: null };   // no forecast: only the basics (null must not count as 0 degrees)
assert.strictEqual(items(none).length, 6);
assert.deepStrictEqual(list(none).map(g => g.title), ['Car', 'Snacks and water', 'Fun']);
console.log('packing tests passed');
