// Run: node tests/stay-data.test.js   (step 4)
const assert = require('assert'), P = require('../stay-places.js'), D = require('../stay-data.js');
const base = { lat: 40.2, lon: -100.3 };
assert.deepStrictEqual(D.cells(base, 10), ['40_-101']); assert.deepStrictEqual(D.cells(base, 100).sort(), ['39_-100', '39_-101', '39_-102', '40_-100', '40_-101', '40_-102', '41_-100', '41_-101', '41_-102']);
const row = ['Blue Falls', 'Waterfall', 40.1, -100.2, 900, 'Tall.', 'a.jpg', 'Blue Falls', '24/7', 'https://a.org', '1', '2 Road', 'no', [[40.2, -100.2, 'Door']]];
assert.deepStrictEqual(D.sight(row), { name: 'Blue Falls', kind: 'Waterfall', lat: 40.1, lon: -100.2, views: 900, blurb: 'Tall.', thumb: 'a.jpg', article: 'Blue Falls', hours: '24/7', site: 'https://a.org', phone: '1', address: '2 Road', fee: 'no', doors: [[40.2, -100.2, 'Door']], mid: { lat: 40.1, lon: -100.2 } });
assert.deepStrictEqual(D.meal(['Diner', 'restaurant', 40, -100, 'pizza', '24/7', 'https://b.org', '1', 'Main']), { name: 'Diner', kind: 'restaurant', lat: 40, lon: -100, cuisine: 'pizza', hours: '24/7', site: 'https://b.org', phone: '1', address: 'Main' });

// places beside a road that runs east along latitude 40, one vertex every 0.01 degree, one minute each
const coords = [], T = []; for (let i = 0; i <= 200; i++) { coords.push([-100 + i / 100, 40]); T.push(i * 60); }
const at = (name, lat, lon) => ({ name, lat, lon }), b = D.beside([at('on it', 40, -99.5), at('near', 40.05, -99), at('far', 40.3, -99)], coords, T, 10);
assert.deepStrictEqual(b.map(n => [n.place.name, n.into]), [['on it', 50], ['near', 100]]); assert.strictEqual(b[0].off, 2); assert.strictEqual(b[1].off, Math.round(2 + 5.53 * 1.56));
const t = { min: 200, miles: 110, coords, near: b, eats: [] }, back = D.turn(t); assert.deepStrictEqual(back.near.map(n => n.into), [150, 100]); assert.deepStrictEqual([back.min, back.miles, t.near[0].into], [200, 110, 50], 'turn leaves the trip it was given alone');

const asked = [], answers = { 'places/index.json': ['40_-101', '41_-101'], 'places/40_-101.json': { see: [row], eat: [], charge: [] } };
global.fetch = async url => { asked.push(url); const a = answers[url]; return { ok: !!a, status: a ? 200 : 404, json: async () => JSON.parse(JSON.stringify(a)) }; };
(async () => {
  const one = await D.load(['40_-101', '12_-50']), two = await D.load(['40_-101']);
  assert.strictEqual(one.see.length, 1); assert.strictEqual(one.see[0], two.see[0], 'the same place is the same object every time');
  assert.deepStrictEqual(asked, ['places/index.json', 'places/40_-101.json'], 'squares without a file are not asked for, and nothing is asked for twice');
  await assert.rejects(D.load(['41_-101'])); answers['places/41_-101.json'] = { see: [], eat: [['Diner', 'restaurant', 41, -101, '', '24/7', 'https://b.org', '', '']], charge: [] };
  assert.strictEqual((await D.load(['41_-101'])).eat[0].name, 'Diner', 'a failed file is asked for again');

  const x = at('x', 40, -100), y = at('y', 40.1, -100), z = at('z', 40.2, -100); let url = '';
  global.fetch = async u => { url = u; return { json: async () => ({ code: 'Ok', durations: [[0, 1200], [1300, 0]], distances: [[0, 16093.44], [17000, 0]], sources: [{ distance: 20 }, { distance: 2500 }] }) }; };
  let tb = await D.table([x, y]);
  assert.strictEqual(url, 'https://router.project-osrm.org/table/v1/driving/-100.0000,40.0000;-100.0000,40.1000?annotations=duration,distance');
  assert.deepStrictEqual([tb.min(x, y), tb.min(y, x), tb.min(x, x), Math.round(tb.miles(x, y)), tb.offRoad(y)], [17, 19, 0, 10, 2.5]); assert.strictEqual(tb.min(x, z), Math.round(P.guess(x, z)), 'not in the table: a guess');
  global.fetch = async () => { throw new Error('offline'); };
  tb = await D.table([x, y]); assert.deepStrictEqual([tb.min(x, y), tb.offRoad(x)], [Math.round(P.guess(x, y)), 0]);
  console.log('stay-data tests passed');
})().catch(e => { console.error(e.stack); process.exit(1); });
