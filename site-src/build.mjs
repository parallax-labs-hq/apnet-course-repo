// Builds the AP Networking student site (https://ap-networking.parallax-labs.org)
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
// (a checkout next to this repo, ../../vela, or else fetched from GitHub).

import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { marked } from "marked";
import matter from "gray-matter";

const SRC = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(SRC, "..");
const OUT = join(REPO, "site");

const COURSE = {
  name: "AP Networking",
  host: "https://ap-networking.parallax-labs.org",
  repo: "parallax-labs-hq/apnet-course-repo",
  curriculum: "https://parallax-labs.org/ai-edu/ap-networking-course/",
  aiEd: "https://parallax-labs.org/ai-edu/",
  velaCourse: "apnet",
};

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

const unitDirs = readdirSync(join(REPO, "units")).filter((d) => /^\d\d-/.test(d)).sort();
const units = unitDirs.map((dir) => {
  const n = String(Number(dir.slice(0, 2)));
  const base = `/unit-${n}/`;
  routes.set(`units/${dir}/README.md`, base);
  const labsDir = `units/${dir}/labs`;
  const labs = exists(labsDir)
    ? readdirSync(join(REPO, labsDir)).filter((f) => f.endsWith(".md")).sort().map((f) => {
        const id = f.replace(/^lab-0?(\d+[a-z]?)(-tools)?.*\.md$/, (_, num, tools) => `lab-${num}${tools || ""}`);
        const url = `${base}${id}/`;
        routes.set(`${labsDir}/${f}`, url);
        return { file: `${labsDir}/${f}`, url, tools: /-tools\.md$/.test(f) };
      })
    : [];
  const projDir = `units/${dir}/projects`;
  const project = exists(projDir)
    ? readdirSync(join(REPO, projDir)).filter((f) => f.endsWith("-student.md")).map((f) => {
        const url = `${base}project/`;
        routes.set(`${projDir}/${f}`, url);
        const pdf = f.replace(/\.md$/, ".pdf");
        if (exists(`${projDir}/${pdf}`)) files.set(`${projDir}/${pdf}`, `${url}${pdf}`);
        // The teacher version of the scenario points students to the same page.
        for (const t of readdirSync(join(REPO, projDir))) if (/^scenario-.*\.md$/.test(t)) routes.set(`${projDir}/${t}`, url);
        return { file: `${projDir}/${f}`, url, pdf: exists(`${projDir}/${pdf}`) ? `${url}${pdf}` : null };
      })[0]
    : null;
  return { dir, n, url: base, labs, project };
});

const handouts = readdirSync(join(REPO, "handouts")).filter((f) => f.endsWith(".md")).sort().map((f) => {
  const url = `/handouts/${f.replace(/\.md$/, "")}/`;
  routes.set(`handouts/${f}`, url);
  return { file: `handouts/${f}`, url };
});
routes.set("README.md", "/");
routes.set("course-guide/lab-safety-and-setup.md", "/start/");
routes.set("course-guide/ai-in-this-course.md", "/start/");
routes.set("course-guide/pacing.md", "/calendar/");

// ---------- link rewriting ----------
function resolveHref(href, from) {
  if (!href) return href;
  href = href.replace(/^https:\/\/ai-ed\.omegabluecs\.com\//, COURSE.aiEd);
  const gh = href.match(/^https:\/\/github\.com\/(?:k0b41t|parallax-labs-hq)\/apnet-course-repo\/blob\/main\/(.+)$/);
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
    if (token.type === "link") token.href = resolveHref(token.href, currentFile);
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
      const text = this.parser.parseInline(tokens);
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
const netTargets = [...readme.matchAll(/^\| \[(NET-\d)\]\(([^)]+)\) \| (.+?) \| \[Rubric\]\(([^)]+)\) \|$/gm)].map((m) => ({
  id: m[1], href: resolveHref(m[2], "README.md"), text: m[3], rubric: resolveHref(m[4], "README.md"),
}));

