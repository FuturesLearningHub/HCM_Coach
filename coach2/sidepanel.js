// HCM Coach side panel: HCM Academy processes with the video, steps and screenshots, and Ask.
// Content comes from the live HCM Academy site (lib/parse.js), cached in chrome.storage.local.
// The bundled content.json is used on first open and whenever the site cannot be reached.
import { buildPack, ACADEMY } from "./lib/parse.js";
import * as screenGuide from "./screen.js";
import { instruct, stepHtml } from "./instruct.js";
import { track, openedToday, rid, run, named, setTitles, getProfile } from "./usage.js";
import { renderProfile } from "./profile.js";
let viaOracle = null, s0Timer, lastNotSure = "";
let knownTxt = "", knownOf = null; // HCM Academy's own text, to check a team's email is one it gives
const known = () => (knownOf === pack ? knownTxt : (knownOf = pack, knownTxt = JSON.stringify(pack ?? "")));

const SERVER = "https://hcm-coach.vercel.app";
const UPDATES_URL = `${SERVER}/coach-updates.json`; // HCM Updates: message board, FAQs, things to remember
const GUIDE_URL = `${SERVER}/coach-guide.json`; // search words and the "Not sure which process?" questions
const ISSUE_TO = "pcb@vanderbilt.edu";
const ISSUE_SUBJECT = "HCM Process Issue";
const REFRESH_AFTER = 6 * 60 * 60 * 1000; // look for new content at most every 6 hours
const VERSION = chrome.runtime.getManifest().version;

const $main = document.getElementById("main");
const $status = document.getElementById("status");
const $refresh = document.getElementById("refresh");

let pack = null;
let updates = null;
let guide = { aliases: [], start: null };
let query = "";
const chat = { turns: [], busy: false };

const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  play: '<polygon points="7 4 19 12 7 20 7 4"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  next: '<path d="M9 18l6-6-6-6"/>',
  ext: '<path d="M14 3h7v7"/><path d="M10 14 21 3"/><path d="M21 14v7H3V3h7"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  warn: '<path d="M12 3l9 16H3z"/><path d="M12 10v4M12 17.5v.01"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  img: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
  ask: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.3 2.4c-.5.2-.8.6-.8 1.1v.5M12 16.5v.01"/>',
  send: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  // Topic icons
  foundations: '<path d="M3 10 12 4l9 6"/><path d="M5 10v9h14v-9"/><path d="M10 19v-5h4v5"/>',
  hiring: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M19 8v6M16 11h6"/>',
  special: '<circle cx="12" cy="7" r="3"/><path d="M5 21v-1a7 7 0 0 1 14 0v1"/><path d="m16 3 1 2 2 .3-1.5 1.4.4 2.1L16 7.8"/>',
  payroll: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9.5v5M18 9.5v5"/>',
  changes: '<path d="M4 7h13l-3-3M20 17H7l3 3"/>',
  leave: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  costing: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  updates: '<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z"/>',
  topic: '<rect x="4" y="4" width="16" height="16" rx="3"/>',
  pin: '<path d="M12 17v5"/><path d="M8 3h8l-1.5 6.5L18 13v2H6v-2l3.5-3.5z"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  steps: '<path d="M4 20h4v-4h4v-4h4V8h4"/>',
  screen: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
};
const icon = (name, size = 16) => `<svg class="icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ICONS.topic}</svg>`;
const topicIcon = (t) => {
  const k = `${t.id} ${t.short}`.toLowerCase();
  return /found/.test(k) ? "foundations" : /hir|position/.test(k) ? "hiring" : /special|popul/.test(k) ? "special" : /pay|comp/.test(k) ? "payroll"
    : /change/.test(k) ? "changes" : /leave/.test(k) ? "leave" : /cost|record|report/.test(k) ? "costing" : "topic";
};
const countIn = (t) => t.modules.reduce((n, m) => n + m.courses.length, 0);

// ── Content ──────────────────────────────────────────────────────────────────

async function loadPack() {
  const { pack: cached } = await chrome.storage.local.get("pack");
  if (cached?.version === 1) return cached;
  return (await fetch(chrome.runtime.getURL("content.json"))).json();
}

