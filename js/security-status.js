/* Live status widget on /security.
   Calls the public /health endpoints of the signing portal and bridge from the visitor's browser.
   Shows "Unable to check" (never a fake green) if a check fails or is blocked. */
(function () {
  'use strict';
  var root = document.getElementById('status-widget');
  if (!root) return;

  var TIMEOUT_MS = 6000;
  var REFRESH_MS = 60000;
  var rows = root.querySelectorAll('[data-check]');
  var overall = root.querySelector('[data-overall]');
  var stamp = root.querySelector('[data-checked]');
  var timer = null;

  function setRow(row, state, text, ms) {
    row.setAttribute('data-state', state);
    row.querySelector('[data-label]').textContent = text;
    row.querySelector('[data-ms]').textContent = ms == null ? '' : ms + ' ms';
  }

  function check(row) {
    var url = row.getAttribute('data-url');
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var t = ctrl ? setTimeout(function () { ctrl.abort(); }, TIMEOUT_MS) : null;
    var start = performance.now();
    return fetch(url, { cache: 'no-store', credentials: 'omit', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('http ' + r.status)); })
      .then(function (j) {
        var ms = Math.round(performance.now() - start);
        if (j && j.status === 'ok') { setRow(row, 'up', 'Operational', ms); return true; }
        setRow(row, 'down', 'Degraded', ms); return false;
      })
      .catch(function () { setRow(row, 'unknown', 'Unable to check', null); return null; })
      .then(function (ok) { if (t) clearTimeout(t); return ok; });
  }

  function run() {
    Array.prototype.forEach.call(rows, function (r) { r.setAttribute('data-state', 'checking'); });
    Promise.all(Array.prototype.map.call(rows, check)).then(function (res) {
      var allUp = res.every(function (v) { return v === true; });
      var anyDown = res.some(function (v) { return v === false; });
      var state = allUp ? 'up' : anyDown ? 'down' : 'unknown';
      overall.setAttribute('data-state', state);
      overall.textContent = allUp ? 'All systems operational' : anyDown ? 'Service issue detected' : 'Status unavailable';
      if (stamp) {
        stamp.textContent = new Date().toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      }
    });
  }

  function schedule() {
    clearInterval(timer);
    timer = setInterval(function () { if (!document.hidden) run(); }, REFRESH_MS);
  }

  run();
  schedule();
  document.addEventListener('visibilitychange', function () { if (!document.hidden) run(); });
})();