// ---------- unit details ----------
for (const u of units) {
  const rel = `units/${u.dir}/README.md`;
  const src = read(rel);
  u.title = src.match(/^# Unit \d+ · (.+)$/m)[1].trim();
  const row = (label) => (src.match(new RegExp(`\\| \\*\\*${label}\\*\\* \\| (.+?) \\|\\n`)) || [])[1] || "";
  const dur = row("Duration");
  u.days = (dur.match(/~\d+ days/) || [""])[0];
  u.months = (dur.match(/\),\s*(.+)$/) || [, ""])[1];
  u.objectives = row("Learning objectives").split(/<br>\s*•\s*/).slice(1).map((s) => s.trim());
  u.forStudents = (src.match(/^- \*\*Students:\*\* (.+)$/m) || [, ""])[1];
  u.lessons = [...src.matchAll(/^\| (\d+\.\d+) \| \[([^\]]+)\]\(([^)]+)\) \| ([^|]*) \|[^|]*\|[^|]*\| (\d+) \|$/gm)].map((m) => {
    const file = posix.join(`units/${u.dir}`, m[3]);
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
    l.label = (d.title.match(/^Lab \w+( Tools)?/) || ["Lab"])[0];
  }
  if (u.project) {
    const d = doc(u.project.file);
    u.project.title = d.data.title || d.title;
    u.project.subtitle = d.data.subtitle || "";
    u.project.mission = (d.md.match(/> \*\*Your mission\*\*\n>\n> (.+)/) || [, ""])[1];
  }
}

// ---------- Vela labs for this course ----------
async function velaLabs() {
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
  return (json?.labs || []).filter((l) => l.course === COURSE.velaCourse);
}

// ---------- page shell ----------
const NAV = [
  ["/", "Home"],
  ["/start/", "Start here"],
  ["/#units", "Units"],
  ["/calendar/", "Calendar"],
  ["/handouts/", "Handouts"],
  ["/tools/", "Tools"],
];
const searchIndex = [];

function sidebar(active) {
  const li = (href, text, cls = "") =>
    `<li><a href="${href}"${href === active ? ' aria-current="page"' : ""}${cls ? ` class="${cls}"` : ""}>${esc(text)}</a></li>`;
  return `<nav class="side" aria-label="Course">
  <p class="side-head">Course</p>
  <ul>${li("/start/", "Start here")}${li("/calendar/", "Calendar")}${li("/handouts/", "Handouts")}${li("/tools/", "Tools and Vela labs")}</ul>
  ${units.map((u) => `<p class="side-head"><a href="${u.url}"${u.url === active ? ' aria-current="page"' : ""}>Unit ${u.n} · ${esc(u.title)}</a></p>
  <ul>${u.labs.map((l) => li(l.url, `${l.label}${l.tools ? "" : ` · ${l.short}`}`, l.tools ? "sub" : "")).join("")}${u.project ? li(u.project.url, `Project · ${u.project.title.replace(/^S\w+ - /, "")}`) : ""}</ul>`).join("\n  ")}
</nav>`;
}

function page({ url, title, eyebrow = "", lede = "", body, search = "", wide = false }) {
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
  <script src="/assets/course.js" defer></script>
</head>
<body>
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="top">
    <div class="top-inner">
      <a class="brand" href="/" aria-label="${COURSE.name} home">
        <img src="/assets/logo.svg" alt="" width="34" height="34">
        <span><b>${COURSE.name}</b><small>AI Education · Parallax Labs</small></span>
      </a>
      <button class="menu-btn" type="button" aria-expanded="false" aria-controls="top-nav">Menu</button>
      <nav id="top-nav" aria-label="Main"><ul>
        ${NAV.map(([h, t]) => `<li><a href="${h}"${h === url ? ' aria-current="page"' : ""}>${t}</a></li>`).join("\n        ")}
      </ul></nav>
      <div class="search" role="search">
        <label class="sr-only" for="q">Search the course</label>
        <input id="q" type="search" placeholder="Search labs, handouts, topics…" autocomplete="off">
        <ol id="q-results" class="q-results" hidden></ol>
      </div>
    </div>
  </header>
  <div class="layout${wide ? " layout-wide" : ""}">
    ${sidebar(url)}
    <main id="main">
      ${eyebrow || title ? `<header class="page-head">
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
    <p class="muted">Parallax Labs · an independent project. Lab work happens only on the isolated lab network.</p>
  </footer>
</body>
</html>
`;
  const dir = join(OUT, url);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.html"), html);
}

const card = (href, label, title, text = "", cls = "") =>
  `<a class="panel card ${cls}" href="${href}"><span class="panel-bar">${label}</span><span class="card-body"><b>${title}</b>${text ? `<span>${text}</span>` : ""}</span></a>`;

// ---------- build ----------
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "assets", "fonts"), { recursive: true });
for (const f of readdirSync(join(SRC, "assets"), { recursive: true })) {
  const from = join(SRC, "assets", f);
  if (/\.(css|js|svg|woff2|txt)$/.test(f)) copyFileSync(from, join(OUT, "assets", f));
}
for (const [rel, url] of files) {
  mkdirSync(join(OUT, posix.dirname(url)), { recursive: true });
  copyFileSync(join(REPO, rel), join(OUT, url));
}