async function refresh(force = false) {
  if (!force && pack && Date.now() - Date.parse(pack.fetched) < REFRESH_AFTER) return;
  $refresh.disabled = true;
  setStatus("Checking HCM Academy for updates…");
  let failed = false;
  try {
    const get = async (url) => {
      const res = await fetch(url, { cache: "no-cache", credentials: "omit" });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(String(res.status));
      return res.text();
    };
    const fresh = await buildPack(get, pack?.source || ACADEMY);
    if (Object.keys(fresh.courses).length < Object.keys(pack?.courses ?? {}).length / 2) throw new Error("too few processes");
    pack = fresh;
    screenGuide.contentChanged();
    await chrome.storage.local.set({ pack });
    if (!/^#\/ask/.test(location.hash)) render(); // never wipe a chat in progress
  } catch {
    failed = true;
  } finally {
    $refresh.disabled = false;
    setStatus(failed ? "Couldn't reach HCM Academy. Showing the saved copy." : "");
  }
}

function setStatus(msg) {
  if (msg) { $status.textContent = msg; return; }
  const d = pack ? new Date(pack.fetched) : null;
  const m = chrome.runtime.getManifest(), build = m.version_name ?? m.version; // e.g. "2.0.0 (Dec 18, 9:52 PM)", set by the build
  const v = /^(\S+) \((.+)\)$/.exec(build);
  $status.innerHTML = `<span class="ver">HCM Coach v${esc(v ? `${v[1]} · built ${v[2]}` : build)}</span>${d ? `<span>From HCM Academy · ${esc(d.toLocaleDateString(undefined, { month: "short", day: "numeric" }))}</span>` : ""}`;
  $status.title = `HCM Coach ${build}. Processes from HCM Academy${d ? `, ${d.toLocaleString()}` : ""}.`;
}

async function remember(slug) {
  const { recent = [] } = await chrome.storage.local.get("recent");
  await chrome.storage.local.set({ recent: [slug, ...recent.filter((s) => s !== slug)].slice(0, 4) });
}

// ── HCM Updates ───────────────────────────────────────────────────────────────

async function loadUpdates() {
  const { updates: cached } = await chrome.storage.local.get("updates");
  if (cached?.board) return cached;
  return (await fetch(chrome.runtime.getURL("updates.json"))).json();
}

async function refreshUpdates() {
  try {
    const res = await fetch(UPDATES_URL, { cache: "no-cache", credentials: "omit" });
    if (!res.ok) return;
    const fresh = await res.json();
    if (!Array.isArray(fresh?.board)) return;
    const changed = JSON.stringify(fresh) !== JSON.stringify(updates);
    updates = fresh;
    await chrome.storage.local.set({ updates });
    if (changed && (location.hash === "" || location.hash === "#/" || location.hash.startsWith("#/updates"))) render();
  } catch { /* keep the saved copy */ }
}

// ── Search words and questions (live, like HCM Updates) ──────────────────────
// Data only, never code: a copy that doesn't pass these checks is ignored and the saved one is kept.

const isStrs = (a) => Array.isArray(a) && a.every((x) => typeof x === "string");
function okNode(n, depth = 0) {
  return depth < 5 && n && typeof n.q === "string" && Array.isArray(n.choices) && n.choices.length > 0 && n.choices.every((c) =>
    c && typeof c.label === "string" && (c.go ? isStrs(c.go) && !c.next : okNode(c.next, depth + 1)));
}
const okGuide = (g) => g && Array.isArray(g.aliases) && g.aliases.every((a) => a && isStrs(a.terms) && isStrs(a.slugs)
  && (a.say === undefined || typeof a.say === "string") && (a.expand === undefined || typeof a.expand === "string")) && okNode(g.start);

async function loadGuide() {
  const { guide: cached } = await chrome.storage.local.get("guide");
  if (okGuide(cached)) return cached;
  return (await fetch(chrome.runtime.getURL("guide.json"))).json();
}

async function refreshGuide() {
  try {
    const res = await fetch(GUIDE_URL, { cache: "no-cache", credentials: "omit" });
    if (!res.ok) return;
    const fresh = await res.json();
    if (!okGuide(fresh)) return;
    const changed = JSON.stringify(fresh) !== JSON.stringify(guide);
    guide = fresh;
    await chrome.storage.local.set({ guide });
    if (changed && location.hash.startsWith("#/start")) render();
  } catch { /* keep the saved copy */ }
}

const fmtDate = (d) => { const t = Date.parse(`${d}T12:00:00`); return Number.isNaN(t) ? d : new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); };
const posts = () => [...(updates?.board ?? [])].sort((a, b) => String(b.date).localeCompare(String(a.date)));

function renderUpdates() {
  const u = updates ?? { board: [], remember: [], faqs: [] };
  $main.innerHTML = `
    <div class="page updates">
      <a class="link back" href="#/">${icon("back")}Home</a>
      <h1 class="display small">HCM <em>Updates</em></h1>
      <nav class="jump" aria-label="On this page"><a href="#u-board" data-jump>Message board</a><a href="#u-remember" data-jump>Things to remember</a><a href="#u-faqs" data-jump>FAQs</a></nav>

      <h2 class="eyebrow rule" id="u-board">${icon("updates", 13)}Message board</h2>
      ${posts().length ? `<ul class="board">${posts().map((p) => `<li><p class="when">${esc(fmtDate(p.date))}</p><h3>${esc(p.title)}</h3>${p.text ? `<p>${esc(p.text)}</p>` : ""}</li>`).join("")}</ul>` : `<p class="muted">No messages right now.</p>`}

      <h2 class="eyebrow rule" id="u-remember">${icon("bulb", 13)}Things to remember</h2>
      <ul class="remember">${(u.remember ?? []).map((t) => `<li>${icon("check", 15)}<span>${esc(t)}</span></li>`).join("")}</ul>

      <h2 class="eyebrow rule" id="u-faqs">FAQs</h2>
      <div class="faqs">${(u.faqs ?? []).map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join("")}</div>

      <p class="muted small">Something missing? <a href="${esc(outlook("HCM Updates question"))}" target="_blank" rel="noopener">Email ${ISSUE_TO} in Outlook</a>.</p>
    </div>`;
  $main.querySelectorAll("[data-jump]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); document.getElementById(a.getAttribute("href").slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" }); }));
  $main.scrollTop = 0;
}

// ── Search ────────────────────────────────────────────────────────────────────

const words = (s) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const STOP = new Set(["a", "an", "the", "to", "for", "of", "i", "do", "how", "what", "is", "in", "on", "my", "need", "want", "and", "or", "with", "someone", "someone s"]);
/** Search titles and steps, plus the everyday and Oracle words in coach-guide.json. */
function search(q) {
  let text = ` ${words(q).join(" ")} `;
  const boost = new Map(), notes = [];
  for (const a of guide.aliases) for (const t of a.terms) {
    if (!text.includes(` ${t} `)) continue;
    a.slugs.forEach((slug, i) => { if (pack.courses[slug]) boost.set(slug, Math.max(boost.get(slug) ?? 0, 100 - i)); });
    if (a.say && !notes.includes(a.say)) notes.push(a.say);
    text = text.replace(` ${t} `, a.expand ? ` ${a.expand} ` : " ");
  }
  const ws = text.trim().split(" ").filter((w) => w && !STOP.has(w));
  if (!ws.length && !boost.size) return { list: [], notes };
  const list = Object.values(pack.courses).map((c) => {
    const b = boost.get(c.slug) ?? 0;
    const m = matchScore(c, ws);
    if (m === null && !b) return null;
    return { c, score: b + (m ?? 0) };
  }).filter(Boolean).sort((a, b) => b.score - a.score).map((x) => x.c);
  return { list, notes };
}
function matchScore(c, ws) {
  if (!ws.length) return 0;
  {
    const title = c.title.toLowerCase(), use = (c.use || "").toLowerCase();
    const body = [c.headline, c.crumb, ...c.steps.map((s) => `${s.t} ${s.d}`), ...c.watch, ...(c.tables ?? []).flatMap((t) => [t.caption, ...t.rows.flat()])].join(" ").toLowerCase();
    let score = 0;
    for (const w of ws) {
      if (title.includes(w)) score += 10; else if (use.includes(w)) score += 4; else if (body.includes(w)) score += 1; else return null;
    }
    return score;
  }
}

