// Course student site (shared by every course repo): menu toggle, print buttons, and course search.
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

// Vela-style touches: header clock, course monitor states, reveal on scroll.
(function () {
  document.documentElement.classList.add("js");
  var clock = document.querySelector("[data-clock]");
  function tick() { if (clock) clock.textContent = new Date().toLocaleTimeString([], { hour12: false }); }
  tick(); setInterval(tick, 1000);

  // Course monitor: mark each unit done, now or queued from today's date.
  // Months count from August (0) through July (11), like the school year.
  var jobs = document.querySelectorAll(".job[data-from]");
  if (jobs.length) {
    var d = new Date();
    var m = (d.getMonth() + 5) % 12; // Jan=0 -> 5, Aug=7 -> 0
    var frac = m + (d.getDate() - 1) / 31;
    var now = null;
    jobs.forEach(function (j) {
      var from = +j.dataset.from, to = +j.dataset.to;
      var state = j.querySelector("[data-state]");
      if (frac >= to + 1) { j.classList.add("is-done"); state.textContent = "Done"; }
      else if (!now && frac >= from) {
        now = j; j.classList.add("is-now"); state.textContent = "Now";
        j.style.setProperty("--progress", Math.round(((frac - from) / (to + 1 - from)) * 100) + "%");
      }
    });
    var note = document.querySelector("[data-console-note]");
    if (note && now) note.textContent = "Now: Unit " + now.querySelector(".job-id").textContent.slice(1) + " · " + now.style.getPropertyValue("--progress") + " through";
    else if (note && frac >= 10) note.textContent = "Summer break. See you in August.";
  }

  var items = document.querySelectorAll(".reveal");
  if (!("IntersectionObserver" in window)) { items.forEach(function (el) { el.classList.add("is-visible"); }); return; }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("is-visible"); io.unobserve(e.target); } });
  }, { rootMargin: "0px 0px -40px 0px" });
  items.forEach(function (el) { io.observe(el); });
})();

// Pop-ups: a card with data-modal="id" opens <dialog id="id"> (the card stays a plain link without JS).
(function () {
  document.querySelectorAll("[data-modal]").forEach(function (a) {
    var d = document.getElementById(a.getAttribute("data-modal"));
    if (!d || typeof d.showModal !== "function") return;
    a.addEventListener("click", function (e) {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault(); d.showModal();
    });
    d.addEventListener("click", function (e) {
      if (e.target === d || e.target.closest("[data-close]")) d.close();
    });
  });
})();
