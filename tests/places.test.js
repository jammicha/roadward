// Run: node tests/places.test.js   (the data files behind the "staying somewhere" planner)
const assert = require('assert'), fs = require('fs'), path = require('path'), dir = path.join(__dirname, '..', 'places');
const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json')));
assert.deepStrictEqual(fs.readdirSync(dir).filter(f => f !== 'index.json').map(f => f.slice(0, -5)).sort(), index.slice().sort(), 'index.json lists every file');
let see = 0, eat = 0; const all = {};
index.forEach(n => {
  const [lat, lon] = n.split('_').map(Number), d = JSON.parse(fs.readFileSync(path.join(dir, n + '.json')));
  d.see.forEach(r => { see++; all[r[7] || r[0]] = r; assert.ok(r.length === 14 && r[0] && r[1] && Math.floor(r[2]) === lat && Math.floor(r[3]) === lon, n + ': ' + r[0]); });
  d.eat.forEach(r => { eat++; assert.ok(r.length === 9 && r[0] && r[5] && /^https?:/.test(r[6]), n + ': ' + r[0]); });
});
assert.ok(see > 25000 && eat > 30000, see + ' sights and ' + eat + ' places to eat');
['Grand Canyon National Park', 'Yellowstone National Park', 'Great Smoky Mountains National Park'].forEach(t => assert.ok(all[t][13].length, t + ' has a visitor centre'));
assert.strictEqual(all['Oklahoma Aquarium'][1], 'Aquarium');
console.log('places tests passed');