function row(c) {
  return `<li><a class="row" href="#/p/${esc(c.slug)}">
    <span class="rt"><span class="tt">${esc(c.title)}</span>${c.use ? `<span class="ds">${esc(c.use)}</span>` : ""}
      <span class="badges">${c.video ? `<span>${icon("play", 12)}Video</span>` : ""}<span>${c.steps.length} steps</span>${c.screenshots ? `<span>${icon("img", 12)}Screenshots</span>` : ""}</span></span>
    ${icon("next")}
  </a></li>`;
}

// ── Home: one search box, Ask, big topic tiles ────────────────────────────────

async function renderHome() {
  const { recent = [], pins = [] } = await chrome.storage.local.get(["recent", "pins"]);
  const pinned = pins.map((s) => pack.courses[s]).filter(Boolean);
  const recentCourses = recent.filter((s) => !pins.includes(s)).map((s) => pack.courses[s]).filter(Boolean);
  const shortcut = (await chrome.commands?.getAll?.().catch(() => []))?.find((c) => c.name === "open-coach")?.shortcut;
  const mini = (c) => `<li><a class="row" href="#/p/${esc(c.slug)}"><span class="rt"><span class="tt">${esc(c.title)}</span></span>${icon("next")}</a></li>`;
  $main.innerHTML = `
    <div class="page home">
      <h1 class="display">What do you <em>need to do</em>?</h1>
      <label class="search big">${icon("search", 20)}<span class="sr">Search all processes</span>
        <input id="q" type="search" placeholder="Search: rehire, reclass, costing…" value="${esc(query)}" autocomplete="off" enterkeyhint="search" /></label>
      <div id="results"></div>
      <div id="browse">
        ${posts()[0] ? `<a class="news" href="#/updates">${icon("updates", 20)}<span><span class="lbl">HCM Updates · ${esc(fmtDate(posts()[0].date))}</span><b>${esc(posts()[0].title)}</b></span>${icon("next")}</a>` : ""}
        ${screenGuide.homeCard()}
        <a class="startbtn" href="#/start">${icon("compass", 22)}<span><b>Not sure which process?</b><span>Answer two quick questions</span></span>${icon("next")}</a>
        <a class="askbtn" href="#/ask">${icon("ask", 22)}<span><b>Ask a question</b><span>Answers from the HCM Academy processes</span></span>${icon("next")}</a>
        ${pinned.length ? `<h2 class="eyebrow">${icon("pin", 13)}Pinned</h2><ul class="rows compact">${pinned.map(mini).join("")}</ul>` : ""}
        ${recentCourses.length ? `<h2 class="eyebrow">${icon("clock", 13)}Recently opened</h2><ul class="rows compact">${recentCourses.map(mini).join("")}</ul>` : ""}
        <h2 class="eyebrow">Browse by topic</h2>
        <ul class="tiles"><li><a class="tile hl" href="#/updates">${icon("updates", 26)}<span class="tn">HCM Updates</span><span class="tc">News, FAQs, reminders</span></a></li>${pack.topics.map((t) => `<li><a class="tile" href="#/t/${esc(t.id)}">${icon(topicIcon(t), 26)}<span class="tn">${esc(t.short)}</span><span class="tc">${countIn(t)} processes</span></a></li>`).join("")}</ul>
        ${shortcut ? `<p class="muted small tip">Tip: press <kbd>${esc(shortcut)}</kbd> to open HCM Coach from any page.</p>` : ""}
      </div>
    </div>`;
  const q = document.getElementById("q");
  const show = () => {
    query = q.value;
    const results = document.getElementById("results"), browse = document.getElementById("browse");
    if (!query.trim()) { results.innerHTML = ""; browse.hidden = false; return; }
    const { list: found, notes } = search(query);
    browse.hidden = true;
    results.innerHTML = notes.map((n) => `<p class="note">${esc(n)}</p>`).join("") + (found.length
      ? `<p class="count" role="status">${found.length} ${found.length === 1 ? "process" : "processes"}</p><ul class="rows">${found.map(row).join("")}</ul>`
      : `<div class="none" role="status"><p>No process matches “${esc(query)}”.</p><a class="btn primary block" href="#/ask?q=${encodeURIComponent(query)}">${icon("ask")}Ask instead</a><a class="link" href="#/start">Answer two quick questions instead</a><button type="button" class="link" id="clear">Clear search</button></div>`);
    document.getElementById("clear")?.addEventListener("click", () => { q.value = ""; show(); q.focus(); });
    // A search that finds nothing, counted once it settles. The words typed are never sent.
    clearTimeout(s0Timer);
    if (!found.length && query.trim().length >= 3) s0Timer = setTimeout(() => track({ t: "search0" }), 2500);
  };
  q.addEventListener("input", show);
  q.addEventListener("keydown", (e) => { if (e.key === "Escape") { q.value = ""; show(); } });
  show();
  if (!query) q.focus();
}

// ── Topic page ────────────────────────────────────────────────────────────────

function renderTopic(id) {
  const t = pack.topics.find((x) => x.id === id);
  if (!t) { location.hash = "#/"; return; }
  $main.innerHTML = `
    <div class="page">
      <a class="link back" href="#/">${icon("back")}Home</a>
      <h1 class="display small">${esc(t.title)}</h1>
      <p class="muted">${countIn(t)} processes</p>
      ${t.modules.map((m) => `<section class="module">${m.title ? `<h2 class="eyebrow">${esc(m.title)}</h2>` : ""}<ul class="rows">${m.courses.map((r) => row(pack.courses[r.slug])).join("")}</ul></section>`).join("")}
    </div>`;
  $main.scrollTop = 0;
}

// ── Process page ──────────────────────────────────────────────────────────────

