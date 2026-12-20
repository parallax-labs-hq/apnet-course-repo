// Builds a course student site (e.g. https://ap-networking.parallax-labs.org)
// from the Markdown in this repo. Output goes to ../site/, which Spacefast publishes.
//
// Usage (from this folder):  npm install   then   npm run build
//
// The course Markdown stays the single source of truth. This script only picks
// the student-facing parts: any "## ..." section whose heading mentions
// "teacher" is left off the site (setup notes, hidden faults, answer keys).
// Teacher lesson plans stay in the AI Education curriculum at
// https://parallax-labs.org/ai-edu/ap-networking-course/.
//
// Vela labs for this course are read from the vela repo's docs/labs/labs.json
// (a checkout next to this repo, ../vela, or else fetched from GitHub).
// Course settings (name, host, start page, tools links...) are in course.json.

import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve, posix } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { marked } from "marked";
import matter from "gray-matter";

const SRC = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(SRC, "..");
const OUT = join(REPO, "site");

// Everything course-specific lives in course.json, so the same build.mjs
// serves every course repo (copy it unchanged between repos).
const COURSE = JSON.parse(readFileSync(join(SRC, "course.json"), "utf8"));

// ---------- helpers ----------
const esc = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const read = (rel) => readFileSync(join(REPO, rel), "utf8");
const exists = (rel) => existsSync(join(REPO, rel));
const plain = (html) => html.replace(/<[^>]*>/g, " ").replace(/&[a-z0-9#]+;/g, " ").replace(/\s+/g, " ").trim();
const slugify = (text) =>
  text.toLowerCase().replace(/<[^>]*>/g, "").replace(/&[a-z0-9#]+;/g, "").replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");

// ---------- routes: repo path -> site URL ----------
const routes = new Map(); // "units/01-my-connections/README.md" -> "/unit-1/"
const files = new Map(); // repo path of a copied file (pdf) -> site URL

const usedLabIds = new Set();
// Which folders hold this year's units, cross-unit projects and calendar (course.json
// "unitsDir", "projectsDir" or "projects" (a list of folders), "pacing"), so a course
// can switch framework tracks by changing course.json only.
const UNITS = COURSE.unitsDir || "units";
const PROJECTS = COURSE.projectsDir || "projects";
const PACING = COURSE.pacing || "course-guide/pacing.md";
const unitDirs = readdirSync(join(REPO, UNITS)).filter((d) => /^\d\d-/.test(d)).sort();
const units = unitDirs.map((dir) => {
  const n = String(Number(dir.slice(0, 2)));
  const base = `/unit-${n}/`;
  routes.set(`${UNITS}/${dir}/README.md`, base);
  const labsDir = `${UNITS}/${dir}/labs`;
  const labs = exists(labsDir)
    ? readdirSync(join(REPO, labsDir)).filter((f) => f.endsWith(".md")).sort().map((f) => {
        // lab-03b-set-the-threshold.md -> lab-3b; support files (…-tool(s).md, …-module.md) -> lab-3b-tool.
        const support = /-(tools?|module)\.md$/.test(f) || !/^lab-/.test(f);
        let id = /^lab-/.test(f) ? f.replace(/^lab-0?(\d+[a-z]?)-.*?(-(?:tools?|module))?\.md$/, (_, num, suf) => `lab-${num}${suf || ""}`) : f.replace(/\.md$/, "");
        if (usedLabIds.has(`${base}${id}`)) id = f.replace(/^lab-0?/, "lab-").replace(/\.md$/, "");
        usedLabIds.add(`${base}${id}`);
        const url = `${base}${id}/`;
        routes.set(`${labsDir}/${f}`, url);
        return { file: `${labsDir}/${f}`, url, tools: support };
      })
    : [];
  const projDir = `${UNITS}/${dir}/projects`;
  // Every *-student.md is a unit project. One project keeps /unit-N/project/; with several,
  // each gets /unit-N/<file name without a "p1-" style prefix and "-student">/.
  const projFiles = exists(projDir) ? readdirSync(join(REPO, projDir)).filter((f) => f.endsWith("-student.md")).sort() : [];
  const projects = projFiles.map((f) => {
        const url = projFiles.length > 1 ? `${base}${f.replace(/-student\.md$/, "").replace(/^p?\d+[a-z]?-/, "")}/` : `${base}project/`;
        routes.set(`${projDir}/${f}`, url);
        const pdf = f.replace(/\.md$/, ".pdf");
        if (exists(`${projDir}/${pdf}`)) files.set(`${projDir}/${pdf}`, `${url}${pdf}`);
        // The teacher version of the scenario points students to the same page.
        for (const t of readdirSync(join(REPO, projDir))) if (/^scenario-.*\.md$/.test(t)) routes.set(`${projDir}/${t}`, url);
        return { file: `${projDir}/${f}`, url, pdf: exists(`${projDir}/${pdf}`) ? `${url}${pdf}` : null };
      });
  const project = projects[0] || null;
  const hDir = `${UNITS}/${dir}/handouts`;
  const unitHandouts = exists(hDir)
    ? readdirSync(join(REPO, hDir)).filter((f) => f.endsWith(".md")).sort().map((f) => {
        const url = `${base}handouts/${f.replace(/\.md$/, "")}/`;
        routes.set(`${hDir}/${f}`, url);
        return { file: `${hDir}/${f}`, url, unit: n };
      })
    : [];
  return { dir, n, url: base, labs, project, projects, handouts: unitHandouts };
});

// Cross-unit projects: projects/<name>/student-guide.md (+ .pdf)
const projectFolders = COURSE.projects
  ? COURSE.projects.filter((dir) => exists(`${dir}/student-guide.md`))
  : exists(PROJECTS) ? readdirSync(join(REPO, PROJECTS)).sort().map((d) => `${PROJECTS}/${d}`).filter((dir) => exists(`${dir}/student-guide.md`)) : [];
const bigProjects = projectFolders.map((dir) => {
      const d = posix.basename(dir);
      const url = `/projects/${d}/`;
      routes.set(`${dir}/student-guide.md`, url);
      routes.set(`${dir}/README.md`, url);
      const pdf = `${dir}/student-guide.pdf`;
      if (exists(pdf)) files.set(pdf, `${url}${d}.pdf`);
      // Other student files in the project folder (e.g. test-log.md) become pages under it.
      for (const f of readdirSync(join(REPO, dir)).filter((f) => f.endsWith(".md") && !/^(README|student-guide)\.md$/.test(f) && !/teacher/i.test(f)))
        routes.set(`${dir}/${f}`, `${url}${f.replace(/\.md$/, "")}/`);
      return { file: `${dir}/student-guide.md`, url, pdf: exists(pdf) ? `${url}${d}.pdf` : null };
    });

const handouts = (exists("handouts") ? readdirSync(join(REPO, "handouts")) : []).filter((f) => f.endsWith(".md")).sort().map((f) => {
  const url = `/handouts/${f.replace(/\.md$/, "")}/`;
  routes.set(`handouts/${f}`, url);
  return { file: `handouts/${f}`, url };
});
// Extra all-year handouts kept elsewhere in the repo (course.json "handouts": [repo paths]).
for (const file of COURSE.handouts || []) {
  if (!exists(file) || routes.has(file)) continue;
  const url = `/handouts/${posix.basename(file, ".md")}/`;
  routes.set(file, url);
  handouts.push({ file, url });
}
routes.set("README.md", "/");
for (const s of COURSE.start) routes.set(s.file, "/start/");
routes.set(PACING, "/calendar/");
// AP Exam page (course.json "apExam": { file, card }): dates, College Board links, exam tips.
if (COURSE.apExam) routes.set(COURSE.apExam.file, "/ap-exam/");

// ---------- link rewriting ----------
function resolveHref(href, from) {
  if (!href) return href;
  href = href.replace(/^https:\/\/ai-ed\.omegabluecs\.com(\/|$)/, COURSE.aiEd);
  const repoName = COURSE.repo.split("/")[1];
  const gh = href.match(new RegExp(`^https://(?:github\\.com/(?:k0b41t|parallax-labs-hq)/${repoName}/blob/main|raw\\.githubusercontent\\.com/(?:k0b41t|parallax-labs-hq)/${repoName}/main)/(.+)$`));
  if (gh) return siteUrlFor(gh[1].split("#")[0], gh[1].split("#")[1]);
  href = href.replace(/^https:\/\/github\.com\/k0b41t\//, "https://github.com/parallax-labs-hq/");
  if (/^[a-z]+:|^#|^\//i.test(href)) return href;
  const [p, hash] = href.split("#");
  let target = posix.normalize(posix.join(posix.dirname(from), p));
  if (p.endsWith("/") || !posix.extname(target)) target = posix.join(target, "README.md");
  return siteUrlFor(target, hash);
}
function siteUrlFor(target, hash) {
  const h = hash ? `#${hash}` : "";
  if (routes.has(target)) return routes.get(target) + h;
  if (files.has(target)) return files.get(target);
  if (!target.endsWith(".md") && !target.startsWith("archive/") && !target.startsWith("..") && exists(target)) {
    files.set(target, `/files/${target}`);
    return files.get(target);
  }
  if (target.endsWith(".md")) {
    // Teacher-facing pages (lesson plans, course guide) live in the AI Education curriculum.
    const slug = target.replace(/(^|\/)README\.md$/, "").replace(/\.md$/, "");
    return `${COURSE.curriculum}${slug ? slug + "/" : ""}${h}`;
  }
  return `https://github.com/${COURSE.repo}/blob/main/${target}${h}`;
}

// ---------- markdown ----------
let usedIds = new Map();
let currentFile = "";
marked.use({
  walkTokens(token) {
    if (token.type === "link" || token.type === "image") token.href = resolveHref(token.href, currentFile);
  },
  renderer: {
    heading({ tokens, depth }) {
      const html = this.parser.parseInline(tokens);
      let id = slugify(html);
      const n = usedIds.get(id) || 0;
      usedIds.set(id, n + 1);
      if (n) id = `${id}-${n}`;
      return `<h${depth} id="${id}"><a class="anchor" href="#${id}" aria-hidden="true" tabindex="-1">#</a>${html}</h${depth}>\n`;
    },
    link({ href, title, tokens }) {
      const text = this.parser.parseInline(tokens).replace(/^ai-ed\.omegabluecs\.com\/?$/, "parallax-labs.org/ai-edu");
      const ext = /^https?:/.test(href) && !href.startsWith(COURSE.host);
      return `<a href="${esc(href)}"${title ? ` title="${esc(title)}"` : ""}${ext ? ' rel="noopener"' : ""}>${text}</a>`;
    },
  },
});

// Split a Markdown body into its intro and "## " sections (code fences respected).
function sections(body) {
  const out = [{ heading: null, lines: [] }];
  let fence = false;
  for (const line of body.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (!fence && /^## /.test(line)) out.push({ heading: line.slice(3).trim(), lines: [line] });
    else out[out.length - 1].lines.push(line);
  }
  return out;
}
const isTeacher = (h) => h && /teacher/i.test(h);

// Read a repo file as student-facing Markdown: front matter parsed, H1 pulled out,
// teacher sections dropped, optional section filter.
function doc(rel, { keep, drop } = {}) {
  const { data, content } = matter(read(rel));
  let body = content.replace(/\r\n/g, "\n");
  const h1 = body.match(/^# (.+)$/m);
  if (h1) body = body.replace(h1[0], "");
  const parts = sections(body).filter((s) => {
    if (isTeacher(s.heading)) return false;
    if (s.heading && (COURSE.hideSections || []).some((h) => s.heading.startsWith(h))) return false;
    if (drop && s.heading && drop.some((d) => s.heading.startsWith(d))) return false;
    if (keep && s.heading && !keep.some((k) => s.heading.startsWith(k))) return false;
    if (keep && !s.heading) return false;
    return true;
  });
  return { data, title: h1 ? h1[1].trim() : data.title || rel, md: parts.map((s) => s.lines.join("\n")).join("\n") };
}
function md(text, from, { fresh = true } = {}) {
  if (fresh) usedIds = new Map();
  currentFile = from;
  return marked.parse(text);
}
const inline = (text, from) => {
  currentFile = from;
  return marked.parseInline(text);
};

// ---------- course facts from README ----------
const readme = read("README.md");
const fact = (label) => (readme.match(new RegExp(`\\| \\*\\*${label}\\*\\* \\| (.+?) \\|\\n`)) || [])[1] || "";
const netTargets = [...readme.matchAll(/^\| \[([A-Z]+-\d)\]\(([^)]+)\) \| (.+?) \| \[Rubric\]\(([^)]+)\) \|$/gm)].map((m) => ({
  id: m[1], href: resolveHref(m[2], "README.md"), text: m[3], rubric: resolveHref(m[4], "README.md"),
}));

// ---------- unit details ----------
for (const u of units) {
  const rel = `${UNITS}/${u.dir}/README.md`;
  const src = read(rel);
  u.title = src.match(/^# Unit \d+ · (.+)$/m)[1].replace(/\s*\(.*\)$/, "").trim();
  const row = (label) => (src.match(new RegExp(`\\| \\*\\*${label}\\*\\* \\| (.+?) \\|\\n`)) || [])[1] || "";
  const dur = row("Duration");
  u.days = (dur.match(/~\d+ days/) || [""])[0];
  u.months = (dur.match(/\),\s*(.+)$/) || [, ""])[1];
  u.objectives = row("Learning objectives").split(/<br>\s*•\s*/).slice(1).map((s) => s.trim());
  u.forStudents = (src.match(/^- \*\*Students:\*\* (.+)$/m) || [, ""])[1].replace(/^./, (c) => c.toUpperCase());
  u.lessons = [...src.matchAll(/^\| (\d+\.\d+) \| \[([^\]]+)\]\(([^)]+)\) \| ([^|]*) \|[^|]*\|[^|]*\| (\d+) \|$/gm)].map((m) => {
    const file = posix.join(`${UNITS}/${u.dir}`, m[3]);
    const lsrc = exists(file) ? read(file) : "";
    const obj = lsrc.match(/## Objectives\n([\s\S]*?)(?=\n## )/);
    return { num: m[1], title: m[2], topic: m[4].trim(), days: m[5], file, objectives: obj ? obj[1].trim() : "" };
  });
  const aiSec = sections(src).find((s) => s.heading === "AI in this unit");
  u.aiMd = aiSec ? aiSec.lines.slice(1).join("\n") : "";
  const asSec = sections(src).find((s) => s.heading === "Assessment");
  u.assessMd = asSec ? asSec.lines.slice(1).join("\n") : "";
  for (const l of u.labs) {
    const d = doc(l.file);
    l.title = d.title;
    l.short = d.title.replace(/^Lab (\w+)( Tools)?\s*[·:]\s*/, "");
    l.label = (d.title.match(/^Lab \w+( Tools)?/) || [l.tools ? d.title.replace(/\s*\(.*$/, "") : "Lab"])[0];
  }
  for (const p of u.projects) {
    const d = doc(p.file);
    p.title = d.data.title || d.title;
    p.subtitle = d.data.subtitle || "";
    p.mission = (d.md.match(/> \*\*Your mission\*\*\n>\n> (.+)/) || [, ""])[1];
  }
}
for (const p of bigProjects) {
  const d = doc(p.file);
  p.title = d.data.title || d.title;
  p.subtitle = d.data.subtitle || "";
  const mission = (d.md.match(/> \*\*Your mission\*\*\n>\n> (.+)/) || [, ""])[1].replace(/\*\*/g, "");
  p.intro = mission || plain(md(sections(d.md)[0].lines.join("\n"), p.file)).slice(0, 220);
}

// ---------- Vela labs for this course ----------
async function velaLabs() {
  if (!COURSE.velaCourse) return [];
  let json = null;
  for (const p of [resolve(REPO, "..", "vela"), resolve(REPO, "..", "parallax-labs-hq", "vela")]) {
    const f = join(p, "docs", "labs", "labs.json");
    if (existsSync(f)) { json = JSON.parse(readFileSync(f, "utf8")); break; }
  }
  if (!json) {
    try {
      const r = await fetch("https://api.github.com/repos/parallax-labs-hq/vela/contents/docs/labs/labs.json", {
        headers: { Accept: "application/vnd.github.raw" },
      });
      if (r.ok) json = await r.json();
    } catch { /* offline: no Vela labs listed */ }
  }
  // Archived single-topic labs stay in labs.json as review material; the site lists the live campaigns and labs.
  return (json?.labs || []).filter((l) => l.course === COURSE.velaCourse && l.status !== "archived");
}

// ---------- art ----------
// Course art lives in site-src/assets/art/: hero.webp (21:9) and unit-N.webp (16:9).
// A missing unit picture falls back to a plain panel on cards and the hero on banners.
const art = (name) => (existsSync(join(SRC, "assets", "art", `${name}.webp`)) ? `/assets/art/${name}.webp` : null);
const MONTHS = ["august", "september", "october", "november", "december", "january", "february", "march", "april", "may", "june", "july"];
// "October-December" -> [2, 4] (school-year month index, August = 0)
const monthSpan = (text = "") => {
  const found = (text.toLowerCase().match(/[a-z]+/g) || []).map((w) => MONTHS.findIndex((m) => m.startsWith(w.slice(0, 3)))).filter((i) => i >= 0);
  return found.length ? [Math.min(...found), Math.max(...found)] : null;
};

// ---------- course theme ----------
// Shared files (build.mjs, course.css, course.js) stay identical in every course repo.
// Each course's own look lives in site-src/assets/theme.css and theme.js (not shared),
// switched on by course.json "theme" (body class theme-<name>).
const THEME_CSS = existsSync(join(SRC, "assets", "theme.css"));
const THEME_JS = existsSync(join(SRC, "assets", "theme.js"));

// ---------- comic panels ----------
// Student guides (labs and projects) are read on screens, so they get a comic page
// layout: art panels beside lists, a splash at the top, a closing strip (comic.js, shared
// with the parallax-labs.org guides). Art: site-src/assets/art/panels/ + panels.json.
const COMIC_JS = join(SRC, "assets", "comic.js");
const PANELS = join(SRC, "assets", "art", "panels", "panels.json");
const COMIC = existsSync(COMIC_JS) && existsSync(PANELS) ? (await import(pathToFileURL(COMIC_JS).href), globalThis.PxComic) : null;
const PANEL_POOL = COMIC ? JSON.parse(readFileSync(PANELS, "utf8")).map((p) => ({ ...p, src: `/assets/art/panels/${p.file}` })) : [];
const comic = (html, seed, kicker, closer) =>
  COMIC ? `<article class="prose comic">${COMIC.layout(html, { pool: PANEL_POOL, seed, kicker, closer })}</article>` : `<article class="prose">${html}</article>`;

// ---------- page shell ----------
const NAV = [
  ["/start/", "Start here"],
  ["/#units", "Units"],
  ["/calendar/", "Calendar"],
  ["/handouts/", "Handouts"],
  ["/tools/", "Tools"],
  ...(COURSE.apExam ? [["/ap-exam/", "AP Exam"]] : []),
];
const searchIndex = [];

function sidebar(active) {
  const li = (href, text, cls = "") =>
    `<li><a href="${href}"${href === active ? ' aria-current="page"' : ""}${cls ? ` class="${cls}"` : ""}>${esc(text)}</a></li>`;
  return `<nav class="side" aria-label="Course">
  <p class="side-head">Course</p>
  <ul>${li("/start/", "Start here")}${li("/calendar/", "Calendar")}${li("/handouts/", "Handouts")}${li("/tools/", COURSE.tools.title)}${COURSE.apExam ? li("/ap-exam/", "AP Exam") : ""}</ul>
  ${units.map((u) => `<p class="side-head"><a href="${u.url}"${u.url === active ? ' aria-current="page"' : ""}>Unit ${u.n} · ${esc(u.title)}</a></p>
  <ul>${u.labs.map((l) => li(l.url, `${l.label}${l.tools ? "" : ` · ${l.short}`}`, l.tools ? "sub" : "")).join("")}${u.projects.map((p) => li(p.url, `Project · ${p.title.replace(/^S\w+ - /, "")}`)).join("")}</ul>`).join("\n  ")}
  ${bigProjects.length ? `<p class="side-head">Projects</p><ul>${bigProjects.map((p) => li(p.url, p.title)).join("")}</ul>` : ""}
</nav>`;
}

function page({ url, title, eyebrow = "", lede = "", body, search = "", wide = false, hero = "", banner = "" }) {
  const full = url === "/" ? `${COURSE.name} · Student site` : `${title} · ${COURSE.name}`;
  const desc = plain(lede || `${COURSE.name}: units, labs, projects and handouts for students.`).slice(0, 200);
  if (search !== null) searchIndex.push({ url, title, text: (search || plain(body)).slice(0, 4000) });
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(full)}</title>
  <meta name="description" content="${esc(desc)}">
  <meta name="theme-color" content="#0f1020">
  <link rel="icon" href="/assets/logo.svg" type="image/svg+xml">
  <link rel="canonical" href="${COURSE.host}${url}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${COURSE.name}">
  <meta property="og:title" content="${esc(full)}">
  <meta property="og:description" content="${esc(desc)}">
  <link rel="preload" href="/assets/fonts/space-grotesk.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/assets/fonts/atkinson-hyperlegible-regular.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/assets/course.css">
  ${COURSE.lean ? `<style>:root{${COURSE.lean}}</style>` : ""}
  ${COMIC ? `<link rel="stylesheet" href="/assets/comic.css">` : ""}
  ${THEME_CSS ? `<link rel="stylesheet" href="/assets/theme.css">` : ""}
  <script src="/assets/course.js" defer></script>
  ${THEME_JS ? `<script src="/assets/theme.js" defer></script>` : ""}
</head>
<body class="theme-${esc(COURSE.theme || "base")}" data-page="${esc(url)}">
  ${ICON_DEFS}
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="top">
    <div class="top-inner">
      <a class="px-home" href="https://parallax-labs.org/" title="Back to Parallax Labs" aria-label="Back to Parallax Labs">
        ${PX_MARK}
      </a>
      <a class="brand wordmark" href="/" aria-label="${COURSE.name} home">${WORDMARK}</a>
      <button class="menu-btn" type="button" aria-expanded="false" aria-controls="top-nav">Menu</button>
      <nav id="top-nav" aria-label="Main"><ul>
        ${NAV.map(([h, t]) => `<li><a href="${h}"${h === url ? ' aria-current="page"' : ""}>${t}</a></li>`).join("\n        ")}
      </ul></nav>
      <p class="clock" aria-hidden="true"><span class="status-dot"></span><span data-clock>--:--:--</span></p>
      <div class="search" role="search">
        <label class="sr-only" for="q">Search the course</label>
        <input id="q" type="search" placeholder="Search labs, handouts, topics…" autocomplete="off">
        <ol id="q-results" class="q-results" hidden></ol>
      </div>
    </div>
  </header>
  ${hero}
  <div class="layout${wide ? " layout-wide" : ""}">
    ${sidebar(url)}
    <main id="main">
      ${!hero && (eyebrow || title) ? `<header class="page-head${banner ? " has-banner" : ""}">
        ${banner ? `<div class="banner" style="background-image:url('${banner}')" aria-hidden="true"></div>` : ""}
        ${eyebrow ? `<p class="eyebrow">${eyebrow}</p>` : ""}
        <h1>${esc(title)}</h1>
        ${lede ? `<p class="lede">${lede}</p>` : ""}
      </header>` : ""}
      ${body}
    </main>
  </div>
  <footer class="foot">
    <p>Part of the <a href="${COURSE.curriculum}">AI Education curriculum</a> (teacher lesson plans, AI targets and rubrics).
    Source: <a href="https://github.com/${COURSE.repo}">${COURSE.repo}</a> · MIT License.</p>
    <p class="muted"><a class="foot-px" href="https://parallax-labs.org/">${PX_MARK.replaceAll("px-g", "px-g2")}Parallax Labs</a> · an independent project.${COURSE.footerNote ? ` ${COURSE.footerNote}` : ""}</p>
    <p class="muted foot-credit">Built with <a href="https://www.anthropic.com/claude">Claude</a> (Anthropic) as an AI assistant. Artwork made with <a href="https://www.midjourney.com/">Midjourney</a>.</p>
  </footer>
</body>
</html>
`;
  const dir = join(OUT, url);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.html"), html);
}

// ---------- vector parts (milo's picks 2026-12-15: divider A, buttons A, pop-up B, icons A/B) ----------
// Icons are 48x48 line drawings. Style A (default) strokes with the course gradient;
// add class "icon-b" for style B (white line, course-color detail) where colors shift.
const ICONS = {
  router: '<rect x="6" y="26" width="36" height="12" rx="2"/><path class="acc" d="M12 32h4M20 32h2"/><path d="M15 26v-6M33 26v-6"/><path class="acc" d="M10 16a14 14 0 0 1 10-6M38 16a14 14 0 0 0-10-6"/>',
  switch: '<rect x="4" y="18" width="40" height="12" rx="2"/><path class="acc" d="M9 24h3M15 24h3M21 24h3M27 24h3"/><path d="M34 24h5"/>',
  cable: '<path d="M16 6h16v12H16zM20 18v6h8v-6M24 24v8c0 6-12 4-12 10"/><path class="acc" d="M19 10v4M23 10v4M27 10v4"/>',
  wifi: '<path d="M8 20a23 23 0 0 1 32 0"/><path class="acc" d="M13 26a16 16 0 0 1 22 0"/><path d="M18 32a9 9 0 0 1 12 0"/><circle class="acc" cx="24" cy="38" r="2"/>',
  secure: '<path d="M24 5l15 6v11c0 10-7 17-15 21C16 39 9 32 9 22V11z"/><path class="acc" d="M18 24l5 5 8-10"/>',
  terminal: '<rect x="5" y="9" width="38" height="30" rx="3"/><path d="M5 16h38"/><path class="acc" d="M12 24l5 4-5 4M21 32h9"/>',
  calendar: '<rect x="6" y="10" width="36" height="31" rx="3"/><path d="M6 19h36M15 6v8M33 6v8"/><path class="acc" d="M13 26h4M22 26h4M31 26h4M13 33h4M22 33h4"/>',
  print: '<path d="M14 18V6h20v12"/><rect x="6" y="18" width="36" height="16" rx="3"/><path d="M14 28h20v14H14z"/><path class="acc" d="M18 33h12M18 37h8"/>',
  flag: '<path d="M10 43V6"/><path class="acc" d="M10 8h26l-5 8 5 8H10"/>',
  layers: '<path d="M24 6l18 9-18 9-18-9z"/><path class="acc" d="M6 24l18 9 18-9"/><path d="M6 33l18 9 18-9"/>',
};
const icon = (name, cls = "") => `<svg class="icon ${cls}" viewBox="0 0 48 48" aria-hidden="true" focusable="false">${ICONS[name] || ""}</svg>`;
// One shared gradient for style A icons, in the course colors.
// Header: Parallax Labs mark (back to parallax-labs.org) + the course wordmark.
// The wordmark splits "AP <Name>" into a stacked AP tag and the big name, drawn twice
// (a lean-colored outline offset behind the solid name: two vantage points, "parallax").
// course.json "wordmark" overrides the big name (default: the name after "AP ").
const PX_MARK = `<svg class="px-mark" viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="px-g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#22d3ee"/><stop offset="0.5" stop-color="#a78bfa"/><stop offset="1" stop-color="#f472d0"/></linearGradient></defs><rect width="32" height="32" rx="7" fill="#0f1020"/><path d="M6 25 L16 8 L26 25" fill="none" stroke="url(#px-g)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6" cy="25" r="2.8" fill="#22d3ee"/><circle cx="26" cy="25" r="2.8" fill="#f472d0"/><circle cx="16" cy="8" r="2.8" fill="#a78bfa"/></svg>`;
const WM_AP = /^AP\s+/i.test(COURSE.name);
const WM_NAME = COURSE.wordmark || COURSE.name.replace(/^AP\s+/i, "");
// Pathway tag beside the name: three pips (cyan, purple, pink = courses 1-3), this course's lit.
const WM_STEP = Number(COURSE.pathwayStep || (/course (\d)/i.exec(COURSE.eyebrow || "") || [])[1] || 0);
const WM_TAG = WM_STEP ? `<span class="wm-tag" aria-hidden="true"><span class="wm-pips">${[1, 2, 3].map((n) => `<b class="pip-${n}${n === WM_STEP ? " on" : ""}"></b>`).join("")}</span><span>Course ${WM_STEP}</span><span>Digital Tech</span></span>` : "";
// Title art: site-src/assets/art/title.webp (transparent, wide) replaces the wordmark in the
// header and the big hero title. Without it the CSS wordmark + pathway tag are used.
const TITLE_ART = art("title");
const TITLE_IMG = (cls, src = TITLE_ART) => `<img class="${cls}" src="${src}" alt="${esc(COURSE.name)}">`;
// Optional slimmer header version: site-src/assets/art/title-nav.webp (falls back to title.webp).
const NAV_ART = art("title-nav") || TITLE_ART;
const WORDMARK_CSS = `${WM_AP ? `<span class="wm-ap" aria-hidden="true"><i>A</i><i>P</i></span>` : ""}<span class="wm-name" data-text="${esc(WM_NAME)}" aria-hidden="true"><span>${esc(WM_NAME)}</span></span>${WM_TAG}`;
const WORDMARK = TITLE_ART ? TITLE_IMG("title-art", NAV_ART) : WORDMARK_CSS;
const ICON_DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="icon-lean" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="48" y2="48"><stop offset="0" style="stop-color:var(--lean)"/><stop offset="1" style="stop-color:var(--lean-2)"/></linearGradient></defs></svg>`;
// Section divider A: a patch cable with a packet running along it.
// Each course restyles it in its theme.css; the extra spans (d-a, d-b, d-c) are free for that.
const divider = () => `<div class="divider" aria-hidden="true"><span class="jack"></span><span class="packet"></span><span class="d-a"></span><span class="d-b"></span><span class="d-c"></span></div>`;

const card = (href, label, title, text = "", cls = "", ico = "", attrs = "") =>
  `<a class="panel card ${cls}" href="${href}"${attrs}><span class="panel-bar">${label}</span><span class="card-body">${ico ? icon(ico) : ""}<b>${title}</b>${text ? `<span>${text}</span>` : ""}</span></a>`;

// Art strip on a card: site-src/assets/art/<key>.webp, same 16:9 framing as the unit cards.
// The card strip uses its own file (card-<key>.webp) so a home page never shows the same
// scene twice; the page banner keeps <key>.webp (one picture per page).
const artCard = (key, html) => { const pic = art(`card-${key}`); return pic ? html.replace('<a class="panel card ', `<a class="panel card has-art `).replace('<span class="panel-bar">', `<span class="card-art" style="background-image:url('${pic}')" aria-hidden="true"></span><span class="panel-bar">`) : html; };

// ---------- build ----------
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "assets", "fonts"), { recursive: true });
mkdirSync(join(OUT, "assets", "art"), { recursive: true });
for (const f of readdirSync(join(SRC, "assets"), { recursive: true })) {
  const from = join(SRC, "assets", f);
  if (!/\.(css|js|svg|woff2|txt|webp)$/.test(f)) continue;
  mkdirSync(dirname(join(OUT, "assets", f)), { recursive: true });
  copyFileSync(from, join(OUT, "assets", f));
}

const vela = await velaLabs();
// Campaigns are the multi-phase Vela missions on the range (labs.json kind "campaign").
const HAS_CAMPAIGNS = vela.some((l) => l.kind === "campaign");
const VELA_WORD = HAS_CAMPAIGNS ? "Campaigns" : "Vela labs";
const VELA_COUNT = HAS_CAMPAIGNS ? "campaigns" : "Vela labs";
const VELA_BLURB = HAS_CAMPAIGNS ? "Multi-phase missions on the Vela SOC platform." : "Hands-on labs on the Vela SOC platform.";
// Each Vela lab belongs to the unit of its first AP Networking tag (apnet:N.x).
for (const l of vela) {
  const t = (l.tags || []).find((x) => x.startsWith(`${COURSE.velaCourse}:`));
  // labs.json "unit" wins (labs like a team launch have no course tag); else the first course tag.
  l.unit = l.unit != null ? String(l.unit) : t ? t.split(":")[1].split(".")[0] : null;
  if (!l.minutes && l.days) l.minutes = l.days * 50;
  l.href = `https://parallax-labs.org/guides/#${l.slug}`;
}
// Vela lab cards open a pop-up preview (pop-up style B: alert card, gradient rail).
// Without JavaScript the card is a plain link to the guide.
const velaKind = (l) => (l.kind === "campaign" ? "Campaign" : "Vela lab");
// Class days at 50 minutes a period (milo: show days, not minutes).
const classDays = (m) => { const d = Math.max(1, Math.round(m / 50)); return `${d} day${d === 1 ? "" : "s"}`; };
const velaCard = (l) => card(l.href, `${velaKind(l)} · ${l.minutes ? classDays(l.minutes) : esc(l.mode || "")}`, esc(l.title), l.scenario ? `Scenario ${esc(l.scenario.split(" ")[0])}` : "", "", "", ` data-modal="m-${esc(l.id)}"`)
  + `<dialog class="modal" id="m-${esc(l.id)}" aria-labelledby="m-${esc(l.id)}-t">
    <div class="modal-bar"><span class="tag">${esc(l.mode || "Lab")}</span><span>${velaKind(l)}${l.minutes ? ` · ${classDays(l.minutes)}` : ""}</span><button class="modal-close" type="button" data-close aria-label="Close">✕</button></div>
    <div class="modal-body">
      <h3 id="m-${esc(l.id)}-t">${esc(l.title)}</h3>
      ${l.scenario ? `<p><b>Scenario:</b> ${esc(l.scenario)}</p>` : ""}
      ${(l.devices || []).length ? `<p class="small"><span class="muted">Devices:</span> ${l.devices.map((d) => `<code>${esc(d)}</code>`).join(" ")}</p>` : ""}
      ${(l.tools || []).length ? `<p class="small"><span class="muted">Tools:</span> ${l.tools.map((t) => esc(t.replace(/\s*\(to build\)/, ""))).join(", ")}</p>` : ""}
      <p class="small muted">Runs on the isolated lab network. Opens in the Parallax Labs guides.</p>
      <p class="actions"><a class="button" href="${l.href}">Open the lab guide</a><button class="button button-ghost" type="button" data-close>Not now</button></p>
    </div>
  </dialog>`;

// Home
{
  const heroArt = art("hero");
  const labCount = units.reduce((n, u) => n + u.labs.filter((l) => !l.tools).length, 0);
  const projectCount = units.reduce((n, u) => n + (u.projects ? u.projects.length : u.project ? 1 : 0), 0) + bigProjects.length;
  const words = COURSE.name.split(" ");
  const consoleRows = units.map((u) => {
    const span = monthSpan(u.months);
    return `<li class="job"${span ? ` data-from="${span[0]}" data-to="${span[1]}"` : ""}>
        <span class="job-id">U${u.n}</span>
        <a class="job-name" href="${u.url}">${esc(u.title)}</a>
        <span class="job-when">${esc(u.months.replace(/\s*\(.*?\)/g, ""))}</span>
        <span class="job-state" data-state>Queued</span>
      </li>`;
  }).join("\n      ");
  const hero = `<section class="hero">
    ${heroArt ? `<div class="hero-art" style="background-image:url('${heroArt}')" aria-hidden="true"></div>` : ""}
    <div class="hero-shade" aria-hidden="true"></div>
    <div class="hero-grid">
      <div class="hero-copy">
        <p class="eyebrow">${esc(COURSE.eyebrow)}</p>
        ${TITLE_ART ? `<h1 class="hero-title-art">${TITLE_IMG("")}</h1>` : `<h1>${esc(words.slice(0, -1).join(" "))} <span class="lean-text">${esc(words[words.length - 1])}</span></h1>`}
        <p class="lede">${esc(COURSE.lede)}</p>
        <p class="actions">
          <a class="button" href="/start/">Start here</a>
          <a class="button button-ghost" href="#units">See the units</a>
        </p>
      </div>
      <div class="panel console">
        <div class="panel-bar"><span>Course monitor</span><span class="live-tag"><span class="live-dot"></span>School year</span></div>
        <div class="panel-body">
          <ol class="jobs">
      ${consoleRows}
          </ol>
          <div class="console-foot"><span data-console-note>Units run in order through the year.</span><span class="spark" aria-hidden="true"></span></div>
        </div>
      </div>
    </div>
    <ul class="stat-row">
      <li class="panel stat">${icon("layers")}<span class="stat-label">Units</span><b class="stat-value">${units.length}</b><span class="stat-note">${esc(fact("Length") ? plain(inline(fact("Length"), "README.md")) : "Full year")}</span></li>
      ${labCount ? `<li class="panel stat">${icon((COURSE.icons || {}).labs || "cable")}<span class="stat-label">Labs</span><b class="stat-value">${labCount}</b><span class="stat-note">hands-on, in class</span></li>` : ""}
      ${vela.length ? `<li class="panel stat">${icon("terminal")}<span class="stat-label">${VELA_WORD}</span><b class="stat-value">${vela.length}</b><span class="stat-note">on the SOC platform</span></li>` : ""}
      <li class="panel stat">${icon("flag")}<span class="stat-label">Projects</span><b class="stat-value">${projectCount}</b><span class="stat-note">team scenarios</span></li>
    </ul>
  </section>`;
  const unitCards = units.map((u) => {
    const pic = art(`unit-${u.n}`);
    return `<article class="panel unit reveal" data-unit="${u.n}">
    <a class="unit-art${pic ? "" : " unit-art-blank"}" href="${u.url}" tabindex="-1" aria-hidden="true"${pic ? ` style="background-image:url('${pic}')"` : ""}>${pic ? "" : `<span>${u.n}</span>`}</a>
    <div class="panel-bar"><span>Unit ${u.n}</span><span>${esc(u.months.replace(/\s*\(.*?\)/g, ""))}${u.days ? ` · ${u.days}` : ""}</span></div>
    <div class="panel-body">
      <h3><a href="${u.url}">${esc(u.title)}</a></h3>
      <p>${inline(u.forStudents.replace(/^you /, "You "), u.url)}</p>
      <ul class="chips">
        ${u.labs.filter((l) => !l.tools).map((l) => `<li><a href="${l.url}">${esc(l.label)}</a></li>`).join("")}
        ${vela.filter((l) => l.unit === u.n).length ? `<li><a href="${u.url}">${vela.filter((l) => l.unit === u.n).length} ${VELA_COUNT}</a></li>` : ""}
        ${u.projects.length > 1 ? `<li><a class="chip-project" href="${u.url}#projects">${u.projects.length} projects</a></li>` : u.project ? `<li><a class="chip-project" href="${u.project.url}">Project ${esc(u.project.title.split(" - ")[0])}</a></li>` : ""}
      </ul>
    </div>
  </article>`;
  }).join("\n");
  const body = `
  <section class="grid quick">
    ${artCard("start", card("/start/", "Day 1", "Start here", esc(COURSE.startCard), "accent", "terminal"))}
    ${artCard("calendar", card("/calendar/", "When", "Course calendar", "What we work on each month.", "", "calendar"))}
    ${artCard("handouts", card("/handouts/", "Print", "Handouts", esc(COURSE.handoutsCard), "", "print"))}
    ${artCard("tools", card("/tools/", "Use", COURSE.tools.title, esc(COURSE.tools.card), "", (COURSE.icons || {}).tools || "router"))}
    ${COURSE.apExam ? artCard("ap-exam", card("/ap-exam/", "May", "AP Exam", esc(COURSE.apExam.card), "", "flag")) : ""}
  </section>
  ${divider()}
  <section id="units">
    <div class="section-head"><p class="eyebrow">The year</p><h2>Units</h2></div>
    <div class="grid units">${unitCards}</div>
  </section>
  ${divider()}
  ${bigProjects.length ? `<section><div class="section-head"><p class="eyebrow">Across units</p><h2>Projects</h2></div><div class="grid quick">${bigProjects.map((p) => card(p.url, esc(p.subtitle || "Project"), esc(p.title), esc(p.intro), "accent")).join("")}</div></section>` : ""}
  <section class="panel reveal">
    <div class="panel-bar"><span>AI skills you are scored on</span><span>${netTargets.length ? `${netTargets[0].id} to ${netTargets[netTargets.length - 1].id}` : ""}</span></div>
    <div class="panel-body">
      <p>Every AI activity has a no-AI path, and you always check AI suggestions before you act on them. These are the AI skills, with the rubric each one is scored on.</p>
      <table><thead><tr><th>Skill</th><th>What you can do</th><th>Rubric</th></tr></thead><tbody>
      ${netTargets.map((t) => `<tr><td><a href="${esc(t.href)}">${t.id}</a></td><td>${esc(t.text)}</td><td><a href="${esc(t.rubric)}">Rubric</a></td></tr>`).join("\n")}
      </tbody></table>
    </div>
  </section>
  <section class="panel reveal">
    <div class="panel-bar"><span>About the course</span></div>
    <div class="panel-body"><dl class="facts">
      ${COURSE.facts.map((f) => `<div><dt>${esc(f)}</dt><dd>${inline(fact(f), "README.md")}</dd></div>`).join("\n      ")}
    </dl></div>
  </section>`;
  page({
    url: "/", title: COURSE.name, eyebrow: esc(COURSE.eyebrow),
    lede: esc(COURSE.lede),
    body, hero,
  });
}

// Start here: course.json "start" lists the sections, each from one repo file.
{
  usedIds = new Map();
  const parts = COURSE.start.map((sec) => {
    const d = doc(sec.file, { keep: sec.keep, drop: sec.drop });
    const id = slugify(sec.heading);
    usedIds.set(id, 1);
    return { id, heading: sec.heading, html: md(d.md, sec.file, { fresh: false }) };
  });
  page({
    banner: art("start"), url: "/start/", title: "Start here", eyebrow: "Week 1",
    lede: esc(COURSE.startLede),
    body: `<nav class="toc panel"><div class="panel-bar"><span>On this page</span></div><div class="panel-body"><ol>
      ${parts.map((p) => `<li><a href="#${p.id}">${esc(p.heading)}</a></li>`).join("")}${(COURSE.startToc || []).map(([h, t]) => `<li><a href="${h}">${esc(t)}</a></li>`).join("")}</ol></div></nav>
      <article class="prose">${parts.map((p) => `<h2 id="${p.id}">${esc(p.heading)}</h2>${p.html}`).join("\n")}</article>`,
  });
}

// Units, labs, projects
for (const h of [...handouts, ...units.flatMap((u) => u.handouts)]) h.title = doc(h.file).title;
for (const u of units) {
  const lessons = u.lessons.map((l) => `<details class="lesson">
      <summary><span class="num">${l.num}</span> ${esc(l.title)} <span class="muted small">${esc(l.topic)}${l.days ? ` · ${l.days} days` : ""}</span></summary>
      ${l.objectives ? md(l.objectives, l.file) : ""}
    </details>`).join("\n");
  const labCards = u.labs.map((l) => card(l.url, l.tools ? "Lab files" : l.label, esc(l.short || l.title))).join("");
  const unitVela = vela.filter((l) => l.unit === u.n);
  const body = `
    <section class="panel"><div class="panel-bar"><span>You will be able to</span></div><div class="panel-body"><ul>
      ${u.objectives.map((o) => `<li>${inline(o, `${UNITS}/${u.dir}/README.md`)}</li>`).join("")}</ul></div></section>
    ${labCards || u.projects.length ? `<section id="projects"><h2>${u.labs.length ? "Labs and project" : "Project"}${u.projects.length > 1 ? "s" : ""}</h2>${COURSE.kindsNote ? `<p class="muted small kinds">${inline(COURSE.kindsNote, "README.md")}</p>` : ""}<div class="grid quick">
      ${labCards}
      ${u.projects.map((p, i) => card(p.url, u.projects.length > 1 ? `Project ${u.n}.${(posix.basename(p.file).match(/^p(\d+)/) || [, i + 1])[1]}` : "Unit project", esc(p.title), esc(p.mission.replace(/\*\*/g, "")), "accent")).join("")}
    </div></section>` : ""}
    ${u.handouts.length ? `<section><h2>Handouts</h2><div class="grid quick">${u.handouts.map((h) => card(h.url, "Handout", esc(h.title || ""))).join("")}</div></section>` : ""}
    ${unitVela.length ? `<section><h2>${VELA_WORD}</h2><p class="muted">${VELA_BLURB} They open in the Parallax Labs guides.</p><div class="grid quick">${unitVela.map(velaCard).join("")}</div></section>` : ""}
    ${u.lessons.length ? `<section><h2>Lessons</h2><p class="muted">Open a lesson to see what you will be able to do by the end of it.</p>${lessons}</section>` : ""}
    ${u.aiMd ? `<section class="prose"><h2>AI in this unit</h2>${md(u.aiMd, `${UNITS}/${u.dir}/README.md`)}</section>` : ""}
    ${u.assessMd ? `<section class="prose"><h2>How this unit is assessed</h2>${md(u.assessMd, `${UNITS}/${u.dir}/README.md`)}</section>` : ""}`;
  page({
    url: u.url, title: u.title, eyebrow: `Unit ${u.n} · ${esc(u.months)}${u.days ? ` · ${u.days}` : ""}`,
    banner: art(`unit-${u.n}`) || art("hero"),
    lede: inline(u.forStudents.replace(/^you /, "You "), u.url), body,
  });

  for (const l of u.labs) {
    const d = doc(l.file);
    page({
      url: l.url, title: d.title, eyebrow: `<a href="${u.url}">Unit ${u.n} · ${esc(u.title)}</a>`,
      body: l.tools ? `<article class="prose">${md(d.md, l.file)}</article>` : comic(md(d.md, l.file), l.url, `Unit ${u.n} · ${u.title}`, "End of lab"),
    });
  }
  for (const p of u.projects) {
    const d = doc(p.file);
    const stats = (d.data.stats || []).map((s) => s.split("|").map((x) => x.trim()));
    page({
      url: p.url, title: d.data.title || d.title, eyebrow: `<a href="${u.url}">Unit ${u.n}</a> · ${esc(d.data.subtitle || "Unit project")}`,
      body: `<div class="project-head">
        ${stats.length ? `<ul class="stats">${stats.map(([n, t]) => `<li><b>${esc(n)}</b><span>${esc(t)}</span></li>`).join("")}</ul>` : ""}
        ${p.pdf ? `<a class="button" href="${p.pdf}" download>Download the printable brief (PDF)</a>` : ""}
      </div>
      ${comic(md(d.md, p.file), p.url, `Unit ${u.n} · ${d.data.subtitle || "Unit project"}`, "End of project")}`,
    });
  }
}

// Handouts (course-wide and per unit)
{
  const render = (h, back) => {
    const d = doc(h.file);
    h.intro = plain(md(sections(d.md)[0].lines.join("\n"), h.file)).slice(0, 180);
    page({
      url: h.url, title: d.title, eyebrow: back,
      body: `<p class="no-print"><button class="button" type="button" data-print>Print this handout</button></p><article class="prose handout">${md(d.md, h.file)}</article>`,
    });
  };
  for (const h of handouts) render(h, `<a href="/handouts/">Handouts</a>`);
  for (const u of units) for (const h of u.handouts) render(h, `<a href="${u.url}">Unit ${u.n}</a> · <a href="/handouts/">Handouts</a>`);
  const groups = [
    handouts.length ? `<h2>All year</h2><div class="grid quick">${handouts.map((h) => card(h.url, "Handout", esc(h.title), esc(h.intro))).join("")}</div>` : "",
    ...units.filter((u) => u.handouts.length).map((u) => `<h2>Unit ${u.n} · ${esc(u.title)}</h2><div class="grid quick">${u.handouts.map((h) => card(h.url, "Handout", esc(h.title), esc(h.intro))).join("")}</div>`),
  ];
  page({
    banner: art("handouts"), url: "/handouts/", title: "Handouts", eyebrow: "Print or fill in",
    lede: "Print them, or fill them in on your device.",
    body: groups.join("\n"),
  });
}

// Cross-unit projects
for (const p of bigProjects) {
  for (const [rel, url] of routes) if (rel.startsWith(p.file.replace(/student-guide\.md$/, "")) && url !== p.url) {
    const d = doc(rel);
    page({ url, title: d.title, eyebrow: `<a href="${p.url}">${esc(p.title)}</a>`, body: `<p class="no-print"><button class="button" type="button" data-print>Print this page</button></p><article class="prose handout">${md(d.md, rel)}</article>` });
  }
  const d = doc(p.file);
  const stats = (d.data.stats || []).map((x) => x.split("|").map((y) => y.trim()));
  page({
    url: p.url, title: p.title, eyebrow: esc(p.subtitle || "Project"),
    body: `<div class="project-head">
      ${stats.length ? `<ul class="stats">${stats.map(([n, t]) => `<li><b>${esc(n)}</b><span>${esc(t)}</span></li>`).join("")}</ul>` : ""}
      ${p.pdf ? `<a class="button" href="${p.pdf}" download>Download the printable guide (PDF)</a>` : ""}
    </div>
    ${comic(md(d.md, p.file), p.url, p.subtitle || "Project", "End of project")}`,
  });
}

// Calendar
{
  const d = doc(PACING, { drop: ["Weekly rhythm", "Key dates"] });
  page({
    banner: art("calendar"), url: "/calendar/", title: "Course calendar", eyebrow: esc(COURSE.calendarEyebrow || "2027–28"),
    lede: "The year at a glance. Days are estimates; your class calendar has the exact dates.",
    body: `<article class="prose">${md(d.md.replace(/^Built around[^\n]*\n/m, ""), PACING)}</article>`,
  });
}

// AP Exam
if (COURSE.apExam) {
  const d = doc(COURSE.apExam.file);
  page({
    banner: art("ap-exam"), url: "/ap-exam/", title: d.title || "AP Exam", eyebrow: "College Board",
    lede: esc(COURSE.apExam.lede || "Exam dates, official College Board resources and how to get ready."),
    body: `<article class="prose">${md(d.md, COURSE.apExam.file)}</article>`,
  });
}

// Tools
{
  const T = COURSE.tools;
  const eq = T.equipment ? doc(T.equipment.file, { keep: T.equipment.keep }) : null;
  const velaHtml = vela.length
    ? units.map((u) => { const ls = vela.filter((l) => l.unit === u.n); return ls.length ? `<h3>Unit ${u.n} · ${esc(u.title)}</h3><div class="grid quick">${ls.map(velaCard).join("")}</div>` : ""; }).join("") +
      (vela.some((l) => !l.unit) ? `<div class="grid quick">${vela.filter((l) => !l.unit).map(velaCard).join("")}</div>` : "")
    : "";
  const table = (rows) => `<table><thead><tr><th>Tool</th><th>Download or docs</th><th>Also</th></tr></thead><tbody>
      ${rows.map(([t, u, t2, u2]) => `<tr><td>${esc(t)}</td><td><a href="${u}" rel="noopener">${esc((new URL(u).host + new URL(u).pathname.replace(/\/$/, "")).slice(0, 48))}</a></td><td>${t2 ? `<a href="${u2}" rel="noopener">${esc(t2)}</a>` : ""}</td></tr>`).join("\n")}
      </tbody></table>`;
  page({
    banner: art("tools"), url: "/tools/", title: T.title, eyebrow: "Equipment and software",
    lede: esc(T.lede),
    body: `${velaHtml ? `<section><h2>${VELA_WORD}</h2><p><a href="https://parallax-labs.org/#vela">Vela</a> is the Parallax Labs SOC platform: you watch, detect and explain traffic on the lab network. ${HAS_CAMPAIGNS ? "Campaigns" : "Labs"} open in the Parallax Labs guides.</p>${velaHtml}</section>` : ""}
      ${eq ? `<section class="prose">${md(eq.md, T.equipment.file)}</section>` : ""}
      <section><h2>Official links</h2>${table(T.links)}</section>
      ${T.practice ? `<section><h2>Practice outside class</h2>${table(T.practice)}</section>` : ""}`,
  });
}

// 404
{
  page({ url: "/404-page/", title: "Page not found", body: `<p>That page isn't here. Try the <a href="/">course home</a> or the search box.</p>`, search: null });
  copyFileSync(join(OUT, "404-page", "index.html"), join(OUT, "404.html"));
  rmSync(join(OUT, "404-page"), { recursive: true });
}

// Copy PDFs, images and other files the pages link to (collected while rendering).
for (const [rel, url] of files) {
  mkdirSync(join(OUT, posix.dirname(url)), { recursive: true });
  copyFileSync(join(REPO, rel), join(OUT, url));
}
writeFileSync(join(OUT, "assets", "search.json"), JSON.stringify(searchIndex));
writeFileSync(join(OUT, "robots.txt"), "User-agent: *\nDisallow: /\n");
console.log(`Built ${searchIndex.length} pages into site/ (${vela.length} ${VELA_COUNT}).`);
