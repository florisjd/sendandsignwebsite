(function () {
    var demo = document.getElementById('brand-demo');
    if (!demo) return;
    var chip = document.getElementById('brand-demo-chip');
    function lum(hex) {
      var c = [1, 3, 5].map(function (i) {
        var v = parseInt(hex.substr(i, 2), 16) / 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    }
    function ratio(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
    var swatches = demo.querySelectorAll('[data-c]');
    swatches.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var c = btn.getAttribute('data-c');
        var white = ratio(c, '#ffffff'), dark = ratio(c, '#1a3a3a');
        var ink = white >= dark ? '#ffffff' : '#1a3a3a';
        var r = Math.max(white, dark);
        demo.style.setProperty('--brand', c);
        demo.style.setProperty('--brand-ink', ink);
        swatches.forEach(function (b) { b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'); });
        chip.textContent = 'Text contrast ' + r.toFixed(1) + ':1 · ' + (r >= 4.5 ? 'easy to read (meets WCAG AA)' : 'hard to read (below WCAG AA)');
        chip.className = 'chip ' + (r >= 4.5 ? 'chip-ok' : 'chip-wait');
      });
    });
    var shapes = demo.querySelectorAll('[data-r]');
    shapes.forEach(function (btn) {
      btn.addEventListener('click', function () {
        demo.style.setProperty('--brand-radius', btn.getAttribute('data-r'));
        shapes.forEach(function (b) { b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'); });
      });
    });
    swatches[0].click();
  })();
