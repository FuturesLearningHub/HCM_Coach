// HCM Coach side panel: HCM Academy processes with the video, steps and screenshots, and Ask.
// Content comes from the live HCM Academy site (lib/parse.js), cached in chrome.storage.local.
// The bundled content.json is used on first open and whenever the site cannot be reached.
import { buildPack, ACADEMY } from "./lib/parse.js";

const SERVER = "https://hcm-coach.vercel.app";
const UPDATES_URL = `${SERVER}/coach-updates.json`; // HCM Updates: message board, FAQs, things to remember
const ISSUE_TO = "pcb@vanderbilt.edu";
const ISSUE_SUBJECT = "HCM Process Issue";
const REFRESH_AFTER = 6 * 60 * 60 * 1000; // look for new content at most every 6 hours
const VERSION = chrome.runtime.getManifest().version;

const $main = document.getElementById("main");
const $status = document.getElementById("status");
const $refresh = document.getElementById("refresh");

let pack = null;
let updates = null;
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
  $status.textContent = d ? `From HCM Academy · ${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "";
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
function search(q) {
  const ws = words(q);
  if (!ws.length) return [];
  return Object.values(pack.courses).map((c) => {
    const title = c.title.toLowerCase(), use = (c.use || "").toLowerCase();
    const body = [c.headline, c.crumb, ...c.steps.map((s) => `${s.t} ${s.d}`), ...c.watch, ...(c.tables ?? []).flatMap((t) => [t.caption, ...t.rows.flat()])].join(" ").toLowerCase();
    let score = 0;
    for (const w of ws) {
      if (title.includes(w)) score += 10; else if (use.includes(w)) score += 4; else if (body.includes(w)) score += 1; else return null;
    }
    return { c, score };
  }).filter(Boolean).sort((a, b) => b.score - a.score).map((x) => x.c);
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
  const { recent = [] } = await chrome.storage.local.get("recent");
  const recentCourses = recent.map((s) => pack.courses[s]).filter(Boolean);
  $main.innerHTML = `
    <div class="page home">
      <h1 class="display">What do you <em>need to do</em>?</h1>
      <label class="search big">${icon("search", 20)}<span class="sr">Search all processes</span>
        <input id="q" type="search" placeholder="Search: rehire, reclass, costing…" value="${esc(query)}" autocomplete="off" enterkeyhint="search" /></label>
      <div id="results"></div>
      <div id="browse">
        ${posts()[0] ? `<a class="news" href="#/updates">${icon("updates", 20)}<span><span class="lbl">HCM Updates · ${esc(fmtDate(posts()[0].date))}</span><b>${esc(posts()[0].title)}</b></span>${icon("next")}</a>` : ""}
        <a class="askbtn" href="#/ask">${icon("ask", 22)}<span><b>Ask a question</b><span>Answers from the HCM Academy processes</span></span>${icon("next")}</a>
        ${recentCourses.length ? `<h2 class="eyebrow">${icon("clock", 13)}Recently opened</h2><ul class="rows compact">${recentCourses.map((c) => `<li><a class="row" href="#/p/${esc(c.slug)}"><span class="rt"><span class="tt">${esc(c.title)}</span></span>${icon("next")}</a></li>`).join("")}</ul>` : ""}
        <h2 class="eyebrow">Browse by topic</h2>
        <ul class="tiles"><li><a class="tile hl" href="#/updates">${icon("updates", 26)}<span class="tn">HCM Updates</span><span class="tc">News, FAQs, reminders</span></a></li>${pack.topics.map((t) => `<li><a class="tile" href="#/t/${esc(t.id)}">${icon(topicIcon(t), 26)}<span class="tn">${esc(t.short)}</span><span class="tc">${countIn(t)} processes</span></a></li>`).join("")}</ul>
      </div>
    </div>`;
  const q = document.getElementById("q");
  const show = () => {
    query = q.value;
    const results = document.getElementById("results"), browse = document.getElementById("browse");
    if (!query.trim()) { results.innerHTML = ""; browse.hidden = false; return; }
    const found = search(query);
    browse.hidden = true;
    results.innerHTML = found.length
      ? `<p class="count" role="status">${found.length} ${found.length === 1 ? "process" : "processes"}</p><ul class="rows">${found.map(row).join("")}</ul>`
      : `<div class="none" role="status"><p>No process matches “${esc(query)}”.</p><a class="btn primary block" href="#/ask?q=${encodeURIComponent(query)}">${icon("ask")}Ask instead</a><button type="button" class="link" id="clear">Clear search</button></div>`;
    document.getElementById("clear")?.addEventListener("click", () => { q.value = ""; show(); q.focus(); });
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
  // HCM Academy's sections, in its order, with its labels (the pre-assessment gate is left out).
  const S = Object.fromEntries((c.sections ?? []).map((x) => [x.id, x]));
  const SHORT = { intro: "Intro", steps: "Walk through", check: "Knowledge check", jobaid: "Job aid", record: "Course record" };
  const label = (id) => (S[id]?.num || SHORT[id]).replace(/^\d+\s*·\s*/, "");
  const heading = (id, fallback) => {
    const x = S[id] ?? { num: "", title: fallback, em: "" };
    const t = esc(x.title), em = x.em && x.title.includes(x.em) ? t.replace(esc(x.em), `<em>${esc(x.em)}</em>`) : t;
    return `<header class="sech" id="s-${id}">${x.num ? `<p class="num">${esc(x.num)}</p>` : ""}<h2 class="display small">${em}</h2></header>`;
  };
  const walk = c.walk?.length ? c.walk : c.steps;
  const ref = (where) => quickRef(c, where);
  const parts = [
    ["intro", "When to use it.", `
      ${video(c)}
      ${c.about.length ? `<div class="about">${c.about.map((p) => `<p>${esc(p)}</p>`).join("")}</div>` : ""}
      ${c.use ? `<p class="use"><b>Use this when</b>${esc(c.use)}</p>` : ""}`],
    ["steps", "Step by step.", `
      ${c.walkLead ? `<p class="muted">${esc(c.walkLead)}</p>` : ""}
      <ol class="walk">${walk.map((s, i) => `<li><label><input type="checkbox" data-tick="${i}" /><span class="n">${i + 1}</span><span><b>${esc(s.t)}</b>${s.d && s.d !== s.t ? `<span>${esc(s.d)}</span>` : ""}</span></label></li>`).join("")}</ol>
      ${ref("steps")}
      ${c.checks.length ? `<section class="box" id="before"><h3 class="boxh">${icon("check")}Before you submit</h3>${c.beforeLead ? `<p class="muted small">${esc(c.beforeLead)}</p>` : ""}${c.checks.map((k) => `<h4>${esc(k.label)}</h4><ul>${k.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`).join("")}</section>` : ""}
      ${c.watch.length ? `<section class="box warn"><h3 class="boxh">${icon("warn")}Watch-outs</h3><ul>${c.watch.map((w) => `<li>${esc(w)}</li>`).join("")}</ul></section>` : ""}
      ${c.docs.length ? `<section class="docs"><h3 class="boxh">${icon("book")}Official documentation</h3><ul>${c.docs.map((d) => `<li><a href="${esc(d.href)}" target="_blank" rel="noopener">${esc(d.label)}${icon("ext", 12)}</a></li>`).join("")}</ul></section>` : ""}`],
    ["check", "Check your understanding.", c.quiz?.questions?.length ? `
      ${c.quiz.lead ? `<p class="muted">${esc(c.quiz.lead)}</p>` : ""}
      <div class="quiz">${c.quiz.questions.map((q, n) => `
        <fieldset data-q="${n}"><legend><span class="qn">Q${n + 1}</span>${esc(q.q)}</legend>
          ${q.options.map((o, i) => `<label><input type="radio" name="q${n}" value="${i}" />${esc(o)}</label>`).join("")}
          <p class="fbk" aria-live="polite"></p></fieldset>`).join("")}
        <p class="score" id="score" aria-live="polite"></p></div>` : ""],
    ["jobaid", "Keep it handy.", `
      ${c.handy?.lead ? `<p class="muted">${esc(c.handy.lead)}</p>` : ""}
      <a class="btn ghost block" href="${esc(c.url)}#jobaid" target="_blank" rel="noopener">Print the quick guide or job aid in HCM Academy${icon("ext", 14)}</a>
      ${c.handy?.title ? `<h3 class="jat">${esc(c.handy.title)}</h3>` : ""}
      ${c.handy?.note ? `<p class="muted small">${esc(c.handy.note)}</p>` : ""}
      <ol class="steps">${c.steps.map((s, i) => `
        <li class="step">
          <h3><span class="n">${i + 1}</span><span>${esc(s.t)}</span></h3>
          ${s.d && s.d !== s.t ? `<p>${esc(s.d)}</p>` : ""}
          ${s.img ? `<a class="shot" href="${esc(s.img)}" target="_blank" rel="noopener" title="Open full size in a new tab"><img src="${esc(s.img)}" alt="${esc(s.alt || `Screenshot for step ${i + 1}`)}" loading="lazy" /><span class="zoom">Open full size${icon("ext", 12)}</span></a>` : ""}
        </li>`).join("")}
      </ol>
      ${ref("jobaid")}`],
    ["record", "Owner and changes.", recordPart(c)],
  ].filter(([, , html]) => html.trim());

  $main.innerHTML = `
    <article class="page process">
      <nav class="crumbs"><a class="link back" href="#/">${icon("back")}Home</a>${topic ? `<span aria-hidden="true">/</span><a class="link back" href="#/t/${esc(topic.id)}">${esc(topic.short)}</a>` : ""}</nav>
      ${c.crumb ? `<p class="eyebrow">${esc(c.crumb.split("·")[0].trim())}</p>` : ""}
      <h1 class="display small">${esc(c.title)}</h1>
      <nav class="jump" aria-label="On this page">${parts.map(([id, f]) => `<a href="#s-${id}" data-jump>${esc(label(id))}</a>`).join("")}<a href="#fb" data-jump>Did it work?</a></nav>
      ${parts.map(([id, f, html]) => `<section class="sec">${heading(id, f)}${html}</section>`).join("")}
      ${feedback()}
      <a class="askbtn small" href="#/ask?from=${esc(c.slug)}">${icon("ask", 20)}<span><b>Ask about this process</b></span>${icon("next")}</a>
      <a class="btn ghost block" href="${esc(c.url)}" target="_blank" rel="noopener">Open the full course in HCM Academy${icon("ext", 14)}</a>
    </article>`;
  $main.querySelectorAll("[data-jump]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); const el = document.getElementById(a.getAttribute("href").slice(1)); el?.scrollIntoView({ behavior: "smooth", block: "start" }); setTimeout(() => el?.scrollIntoView({ block: "start" }), 900); }));
  wireQuiz(c);
  wireFeedback(c);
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

function wireQuiz(c) {
  const qs = c.quiz?.questions ?? [];
  const right = new Set();
  $main.querySelectorAll(".quiz fieldset").forEach((f) => f.addEventListener("change", (e) => {
    const n = Number(f.dataset.q), q = qs[n], ok = Number(e.target.value) === q.answer;
    const out = f.querySelector(".fbk");
    out.className = `fbk ${ok ? "good" : "bad"}`;
    out.textContent = ok ? `Right. ${q.why}` : `Not quite. ${q.hint || "Look back at the steps."}`;
    if (ok) right.add(n); else right.delete(n);
    const score = document.getElementById("score");
    score.textContent = right.size === qs.length ? `All ${qs.length} right.` : "";
  }));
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
    : `<iframe src="${esc(v.src)}" title="Video: ${esc(v.title)}" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
  return `<figure class="video" id="video"><div class="frame">${frame}</div>
    <figcaption>Training simulation with fictional names; Vanderbilt's screens may differ slightly. <a href="${esc(c.url)}#intro" target="_blank" rel="noopener">Not playing? Watch in HCM Academy</a></figcaption></figure>`;
}

