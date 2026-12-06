/* Homepage journey, loaded only on index.html:
   1. Stacking steps: on screens wider than 900px each journey step is a
      full-screen sticky card, and the next step slides up over it.
   2. Plane flight: the Send and Sign paper-plane mark flies from each
      step's heading dock to the next as that step slides in, leaving a dotted
      smoke trail. Decorative only:
      it skips prefers-reduced-motion and can be paused.
   3. The brand-colour, proposal and billing demos.
   Nothing here blocks or changes scrolling itself. */
(function () {
  "use strict";

  var docks = Array.prototype.slice.call(document.querySelectorAll("[data-envelope-dock]"));
  var sections = docks.map(function (d) { return d.closest(".journey-step"); });
  var nav = document.querySelector(".top-nav");
  var flying = document.getElementById("flying-envelope");
  var planeGroup = document.getElementById("plane-group");
  var smoke = document.getElementById("flight-smoke");
  var toggle = document.getElementById("flight-toggle");
  var root = document.documentElement;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var narrow = window.matchMedia("(max-width: 900px)");

  var STORE_KEY = "sas-flight-paused";
  var userPaused = false;
  try { userPaused = window.localStorage.getItem(STORE_KEY) === "1"; } catch (e) { /* storage blocked */ }

  // Docks sitting on a dark or coloured band: the paper plane switches to a light outline there.
  var onColor = docks.map(function (d) { return !!d.closest(".journey-dark, .journey-color"); });
  // A shade inside each step darkens it as the next step covers it.
  var shades = sections.map(function (sec) {
    var el = document.createElement("div");
    el.className = "stack-shade";
    el.setAttribute("aria-hidden", "true");
    sec.appendChild(el);
    return el;
  });

  // Smoke trail: puffs sit at fixed steps along the flight path, so as the plane
  // moves on they stay where they were left, shrink and fade. Each puff keeps
  // its colour (terracotta, ochre, sage in turn).
  var PUFF_STEP = 0.03, PUFF_COUNT = 18;
  var puffs = [];
  if (smoke) {
    for (var pi = 0; pi < PUFF_COUNT; pi++) {
      var c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      c.setAttribute("r", "0");
      smoke.appendChild(c);
      puffs.push(c);
    }
  }

  var PARKED_DEG = -45;
  var navH = 64;
  var stackActive = false;
  var rafId = 0;
  var lastScrollY = window.scrollY;
  var scrollDir = 1;
  var lastState = "";
  var lastLanded = -2;
  // Each flight keeps the path it took off on: 1 = the downward path (scrolling
  // down), -1 = its own upward path (scrolling back up). `noseDeg` is the
  // plane's current heading, eased so a mid-air change of direction is a turn.
  var flightDir = 1, flightSeg = -1, noseDeg = null;

  function canFly() {
    return !userPaused && !reduceMotion.matches && !narrow.matches && docks.length >= 2 && !!flying;
  }

  // Sticky offsets: a step that fits the screen stops under the nav; a taller one
  // gets a negative top, so it scrolls to its bottom edge before the next covers it.
  function layoutStack() {
    stackActive = !narrow.matches && sections.length > 1;
    root.classList.toggle("stack-on", stackActive);
    if (!stackActive) {
      sections.forEach(function (sec, i) { sec.style.removeProperty("--stick-top"); shades[i].style.opacity = 0; });
      return;
    }
    navH = nav ? nav.offsetHeight : 64;
    root.style.setProperty("--nav-h", navH + "px");
    var vh = window.innerHeight;
    sections.forEach(function (sec) {
      sec.style.setProperty("--stick-top", Math.min(navH, vh - sec.offsetHeight) + "px");
    });
  }

  function updateMotionState() {
    layoutStack();
    var active = canFly();
    root.classList.toggle("flight-active", active);
    if (!active) {
      root.classList.remove("flight-airborne");
      docks.forEach(function (d) { d.classList.remove("is-landed"); });
      lastLanded = -2;
      lastState = "";
    }
    if (toggle) {
      // The control only matters where the animation can run at all.
      toggle.hidden = reduceMotion.matches || narrow.matches;
      toggle.textContent = userPaused ? "Play the envelope animation" : "Pause the envelope animation";
      toggle.setAttribute("aria-pressed", String(userPaused));
    }
    scheduleRender();
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function smoothstep(e0, e1, x) {
    var s = clamp((x - e0) / (e1 - e0), 0, 1);
    return s * s * (3 - 2 * s);
  }

  function bezier(p0, c1, c2, p3, u) {
    var i = 1 - u, i2 = i * i, u2 = u * u;
    return {
      x: i2 * i * p0.x + 3 * i2 * u * c1.x + 3 * i * u2 * c2.x + u2 * u * p3.x,
      y: i2 * i * p0.y + 3 * i2 * u * c1.y + 3 * i * u2 * c2.y + u2 * u * p3.y,
      dx: 3 * i2 * (c1.x - p0.x) + 6 * i * u * (c2.x - c1.x) + 3 * u2 * (p3.x - c2.x),
      dy: 3 * i2 * (c1.y - p0.y) + 6 * i * u * (c2.y - c1.y) + 3 * u2 * (p3.y - c2.y)
    };
  }

  // The flight path between two docks, as a chain of Hermite curves through
  // waypoints. It leaves and lands along the parked heading (nose up and to the
  // right), so the plane never has to spin into its dock:
  //   take-off: climb up-right, crest, roll over and dive
  //   middle:   one loop-the-loop, heading towards the next dock
  //   landing:  swing round underneath and come up into the dock
  var UP_RIGHT = { x: Math.SQRT1_2, y: -Math.SQRT1_2 };
  function unit(x, y) { var l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; }
  function wp(x, y, d) { return { x: x, y: y, d: d }; }

  function hermite(a, b, u) {
    var k = Math.hypot(b.x - a.x, b.y - a.y) * 1.15;
    var m0x = a.d.x * k, m0y = a.d.y * k, m1x = b.d.x * k, m1y = b.d.y * k;
    var u2 = u * u, u3 = u2 * u;
    var h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    var g00 = 6 * u2 - 6 * u, g10 = 3 * u2 - 4 * u + 1, g01 = -6 * u2 + 6 * u, g11 = 3 * u2 - 2 * u;
    return {
      x: h00 * a.x + h10 * m0x + h01 * b.x + h11 * m1x,
      y: h00 * a.y + h10 * m0y + h01 * b.y + h11 * m1y,
      dx: g00 * a.x + g10 * m0x + g01 * b.x + g11 * m1x,
      dy: g00 * a.y + g10 * m0y + g01 * b.y + g11 * m1y
    };
  }

  function buildLoop(p0, p2, vw) {
    var H = Math.max(260, p2.y - p0.y);
    var midY = (p0.y + p2.y) / 2;
    var R = clamp(H * 0.12, 48, 90);          // take-off and landing curls
    var r = clamp(H * 0.15, 60, 105);         // the loop-the-loop
    var minX = 40, maxX = vw - 40;
    function cx(x) { return clamp(x, minX, maxX); }
    var across = Math.abs(p2.x - p0.x) > 160;
    // d: which way the plane travels through the loop. When both docks sit on
    // the same side it loops out to the right, then turns back to land.
    var d = across ? (p2.x < p0.x ? -1 : 1) : 1;
    var hook = !across || d < 0;
    var lx = across ? (p0.x + p2.x) / 2 : p0.x + 320;
    lx = clamp(lx, minX + r, maxX - r);
    var ly = midY - r * 0.3;

    var pts = [wp(p0.x, p0.y, UP_RIGHT)];
    if (d < 0) {
      // climb, crest heading right, roll over into a dive, then sweep left
      pts.push(wp(cx(p0.x + R * 1.1), p0.y - R * 0.75, unit(1, 0.05)));
      pts.push(wp(cx(p0.x + R * 2), p0.y + R * 0.4, unit(0, 1)));
    } else {
      pts.push(wp(cx(p0.x + R * 1.2), p0.y - R * 0.6, unit(1, 0.2)));
    }
    // loop-the-loop: enter along the bottom, pull up, over the top, back down
    pts.push(wp(lx - d * r * 0.35, ly + r, unit(d, 0.12)));
    pts.push(wp(lx + d * r, ly, unit(0, -1)));
    pts.push(wp(lx, ly - r, unit(-d, 0)));
    pts.push(wp(lx - d * r, ly, unit(0, 1)));
    pts.push(wp(lx + d * r * 0.35, ly + r * 1.05, unit(d, 0.12)));
    if (!across) {
      // wide turn back towards the dock
      pts.push(wp(cx(lx + r * 1.5), ly + r * 1.9, unit(0, 1)));
      pts.push(wp(lx, ly + r * 2.6, unit(-1, 0)));
    }
    if (hook) {
      // swing under the dock and curl up into it
      // (each waypoint sits so the chord to the next one lies between their
      // headings, which keeps the turn one smooth curve with no wobble)
      pts.push(wp(cx(p2.x + R * 0.1), p2.y + R * 2.1, unit(-1, 0)));
      pts.push(wp(cx(p2.x - R * 0.85), p2.y + R * 1.2, unit(0, -1)));
    } else {
      pts.push(wp(cx(p2.x - R * 1.1), p2.y + R * 1.6, unit(1, -2)));
    }
    pts.push(wp(p2.x, p2.y, UP_RIGHT));

    // Sample by arc length so the plane keeps an even speed through the curls.
    var N = 32, samples = [], len = 0, prev = null;
    for (var i = 0; i < pts.length - 1; i++) {
      for (var j = 0; j < N; j++) {
        var pt = hermite(pts[i], pts[i + 1], j / N);
        if (prev) len += Math.hypot(pt.x - prev.x, pt.y - prev.y);
        pt.s = len; samples.push(pt); prev = pt;
      }
    }
    var end = hermite(pts[pts.length - 2], pts[pts.length - 1], 1);
    len += Math.hypot(end.x - prev.x, end.y - prev.y);
    end.s = len; samples.push(end);
    return { samples: samples, length: len };
  }

  function f(n) { return n.toFixed(1); }

  function pointOnLoop(path, u) {
    var target = clamp(u, 0, 1) * path.length, sm = path.samples;
    var lo = 0, hi = sm.length - 1;
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (sm[mid].s < target) lo = mid; else hi = mid; }
    var a = sm[lo], b = sm[hi], k = (target - a.s) / Math.max(1e-6, b.s - a.s);
    return {
      x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k,
      dx: a.dx + (b.dx - a.dx) * k, dy: a.dy + (b.dy - a.dy) * k
    };
  }

  // Puffs trail behind the plane: earlier on the path while it flies forward,
  // later on it if the reader reverses mid-flight.
  function drawSmoke(loop, t, forward) {
    var head = forward ? Math.floor(t / PUFF_STEP) : Math.ceil(t / PUFF_STEP);
    for (var k = 0; k < PUFF_COUNT; k++) {
      var idx = forward ? head - k : head + k;
      var u = idx * PUFF_STEP;
      var puff = puffs[k];
      // Keep clear of the plane itself and of the docks at either end.
      var gap = Math.abs(t - u);
      if (u < 0.04 || u > 0.96 || gap < PUFF_STEP * 0.8) { puff.setAttribute("r", "0"); continue; }
      var age = k / PUFF_COUNT;
      var pt = pointOnLoop(loop, u);
      puff.setAttribute("cx", f(pt.x));
      puff.setAttribute("cy", f(pt.y));
      puff.setAttribute("r", (4.2 - 2.8 * age).toFixed(2));
      puff.setAttribute("opacity", (0.95 * (1 - age)).toFixed(2));
      puff.setAttribute("class", "puff-" + (((idx % 3) + 3) % 3));
    }
  }

  function centre(el) {
    var r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  function render() {
    rafId = 0;
    var sy = window.scrollY;
    if (Math.abs(sy - lastScrollY) > 1) {
      scrollDir = sy >= lastScrollY ? 1 : -1;
      lastScrollY = sy;
    }
    var vh = window.innerHeight, vw = root.clientWidth;

    // How far each step has slid in: 0 while its top is below the screen,
    // 1 once its top reaches the nav.
    var cover = sections.map(function (sec) {
      return clamp((vh - sec.getBoundingClientRect().top) / Math.max(1, vh - navH), 0, 1);
    });

    if (stackActive) {
      shades.forEach(function (sh, i) {
        var next = i + 1 < cover.length ? cover[i + 1] : 0;
        sh.style.opacity = (0.2 * next).toFixed(3);
      });
    }

    if (!canFly()) return;

    // The flight runs while the next step slides in: from the dock of the step
    // being covered to the dock of the step arriving.
    var seg = 0;
    for (var i = 1; i < cover.length; i++) { if (cover[i] > 0) seg = i - 1; }
    var q = cover[seg + 1];
    // Wait until the new step is a fifth of the way in, land just before it stops.
    var lin = q <= 0.2 ? 0 : q >= 0.9 ? 1 : (q - 0.2) / 0.7;
    var t = 0.55 * lin + 0.45 * lin * lin * (3 - 2 * lin);   // gentle speed-up and touch-down
    var airborne = t > 0.005 && t < 0.995;

    var p0 = centre(docks[seg]);
    var p2 = centre(docks[seg + 1]);

    // While parked, decide which way the next take-off goes: from the upper dock
    // it flies the downward path, from the lower dock its own upward path. Both
    // leave and land nose up-right, so the plane always flies forwards.
    if (!airborne || seg !== flightSeg) { flightDir = t <= 0.5 ? 1 : -1; flightSeg = seg; }
    var loop = flightDir > 0 ? buildLoop(p0, p2, vw) : buildLoop(p2, p0, vw);
    var u = flightDir > 0 ? t : 1 - t;
    var pos = airborne ? pointOnLoop(loop, u) : (t <= 0.5 ? p0 : p2);

    // Moving along its path the nose faces the way it flies; if the reader
    // reverses mid-flight the plane turns round (eased below) and heads back.
    var forward = flightDir * scrollDir > 0;
    var steer = airborne ? Math.min(smoothstep(0.02, 0.22, u), 1 - smoothstep(0.78, 0.98, u)) : 0;
    var target = airborne ? Math.atan2(pos.dy, pos.dx) * 180 / Math.PI + (forward ? 0 : 180) : PARKED_DEG;
    if (noseDeg === null || !airborne) noseDeg = target;
    var diff = ((target - noseDeg + 540) % 360) - 180;
    noseDeg += Math.abs(diff) > 60 ? diff * 0.22 : diff;
    var heading = noseDeg;
    if (airborne && Math.abs(diff) > 60) scheduleRender();   // keep turning after scrolling stops
    var scale = airborne ? 1 + 0.1 * Math.sin(t * Math.PI) : 1;

    flying.style.transform = "translate3d(" + f(pos.x) + "px," + f(pos.y) + "px,0) scale(" + scale.toFixed(3) + ")";
    planeGroup.style.transform = "rotate(" + heading.toFixed(2) + "deg) scale(" + (0.75 + 0.2 * steer).toFixed(3) + ")";

    // Halfway across, the plane takes on the arriving step (light outline on colour).
    var stage = t < 0.5 ? seg + 1 : seg + 2;
    var state = "flying-envelope state-" + stage + (onColor[stage - 1] ? " on-dark" : "");
    if (state !== lastState) { flying.className = state; lastState = state; }
    root.classList.toggle("flight-airborne", airborne);

    if (airborne) drawSmoke(loop, u, forward);

    var landed = airborne ? -1 : (t <= 0.5 ? seg : seg + 1);
    if (landed !== lastLanded) {
      docks.forEach(function (d, i) { d.classList.toggle("is-landed", i === landed); });
      lastLanded = landed;
    }
  }

  function scheduleRender() {
    if (!rafId) rafId = window.requestAnimationFrame(render);
  }

  if (sections.length && sections.every(Boolean) && flying && planeGroup && smoke) {
    var relayout = function () { layoutStack(); scheduleRender(); };
    window.addEventListener("scroll", scheduleRender, { passive: true });
    window.addEventListener("resize", relayout, { passive: true });
    if (typeof ResizeObserver === "function") {
      var ro = new ResizeObserver(relayout);
      sections.forEach(function (sec) { ro.observe(sec); });
    }
    window.addEventListener("load", relayout);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);
    [reduceMotion, narrow].forEach(function (mq) {
      if (mq.addEventListener) mq.addEventListener("change", updateMotionState);
      else if (mq.addListener) mq.addListener(updateMotionState);
    });
    if (toggle) {
      toggle.addEventListener("click", function () {
        userPaused = !userPaused;
        try { window.localStorage.setItem(STORE_KEY, userPaused ? "1" : "0"); } catch (e) { /* storage blocked */ }
        updateMotionState();
      });
    }
    updateMotionState();
  }

  // Demo: brand colour swatches tint the envelope and the client-portal preview.
  var swatches = Array.prototype.slice.call(document.querySelectorAll("[data-brand-color]"));
  var brandLabel = document.getElementById("brand-active-label");
  swatches.forEach(function (btn) {
    btn.addEventListener("click", function () {
      root.style.setProperty("--demo-brand", btn.getAttribute("data-brand-color"));
      if (brandLabel) brandLabel.textContent = btn.getAttribute("data-brand-name");
      swatches.forEach(function (o) {
        var on = o === btn;
        o.classList.toggle("is-selected", on);
        o.setAttribute("aria-pressed", String(on));
      });
    });
  });

  // Demo: interactive proposal totals with 10% GST.
  var BASE_CENTS = 240000;
  var checks = Array.prototype.slice.call(document.querySelectorAll(".proposal-check"));
  var subEl = document.getElementById("calc-sub");
  var gstEl = document.getElementById("calc-gst");
  var totalEl = document.getElementById("calc-total");
  function aud(cents) {
    return "$" + (cents / 100).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function recalc() {
    var sub = BASE_CENTS;
    checks.forEach(function (c) { if (c.checked) sub += Number(c.getAttribute("data-cents")) || 0; });
    var gst = Math.round(sub * 0.1);
    if (subEl) subEl.textContent = aud(sub);
    if (gstEl) gstEl.textContent = aud(gst);
    if (totalEl) totalEl.textContent = aud(sub + gst);
  }
  checks.forEach(function (c) { c.addEventListener("change", recalc); });
  if (checks.length) recalc();

  // Demo: monthly / annual pricing toggle.
  var billBtns = Array.prototype.slice.call(document.querySelectorAll("[data-billing]"));
  var prices = Array.prototype.slice.call(document.querySelectorAll(".tier-price[data-monthly]"));
  billBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var mode = btn.getAttribute("data-billing");
      billBtns.forEach(function (o) {
        var on = o === btn;
        o.classList.toggle("is-selected", on);
        o.setAttribute("aria-pressed", String(on));
      });
      prices.forEach(function (p) { p.innerHTML = p.getAttribute("data-" + mode); });
    });
  });
})();

/* Why teams switch: flip every tile between the legacy pain and the Send and Sign answer */
(function () {
  var wrap = document.querySelector("[data-switch]");
  if (!wrap) return;
  var toggle = wrap.querySelector(".switch-toggle");
  var btns = wrap.querySelectorAll("[data-switch-to]");
  toggle.hidden = false;
  btns.forEach(function (b) {
    b.addEventListener("click", function () {
      var to = b.getAttribute("data-switch-to");
      wrap.setAttribute("data-switch", to);
      btns.forEach(function (o) { o.setAttribute("aria-pressed", String(o === b)); });
    });
  });
})();
