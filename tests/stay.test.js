// Run: node tests/stay.test.js   (step 3)
const assert = require('assert'), F = require('./stay-fixture.js'), P = require('../stay-places.js');
const S = require('../stay.js');
const o = { base: F.base, reach: 90, theme: '', kids: false, drop: [], drive: (a, b) => Math.round(P.guess(a, b)), food: F.food(), towns: F.towns };
const near=(p,into,off)=>({place:p,into,off});
const go={min:240,miles:245,near:[near({name:'Roadside Giant',kind:'Roadside oddity',lat:41,lon:-97.5,views:2000,hours:''},110,4),near({name:'Close To Home',kind:'Museum',lat:41.4,lon:-96.1,views:9000,hours:''},12,3)],eats:[near(Object.assign(F.food()[0],{name:'Halfway Cafe'}),125,3)]};
const turn=t=>({min:t.min,miles:t.miles,near:t.near.map(n=>near(n.place,t.min-n.into,n.off)),eats:t.eats.map(n=>near(n.place,t.min-n.into,n.off))});
const pl = x=>S.plan(Object.assign({},o,{home:null,date:'2027-06-14',nights:3,places:P.shortlist(F.places(),o,60),weather:{}},x));
const show = p => p.days.map(d => [d.date, d.kind, d.title, F.rows(d.rows)]);
assert.strictEqual(S.addDays('2027-02-27', 3), '2027-03-02');
assert.deepStrictEqual(show(pl({ home: F.home, go, back: turn(go) })), [
  ["2027-06-14","arrive","Arrive and settle in",["585 leave","699 see Roadside Giant","741 lunch Halfway Cafe","906 checkin","1080 dinner Night Grill"]],
  ["2027-06-15","full","A day in Big City",["540 leave","627 see Big City Art Museum","722 lunch City Noodles","787 see Big City Aquarium","915 see Riverside Garden","975 back","1080 dinner Taco Stand"]],
  ["2027-06-16","full","Little Zoo and Blue Falls",["570 leave","578 see Old Mill","658 see Little Zoo","828 see Blue Falls","898 see Town Museum","988 back","1080 dinner Main Street Diner"]],
  ["2027-06-17","leave","Head home",["600 checkout","718 lunch Halfway Cafe","893 home"]]
], 'with a drive there and back');
assert.deepStrictEqual(show(pl({ picks: { '2027-06-15': ['Town Museum', 'Little Zoo'] }, drop: ['Main Street Diner'] })), [
  ["2027-06-14","arrive","Settle in, then Blue Falls",["900 checkin","960 see Blue Falls","1020 back","1080 dinner Night Grill"]],
  ["2027-06-15","full","Little Zoo and Town Museum",["570 leave","575 see Town Museum SHUT","683 see Little Zoo","833 back","1080 dinner Taco Stand"]],
  ["2027-06-16","full","A day in Big City",["540 leave","627 see Big City Art Museum","722 lunch City Noodles","787 see Big City Aquarium","915 see Riverside Garden","975 back","1080 dinner"]],
  ["2027-06-17","leave","Pack up and go",["600 checkout"]]
], 'a day chosen by hand, and a restaurant turned down');
assert.deepStrictEqual(show(pl({ nights: 1 })), [
  ["2027-06-14","arrive","Settle in, then Blue Falls",["900 checkin","960 see Blue Falls","1020 back","1080 dinner Night Grill"]],
  ["2027-06-15","leave","Pack up and go",["600 checkout"]]
], 'one night');
const two = pl({ home: F.home, go, back: turn(go) }); assert.ok(two.left.length && two.left.every(p => !JSON.stringify(two.days.map(d => d.rows.map(r => r.place && r.place.name))).includes('"' + p.name + '"')), 'left: places not used yet');
const pinned = pl({ home: F.home, go, back: turn(go), picks: { '2027-06-14': ['Roadside Giant', 'Blue Falls'], '2027-06-17': [] } });
assert.deepStrictEqual(pinned.days[0].rows.filter(r => r.type === 'see').map(r => r.place.name), ['Roadside Giant', 'Blue Falls'], 'a chosen stop on the way and a chosen place for the evening'); assert.strictEqual(pinned.days[3].title, 'Head home');
assert.deepStrictEqual(pl({ home: F.home, go, back: turn(go), picks: { '2027-06-14': [] } }).days[0].rows.filter(r => r.type === 'see'), [], 'nothing chosen means nothing');
const none = S.plan(Object.assign({}, o, { home: null, date: '2027-06-14', nights: 2, places: [], food: [], weather: {} })); assert.strictEqual(none.days[1].title, 'A free day'); assert.ok(none.days[1].rows.some(r => r.type === 'dinner' && !r.place));
console.log('stay tests passed');
