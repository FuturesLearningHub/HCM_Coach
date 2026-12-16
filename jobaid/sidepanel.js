// HCM Job Aid side panel: HCM Academy processes with the video, steps and screenshots, and Ask.
// Content comes from the live HCM Academy site (lib/parse.js), cached in chrome.storage.local.
// The bundled content.json is used on first open and whenever the site cannot be reached.
import { buildPack, ACADEMY } from "./lib/parse.js";

const SERVER = "https://hcm-coach.vercel.app";
const ISSUE_TO = "pcb@vanderbilt.edu";
const ISSUE_SUBJECT = "HCM Process Issue";
const REFRESH_AFTER = 6 * 60 * 60 * 1000; // look for new content at most every 6 hours
const VERSION = chrome.runtime.getManifest().version;

const $main = document.getElementById("main");
const $status = document.getElementById("status");
const $refresh = document.getElementById("refresh");

let pack = null;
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

// ── Search ────────────────────────────────────────────────────────────────────

const words = (s) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
function search(q) {
  const ws = words(q);
  if (!ws.length) return [];
  return Object.values(pack.courses).map((c) => {
    const title = c.title.toLowerCase(), use = (c.use || "").toLowerCase();
    const body = [c.headline, c.crumb, ...c.steps.map((s) => `${s.t} ${s.d}`), ...c.watch].join(" ").toLowerCase();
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
        <a class="askbtn" href="#/ask">${icon("ask", 22)}<span><b>Ask a question</b><span>Answers from the HCM Academy processes</span></span>${icon("next")}</a>
        ${recentCourses.length ? `<h2 class="eyebrow">${icon("clock", 13)}Recently opened</h2><ul class="rows compact">${recentCourses.map((c) => `<li><a class="row" href="#/p/${esc(c.slug)}"><span class="rt"><span class="tt">${esc(c.title)}</span></span>${icon("next")}</a></li>`).join("")}</ul>` : ""}
        <h2 class="eyebrow">Browse by topic</h2>
        <ul class="tiles">${pack.topics.map((t) => `<li><a class="tile" href="#/t/${esc(t.id)}">${icon(topicIcon(t), 26)}<span class="tn">${esc(t.short)}</span><span class="tc">${countIn(t)} processes</span></a></li>`).join("")}</ul>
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
  $main.innerHTML = `
    <article class="page process">
      <nav class="crumbs"><a class="link back" href="#/">${icon("back")}Home</a>${topic ? `<span aria-hidden="true">/</span><a class="link back" href="#/t/${esc(topic.id)}">${esc(topic.short)}</a>` : ""}</nav>
      <h1 class="display small">${esc(c.title)}</h1>
      ${c.use ? `<p class="use"><b>Use when</b>${esc(c.use)}</p>` : ""}
      <nav class="jump" aria-label="On this page">
        ${c.video ? `<a href="#video" data-jump>${icon("play", 12)}Video</a>` : ""}<a href="#steps" data-jump>${c.steps.length} steps</a>${c.checks.length ? `<a href="#before" data-jump>Before you submit</a>` : ""}<a href="#fb" data-jump>Did it work?</a>
      </nav>
      ${video(c)}
      ${c.about.length ? `<div class="about">${c.about.map((p) => `<p>${esc(p)}</p>`).join("")}</div>` : ""}

      <h2 class="eyebrow rule" id="steps">Step by step</h2>
      <ol class="steps">${c.steps.map((s, i) => `
        <li class="step">
          <h3><span class="n">${i + 1}</span><span>${esc(s.t)}</span></h3>
          ${s.d && s.d !== s.t ? `<p>${esc(s.d)}</p>` : ""}
          ${s.img ? `<a class="shot" href="${esc(s.img)}" target="_blank" rel="noopener" title="Open full size in a new tab"><img src="${esc(s.img)}" alt="${esc(s.alt || `Screenshot for step ${i + 1}`)}" loading="lazy" /><span class="zoom">Open full size${icon("ext", 12)}</span></a>` : ""}
        </li>`).join("")}
      </ol>

      ${c.checks.length ? `<section class="box" id="before"><h2 class="boxh">${icon("check")}Before you submit</h2>${c.checks.map((k) => `<h3>${esc(k.label)}</h3><ul>${k.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`).join("")}</section>` : ""}
      ${c.watch.length ? `<section class="box warn"><h2 class="boxh">${icon("warn")}Watch-outs</h2><ul>${c.watch.map((w) => `<li>${esc(w)}</li>`).join("")}</ul></section>` : ""}
      ${c.docs.length ? `<section class="docs"><h2 class="boxh">${icon("book")}Official documentation</h2><ul>${c.docs.map((d) => `<li><a href="${esc(d.href)}" target="_blank" rel="noopener">${esc(d.label)}${icon("ext", 12)}</a></li>`).join("")}</ul></section>` : ""}

      ${feedback()}

      <a class="askbtn small" href="#/ask?from=${esc(c.slug)}">${icon("ask", 20)}<span><b>Ask about this process</b></span>${icon("next")}</a>
      <a class="btn ghost block" href="${esc(c.url)}" target="_blank" rel="noopener">Open the full course in HCM Academy${icon("ext", 14)}</a>
      <p class="meta">${[c.owner && `Owner: ${esc(c.owner)}`, c.updated && `Updated ${esc(c.updated)}`].filter(Boolean).join(" · ")}</p>
    </article>`;
  $main.querySelectorAll("[data-jump]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); document.getElementById(a.getAttribute("href").slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" }); }));
  wireFeedback(c);
  $main.scrollTop = 0;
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