function renderProcess(slug) {
  const c = pack.courses[slug];
  if (!c) { location.hash = "#/"; return; }
  remember(slug);
  const topic = pack.topics.find((t) => t.modules.some((m) => m.courses.some((x) => x.slug === slug)));
  // HCM Academy's sections, in its order, with its labels. The pre-assessment gate and the knowledge check
  // are left out, so the numbered sections are numbered again: 1 · Intro, 2 · Walk through, 3 · Job aid.
  const S = Object.fromEntries((c.sections ?? []).map((x) => [x.id, x]));
  const SHORT = { intro: "Intro", steps: "Walk through", jobaid: "Job aid", record: "Course record" };
  const label = (id) => (S[id]?.num || SHORT[id]).replace(/^\d+\s*·\s*/, "");
  let n = 0;
  const heading = (id, fallback) => {
    const x = { ...(S[id] ?? { num: "", title: fallback, em: "" }) };
    if (/^\d+\s*·/.test(x.num)) x.num = x.num.replace(/^\d+/, String(++n));
    const t = esc(x.title), em = x.em && x.title.includes(x.em) ? t.replace(esc(x.em), `<em>${esc(x.em)}</em>`) : t;
    return `<header class="sech" id="s-${id}">${x.num ? `<p class="num">${esc(x.num)}</p>` : ""}<h2 class="display small">${em}</h2></header>`;
  };
  const walk = followSteps(c);
  const shots = walk.some((s) => s.img);
  const ref = (where) => quickRef(c, where);
  const parts = [
    ["intro", "When to use it.", `
      ${video(c)}
      ${c.about.length ? `<div class="about">${c.about.map((p) => `<p>${esc(p)}</p>`).join("")}</div>` : ""}
      ${c.use ? `<p class="use"><b>Use this when</b>${esc(c.use)}</p>` : ""}`],
    ["steps", "Step by step.", `
      ${c.walkLead ? `<p class="muted">${esc(c.walkLead)}</p>` : ""}
      <ol class="walk${shots ? " follow" : ""}">${walk.map((s, i) => `<li><label><input type="checkbox" data-tick="${i}" /><span class="n">${i + 1}</span><span><b>${esc(s.t)}</b>${s.d && s.d !== s.t ? `<span>${esc(s.d)}</span>` : ""}</span></label>${s.img ? `
        <a class="shot" href="${esc(s.img)}" target="_blank" rel="noopener" title="Open full size in a new tab"><img src="${esc(s.img)}" alt="${esc(s.alt || `Screenshot for step ${i + 1}`)}" loading="lazy" /><span class="zoom">Open full size${icon("ext", 12)}</span></a>` : ""}</li>`).join("")}</ol>
      ${ref("steps")}
      ${c.watch.length ? `<section class="box warn"><h3 class="boxh">${icon("warn")}Watch-outs</h3><ul>${c.watch.map((w) => `<li>${esc(w)}</li>`).join("")}</ul></section>` : ""}
      ${c.docs.length ? `<section class="docs"><h3 class="boxh">${icon("book")}Official documentation</h3><ul>${c.docs.map((d) => `<li><a href="${esc(d.href)}" target="_blank" rel="noopener">${esc(d.label)}${icon("ext", 12)}</a></li>`).join("")}</ul></section>` : ""}`],
    ["jobaid", "Keep it handy.", `
      ${c.handy?.lead ? `<p class="muted">${esc(c.handy.lead)}</p>` : ""}
      <a class="btn ghost block" href="${esc(c.url)}#jobaid" target="_blank" rel="noopener">Print the quick guide or job aid in HCM Academy${icon("ext", 14)}</a>
      ${c.handy?.title ? `<h3 class="jat">${esc(c.handy.title)}</h3>` : ""}
      ${c.handy?.note ? `<p class="muted small">${esc(c.handy.note)}</p>` : ""}
      ${shots ? `<p class="muted small">Every step and its screenshot is in <a href="#s-steps" data-jump>${esc(label("steps"))}</a> above.</p>` : `<ol class="steps">${c.steps.map((s, i) => `
        <li class="step">
          <h3><span class="n">${i + 1}</span><span>${esc(s.t)}</span></h3>
          ${s.d && s.d !== s.t ? `<p>${esc(s.d)}</p>` : ""}
          ${s.img ? `<a class="shot" href="${esc(s.img)}" target="_blank" rel="noopener" title="Open full size in a new tab"><img src="${esc(s.img)}" alt="${esc(s.alt || `Screenshot for step ${i + 1}`)}" loading="lazy" /><span class="zoom">Open full size${icon("ext", 12)}</span></a>` : ""}
        </li>`).join("")}
      </ol>`}
      ${ref("jobaid")}`],
    ["record", "Owner and changes.", recordPart(c)],
  ].filter(([, , html]) => html.trim());

  $main.innerHTML = `
    <article class="page process">
      <nav class="crumbs"><a class="link back" href="#/">${icon("back")}Home</a>${topic ? `<span aria-hidden="true">/</span><a class="link back" href="#/t/${esc(topic.id)}">${esc(topic.short)}</a>` : ""}</nav>
      ${c.crumb ? `<p class="eyebrow">${esc(c.crumb.split("·")[0].trim())}</p>` : ""}
      <div class="ptitle"><h1 class="display small">${esc(c.title)}</h1><button type="button" class="pinbtn" id="pin" aria-pressed="false" title="Pin to the home page">${icon("pin", 18)}<span class="sr">Pin to the home page</span></button></div>
      <div class="stepgo" id="stepgo"><a class="btn primary block" href="${screenGuide.isLive() ? `#/go/${esc(c.slug)}` : `#/s/${esc(c.slug)}/1`}">${icon("steps")}${screenGuide.isLive() ? "Show me in Oracle" : "Go step by step"}</a></div>
      <nav class="jump" aria-label="On this page">${parts.map(([id, f]) => `<a href="#s-${id}" data-jump>${esc(label(id))}</a>`).join("")}${c.checks.length ? `<a href="#before" data-jump>Before you submit</a>` : ""}<a href="#fb" data-jump>Did it work?</a></nav>
      ${parts.map(([id, f, html]) => `<section class="sec">${heading(id, f)}${html}</section>`).join("")}
      ${gate(c)}
      ${feedback()}
      <a class="askbtn small" href="#/ask?from=${esc(c.slug)}">${icon("ask", 20)}<span><b>Ask about this process</b></span>${icon("next")}</a>
      <a class="btn ghost block" href="${esc(c.url)}" target="_blank" rel="noopener">Open the full course in HCM Academy${icon("ext", 14)}</a>
    </article>`;
  $main.querySelectorAll("[data-jump]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); const el = document.getElementById(a.getAttribute("href").slice(1)); el?.scrollIntoView({ behavior: "smooth", block: "start" }); setTimeout(() => el?.scrollIntoView({ block: "start" }), 900); }));
  wireFeedback(c);
  wireGate();
  wirePin(c.slug);
  chrome.storage.local.get("progress").then(({ progress = {} }) => {
    const at = progress[c.slug], n = walk.length;
    if (at > 1 && at <= n && !screenGuide.isLive()) document.getElementById("stepgo").innerHTML = `<a class="btn primary block" href="#/s/${esc(c.slug)}/${at}">${icon("steps")}Pick up at step ${at} of ${n}</a><a class="link small" href="#/s/${esc(c.slug)}/1">Start over at step 1</a>`;
  });
  $main.scrollTop = 0;
}

/** The steps to follow, each with its screenshot from the job aid. HCM Academy's walk-through and job aid
 * list the same steps, so screenshots are matched by position (only when the two lists are the same length). */
function followSteps(c) {
  const base = c.walk?.length ? c.walk : c.steps;
  const same = c.steps.length === base.length;
  return base.map((s, i) => ({ ...s, img: same ? c.steps[i]?.img : "", alt: same ? c.steps[i]?.alt : "" }));
}

function wirePin(slug) {
  const b = document.getElementById("pin");
  const show = (on) => { b.setAttribute("aria-pressed", String(on)); b.title = on ? "Pinned. Click to unpin." : "Pin to the home page"; };
  chrome.storage.local.get("pins").then(({ pins = [] }) => show(pins.includes(slug)));
  b.addEventListener("click", async () => {
    const { pins = [] } = await chrome.storage.local.get("pins");
    const on = !pins.includes(slug);
    await chrome.storage.local.set({ pins: on ? [slug, ...pins].slice(0, 8) : pins.filter((s) => s !== slug) });
    show(on);
  });
}

// ── Before you submit: the last check, right above "Did these steps work?" ────

function gate(c) {
  if (!c.checks?.length) return "";
  let k = 0;
  return `<section class="gate" id="before" aria-labelledby="gateh">
    <h2 id="gateh" class="fbh">${icon("check", 18)}Before you submit</h2>
    ${c.beforeLead ? `<p class="muted small">${esc(c.beforeLead)}</p>` : `<p class="muted small">Check each one, then submit in Oracle.</p>`}
    ${c.checks.map((g) => /^(attach|check)/i.test(g.label)
      ? `<h3 class="gl">${esc(g.label)}</h3><ul class="ticks">${g.lines.map((l) => /^To confirm:/.test(l)
        ? `<li class="tbc">${esc(l)}</li>`
        : `<li><label><input type="checkbox" data-gate="${k++}" /><span>${esc(l.replace(/\s+Required$/, ""))}${/\sRequired$/.test(l) ? ` <span class="req">Required</span>` : ""}</span></label></li>`).join("")}</ul>`
      : `<h3 class="gl">${esc(g.label)}</h3><ul class="info">${g.lines.map((l) => `<li${/^To confirm:/.test(l) ? ' class="tbc"' : ""}>${esc(l)}</li>`).join("")}</ul>`).join("")}
    <p class="ok" id="gateok" hidden>${icon("check")}All checked. Submit it in Oracle, then tell us if the steps worked.</p>
  </section>`;
}
function wireGate() {
  const boxes = [...$main.querySelectorAll("[data-gate]")];
  const ok = document.getElementById("gateok");
  if (!ok) return;
  $main.querySelector(".gate").addEventListener("change", () => { ok.hidden = !boxes.every((x) => x.checked); });
}

// ── Start on Oracle: find the step that fits the Oracle screen, then go step by step from there ──
async function renderGo(slug) {
  const c = pack.courses[slug];
  if (!c) { location.replace("#/"); return; }
  $main.innerHTML = `<div class="page"><p class="muted">${icon("screen", 16)} Finding where you are in Oracle…</p></div>`;
  viaOracle = slug;
  const n = await screenGuide.startStep(followSteps(c), slug);
  if (location.hash === `#/go/${slug}`) location.replace(`#/s/${slug}/${n}`);
}

