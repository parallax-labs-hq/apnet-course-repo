// Comic panels for student guides (Parallax Labs, 2026-12-20).
// Same file on every site: course sites run it at build time (build.mjs, Node),
// the guides reader runs it in the browser (guides.js). Keep the copies identical.
//
// PxComic.layout(html, opts) takes a rendered guide (HTML string) and returns it
// laid out like a comic page, using art from a panel pool:
//   - a wide splash panel opens the guide (caption = opts.kicker),
//   - tall thin panels sit beside bullet lists and long text, alternating sides,
//   - small panels fill the space beside short sections,
//   - a wide strip opens a section that holds a table or code,
//   - a closing strip of three panels ends the guide (caption = opts.closer).
// A scene is used at most once per page (variants of one scene count as one),
// so a short pool means fewer panels, never repeats. Headings are never wrapped,
// so anchors, the "On this page" list and folding keep working.
//
// opts: { pool: [{ src, family, fx, fy }], seed: "page url", kicker, closer, exclude: [family] }
(function (root) {
  "use strict";

  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    var a = hash(String(seed)) || 1;
    return function () { a ^= a << 13; a >>>= 0; a ^= a >>> 17; a ^= a << 5; a >>>= 0; return a / 4294967296; };
  }
  function shuffle(list, rand) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rand() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function plainLength(html) {
    return html.replace(/<[^>]*>/g, " ").replace(/&[a-z0-9#]+;/gi, " ").replace(/\s+/g, " ").trim().length;
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }

  // Panel frame shapes: plain, slanted edges and a clipped corner, like comic gutters.
  var SHAPES = ["", "cx-s1", "cx-s2", "cx-s3", "", "cx-s4"];

  function panel(kind, pic, opts) {
    opts = opts || {};
    var pos = Math.round((pic.fx == null ? 0.5 : pic.fx) * 100) + "% " + Math.round((pic.fy == null ? 0.5 : pic.fy) * 100) + "%";
    return '<figure class="cx-panel cx-' + kind + (opts.shape ? " " + opts.shape : "") + '" aria-hidden="true">' +
      '<span class="cx-frame"><img src="' + esc(pic.src) + '" alt="" loading="lazy" decoding="async" style="object-position:' + pos + '">' +
      (opts.caption ? '<span class="cx-cap">' + opts.caption + "</span>" : "") +
      (opts.num ? '<span class="cx-num">' + opts.num + "</span>" : "") +
      "</span></figure>";
  }

  function layout(html, opts) {
    opts = opts || {};
    var rand = rng(opts.seed || "comic");
    var exclude = opts.exclude || [];
    // One picture per scene, in a page-specific order.
    var byFamily = {};
    (opts.pool || []).forEach(function (p) {
      if (exclude.indexOf(p.family) >= 0) return;
      (byFamily[p.family] = byFamily[p.family] || []).push(p);
    });
    var picks = shuffle(Object.keys(byFamily).sort(), rand).map(function (f) {
      var v = byFamily[f];
      return v[Math.floor(rand() * v.length)];
    });
    if (!picks.length) return html;
    var next = function () { return picks.shift(); };

    // Split into the intro and heading-led segments (h2 and h3).
    var parts = html.split(/(?=<h[23][\s>])/);
    var intro = /^<h[23][\s>]/.test(parts[0]) ? "" : parts.shift();
    var segs = parts.map(function (p) {
      var end = p.search(/<\/h[23]>/);
      var head = end >= 0 ? p.slice(0, end + 5) : "";
      var body = end >= 0 ? p.slice(end + 5) : p;
      var wide = /<(table|pre)\b|class="(code-block|flow|opt-form|table-wrap)/.test(body);
      var items = (body.match(/<li[\s>]/g) || []).length;
      var len = plainLength(body);
      // Only wrap a body whose tags close inside it (a heading inside a fold or box would split it).
      var balanced = ["div", "details", "section", "aside", "blockquote", "ul", "ol", "table"].every(function (t) {
        return (body.match(new RegExp("<" + t + "[\\s>]", "g")) || []).length === (body.match(new RegExp("</" + t + ">", "g")) || []).length;
      });
      if (!balanced) wide = true;
      return { head: head, body: body, level: +p.charAt(2), wide: wide, items: items, len: len, kind: null };
    });

    // Budget: splash first, closing strip last (2 to 3 panels) if enough remain.
    var total = picks.length;
    var closerCount = total >= 7 ? 3 : total >= 5 ? 2 : 0;
    var budget = total - 1 - closerCount;

    // Candidates for side panels and section strips.
    var cands = [];
    segs.forEach(function (s, i) {
      if (!s.body.trim()) return;
      // Rough text height in lines: tall thin panels only where the text is long enough
      // to fill them; shorter text gets a wider inset panel as tall as the text.
      var score = s.len / 100 + s.items * 0.6;
      if (!s.wide && score >= 9) { s.want = "tall"; cands.push(i); }
      else if (!s.wide && s.len >= 140) { s.want = "inset"; cands.push(i); }
      else if (s.wide && s.level === 2) { s.want = "strip"; cands.push(i); }
    });
    // Spread panels over the whole page: cut the candidates into equal runs, one panel
    // per run, preferring tall panels (they fill the most white space), then insets, then strips.
    var rank = { tall: 0, inset: 1, strip: 2 };
    var chosen = cands;
    if (cands.length > budget) {
      chosen = [];
      for (var b = 0; b < budget; b++) {
        var run = cands.slice(Math.floor(b * cands.length / budget), Math.floor((b + 1) * cands.length / budget));
        run.sort(function (x, y) { return rank[segs[x].want] - rank[segs[y].want] || x - y; });
        if (run.length) chosen.push(run[0]);
      }
    }
    chosen.forEach(function (i) { segs[i].kind = segs[i].want; });
    // Whatever is left (up to 3) closes the page.
    closerCount = Math.min(3, total - 1 - chosen.length);
    if (closerCount < 2) closerCount = 0;

    var out = [];
    var num = 1, side = rand() < 0.5 ? 0 : 1;
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    out.push('<div class="cx-splash-wrap">' + panel("splash", next(), { caption: opts.kicker ? esc(opts.kicker) : "", num: pad(num++), shape: "cx-s4" }) + "</div>");
    out.push(intro);
    segs.forEach(function (s) {
      out.push(s.head);
      if (!s.kind) { out.push(s.body); return; }
      var pic = next();
      if (!pic) { out.push(s.body); return; }
      if (s.kind === "strip") {
        out.push(panel("strip", pic, { num: pad(num++), shape: SHAPES[num % SHAPES.length] }) + s.body);
        return;
      }
      side = 1 - side;
      out.push('<div class="cx-row cx-row-' + s.kind + (side ? " cx-left" : "") + '"><div class="cx-text">' + s.body + "</div>" +
        panel(s.kind, pic, { num: pad(num++), shape: SHAPES[num % SHAPES.length] }) + "</div>");
    });
    var endPics = [];
    for (var k = 0; k < closerCount; k++) { var p = next(); if (p) endPics.push(p); }
    if (endPics.length >= 2) {
      out.push('<div class="cx-end cx-end-' + endPics.length + '" aria-hidden="true">' + endPics.map(function (p, k) {
        return panel("end", p, { num: pad(num++), shape: SHAPES[(k * 2 + 1) % SHAPES.length], caption: k === endPics.length - 1 && opts.closer ? esc(opts.closer) : "" });
      }).join("") + "</div>");
    }
    return out.join("");
  }

  root.PxComic = { layout: layout };
})(typeof globalThis !== "undefined" ? globalThis : self);
