/** What runs in the browser on the picker's page: it opens Google's file picker and sends Merlin the ids picked, nothing else. */
export const PICK_SCRIPT = `(function () {
  "use strict";
  var d = document.getElementById("d").dataset;
  var say = document.getElementById("say");
  var no = document.getElementById("no");
  var sent = false;
  var timer = 0;
  function failed() {
    clearTimeout(timer);
    say.textContent = d.failed;
    no.hidden = false;
  }
  function send(ids) {
    if (sent) return;
    sent = true;
    fetch("/api/integrations/google/drive", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "picked", k: d.k, ids: ids }) })
      .then(function (r) { return r.json(); })
      .then(function (j) { location.replace(j.back || d.back + "#rn-drive=failed"); })
      .catch(function () { sent = false; failed(); });
  }
  function open() {
    var P = window.google.picker;
    var view = new P.DocsView(P.ViewId.DOCS).setMimeTypes(d.kinds).setMode(P.DocsViewMode.LIST);
    new P.PickerBuilder()
      .setAppId(d.app)
      .setOAuthToken(d.token)
      .setDeveloperKey(d.key)
      .setOrigin(location.origin)
      .setTitle(d.title)
      .enableFeature(P.Feature.MULTISELECT_ENABLED)
      .setMaxItems(Number(d.most))
      .addView(view)
      .setCallback(function (x) {
        var a = x[P.Response.ACTION];
        if (a === P.Action.PICKED) send((x[P.Response.DOCUMENTS] || []).map(function (f) { return f[P.Document.ID]; }));
        else if (a === P.Action.CANCEL) send([]);
        else if (a === "error") failed();
      })
      .build()
      .setVisible(true);
    clearTimeout(timer);
  }
  function start() {
    no.hidden = true;
    say.textContent = d.opening;
    clearTimeout(timer);
    timer = setTimeout(failed, 20000);
    var s = document.createElement("script");
    s.src = "https://apis.google.com/js/api.js";
    s.onerror = failed;
    s.onload = function () {
      window.gapi.load("picker", { callback: function () { try { open(); } catch (e) { failed(); } }, onerror: failed });
    };
    document.head.appendChild(s);
  }
  document.getElementById("again").addEventListener("click", start);
  start();
})();
`;
