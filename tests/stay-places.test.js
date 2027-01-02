// Run: node tests/stay-places.test.js   (step 1)
const assert = require('assert'), F = require('./stay-fixture.js'), P = require('../stay-places.js');
const o = { base: F.base, reach: 90, theme: '', kids: false, drop: [], drive: (a, b) => Math.round(P.guess(a, b)), food: F.food(), towns: F.towns };

// opening hours
const wed = '2027-06-16', h = (t, d) => P.openSpans(t, d || wed);
assert.strictEqual(h(''), null); assert.strictEqual(h('by appointment'), null);
assert.deepStrictEqual(h('24/7'), [[0, 1440]]); assert.deepStrictEqual(h('10:00-17:00'), [[600, 1020]]);
assert.deepStrictEqual(h('Mo-Fr 09:00-17:00; Sa 10:00-14:00'), [[540, 1020]]); assert.deepStrictEqual(h('Mo-Fr 09:00-17:00', '2027-06-19'), []);
assert.deepStrictEqual(h('Th-Mo 09:00-17:00'), [], 'a range can wrap around the week'); assert.deepStrictEqual(h('Th-Mo 09:00-17:00', '2027-06-20'), [[540, 1020]]);
assert.deepStrictEqual(h('We 11:00-14:00,17:00-02:00'), [[660, 840], [1020, 1560]], 'past midnight');
assert.deepStrictEqual(h('Mo-Su 10:00-18:00; We off'), []); assert.deepStrictEqual(h('Mo-Su 10:00-18:00; PH off'), [[600, 1080]]);
assert.deepStrictEqual(h('Su-Th 11:00-22:00, Fr,Sa 11:00-23:00'), [[660, 1320]], 'a comma can start a new rule');
assert.deepStrictEqual(h('Apr-Oct: Mo-Su 10:00-18:00; Nov-Mar: We-Su 10:00-16:00'), [[600, 1080]]); assert.deepStrictEqual(h('Nov-Mar 10:00-16:00', '2027-01-06'), [[600, 960]]);
assert.deepStrictEqual(h('May 15-Jun 15 10:00-18:00'), [], 'out of season is closed'); assert.deepStrictEqual(h('sunrise-sunset'), [[480, 1020]]);
assert.deepStrictEqual(h('Mo-Su 09:00–17:00 "call first"'), [[540, 1020]]);

const all = F.places(), by = n => all.find(p => p.name === n);
assert.strictEqual(P.startAt(by('Little Zoo'), wed, 500, 60), 540, 'wait up to 45 minutes'); assert.strictEqual(P.startAt(by('Little Zoo'), wed, 480, 60), null); assert.strictEqual(P.startAt(by('Little Zoo'), wed, 970, 60), null);
assert.strictEqual(P.startAt(by('Blue Falls'), wed, 500, 60), 500, 'unknown hours do not stop anyone');
assert.strictEqual(P.shut(by('Town Museum'), '2027-06-14'), true); assert.strictEqual(P.shut(by('Town Museum'), wed), false); assert.strictEqual(P.shut(by('Strike Bowling'), wed), false);
assert.strictEqual(P.shut(by('Splash Town'), '2027-03-10'), true, 'a water park in March'); assert.strictEqual(P.shut(by('Splash Town'), '2027-07-10'), false);
assert.deepStrictEqual([P.stayMin(by('Little Zoo')), P.indoors(by('Little Zoo')), P.indoors(by('Town Museum')), P.stayMin({ kind: 'Your own stop' })], [150, false, true, 60]);

// how good a place is
const near = (a, b) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 0.011, all[i].name + ': ' + x + ', expected ' + b[i]));
near(all.map(p => P.value(p, o)), [6.84,6.8,4.86,7.11,5.19,7.59,9.3,8.84,6.72,11.11,7.03,6.45,3.8,2.2]);
near(all.map(p => P.value(p, { kids: true, theme: 'family', wet: true })), [2.84,6.3,0.86,3.11,1.19,9.39,14.6,8.34,2.72,7.11,3.03,8.25,5.6,8.9]);
assert.strictEqual(Math.round(P.guess(F.base, by('Lake State Park'))), Math.round(3 + 16.931 * 1.3 / 68 * 60)); assert.strictEqual(P.guess(F.base, F.base), 3);

// the shortlist
assert.deepStrictEqual(P.shortlist(F.places(), o, 60).map(p => p.name), ["Red Canyon National Park","Little Zoo","Big City Aquarium","Town Museum","Blue Falls","Lake State Park","Big City Art Museum","Splash Town","Old Mill","Riverside Garden","Plain Park","Strike Bowling"]);
assert.deepStrictEqual(P.shortlist(F.places(), Object.assign({}, o, { reach: 30, drop: ['Blue Falls'] }), 3).map(p => p.name), ["Little Zoo","Town Museum","Lake State Park"]);
const s = P.shortlist(F.places(), o, 60), park = s.find(p => p.kind === 'National park');
assert.deepStrictEqual(park.inside, ['Needle Arch'], 'an arch inside the park is part of the visit'); assert.strictEqual(park.door, 'South Visitor Center'); assert.deepStrictEqual([park.lat, park.lon], [40.6, -100.5]);
console.log('stay-places tests passed');
