// AP Networking theme: hero topology animation and the network console.
// Only this course loads this file. Everything here is extra: the site works without it.
(function () {
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- Hero topology: routers (nodes) link up and pass packets ----------
  var hero = document.querySelector(".hero");
  if (hero && !reduce && window.HTMLCanvasElement) {
    var c = document.createElement("canvas");
    c.className = "net-topo";
    c.setAttribute("aria-hidden", "true");
    var shade = hero.querySelector(".hero-shade");
    hero.insertBefore(c, shade ? shade.nextSibling : hero.firstChild);
    var ctx = c.getContext("2d"), W = 0, H = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);
    var nodes = [], packets = [], mouse = { x: -999, y: -999 }, LINK = 170;
    function size() {
      W = hero.clientWidth; H = hero.clientHeight;
      c.width = W * dpr; c.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var want = Math.round((W * H) / 17000);
      while (nodes.length < want) nodes.push({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - 0.5) * 0.25, vy: (Math.random() - 0.5) * 0.25, r: Math.random() < 0.18 ? 3.2 : 1.8 });
      nodes.length = want;
      // After a shrink, pull any stranded nodes back inside so the whole hero stays covered.
      nodes.forEach(function (n) { if (n.x > W) n.x = Math.random() * W; if (n.y > H) n.y = Math.random() * H; });
    }
    size(); window.addEventListener("resize", size);
    // The hero can change height without a window resize (fonts, art, monitor loading): track the box itself.
    if ("ResizeObserver" in window) new ResizeObserver(function () { if (hero.clientWidth !== W || hero.clientHeight !== H) size(); }).observe(hero);
    hero.addEventListener("mousemove", function (e) { var b = hero.getBoundingClientRect(); mouse.x = e.clientX - b.left; mouse.y = e.clientY - b.top; });
    hero.addEventListener("mouseleave", function () { mouse.x = mouse.y = -999; });
    var visible = true;
    if ("IntersectionObserver" in window) new IntersectionObserver(function (e) { visible = e[0].isIntersecting; }).observe(hero);
    function frame() {
      requestAnimationFrame(frame);
      if (!visible || document.hidden) return;
      ctx.clearRect(0, 0, W, H);
      var i, j, a, b, dx, dy, d;
      for (i = 0; i < nodes.length; i++) {
        a = nodes[i]; a.x += a.vx; a.y += a.vy;
        if (a.x < 0 || a.x > W) a.vx *= -1;
        if (a.y < 0 || a.y > H) a.vy *= -1;
      }
      for (i = 0; i < nodes.length; i++) for (j = i + 1; j < nodes.length; j++) {
        a = nodes[i]; b = nodes[j]; dx = a.x - b.x; dy = a.y - b.y; d = Math.sqrt(dx * dx + dy * dy);
        if (d > LINK) continue;
        var near = Math.hypot((a.x + b.x) / 2 - mouse.x, (a.y + b.y) / 2 - mouse.y) < 140;
        ctx.strokeStyle = near ? "rgba(233,226,255," + (0.55 * (1 - d / LINK)) + ")" : "rgba(167,139,250," + (0.3 * (1 - d / LINK)) + ")";
        ctx.lineWidth = near ? 1.4 : 0.8;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        if (packets.length < 26 && Math.random() < (near ? 0.02 : 0.0012)) packets.push({ a: a, b: b, t: 0, s: 0.008 + Math.random() * 0.012 });
      }
      for (i = 0; i < nodes.length; i++) {
        a = nodes[i];
        // Dark halo first so dots read over the bright art on the right, not just the shaded left.
        ctx.fillStyle = "rgba(8,8,15,0.45)";
        ctx.beginPath(); ctx.arc(a.x, a.y, a.r + 1.6, 0, 6.283); ctx.fill();
        ctx.fillStyle = a.r > 3 ? "rgba(196,181,253,0.75)" : "rgba(167,139,250,0.55)";
        ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, 6.283); ctx.fill();
      }
      for (i = packets.length - 1; i >= 0; i--) {
        var p = packets[i]; p.t += p.s;
        if (p.t >= 1) { packets.splice(i, 1); continue; }
        var x = p.a.x + (p.b.x - p.a.x) * p.t, y = p.a.y + (p.b.y - p.a.y) * p.t;
        ctx.fillStyle = "rgba(221,214,254,0.85)"; ctx.shadowColor = "#a78bfa"; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(x, y, 2.2, 0, 6.283); ctx.fill(); ctx.shadowBlur = 0;
      }
    }
    frame();
  }

  // ---------- Network console: a tiny terminal that moves you around the site ----------
  var clock = document.querySelector(".clock");
  if (!clock || typeof HTMLDialogElement !== "function") return;
  var btn = document.createElement("button");
  btn.type = "button"; btn.className = "net-console-btn";
  btn.innerHTML = '<span aria-hidden="true">&gt;_</span> Console <kbd>/</kbd>';
  btn.title = "Open the network console (press /)";
  clock.parentNode.insertBefore(btn, clock);

  var dlg = document.createElement("dialog");
  dlg.className = "net-console"; dlg.setAttribute("aria-label", "Network console");
  dlg.innerHTML = '<div class="bar"><i></i><i></i><i></i><span>student@ap-networking: ~</span><button type="button" data-x aria-label="Close">esc ✕</button></div>' +
    '<div class="out" role="log" aria-live="polite"></div>' +
    '<form><label for="net-cmd">student@ap-net:~$</label><input id="net-cmd" autocomplete="off" spellcheck="false" aria-label="Command"></form>';
  document.body.appendChild(dlg);
  var out = dlg.querySelector(".out"), input = dlg.querySelector("input"), pages = null, hist = [], hi = 0;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]; }); }
  function say(html, cls) { var d = document.createElement("div"); if (cls) d.className = cls; d.innerHTML = html; out.appendChild(d); out.scrollTop = out.scrollHeight; }
  function load() { return pages ? Promise.resolve(pages) : fetch("/assets/search.json").then(function (r) { return r.json(); }).then(function (d) { pages = d; return d; }); }
  function units(p) { return p.filter(function (x) { return /^\/unit-\d+\/$/.test(x.url); }).sort(function (a, b) { return a.url.localeCompare(b.url, undefined, { numeric: true }); }); }
  var spots = { start: "/start/", calendar: "/calendar/", handouts: "/handouts/", tools: "/tools/", exam: "/ap-exam/", "ap-exam": "/ap-exam/", home: "/", "~": "/" };
  function resolve(arg, p) {
    arg = (arg || "").toLowerCase().replace(/^\/+|\/+$/g, "");
    if (spots[arg] != null) return spots[arg];
    var m = /^(?:unit[-\s]?|u)(\d+)$/.exec(arg) || /^(\d+)$/.exec(arg);
    if (m) return "/unit-" + m[1] + "/";
    var hit = p.filter(function (x) { return x.title.toLowerCase().indexOf(arg) >= 0; })[0];
    return hit ? hit.url : null;
  }
  function titleOf(url, p) { var h = p.filter(function (x) { return x.url === url; })[0]; return h ? h.title : url; }
  function ms() { return (1 + Math.random() * 9).toFixed(1); }

  var CMDS = {
    help: function () {
      say('<span class="dim">Commands</span>\n' +
        '  <b>ls</b>                 list the units\n' +
        '  <b>ls unit-2</b>          list a unit\'s labs and projects\n' +
        '  <b>cd</b> &lt;place&gt;          go there (unit-3, start, tools, calendar, handouts, exam)\n' +
        '  <b>ping</b> &lt;place&gt;        check a page is up\n' +
        '  <b>traceroute</b> &lt;place&gt;  show the hops from home to a page\n' +
        '  <b>find</b> &lt;words&gt;        search the course\n' +
        '  <b>ipconfig</b>, <b>whoami</b>, <b>date</b>, <b>clear</b>, <b>exit</b>');
    },
    ls: function (a, p) {
      if (a) {
        var u = resolve(a, p); if (!u) return say("ls: no such place: " + esc(a));
        var kids = p.filter(function (x) { return x.url !== u && x.url.indexOf(u) === 0; });
        if (!kids.length) return say('<span class="dim">(empty)</span>');
        return kids.forEach(function (k) { say('  <a href="' + k.url + '">' + esc(k.url.replace(u, "")) + "</a>  " + esc(k.title)); });
      }
      units(p).forEach(function (u) { say('  <a href="' + u.url + '">' + u.url.replace(/\//g, "") + "</a>  " + esc(u.title)); });
      say('<span class="dim">  start/  calendar/  handouts/  tools/  ap-exam/</span>');
    },
    cd: function (a, p) { var u = resolve(a || "home", p); if (!u) return say("cd: no such place: " + esc(a)); say('<span class="ok">→ ' + esc(titleOf(u, p)) + "</span>"); setTimeout(function () { location.href = u; }, 250); },
    ping: function (a, p) {
      var u = resolve(a || "home", p); if (!u) return say("ping: unknown host " + esc(a));
      say("PING " + esc(u) + " (" + esc(titleOf(u, p)) + "): 56 data bytes");
      var n = 0, t = setInterval(function () { n++; say('<span class="ok">64 bytes from ' + esc(u) + ": icmp_seq=" + n + " ttl=64 time=" + ms() + " ms</span>"); if (n === 4) { clearInterval(t); say('<span class="dim">4 packets sent, 4 received, 0% loss</span>'); } }, 320);
    },
    traceroute: function (a, p) {
      var u = resolve(a, p); if (!u) return say("traceroute: unknown host " + esc(a || ""));
      var hops = ["/"], parts = u.split("/").filter(Boolean), acc = "/";
      parts.forEach(function (s) { acc += s + "/"; hops.push(acc); });
      say("traceroute to " + esc(u) + ", " + hops.length + " hops max");
      hops.forEach(function (h, i) { setTimeout(function () { say(" " + (i + 1) + "  <a href=\"" + h + "\">" + esc(titleOf(h, p)) + "</a>  " + ms() + " ms"); }, 260 * (i + 1)); });
    },
    find: function (a, p) {
      if (!a) return say("find: what should I look for?");
      var w = a.toLowerCase().split(/\s+/);
      var hits = p.filter(function (x) { var t = (x.title + " " + x.text).toLowerCase(); return w.every(function (k) { return t.indexOf(k) >= 0; }); }).slice(0, 8);
      if (!hits.length) return say("find: no matches");
      hits.forEach(function (h) { say('  <a href="' + h.url + '">' + esc(h.title) + "</a>"); });
    },
    // Example addresses only (documentation range), never the real lab plan.
    ipconfig: function () { say("Ethernet adapter lab0:\n   IPv4 Address . . : 192.0.2.42\n   Subnet Mask  . . : 255.255.255.0\n   Default Gateway  : 192.0.2.1\n" + '<span class="dim">(example addresses from the documentation range, not the real lab network)</span>'); },
    whoami: function () { say("student@ap-networking  (role: network technician in training)"); },
    date: function () { say(new Date().toString()); },
    clear: function () { out.innerHTML = ""; },
    exit: function () { dlg.close(); },
  };
  CMDS.dir = CMDS.ls; CMDS.open = CMDS.cd; CMDS.tracert = CMDS.traceroute; CMDS.search = CMDS.find; CMDS.cls = CMDS.clear; CMDS["?"] = CMDS.help; CMDS.ifconfig = CMDS.ipconfig; CMDS["ip"] = CMDS.ipconfig;

  function open() {
    if (dlg.open) return;
    dlg.showModal();
    if (!out.childNodes.length) {
      say('<span class="p">AP Networking console</span> <span class="dim">· type <b>help</b> to see what it can do</span>');
      say('<span class="dim">Try: ls, cd unit-3, ping start, traceroute unit-2</span>');
    }
    input.focus(); load();
  }
  btn.addEventListener("click", open);
  document.addEventListener("keydown", function (e) {
    var t = e.target, typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
    if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey) { e.preventDefault(); open(); }
  });
  dlg.querySelector("[data-x]").addEventListener("click", function () { dlg.close(); });
  dlg.addEventListener("click", function (e) { if (e.target === dlg) dlg.close(); });
  input.addEventListener("keydown", function (e) {
    if (e.key === "ArrowUp" && hist.length) { hi = Math.max(0, hi - 1); input.value = hist[hi] || ""; e.preventDefault(); }
    if (e.key === "ArrowDown" && hist.length) { hi = Math.min(hist.length, hi + 1); input.value = hist[hi] || ""; e.preventDefault(); }
    if (e.key === "Tab") {
      e.preventDefault();
      var v = input.value.trim(), m = Object.keys(CMDS).filter(function (k) { return k.indexOf(v) === 0; });
      if (v && m.length === 1) input.value = m[0] + " ";
    }
  });
  dlg.querySelector("form").addEventListener("submit", function (e) {
    e.preventDefault();
    var line = input.value.trim(); input.value = "";
    if (!line) return;
    hist.push(line); hi = hist.length;
    say('<span class="p">student@ap-net:~$</span> ' + esc(line));
    var sp = line.indexOf(" "), cmd = (sp < 0 ? line : line.slice(0, sp)).toLowerCase(), arg = sp < 0 ? "" : line.slice(sp + 1).trim();
    var fn = CMDS[cmd];
    if (!fn) return say(esc(cmd) + ": command not found. Type <b>help</b>.");
    load().then(function (p) { fn(arg, p); });
  });
})();

// ---------- TEMPORARY gradient trials (parallax 2026-12-17): saturation pass ----------
// Line 1 = what the site uses now; line 2 = the saturated version. Remove once one is picked.
(function () {
  var top = document.querySelector(".top");
  if (!top) return;
  var TRIALS = [
    ["now", "#60a5fa", "#8b5cf6 50%", "#a855f7"],
    ["saturated", "#3b8cff", "#9b30ff 50%", "#b026ff"]
  ];
  var pct = function (s, i, n) { return /%/.test(s) ? s : s + " (" + (i === 0 ? 0 : i === n - 1 ? 100 : 50) + "%)"; };
  var box = document.createElement("div");
  box.style.cssText = "padding:2rem 1.5rem;display:grid;gap:2rem;background:#08080f;border-bottom:1px solid var(--line)";
  box.innerHTML = TRIALS.map(function (t, i) {
    var s = t.slice(1);
    var g = "linear-gradient(90deg, " + s.join(", ") + ")";
    var label = s.map(function (x, j) { return pct(x, j, s.length).replace(/ (\d+%)$/, " ($1)").replace(/\(\((\d+%)\)\)/, "($1)"); }).join(" &rarr; ");
    return '<div style="display:grid;grid-template-columns:11rem 1fr 26rem;align-items:center;gap:1rem;font:600 0.78rem var(--font-mono);color:#c9c9d6"><span>' + (i + 1) + " (" + t[0] + ')</span><span style="height:3px;border-radius:2px;background:' + g + '"></span><span style="opacity:.7;font-weight:400">' + label + "</span></div>";
  }).join("");
  top.parentNode.insertBefore(box, top.nextSibling);
})();