function issueEmail(c) {
  const body = [
    `Process: ${c.title}`,
    `Area: ${c.crumb}`,
    `HCM Academy page: ${c.url}`,
    `Content updated: ${c.updated || "not shown"}`,
    `HCM Job Aid version: ${VERSION}`,
    "",
    "Which step didn't work (step number)?",
    "",
    "What happened, or what did you see in Oracle instead?",
    "",
  ].join("\r\n");
  const q = `subject=${encodeURIComponent(ISSUE_SUBJECT)}&body=${encodeURIComponent(body)}`;
  return { mailto: `mailto:${ISSUE_TO}?${q}`, web: `https://outlook.office.com/mail/deeplink/compose?to=${encodeURIComponent(ISSUE_TO)}&${q}` };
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
    const mail = issueEmail(c);
    const a = document.createElement("a"); // opens the computer's email app (Outlook at Vanderbilt) with the message filled in
    a.href = mail.mailto;
    a.click();
    out.innerHTML = `<div class="issue">
      <p><b>An Outlook email to ${ISSUE_TO} is opening</b>, subject “${ISSUE_SUBJECT}”, with this process filled in. Add the step that didn't work and what you saw, then send it.</p>
      <p class="muted">Nothing opened? <a href="${esc(mail.web)}" target="_blank" rel="noopener">Use Outlook on the web</a> or <a href="${esc(mail.mailto)}">try again</a>.</p>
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
        <p>Ask answers only from the HCM Academy processes in this job aid, and names the process it used.</p>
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
      : `<div class="msg bot${t.found === false ? " miss" : ""}${t.error ? " err" : ""}"><p>${esc(t.text)}</p>${t.sources?.length ? `<p class="src">From: ${t.sources.map((s) => `<a href="#/p/${esc(s.slug)}">${esc(s.title)}</a>`).join(", ")}</p>` : ""}${t.found === false && !t.error ? `<p class="src"><a href="mailto:${ISSUE_TO}?subject=${encodeURIComponent(ISSUE_SUBJECT)}">Email ${ISSUE_TO}</a></p>` : ""}</div>`).join("")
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
        body: JSON.stringify({ action: "jobaid", text, slug: from || undefined, history: chat.turns.slice(0, -1).slice(-6).map(({ role, text }) => ({ role, text })) }),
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
  if (/^#\/ask/.test(h)) return renderAsk(new URLSearchParams(h.split("?")[1] || ""));
  return renderHome();
}
window.addEventListener("hashchange", () => { render(); $main.focus({ preventScroll: true }); });
$refresh.addEventListener("click", () => refresh(true));
document.querySelector(".home").addEventListener("click", () => { query = ""; });

pack = await loadPack();
setStatus();
render();
refresh();
