// Install guide: progress saved in this browser only; the .sppkg hash is computed locally.
    (function () {
      "use strict";
      var KEY = "sas-install-guide-v2";
      var state = {};
      try { state = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
      state.checks = state.checks || {}; state.steps = state.steps || {}; state.perms = state.perms || {};
      function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
      function $(s, r) { return (r || document).querySelector(s); }
      function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

      // Tenant name fills in every SharePoint address
      var tIn = $("#igTenant");
      function applyTenant() {
        var v = (tIn.value || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
        $$(".ig-t").forEach(function (el) { el.textContent = v || "<your-tenant>"; });
        state.tenant = v; save();
      }
      tIn.value = state.tenant || ""; tIn.addEventListener("input", applyTenant); applyTenant();

      // Checklists
      $$("input[type=checkbox][data-key]").forEach(function (cb) {
        cb.checked = !!state.checks[cb.dataset.key];
        cb.addEventListener("change", function () { state.checks[cb.dataset.key] = cb.checked; save(); refresh(); });
      });

      // Permission approvals
      $$(".ig-perm tbody tr").forEach(function (tr) {
        var btn = $(".ig-approve", tr);
        function set(on) { tr.classList.toggle("approved", on); btn.textContent = on ? "Approved" : "Approve"; btn.setAttribute("aria-pressed", on); }
        set(!!state.perms[tr.dataset.perm]);
        btn.addEventListener("click", function () { state.perms[tr.dataset.perm] = !state.perms[tr.dataset.perm]; set(state.perms[tr.dataset.perm]); save(); refresh(); });
      });

      // Steps: open / close / complete
      var steps = $$(".ig-step");
      function openStep(step, open) { step.classList.toggle("open", open); $(".ig-step-head", step).setAttribute("aria-expanded", open); }
      steps.forEach(function (step) {
        $(".ig-step-head", step).addEventListener("click", function () { openStep(step, !step.classList.contains("open")); });
        $(".ig-complete", step).addEventListener("click", function () {
          var n = step.dataset.step; state.steps[n] = !state.steps[n]; save(); refresh();
          if (!state.steps[n]) return;
          openStep(step, false);
          var next = steps.filter(function (s) { return !state.steps[s.dataset.step]; })[0];
          if (next) { openStep(next, true); setTimeout(function () { next.scrollIntoView({ block: "start" }); }, 40); }
          else { $("#igAllDone").scrollIntoView({ block: "center" }); }
        });
      });
      openStep(steps.filter(function (s) { return !state.steps[s.dataset.step]; })[0] || steps[0], true);
      $$("[data-open-step], .ig-stepper a").forEach(function (a) {
        a.addEventListener("click", function () { var s = $("#step-" + (a.dataset.openStep || a.dataset.step)); if (s) openStep(s, true); });
      });

      function count(group) {
        var cbs = $$('[data-group="' + group + '"] input[type=checkbox]');
        return [cbs.filter(function (c) { return c.checked; }).length, cbs.length];
      }
      function refresh() {
        var permRows = $$(".ig-perm tbody tr"), permTotal = permRows.length;
        var perms = permRows.filter(function (tr) { return state.perms[tr.dataset.perm]; }).length;
        $$("[data-progress]").forEach(function (el) {
          var c = count(el.dataset.progress), d = c[0], t = c[1];
          if (el.dataset.progress === "s2") { d += perms; t += permTotal; }
          el.textContent = d + " of " + t + " items ticked";
        });
        var pc = $("#igPermCount"); pc.textContent = perms + " of " + permTotal + " approved"; pc.classList.toggle("all", perms === permTotal);
        var done = 0;
        steps.forEach(function (step) {
          var n = step.dataset.step, isDone = !!state.steps[n];
          if (isDone) done++;
          var d = count("s" + n)[0] + (n === "2" ? perms : 0);
          step.classList.toggle("done", isDone);
          $(".ig-status", step).textContent = isDone ? "Complete" : d ? "In progress" : "Not started";
          var b = $(".ig-complete", step);
          b.textContent = isDone ? "Mark as not done" : "Mark step complete";
          b.className = "btn ig-complete " + (isDone ? "btn-secondary" : "btn-primary");
          var link = $('.ig-stepper a[data-step="' + n + '"]'); if (link) link.classList.toggle("done", isDone);
        });
        var pct = Math.round(done / steps.length * 100);
        $("#igBar").style.width = pct + "%";
        $("#igMeta").textContent = done + " of " + steps.length + " complete"; $("#igPct").textContent = pct + "%";
        $("#igHeroCount").textContent = done + " of " + steps.length;
        $("#igRing").setAttribute("stroke-dashoffset", (169.6 * (1 - done / steps.length)).toFixed(1));
        var smoke = count("s4"); $("#igSmokeDone").classList.toggle("show", smoke[0] === smoke[1]);
        $("#igAllDone").classList.toggle("show", done === steps.length);
      }

      $("#igReset").addEventListener("click", function () {
        if (!window.confirm("Clear all ticked items and step progress?")) return;
        state = { checks: {}, steps: {}, perms: {}, tenant: state.tenant }; save();
        $$("input[type=checkbox][data-key]").forEach(function (c) { c.checked = false; });
        $$(".ig-perm tbody tr").forEach(function (tr) { tr.classList.remove("approved"); $(".ig-approve", tr).textContent = "Approve"; });
        steps.forEach(function (s, i) { openStep(s, i === 0); });
        refresh();
      });

      // Copy buttons
      $$(".ig-copy").forEach(function (b) {
        b.addEventListener("click", function () {
          var text = b.previousElementSibling.textContent;
          function ok() { b.textContent = "Copied"; b.classList.add("ok"); setTimeout(function () { b.textContent = "Copy"; b.classList.remove("ok"); }, 1500); }
          if (navigator.clipboard) navigator.clipboard.writeText(text).then(ok, ok); else ok();
        });
      });

      // Local SHA-256 check of the downloaded package
      var fileHash = null, out = $("#igVerifyOut"), drop = $("#igDrop"), fileIn = $("#igFile"), exp = $("#igExpected");
      function show(cls, text) { out.className = "ig-verify-out show " + cls; out.textContent = text; }
      function compare() {
        if (!fileHash) return;
        var e = exp.value.trim().toLowerCase();
        if (!e) return show("info", "SHA-256: " + fileHash + " — paste the manifest's sha256 to compare.");
        if (e === fileHash) show("ok", "Match. This is the published build. " + fileHash);
        else show("bad", "Mismatch. Don't upload this file; download it again from the Setup Hub. File: " + fileHash);
      }
      function hashFile(f) {
        $("#igDropText").textContent = f.name;
        if (!window.crypto || !crypto.subtle) return show("bad", "Your browser can't compute the hash here. Use the PowerShell command instead.");
        show("info", "Computing SHA-256…");
        f.arrayBuffer().then(function (buf) { return crypto.subtle.digest("SHA-256", buf); }).then(function (h) {
          fileHash = Array.prototype.map.call(new Uint8Array(h), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
          compare();
        });
      }
      fileIn.addEventListener("change", function () { if (fileIn.files[0]) hashFile(fileIn.files[0]); });
      exp.addEventListener("input", compare);
      ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("over"); }); });
      ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("over"); }); });
      drop.addEventListener("drop", function (e) { if (e.dataTransfer.files[0]) hashFile(e.dataTransfer.files[0]); });

      refresh();
    })();
