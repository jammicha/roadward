// Run: node tests/days.test.js
const assert = require('assert');
const D = require('../days.js');
const H = 3600, sec = a => a.map(x => x * H);
const fit = (drives, resting, want) => { const r = D.fit(sec(drives), resting, want); return [r.share, r.note]; };

// share: the longest day is as short as it can be, and no day is cut below an hour and a half
assert.deepStrictEqual(D.share(sec([12, 5]), 4), [3, 1]);
assert.deepStrictEqual(D.share(sec([16]), 3), [3]);
assert.deepStrictEqual(D.share(sec([4, 4]), 1), [1, 1]);          // every drive gets at least one day
assert.deepStrictEqual(D.share(sec([6]), 9), [4]);
assert.deepStrictEqual(D.share(sec([6]), Infinity), [4]);

// fit: a number that works is kept without a note
assert.deepStrictEqual(fit([16], 0, 3), [[3], '']);
assert.deepStrictEqual(fit([10, 5], 1, 4), [[2, 1], '']);

// fit: too few days
assert.deepStrictEqual(fit([40], 0, 2), [[5], 'Getting there in 2 days would mean about 20 hours of driving in one day, so this plan takes 5 days.']);
assert.deepStrictEqual(fit([16.5], 0, 1), [[2], 'Getting there in 1 day would mean about 17 hours of driving in one day, so this plan takes 2 days.']);
assert.deepStrictEqual(fit([4, 4], 1, 2), [[1, 1], 'Your stops on the way need at least 3 days, so this plan takes 3 days to get there.']);
// fit: long days are kept, with a warning
assert.deepStrictEqual(fit([11], 0, 1), [[1], 'These are long days behind the wheel. Getting there in 2 days would keep them to about 9 hours or less.']);
// fit: too many days
assert.deepStrictEqual(fit([1.5], 0, 4), [[1], 'This drive is too short to fill 4 days, so you arrive on day 1. Add a stop or a longer stay to use the rest.']);

// limits: fewest and most days it can take to arrive
assert.deepStrictEqual(D.limits(sec([16]), 0), { least: 2, most: 10 });
assert.deepStrictEqual(D.limits(sec([10, 5]), 1), { least: 3, most: 10 });

// home: as many driving days as the way there, or more when the days would be too long
assert.deepStrictEqual(D.home([2, 1], sec([15])), [3]);
assert.deepStrictEqual(D.home([1], sec([13, 2])), [2, 1]);
console.log('days tests passed');
