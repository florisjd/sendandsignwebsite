// Preselect intent from ?intent= links and tailor submit CTA for audit-report requests
(function () {
  var params = new URLSearchParams(location.search);
  var p = params.get("intent");
  var s = document.getElementById("f-intent");
  if (!s) return;
  if (p && s.querySelector('option[value="' + p + '"]')) {
    s.value = p;
  }
  var form = document.getElementById("demo-form");
  var btn = form ? form.querySelector('button[type="submit"]') : null;
  var note = form ? form.querySelector(".form-note") : null;
  var syncLabels = function () {
    if (!btn || !note) return;
    if (s.value === "audit-report") {
      btn.textContent = "Request Audit Report";
      note.textContent = "We'll email you the Send and Sign Security Audit Summary PDF (plus NDA evidence pack options).";
    } else {
      btn.textContent = "Send my request";
      note.textContent = "We'll only use these details to arrange your demo.";
    }
  };
  s.addEventListener("change", syncLabels);
  syncLabels();
})();