// ── Step by step: one step at a time, with its screenshot ─────────────────────
// Where you are is kept on this computer only (chrome.storage.local), so you can pick up where you left off.

function renderStepper(slug, n) {
  const c = pack.courses[slug];
  if (!c) { location.hash = "#/"; return; }
  remember(slug);
  const walk = followSteps(c);
  const total = walk.length, hasGate = c.checks?.length > 0;
  const last = total + (hasGate ? 1 : 0) + 1; // the steps, then Before you submit, then Done
  n = Math.min(Math.max(1, n || 1), last);
  const go = (i) => `#/s/${esc(slug)}/${i}`;
  const pct = Math.round(Math.min(n, total) / total * 100);
  const isStep = n <= total, isGate = hasGate && n === total + 1, isDone = n === last;
  const s = isStep ? walk[n - 1] : null;
  $main.innerHTML = `
    <div class="page stepper">
      <nav class="crumbs"><a class="link back" href="#/p/${esc(slug)}">${icon("back")}${esc(c.title)}</a></nav>
      <div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${Math.min(n, total)}" aria-label="Progress"><span style="width:${isStep ? pct : 100}%"></span></div>
      <p class="eyebrow">${isStep ? `Step ${n} of ${total}` : isGate ? "Before you submit" : "Done"}</p>
      ${isStep ? `
        ${stepHtml(instruct(s, known()), esc, `Question: ${c.title}, step ${n}`)}
        ${s.d && s.d !== s.t ? `<details class="more"><summary>More from HCM Academy</summary><p class="std">${esc(s.t)} ${esc(s.d)}</p></details>` : ""}
        ${screenGuide.whereBlock()}
        ${s.img ? `<a class="shot big" href="${esc(s.img)}" target="_blank" rel="noopener" title="Open full size in a new tab"><img src="${esc(s.img)}" alt="${esc(s.alt || `Screenshot for step ${n}`)}" /><span class="zoom">Open full size${icon("ext", 12)}</span></a>
        <p class="fine muted">Training simulation with fictional names; your Oracle screen may differ slightly.</p>` : ""}`
      : isGate ? `<h1 class="sttl">Check before you submit.</h1>${screenGuide.whereBlock()}${gate(c).replace(/<h2 [^>]*>[\s\S]*?<\/h2>/, "")}`
      : `<h1 class="sttl">That's every step.</h1><p class="std">Submit it in Oracle, then track it in <b>Created by Me</b> until it's approved.</p>${screenGuide.whereBlock()}${feedback()}`}
      <div class="stnav">
        ${n > 1 ? `<a class="btn ghost" href="${go(n - 1)}">${icon("back")}Back</a>` : `<a class="btn ghost" href="#/p/${esc(slug)}">${icon("back")}Overview</a>`}
        ${isDone ? `<a class="btn primary" href="#/p/${esc(slug)}">Back to the process</a>` : `<a class="btn primary" href="${go(n + 1)}">${n === total ? (hasGate ? "Before you submit" : "Finish") : isGate ? "I've checked these" : "Next step"}${icon("next")}</a>`}
      </div>
      ${isStep ? `<p class="fine muted center">Use the ← → keys to move between steps.</p>` : ""}
    </div>`;
  // Anonymous counts: a run starts, the furthest step reached, and finishing (with minutes taken).
  if (!run.cur || run.cur.slug !== slug || run.cur.done) {
    run.cur = { r: rid(), slug, at: Date.now(), max: 0, done: false };
    track({ t: "start", p: slug, r: run.cur.r, n, via: viaOracle === slug ? "oracle" : "panel" });
    viaOracle = null;
  }
  if (isStep && n > run.cur.max) { run.cur.max = n; track({ t: "step", p: slug, r: run.cur.r, n, s: s.t }); }
  if (isDone) { run.cur.done = true; track({ t: "finish", p: slug, r: run.cur.r, v: (Date.now() - run.cur.at) / 60000 }); }
  $main.querySelector(".dcontact a")?.addEventListener("click", () => track({ t: "contact", p: slug, n, team: instruct(s, known()).contact?.name }));
  if (isDone) screenGuide.wireWhere({ t: "Done" }, n, { slug, total, done: true, quiz: screenGuide.quizFor(walk) });
  else if (isStep || isGate) screenGuide.wireWhere(s ?? { t: "Before you submit" }, n, {
    slug, total, hasGate, gate: isGate, next: isStep ? walk[n] ?? null : null, walk,
    checks: (c.checks ?? []).find((g) => g.label === "Check")?.lines ?? [],
  });
  else screenGuide.clearRing();
  if (isGate) wireGate();
  if (isDone) wireFeedback(c);
  chrome.storage.local.get("progress").then(({ progress = {} }) => {
    if (isDone) delete progress[slug]; else progress[slug] = Math.min(n, total);
    chrome.storage.local.set({ progress });
  });
  $main.scrollTop = 0;
}
document.addEventListener("keydown", (e) => {
  const m = /^#\/s\/([a-z0-9-]+)\/(\d+)/.exec(location.hash);
  if (!m || (e.target instanceof Element && e.target.closest("input, textarea, select"))) return;
  const n = Number(m[2]), c = pack?.courses[m[1]];
  if (!c) return;
  const last = followSteps(c).length + (c.checks?.length ? 1 : 0) + 1;
  if (e.key === "ArrowRight" && n < last) location.hash = `#/s/${m[1]}/${n + 1}`;
  if (e.key === "ArrowLeft" && n > 1) location.hash = `#/s/${m[1]}/${n - 1}`;
});

