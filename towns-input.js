// Suggests towns while someone types in a start, stop or destination box, including boxes added later.
(function () {
  'use strict';
  var list = document.getElementById('towns');
  var load = function () { return window.Roadward.loadTowns({}); };
  var wanted = function (ev) { return ev.target.matches && ev.target.matches('input[list=towns]'); };
  document.addEventListener('focusin', function (ev) { if (wanted(ev)) load(); });
  document.addEventListener('input', async function (ev) {
    if (!wanted(ev)) return;
    var input = ev.target, q = input.value.trim().toLowerCase(), towns = await load();
    if (q !== input.value.trim().toLowerCase()) return;
    list.textContent = '';
    if (q.length < 2) return;
    towns.filter(function (t) { return (t[0] + ', ' + t[1]).toLowerCase().indexOf(q) === 0; })
      .sort(function (a, b) { return b[4] - a[4] || a[0].length - b[0].length; }).slice(0, 8)
      .forEach(function (t) { list.appendChild(new Option('', t[0] + ', ' + t[1])); });
  });
})();
