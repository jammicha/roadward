// days.js - how many days each drive gets, and how many days a trip should take.
(function (root) { 'use strict';

var TOO_LONG = 12 * 3600;
var LONG_DAY = 9 * 3600;
var SHORT_DAY = 1.5 * 3600;

function share(drives, days) {
  var out = [], i, total = drives.length;
  for (i = 0; i < drives.length; i++) out.push(1);
  while (total < days) {
    var best = -1, bestPer = 0;
    for (i = 0; i < drives.length; i++) {
      if (drives[i] / (out[i] + 1) >= SHORT_DAY && drives[i] / out[i] > bestPer) {
        best = i;
        bestPer = drives[i] / out[i];
      }
    }
    if (best < 0) break;
    out[best]++;
    total++;
  }
  return out;
}

function daysFor(drives, longest) {
  var n = 0;
  for (var i = 0; i < drives.length; i++) {
    n += Math.max(1, Math.ceil(drives[i] / longest - 1e-9));
  }
  return n;
}

function asDays(n) {
  return n + (n === 1 ? ' day' : ' days');
}

function fit(drives, resting, want) {
  var k = want - resting;
  var least = daysFor(drives, TOO_LONG);
  var good = daysFor(drives, LONG_DAY);
  var full = share(drives, Infinity);
  var most = 0, i;
  for (i = 0; i < full.length; i++) most += full[i];
  var newK = k, note = '';
  if (k < drives.length && least <= drives.length) {
    newK = drives.length;
    note = 'Your stops on the way need at least ' + asDays(resting + newK) +
      ', so this plan takes ' + asDays(resting + newK) + ' to get there.';
  } else if (k < least) {
    var oldShare = share(drives, k);
    var worst = 0;
    for (i = 0; i < drives.length; i++) {
      if (drives[i] / oldShare[i] > worst) worst = drives[i] / oldShare[i];
    }
    var hours = Math.round(worst / 3600);
    newK = good;
    note = 'Getting there in ' + asDays(want) + ' would mean about ' + hours +
      ' hours of driving in one day, so this plan takes ' + asDays(resting + newK) + '.';
  } else if (k > most) {
    newK = most;
    note = 'This drive is too short to fill ' + asDays(want) + ', so you arrive on day ' +
      (resting + newK) + '. Add a stop or a longer stay to use the rest.';
  } else if (k < good) {
    note = 'These are long days behind the wheel. Getting there in ' + asDays(resting + good) +
      ' would keep them to about 9 hours or less.';
  }
  return { share: share(drives, newK), note: note };
}

function limits(drives, resting) {
  var full = share(drives, Infinity);
  var most = 0;
  for (var i = 0; i < full.length; i++) most += full[i];
  return { least: resting + daysFor(drives, TOO_LONG), most: resting + most };
}

function home(there, drives) {
  if (!drives.length) return [];
  var t = 0;
  for (var i = 0; i < there.length; i++) t += there[i];
  return share(drives, Math.max(t, daysFor(drives, TOO_LONG)));
}

var api = { share: share, fit: fit, limits: limits, home: home };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.RoadwardDays = api;
})(typeof window !== 'undefined' ? window : this);