const vela = await velaLabs();
// Each Vela lab belongs to the unit of its first AP Networking tag (apnet:N.x).
for (const l of vela) {
  const t = (l.tags || []).find((x) => x.startsWith("apnet:"));
  l.unit = t ? t.slice(6).split(".")[0] : null;
  l.href = `https://parallax-labs.org/guides/#${l.slug}`;
}
const velaCard = (l) => card(l.href, `Vela lab · ${l.minutes ? `${l.minutes} min` : esc(l.mode || "")}`, esc(l.title), l.scenario ? `Scenario ${esc(l.scenario.split(" ")[0])}` : "");

// Home
{
  const unitCards = units.map((u) => `<article class="panel unit">
    <div class="panel-bar"><span>Unit ${u.n}</span><span>${esc(u.months)}${u.days ? ` · ${u.days}` : ""}</span></div>
    <div class="panel-body">
      <h3><a href="${u.url}">${esc(u.title)}</a></h3>
      <p>${inline(u.forStudents.replace(/^you /, "You "), u.url)}</p>
      <ul class="chips">
        ${u.labs.filter((l) => !l.tools).map((l) => `<li><a href="${l.url}">${esc(l.label)}</a></li>`).join("")}
        ${vela.filter((l) => l.unit === u.n).length ? `<li><a href="${u.url}">${vela.filter((l) => l.unit === u.n).length} Vela labs</a></li>` : ""}
        ${u.project ? `<li><a class="chip-project" href="${u.project.url}">Project ${esc(u.project.title.split(" - ")[0])}</a></li>` : ""}
      </ul>
    </div>
  </article>`).join("\n");
  const body = `
  <section class="grid quick">
    ${card("/start/", "Day 1", "Start here", "Lab rules, AI rules and the lab agreement.", "accent")}
    ${card("/calendar/", "When", "Course calendar", "What we work on each month.")}
    ${card("/handouts/", "Print", "Handouts", "Troubleshooting log, AI-use log, redaction checklist.")}
    ${card("/tools/", "Use", "Tools and Vela labs", "RouterOS, WinBox, Raspberry Pi and the Vela SOC labs.")}
  </section>
  <section id="units">
    <h2>Units</h2>
    <div class="grid units">${unitCards}</div>
  </section>
  <section class="panel">
    <div class="panel-bar"><span>AI skills you are scored on</span><span>NET-1 to NET-6</span></div>
    <div class="panel-body">
      <p>Every AI activity has a no-AI path, and you always check AI suggestions before you act on them. These are the six AI skills, with the rubric each one is scored on.</p>
      <table><thead><tr><th>Skill</th><th>What you can do</th><th>Rubric</th></tr></thead><tbody>
      ${netTargets.map((t) => `<tr><td><a href="${esc(t.href)}">${t.id}</a></td><td>${esc(t.text)}</td><td><a href="${esc(t.rubric)}">Rubric</a></td></tr>`).join("\n")}
      </tbody></table>
    </div>
  </section>
  <section class="panel">
    <div class="panel-bar"><span>About the course</span></div>
    <div class="panel-body"><dl class="facts">
      <div><dt>Course</dt><dd>${inline(fact("Course"), "README.md")}</dd></div>
      <div><dt>Grade band</dt><dd>${inline(fact("Grade band"), "README.md")}</dd></div>
      <div><dt>Length</dt><dd>${inline(fact("Length"), "README.md")}</dd></div>
      <div><dt>Lab equipment</dt><dd>${inline(fact("Lab equipment"), "README.md")}</dd></div>
    </dl></div>
  </section>`;
  page({
    url: "/", title: COURSE.name, eyebrow: "Student site · Digital Technology pathway, course 2",
    lede: "Everything you need for the course in one place: units, labs, projects, handouts and tools. Build, secure and fix real networks on the isolated lab network.",
    body,
  });
}

