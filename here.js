// here.js - the "Use my location" button: fills the Start box with the nearest
// town on our list. Plain browser JavaScript.
(function (root) { 'use strict';

  // The closest town to a point as "Name, ST", or '' when none is closer than 50 km.
  function nearest(towns, lat, lon) {
    var best = null, bestKm = Infinity, R = 6371;
    towns.forEach(function (t) {
      if (Math.abs(t[2] - lat) > 0.5) return;
      var p1 = lat * Math.PI / 180, p2 = t[2] * Math.PI / 180;
      var dp = (t[2] - lat) * Math.PI / 180, dl = (t[3] - lon) * Math.PI / 180;
      var a = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
      var km = 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      if (km < bestKm) { bestKm = km; best = t; }
    });
    return best && bestKm < 50 ? best[0] + ', ' + best[1] : '';
  }

  function start(doc, geo, loadTowns) {
    var btn = doc.getElementById('here'), note = doc.getElementById('here-note'), box = doc.querySelector('input[name=from]');
    if (!geo) return;
    btn.hidden = false;
    btn.addEventListener('click', function () {
      btn.disabled = true;
      note.textContent = 'Finding the nearest town…';
      var done = function (msg, town) {
        btn.disabled = false;
        note.textContent = msg;
        if (town) { box.value = town; box.dispatchEvent(new Event('change', { bubbles: true })); }
      };
      geo.getCurrentPosition(function (pos) {
        loadTowns().then(function (towns) {
          var town = nearest(towns, pos.coords.latitude, pos.coords.longitude);
          done(town ? '' : 'There is no town near you on our list. Type your start instead.', town);
        }, function () { done('The list of towns did not load. Type your start instead.', null); });
      }, function () { done('Your location is not available. Type your start instead.', null); },
      { timeout: 10000, maximumAge: 600000 });
    });
  }

  var api = { nearest: nearest, start: start };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else start(document, navigator.geolocation, function () { return window.Roadward.loadTowns({}); });
})(typeof window !== 'undefined' ? window : this);