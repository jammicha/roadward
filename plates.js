// Roadward license plate game scoring: state list, toggle, points, score, summary.
(function (root) {
  'use strict';
  var STATES = [
    ['AL', 'Alabama'], ['AK', 'Alaska'], ['AZ', 'Arizona'], ['AR', 'Arkansas'],
    ['CA', 'California'], ['CO', 'Colorado'], ['CT', 'Connecticut'], ['DE', 'Delaware'],
    ['FL', 'Florida'], ['GA', 'Georgia'], ['HI', 'Hawaii'],
    ['ID', 'Idaho'], ['IL', 'Illinois'], ['IN', 'Indiana'], ['IA', 'Iowa'],
    ['KS', 'Kansas'], ['KY', 'Kentucky'], ['LA', 'Louisiana'], ['ME', 'Maine'],
    ['MD', 'Maryland'], ['MA', 'Massachusetts'], ['MI', 'Michigan'], ['MN', 'Minnesota'],
    ['MS', 'Mississippi'], ['MO', 'Missouri'], ['MT', 'Montana'], ['NE', 'Nebraska'],
    ['NV', 'Nevada'], ['NH', 'New Hampshire'], ['NJ', 'New Jersey'], ['NM', 'New Mexico'],
    ['NY', 'New York'], ['NC', 'North Carolina'], ['ND', 'North Dakota'], ['OH', 'Ohio'],
    ['OK', 'Oklahoma'], ['OR', 'Oregon'], ['PA', 'Pennsylvania'], ['RI', 'Rhode Island'],
    ['SC', 'South Carolina'], ['SD', 'South Dakota'], ['TN', 'Tennessee'], ['TX', 'Texas'],
    ['UT', 'Utah'], ['VT', 'Vermont'], ['VA', 'Virginia'], ['WA', 'Washington'],
    ['DC', 'Washington, DC'],
    ['WV', 'West Virginia'], ['WI', 'Wisconsin'], ['WY', 'Wyoming']
  ];

  function isKnown(code) {
    for (var i = 0; i < STATES.length; i++) {
      if (STATES[i][0] === code) return true;
    }
    return false;
  }

  function toggle(found, code) {
    var out = [];
    var removed = false;
    for (var i = 0; i < found.length; i++) {
      if (found[i] === code && !removed) {
        removed = true;
        continue;
      }
      out.push(found[i]);
    }
    if (!removed && isKnown(code)) out.push(code);
    return out;
  }

  function points(code, startCode) {
    if (code === startCode) return 1;
    if (code === 'AK' || code === 'HI') return 5;
    return 2;
  }

  function score(found, startCode) {
    var total = 0;
    for (var i = 0; i < found.length; i++) total += points(found[i], startCode);
    return total;
  }

  function summary(found) {
    var n = found.length;
    if (n === 0) return 'No plates yet';
    if (n === 51) return 'All 51 plates!';
    return n + ' plate' + (n === 1 ? '' : 's') + ', ' + (51 - n) + ' to go';
  }

  var api = {
    STATES: STATES,
    toggle: toggle,
    points: points,
    score: score,
    summary: summary
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RoadwardPlates = api;
})(typeof window !== 'undefined' ? window : this);