// Start here
{
  const safety = doc("course-guide/lab-safety-and-setup.md", { keep: ["The lab network", "Rules for students", "Professional norms", "Lab agreement"] });
  const ai = doc("course-guide/ai-in-this-course.md", { drop: ["What the College Board expects"] });
  usedIds = new Map();
  const safetyHtml = md(safety.md, "course-guide/lab-safety-and-setup.md", { fresh: false });
  const aiHtml = md(ai.md, "course-guide/ai-in-this-course.md", { fresh: false });
  page({
    url: "/start/", title: "Start here", eyebrow: "Week 1",
    lede: "Read these before your first lab. You sign the lab agreement at the end of this page.",
    body: `<nav class="toc panel"><div class="panel-bar"><span>On this page</span></div><div class="panel-body"><ol>
      <li><a href="#lab-rules">Lab rules</a></li><li><a href="#ai-rules">AI rules</a></li><li><a href="#lab-agreement">Lab agreement</a></li></ol></div></nav>
      <article class="prose"><h2 id="lab-rules">Lab rules</h2>${safetyHtml}<h2 id="ai-rules">AI rules</h2>${aiHtml}</article>`,
  });
}

// Units, labs, projects
for (const u of units) {
  const lessons = u.lessons.map((l) => `<details class="lesson">
      <summary><span class="num">${l.num}</span> ${esc(l.title)} <span class="muted small">${esc(l.topic)}${l.days ? ` · ${l.days} days` : ""}</span></summary>
      ${l.objectives ? md(l.objectives, l.file) : ""}
    </details>`).join("\n");
  const labCards = u.labs.map((l) => card(l.url, l.tools ? "Lab files" : l.label, esc(l.short || l.title))).join("");
  const unitVela = vela.filter((l) => l.unit === u.n);
  const body = `
    <section class="panel"><div class="panel-bar"><span>You will be able to</span></div><div class="panel-body"><ul>
      ${u.objectives.map((o) => `<li>${inline(o, `units/${u.dir}/README.md`)}</li>`).join("")}</ul></div></section>
    <section><h2>Labs and project</h2><div class="grid quick">
      ${labCards}
      ${u.project ? card(u.project.url, "Unit project", esc(u.project.title), esc(u.project.mission.replace(/\*\*/g, "")), "accent") : ""}
    </div></section>
    ${unitVela.length ? `<section><h2>Vela labs</h2><p class="muted">Hands-on labs on the Vela SOC platform. They open in the Parallax Labs guides.</p><div class="grid quick">${unitVela.map(velaCard).join("")}</div></section>` : ""}
    <section><h2>Lessons</h2><p class="muted">Open a lesson to see what you will be able to do by the end of it.</p>${lessons}</section>
    ${u.aiMd ? `<section class="prose"><h2>AI in this unit</h2>${md(u.aiMd, `units/${u.dir}/README.md`)}</section>` : ""}
    ${u.assessMd ? `<section class="prose"><h2>How this unit is assessed</h2>${md(u.assessMd, `units/${u.dir}/README.md`)}</section>` : ""}`;
  page({
    url: u.url, title: u.title, eyebrow: `Unit ${u.n} · ${esc(u.months)}${u.days ? ` · ${u.days}` : ""}`,
    lede: inline(u.forStudents.replace(/^you /, "You "), u.url), body,
  });

  for (const l of u.labs) {
    const d = doc(l.file);
    page({
      url: l.url, title: d.title, eyebrow: `<a href="${u.url}">Unit ${u.n} · ${esc(u.title)}</a>`,
      body: `<article class="prose">${md(d.md, l.file)}</article>`,
    });
  }
  if (u.project) {
    const d = doc(u.project.file);
    const stats = (d.data.stats || []).map((s) => s.split("|").map((x) => x.trim()));
    page({
      url: u.project.url, title: d.data.title || d.title, eyebrow: `<a href="${u.url}">Unit ${u.n}</a> · ${esc(d.data.subtitle || "Unit project")}`,
      body: `<div class="project-head">
        ${stats.length ? `<ul class="stats">${stats.map(([n, t]) => `<li><b>${esc(n)}</b><span>${esc(t)}</span></li>`).join("")}</ul>` : ""}
        ${u.project.pdf ? `<a class="button" href="${u.project.pdf}" download>Download the printable brief (PDF)</a>` : ""}
      </div>
      <article class="prose">${md(d.md, u.project.file)}</article>`,
    });
  }
}

