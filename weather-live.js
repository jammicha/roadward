// Roadward: "Refresh weather now" for hand-made trip pages.
// Finds every Open-Meteo link on the page, re-fetches that place's forecast in the
// reader's browser, and shows the live numbers right under the block the link sits in.
(function (root) {
  'use strict';

  var METEO = 'https://api.open-meteo.com/v1/forecast';
  var FORECAST_DAYS = 16;

  function parseMeteoLink(href) {
    var u;
    try { u = new URL(href); } catch (e) { return null; }
    if (u.hostname !== 'api.open-meteo.com') return null;
    var q = u.searchParams, lat = parseFloat(q.get('latitude')), lon = parseFloat(q.get('longitude'));
    if (!isFinite(lat) || !isFinite(lon)) return null;
    return { lat: lat, lon: lon, tz: q.get('timezone') || 'auto', start: q.get('start_date'), end: q.get('end_date') };
  }

  function daysBetween(a, b) {
    return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
  }

  // Returns {url} to fetch, or {message} when the page's dates are out of forecast range.
  function liveRequest(p, today) {
    var base = METEO + '?latitude=' + p.lat + '&longitude=' + p.lon +
      '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,snowfall_sum' +
      '&temperature_unit=fahrenheit&precipitation_unit=inch&timezone=' + encodeURIComponent(p.tz);
    if (p.start && p.end) {
      if (daysBetween(today, p.end) < 0) return { message: 'These trip dates have passed.' };
      if (daysBetween(today, p.start) >= FORECAST_DAYS) return { message: 'The forecast for these dates is not out yet. Open-Meteo covers the next 16 days.' };
      var start = daysBetween(today, p.start) < 0 ? today : p.start;
      var end = daysBetween(today, p.end) >= FORECAST_DAYS ? addDays(today, FORECAST_DAYS - 1) : p.end;
      return { url: base + '&start_date=' + start + '&end_date=' + end };
    }
    return { url: base + '&forecast_days=7' };
  }

  function addDays(iso, n) {
    var d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }

  function dayLines(daily) {
    return daily.time.map(function (t, i) {
      var label = new Date(t + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
      var s = label + ': high ' + Math.round(daily.temperature_2m_max[i]) + '°F, low ' + Math.round(daily.temperature_2m_min[i]) + '°F';
      var pp = daily.precipitation_probability_max && daily.precipitation_probability_max[i];
      if (pp != null) s += ', ' + pp + '% chance of precipitation';
      var sn = daily.snowfall_sum && daily.snowfall_sum[i];
      if (sn > 0) s += ', ' + sn.toFixed(1) + ' in snow';
      return s;
    });
  }

  // Nearest bold label before the link in the same block, e.g. "North Platte, NE".
  function placeLabel(a) {
    for (var el = a.previousElementSibling; el; el = el.previousElementSibling) {
      if (el.tagName === 'STRONG' || el.tagName === 'B') return el.textContent.trim();
    }
    return '';
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  async function refresh(button) {
    var links = Array.prototype.filter.call(document.querySelectorAll('a[href*="api.open-meteo.com"]'), function (a) { return !a.closest('.wx-live') && parseMeteoLink(a.href); });
    var today = new Date().toISOString().slice(0, 10);
    var time = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    button.disabled = true;
    button.textContent = 'Fetching the latest forecast…';
    for (var i = 0; i < links.length; i++) {
      var a = links[i], block = a.closest('.wx') || a.closest('div, li, p') || a.parentNode;
      var prev = block.querySelector('.wx-live[data-i="' + i + '"]');
      if (prev) prev.remove();
      var box = document.createElement('div');
      box.className = 'wx-live';
      box.setAttribute('data-i', i);
      var label = placeLabel(a);
      var head = 'Live forecast' + (label ? ' for ' + esc(label) : '') + ', fetched today at ' + esc(time);
      var req = liveRequest(parseMeteoLink(a.href), today);
      if (req.message) {
        box.innerHTML = '<strong>' + head + ':</strong> ' + esc(req.message);
      } else {
        try {
          var r = await fetch(req.url), j = await r.json();
          if (!j.daily) throw new Error(j.reason || 'no data');
          box.innerHTML = '<strong>' + head + ':</strong><br>' +
            dayLines(j.daily).map(esc).join('<br>') + ' <a href="' + esc(req.url) + '">(query)</a>';
        } catch (e) {
          box.textContent = 'The live forecast could not be loaded right now (' + e.message + '). The numbers above are from when the page was built.';
        }
      }
      block.appendChild(box);
    }
    button.disabled = false;
    button.textContent = 'Refresh weather again';
  }

  function init() {
    var first = document.querySelector('a[href*="api.open-meteo.com"]');
    if (!first) return;
    var style = document.createElement('style');
    style.textContent = '.wx-refresh{font:inherit;font-family:system-ui,sans-serif;font-weight:600;font-size:.9em;padding:8px 12px;margin:8px 0;background:#0b5d1e;color:#fff;border:0;border-radius:4px;cursor:pointer}' +
      '.wx-refresh:disabled{opacity:.6;cursor:wait}' +
      '.wx-live{border-left:4px solid #0b5d1e;background:#f3f8f3;padding:6px 10px;margin:6px 0 12px;font-family:system-ui,sans-serif;font-size:.88em}' +
      '@media print{.wx-refresh{display:none}}';
    document.head.appendChild(style);
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wx-refresh';
    btn.textContent = 'Refresh weather now';
    btn.addEventListener('click', function () { refresh(btn); });
    var anchorBlock = first.closest('table') || first.closest('.wx') || first.closest('div, li, p') || first.parentNode;
    anchorBlock.parentNode.insertBefore(btn, anchorBlock);
  }

  var api = { parseMeteoLink: parseMeteoLink, liveRequest: liveRequest, dayLines: dayLines, addDays: addDays };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.RoadwardWeather = api;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  }
})(this);