// ── What happened? Two quick questions to the right process ───────────────────

function renderStart(path) {
  const idx = path.split("/").filter(Boolean).map(Number);
  if (!guide.start) { location.hash = "#/"; return; }
  let node = guide.start, choice = null;
  const trail = [];
  for (const i of idx) {
    choice = node.choices?.[i];
    if (!choice) { location.hash = "#/start"; return; }
    trail.push(choice.label);
    if (choice.next) { node = choice.next; choice = null; } else break;
  }
  const up = idx.length ? `#/start${idx.slice(0, -1).map((i) => `/${i}`).join("")}` : "#/";
  const here = `#/start${idx.map((i) => `/${i}`).join("")}`;
  const live = (ch) => ch.go ? ch.go.some((s) => pack.courses[s]) : ch.next.choices.some(live);
  if (choice?.go) {
    const found = choice.go.map((s) => pack.courses[s]).filter(Boolean);
    if (found[0] && lastNotSure !== location.hash) { lastNotSure = location.hash; track({ t: "notsure", p: found[0].slug }); }
    $main.innerHTML = `
      <div class="page start">
        <a class="link back" href="${up}">${icon("back")}Back</a>
        <p class="eyebrow">${esc(trail.join(" · "))}</p>
        <h1 class="display small">Start <em>here</em>.</h1>
        <ul class="rows">${found.slice(0, 1).map(row).join("")}</ul>
        ${found.length > 1 ? `<h2 class="eyebrow">Also useful</h2><ul class="rows">${found.slice(1).map(row).join("")}</ul>` : ""}
        <p class="muted small">Not quite it? <a class="link" href="#/ask">Ask a question</a> or <a class="link" href="#/">search all processes</a>.</p>
      </div>`;
  } else {
    $main.innerHTML = `
      <div class="page start">
        <a class="link back" href="${up}">${icon("back")}${idx.length ? "Back" : "Home"}</a>
        ${trail.length ? `<p class="eyebrow">${esc(trail.join(" · "))}</p>` : `<p class="eyebrow">Not sure which process?</p>`}
        <h1 class="display small">${esc(node.q)}</h1>
        <ul class="rows">${node.choices.map((ch, i) => live(ch) ? `<li><a class="row" href="${here}/${i}"><span class="rt"><span class="tt">${esc(ch.label)}</span></span>${icon("next")}</a></li>` : "").join("")}</ul>
        <p class="muted small">None of these? <a class="link" href="#/ask">Ask a question</a>.</p>
      </div>`;
  }
  $main.scrollTop = 0;
}

function recordPart(c) {
  const r = c.record;
  if (!r || !(r.owner || r.version || r.changes?.length)) return "";
  const row = (k, v) => v ? `<div><dt>${k}</dt><dd>${esc(v.text)}${v.note ? `<span>${esc(v.note)}</span>` : ""}</dd></div>` : "";
  return `<dl class="recl">${row("Owner", r.owner)}${row("Version", r.version)}${row("Review", r.review)}</dl>
    ${r.changes?.length ? `<details class="chg"><summary>What changed <span class="muted">· ${r.changes.length} ${r.changes.length === 1 ? "change" : "changes"}</span></summary><ul>${r.changes.map((x) => `<li><b>${esc(x.date)}</b>${esc(x.text)}</li>`).join("")}</ul></details>` : ""}
    <p class="muted small">Something out of date? Tell us below with <b>Did these steps work?</b></p>`;
}