// ── "Did these steps work?" ───────────────────────────────────────────────────

function feedback() {
  return `<section class="feedback" id="fb" aria-labelledby="fbh">
    <h2 id="fbh" class="fbh">Did these steps work?</h2>
    <p>Let us know so we can keep this guide right.</p>
    <div class="fbacts">
      <button type="button" class="btn primary" data-fb="yes">${icon("check")}Yes</button>
      <button type="button" class="btn ghost" data-fb="no">No</button>
    </div>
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
  chrome.storage.local.get("worked").then(({ worked = {} }) => {
    if (worked[c.slug] && !out.innerHTML) out.innerHTML = `<p class="ok">${icon("check")}You confirmed these steps worked on ${esc(new Date(worked[c.slug]).toLocaleDateString())}.</p>`;
  });
  document.querySelector(".fbacts").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-fb]");
    if (!b) return;
    if (b.dataset.fb === "yes") {
      const { worked = {} } = await chrome.storage.local.get("worked");
      worked[c.slug] = new Date().toISOString();
      await chrome.storage.local.set({ worked });
      out.innerHTML = `<p class="ok">${icon("check")}Thanks for confirming.</p>`;
      return;
    }
    const url = issueEmail(c);
    window.open(url, "_blank", "noopener");
    out.innerHTML = `<div class="issue">
      <p><b>A new Outlook email to ${ISSUE_TO} is open</b> in a new tab, subject “${ISSUE_SUBJECT}”, with this process filled in. Add the step that didn't work and what you saw, then send it.</p>
      <p class="muted">Outlook asks you to sign in? Use your Vanderbilt account. Tab didn't open? <a href="${esc(url)}" target="_blank" rel="noopener">Open the Outlook email</a>.</p>
    </div>`;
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

function render() {
  const h = location.hash || "#/";
  let m;
  if ((m = /^#\/p\/([a-z0-9-]+)/.exec(h))) return renderProcess(m[1]);
  if ((m = /^#\/t\/([a-z0-9-]+)/.exec(h))) return renderTopic(m[1]);
  if (/^#\/updates/.test(h)) return renderUpdates();
  if (/^#\/ask/.test(h)) return renderAsk(new URLSearchParams(h.split("?")[1] || ""));
  return renderHome();
}
window.addEventListener("hashchange", () => { render(); $main.focus({ preventScroll: true }); });
$refresh.addEventListener("click", () => { refreshUpdates(); refresh(true); });
document.querySelector(".home").addEventListener("click", () => { query = ""; });

[pack, updates] = await Promise.all([loadPack(), loadUpdates()]);
setStatus();
render();
refresh();
refreshUpdates();
