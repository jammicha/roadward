// Suggests towns while someone types in the start and destination boxes.
(function () {
  'use strict';
  var list = document.getElementById('towns');
  document.querySelectorAll('input[list=towns]').forEach(function (input) {
    var load = function () { return window.Roadward.loadTowns({}); };
    input.addEventListener('focus', load, { once: true });
    input.addEventListener('input', async function () {
      var q = input.value.trim().toLowerCase(), towns = await load();
      if (q !== input.value.trim().toLowerCase()) return;
      list.textContent = '';
      if (q.length < 2) return;
      towns.filter(function (t) { return (t[0] + ', ' + t[1]).toLowerCase().indexOf(q) === 0; })
        .sort(function (a, b) { return b[4] - a[4] || a[0].length - b[0].length; }).slice(0, 8)
        .forEach(function (t) { list.appendChild(new Option('', t[0] + ', ' + t[1])); });
    });
  });
})();