function quickRef(c, where) {
  const ts = (c.tables ?? []).filter((t) => (t.where ?? "steps") === where);
  if (!ts.length) return "";
  return ts.map((t) => `
    <section class="reftable">
      ${t.caption ? `<h3>${esc(t.caption.replace(/\s*\(draft\)$/i, ""))}</h3>` : ""}
      <ul>${t.rows.map((r) => `<li>${r[0] ? `<b>${esc(r[0])}</b>` : ""}${r.slice(1).map((v, i) => v ? `<p>${t.head[i + 1] ? `<span>${esc(t.head[i + 1])}</span>` : ""}${esc(v)}</p>` : "").join("")}</li>`).join("")}</ul>
    </section>`).join("");
}

function video(c) {
  if (!c.video) return "";
  const v = c.video;
  const frame = v.kind === "file"
    ? `<video controls preload="metadata" src="${esc(v.src)}" title="${esc(v.title)}"></video>`
    : `<iframe src="${esc(v.src)}" title="Video: ${esc(v.title)}" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
  return `<figure class="video" id="video"><div class="frame">${frame}</div>
    <figcaption>Training simulation with fictional names; Vanderbilt's screens may differ slightly. <a href="${esc(c.url)}#intro" target="_blank" rel="noopener">Not playing? Watch in HCM Academy</a></figcaption></figure>`;
}

// ── "Did these steps work?" ───────────────────────────────────────────────────

function feedback() {
  return `<section class="feedback" id="fb" aria-labelledby="fbh">
    <h2 id="fbh" class="fbh">How well did these steps guide you?</h2>
    <div class="fbacts stars" role="radiogroup" aria-label="Rate these steps, 1 to 5 stars">
      ${[1, 2, 3, 4, 5].map((v) => `<button type="button" class="star" role="radio" aria-checked="false" data-fb="${v}" aria-label="${v} star${v > 1 ? "s" : ""}">★</button>`).join("")}
    </div>
    <p class="fine muted">Ratings are anonymous: HCM Coach sends the process and the stars, never your name.</p>
    <div class="fbout" id="fbout" role="status" aria-live="polite"></div>
  </section>`;
}

/** A new message in Outlook (Vanderbilt's Microsoft 365 mail, in a browser tab), never the computer's default mail app. */
const outlook = (subject, body = "") =>
  `https://outlook.office.com/mail/deeplink/compose?to=${encodeURIComponent(ISSUE_TO)}&subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ""}`;

function issueEmail(c) {
  return outlook(ISSUE_SUBJECT, [
    `Process: ${c.title}`,
    `Area: ${c.crumb}`,
    `HCM Academy page: ${c.url}`,
    `Content updated: ${c.updated || "not shown"}`,
    `HCM Coach version: ${VERSION}`,
    "",
    "Which step didn't work (step number)?",
    "",
    "What happened, or what did you see in Oracle instead?",
    "",
  ].join("\n"));
}

function wireFeedback(c) {
  const out = document.getElementById("fbout");
  // One random id for this rating screen: changing your mind here replaces the rating. It isn't kept or reused.
  const rid = crypto.randomUUID().replace(/-/g, "");
  const send = (stars) => fetch(`${SERVER}/api/ratings`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: rid, process: c.slug, stars, version: chrome.runtime.getManifest().version }) }).catch(() => {});
  const show = (v) => document.querySelectorAll(".stars .star").forEach((s) => { const on = Number(s.dataset.fb) <= v; s.classList.toggle("on", on); s.setAttribute("aria-checked", String(Number(s.dataset.fb) === v)); });
  chrome.storage.local.get("ratings").then(({ ratings = {} }) => {
    const r = ratings[c.slug];
    if (r && !out.innerHTML) { show(r.stars); out.innerHTML = `<p class="ok">${icon("check")}You rated this ${r.stars} of 5 on ${esc(new Date(r.at).toLocaleDateString())}.</p>`; }
  });
  document.querySelector(".fbacts").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-fb]");
    if (!b) return;
    const stars = Number(b.dataset.fb);
    const { ratings = {} } = await chrome.storage.local.get("ratings");
    ratings[c.slug] = { stars, at: new Date().toISOString() };
    await chrome.storage.local.set({ ratings });
    show(stars); send(stars); named({ event: "rating", process: c.slug, stars });
    if (stars >= 4) { out.innerHTML = `<p class="ok">${icon("check")}Thanks: ${stars} of 5.</p>`; return; }
    out.innerHTML = `<p>Thanks: ${stars} of 5. What got in the way? <button type="button" class="link" id="fbtell">Tell us in an email</button></p>`;
    document.getElementById("fbtell").addEventListener("click", () => {
    const url = issueEmail(c);
    window.open(url, "_blank", "noopener");
    out.innerHTML = `<div class="issue">
      <p><b>A new Outlook email to ${ISSUE_TO} is open</b> in a new tab, subject “${ISSUE_SUBJECT}”, with this process filled in. Add the step that didn't work and what you saw, then send it.</p>
      <p class="muted">Outlook asks you to sign in? Use your Vanderbilt account. Tab didn't open? <a href="${esc(url)}" target="_blank" rel="noopener">Open the Outlook email</a>.</p>
    </div>`;
    });
  });
}

// ── Ask ───────────────────────────────────────────────────────────────────────

