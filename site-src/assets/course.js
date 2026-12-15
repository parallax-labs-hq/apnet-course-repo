// AP Networking student site: menu toggle, print buttons, and course search.
(function () {
  var btn = document.querySelector(".menu-btn");
  var nav = document.getElementById("top-nav");
  if (btn && nav) btn.addEventListener("click", function () {
    var open = nav.classList.toggle("open");
    btn.setAttribute("aria-expanded", open ? "true" : "false");
  });

  document.querySelectorAll("[data-print]").forEach(function (b) {
    b.addEventListener("click", function () { window.print(); });
  });

  // Search: a small index built with the site (assets/search.json).
  var input = document.getElementById("q");
  var list = document.getElementById("q-results");
  if (!input || !list) return;
  var index = null;
  function load() {
    if (index) return Promise.resolve(index);
    return fetch("/assets/search.json").then(function (r) { return r.json(); }).then(function (d) { index = d; return d; });
  }
  function esc(s) { return s.replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function snippet(text, words) {
    var lower = text.toLowerCase();
    var at = lower.indexOf(words[0]);
    var start = Math.max(0, at - 50);
    return (start ? "…" : "") + text.slice(start, start + 140) + "…";
  }
  function run() {
    var q = input.value.trim().toLowerCase();
    if (q.length < 2) { list.hidden = true; list.innerHTML = ""; return; }
    var words = q.split(/\s+/);
    load().then(function (pages) {
      var hits = pages.map(function (p) {
        var t = p.title.toLowerCase(), x = p.text.toLowerCase(), score = 0;
        for (var i = 0; i < words.length; i++) {
          if (t.indexOf(words[i]) >= 0) score += 5;
          else if (x.indexOf(words[i]) >= 0) score += 1;
          else return null;
        }
        return { p: p, score: score };
      }).filter(Boolean).sort(function (a, b) { return b.score - a.score; }).slice(0, 8);
      list.innerHTML = hits.length
        ? hits.map(function (h) { return '<li><a href="' + h.p.url + '">' + esc(h.p.title) + "<small>" + esc(snippet(h.p.text, words)) + "</small></a></li>"; }).join("")
        : '<li class="muted" style="padding:.5rem .6rem">No matches</li>';
      list.hidden = false;
    });
  }
  input.addEventListener("input", run);
  input.addEventListener("focus", function () { load(); });
  input.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { input.value = ""; run(); }
    if (e.key === "Enter") { var a = list.querySelector("a"); if (a) location.href = a.href; }
  });
  document.addEventListener("click", function (e) { if (!e.target.closest(".search")) list.hidden = true; });
})();
