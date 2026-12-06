// Preselect intent from ?intent= links
    (function () {
      var p = new URLSearchParams(location.search).get("intent");
      var s = document.getElementById("f-intent");
      if (p && s && s.querySelector('option[value="' + p + '"]')) s.value = p;
    })();