async function renderAsk(params) {
  const from = params.get("from");
  const fromCourse = from ? pack.courses[from] : null;
  const { askCode = "" } = await chrome.storage.local.get("askCode");
  if (!askCode) {
    $main.innerHTML = `
      <div class="page">
        <a class="link back" href="${fromCourse ? `#/p/${esc(from)}` : "#/"}">${icon("back")}Back</a>
        <h1 class="display small">Ask a <em>question</em>.</h1>
        <p>Ask answers only from the HCM Academy processes in HCM Coach, and names the process it used.</p>
        <form class="codeform" id="codeform">
          <label for="code" class="label">Access code</label>
          <p class="muted small">You only enter this once. HCM Academy gave it to you.</p>
          <input id="code" type="password" autocomplete="off" required />
          <button class="btn primary block" type="submit">Continue</button>
          <p class="err" id="codeerr" role="alert"></p>
        </form>
      </div>`;
    document.getElementById("codeform").addEventListener("submit", async (e) => {
      e.preventDefault();
      const code = document.getElementById("code").value.trim();
      if (!code) return;
      await chrome.storage.local.set({ askCode: code });
      renderAsk(params);
    });
    document.getElementById("code").focus();
    return;
  }

  $main.innerHTML = `
    <div class="page ask">
      <a class="link back" href="${fromCourse ? `#/p/${esc(from)}` : "#/"}">${icon("back")}${fromCourse ? esc(fromCourse.title) : "Home"}</a>
      <h1 class="display small">Ask a <em>question</em>.</h1>
      <p class="muted">Answers come only from the HCM Academy processes${fromCourse ? `, starting with <b>${esc(fromCourse.title)}</b>` : ""}. If it isn't there, Ask will say so.</p>
      <div class="thread" id="thread" aria-live="polite"></div>
      <form class="askform" id="askform">
        <label for="askq" class="sr">Your question</label>
        <textarea id="askq" rows="2" maxlength="600" placeholder="e.g. What do I attach for a reclassification?" required></textarea>
        <button class="btn primary" type="submit" aria-label="Send">${icon("send")}</button>
      </form>
      <p class="fine muted">Don't type names, IDs or other personal details. <button type="button" class="link" id="forget">Change access code</button></p>
    </div>`;
  const thread = document.getElementById("thread");
  const input = document.getElementById("askq");
  const draw = () => {
    thread.innerHTML = chat.turns.map((t) => t.role === "user"
      ? `<div class="msg me">${esc(t.text)}</div>`
      : `<div class="msg bot${t.found === false ? " miss" : ""}${t.error ? " err" : ""}"><p>${esc(t.text)}</p>${t.sources?.length ? `<p class="src">From: ${t.sources.map((s) => `<a href="#/p/${esc(s.slug)}">${esc(s.title)}</a>`).join(", ")}</p>` : ""}${t.found === false && !t.error ? `<p class="src"><a href="${esc(outlook(ISSUE_SUBJECT))}" target="_blank" rel="noopener">Email ${ISSUE_TO} in Outlook</a></p>` : ""}</div>`).join("")
      + (chat.busy ? `<div class="msg bot typing" aria-label="Looking it up">Looking it up…</div>` : "");
    $main.scrollTop = $main.scrollHeight;
  };
  const send = async (text) => {
    if (!text || chat.busy) return;
    chat.turns.push({ role: "user", text });
    chat.busy = true; draw();
    try {
      const res = await fetch(`${SERVER}/api/coach`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-hcm-coach-code": askCode },
        body: JSON.stringify({ action: "academy", text, slug: from || undefined, history: chat.turns.slice(0, -1).slice(-6).map(({ role, text }) => ({ role, text })) }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) { await chrome.storage.local.remove("askCode"); chat.turns.push({ role: "assistant", error: true, text: "That access code isn't right. Enter it again." }); chat.busy = false; draw(); setTimeout(() => renderAsk(params), 1500); return; }
      if (!res.ok) chat.turns.push({ role: "assistant", error: true, text: res.status === 400 ? "Ask isn't available yet. Try again later, or browse the processes." : data.error || "Ask couldn't answer. Try again." });
      else chat.turns.push({ role: "assistant", text: data.text, found: data.found, sources: data.sources ?? [] });
    } catch {
      chat.turns.push({ role: "assistant", error: true, text: "Couldn't reach Ask. Check your connection and try again." });
    }
    chat.busy = false; draw();
  };
  document.getElementById("askform").addEventListener("submit", (e) => { e.preventDefault(); const t = input.value.trim(); input.value = ""; send(t); });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); document.getElementById("askform").requestSubmit(); } });
  document.getElementById("forget").addEventListener("click", async () => { await chrome.storage.local.remove("askCode"); renderAsk(params); });
  draw();
  input.focus();
  const q = params.get("q");
  if (q && !chat.turns.some((t) => t.text === q)) send(q);
}

// ── Routing ───────────────────────────────────────────────────────────────────

let lastHash = "";
function render() {
  const h = location.hash || "#/";
  const prev = lastHash; lastHash = h;
  let m;
  // On Oracle with the screen guide on, picking a process starts it on the Oracle screen.
  // (Coming back from its steps still opens the overview.)
  if ((m = /^#\/p\/([a-z0-9-]+)$/.exec(h)) && screenGuide.isLive() && !prev.startsWith(`#/s/${m[1]}/`) && !prev.startsWith(`#/go/${m[1]}`)) {
    location.replace(`#/go/${m[1]}`); return;
  }
  screenGuide.context(/^#\/(?:p|s|go)\/([a-z0-9-]+)/.exec(h)?.[1] ?? null);
  if ((m = /^#\/go\/([a-z0-9-]+)/.exec(h))) return renderGo(m[1]);
  if (/^#\/screen/.test(h)) return screenGuide.renderPage($main);
  if (/^#\/profile/.test(h)) return renderProfile($main, { esc, icon, first: false, done: () => { location.hash = "#/screen"; } });
  if (h === "#/" || h === "#" || h === "") { if (profile === null) return renderProfile($main, { esc, icon, first: true, done: async () => { profile = await getProfile(); render(); } }); }
  if ((m = /^#\/s\/([a-z0-9-]+)\/(\d+)/.exec(h))) return renderStepper(m[1], Number(m[2]));
  if ((m = /^#\/start((?:\/\d+)*)/.exec(h))) return renderStart(m[1]);
  if ((m = /^#\/p\/([a-z0-9-]+)/.exec(h))) return renderProcess(m[1]);
  if ((m = /^#\/t\/([a-z0-9-]+)/.exec(h))) return renderTopic(m[1]);
  if (/^#\/updates/.test(h)) return renderUpdates();
  if (/^#\/ask/.test(h)) return renderAsk(new URLSearchParams(h.split("?")[1] || ""));
  return renderHome();
}
window.addEventListener("hashchange", () => { render(); $main.focus({ preventScroll: true }); });
$refresh.addEventListener("click", () => { refreshUpdates(); refreshGuide(); screenGuide.refreshScreens(); refresh(true); });
document.querySelector(".home").addEventListener("click", () => { query = ""; });

[pack, updates, guide] = await Promise.all([loadPack(), loadUpdates(), loadGuide()]);
await screenGuide.init({ pack: () => pack, esc, icon });
openedToday();
setTitles((slug) => pack?.courses?.[slug]?.title ?? slug);
let profile = await getProfile(); // null until they answer (save or skip) on first launch
setStatus();
render();
refresh();
refreshUpdates();
refreshGuide();