// Handouts
{
  for (const h of handouts) {
    const d = doc(h.file);
    h.title = d.title;
    h.intro = plain(md(sections(d.md)[0].lines.join("\n"), h.file)).slice(0, 180);
    page({
      url: h.url, title: d.title, eyebrow: `<a href="/handouts/">Handouts</a>`,
      body: `<p class="no-print"><button class="button" type="button" data-print>Print this handout</button></p><article class="prose handout">${md(d.md, h.file)}</article>`,
    });
  }
  page({
    url: "/handouts/", title: "Handouts", eyebrow: "Course-wide",
    lede: "You use these all year. Print them, or fill them in on your device.",
    body: `<div class="grid quick">${handouts.map((h) => card(h.url, "Handout", esc(h.title), esc(h.intro))).join("")}</div>`,
  });
}

// Calendar
{
  const d = doc("course-guide/pacing.md", { drop: ["Weekly rhythm"] });
  page({
    url: "/calendar/", title: "Course calendar", eyebrow: "2027–28",
    lede: "The year at a glance. Days are estimates; your class calendar has the exact dates.",
    body: `<article class="prose">${md(d.md.replace(/^Built around[^\n]*\n/m, ""), "course-guide/pacing.md")}</article>`,
  });
}

// Tools
{
  const eq = doc("course-guide/lab-safety-and-setup.md", { keep: ["Equipment"] });
  const velaHtml = vela.length
    ? units.map((u) => { const ls = vela.filter((l) => l.unit === u.n); return ls.length ? `<h3>Unit ${u.n} · ${esc(u.title)}</h3><div class="grid quick">${ls.map(velaCard).join("")}</div>` : ""; }).join("") +
      (vela.some((l) => !l.unit) ? `<div class="grid quick">${vela.filter((l) => !l.unit).map(velaCard).join("")}</div>` : "")
    : `<p class="muted">Vela labs for this course will be listed here as they are published.</p>`;
  const links = [
    ["WinBox (configure MikroTik devices from Windows)", "https://mikrotik.com/download/winbox", "How to install WinBox", "https://help.mikrotik.com/docs/spaces/RKB/pages/6488069/How+to+install+WinBox"],
    ["RouterOS documentation", "https://help.mikrotik.com/docs/", "", ""],
    ["RouterOS in a virtual machine (Cloud Hosted Router, CHR)", "https://help.mikrotik.com/docs/spaces/ROS/pages/18350234/Cloud+Hosted+Router+CHR", "All MikroTik downloads", "https://mikrotik.com/download"],
    ["Raspberry Pi documentation", "https://www.raspberrypi.com/documentation/", "Raspberry Pi Imager", "https://www.raspberrypi.com/software/"],
    ["Wireshark (open packet captures from the lab)", "https://www.wireshark.org/download.html", "User guide", "https://www.wireshark.org/docs/"],
    ["AP Networking at the College Board", "https://apcentral.collegeboard.org/courses/ap-networking/about", "", ""],
  ];
  page({
    url: "/tools/", title: "Tools and Vela labs", eyebrow: "Equipment and software",
    lede: "What you work with in the lab, with official links only. Install software only on devices your teacher approves.",
    body: `<section><h2>Vela labs</h2><p><a href="https://parallax-labs.org/#vela">Vela</a> is the Parallax Labs SOC platform: you watch, detect and explain traffic on the lab network.</p>${velaHtml}</section>
      <section class="prose">${md(eq.md, "course-guide/lab-safety-and-setup.md")}</section>
      <section><h2>Official links</h2><table><thead><tr><th>Tool</th><th>Download or docs</th><th>Also</th></tr></thead><tbody>
      ${links.map(([t, u, t2, u2]) => `<tr><td>${esc(t)}</td><td><a href="${u}" rel="noopener">${esc(new URL(u).host + new URL(u).pathname.replace(/\/$/, "")).slice(0, 48)}</a></td><td>${t2 ? `<a href="${u2}" rel="noopener">${esc(t2)}</a>` : ""}</td></tr>`).join("\n")}
      </tbody></table></section>`,
  });
}

// 404
{
  page({ url: "/404-page/", title: "Page not found", body: `<p>That page isn't here. Try the <a href="/">course home</a> or the search box.</p>`, search: null });
  copyFileSync(join(OUT, "404-page", "index.html"), join(OUT, "404.html"));
  rmSync(join(OUT, "404-page"), { recursive: true });
}

writeFileSync(join(OUT, "assets", "search.json"), JSON.stringify(searchIndex));
writeFileSync(join(OUT, "robots.txt"), "User-agent: *\nDisallow: /\n");
console.log(`Built ${searchIndex.length} pages into site/ (${vela.length} Vela labs).`);
