// HCM Coach 2.0 screen guide, side panel half. The page half is oracle.js.
//
// Off until the person turns on "Guide me on the Oracle screen" (Chrome then asks to allow the one Oracle site).
// When on: shows "You're on…" for the Oracle screen in this window, a tip when the person clicks into a field
// HCM Academy has a step for, and in step by step a gold ring and step card that follow each step on Oracle.
// Everything stays on this computer. Nothing here is sent anywhere.

const ORACLE = chrome.runtime.getManifest().optional_host_permissions ?? [];
const ORACLE_ORIGIN = ORACLE[0]?.replace(/\/\*$/, "") ?? "";
const SCREENS_URL = "https://hcm-coach.vercel.app/coach-screens.json"; // live Oracle screen names

let ctx; // { pack(), esc, icon, rerender() }
let enabled = false;     // switched on and Chrome granted the site
let screens = [];        // [{ id, name, match[], slugs[] }]
let tips = new Map();    // field label key → [{ slug, n, text }]
let tabId = null, onOracle = false, screen = null, focus = null, slugHere = null;
let where = null;        // { ask, phrases, found[], ringed, label, n }

export const key = (s) => String(s ?? "").replace(/\s+/g, " ").trim().replace(/^\*\s*/, "").replace(/\s*\*$/, "")
  .replace(/\s*\(?required\)?$/i, "").replace(/[:：]\s*$/, "").toLowerCase();

// ── Setup ─────────────────────────────────────────────────────────────────────

export async function init(c) {
  ctx = c;
  screens = await loadScreens();
  buildTips();
  await publishAllow();
  enabled = await isOn();
  chrome.runtime.onMessage.addListener(onMessage);
  chrome.tabs.onActivated.addListener(() => track());
  chrome.tabs.onUpdated.addListener((id, info) => { if (id === tabId && (info.url || info.status === "complete")) track(); });
  chrome.windows?.onFocusChanged?.addListener(() => track());
  chrome.permissions.onAdded.addListener(async () => { enabled = await isOn(); track(); });
  chrome.permissions.onRemoved.addListener(async () => { enabled = await isOn(); track(); });
  track();
  refreshScreens();
}

async function isOn() {
  if (!ORACLE.length) return false;
  const [{ screenGuide = false }, granted] = await Promise.all([chrome.storage.local.get("screenGuide"), chrome.permissions.contains({ origins: ORACLE })]);
  return screenGuide && granted;
}

const isStrs = (a) => Array.isArray(a) && a.every((x) => typeof x === "string");
const okScreens = (d) => d && Array.isArray(d.screens) && d.screens.every((s) => s && typeof s.id === "string" && typeof s.name === "string" && isStrs(s.match) && isStrs(s.slugs));

async function loadScreens() {
  const { screens: cached } = await chrome.storage.local.get("screens");
  if (okScreens(cached)) return cached.screens;
  return (await (await fetch(chrome.runtime.getURL("screens.json"))).json()).screens;
}
export async function refreshScreens() {
  try {
    const res = await fetch(SCREENS_URL, { cache: "no-cache", credentials: "omit" });
    if (!res.ok) return;
    const fresh = await res.json();
    if (!okScreens(fresh)) return;
    await chrome.storage.local.set({ screens: fresh });
    screens = fresh.screens;
    await publishAllow();
  } catch { /* keep the saved copy */ }
}

// Field tips come straight from the HCM Academy steps that name a field: "Recommended for Rehire: Yes. …"
// So a change in HCM Academy changes the tip, with no new install.
const NOT_FIELDS = /^(open|decide|check|track|after|before|when|then|if|note|tip|approval|configuration|details|new york|faculty|staff|hourly|paid hire|salaried|three-dot|info to include|change the fields|ask one question)/i;
export async function contentChanged() { if (!ctx) return; buildTips(); await publishAllow(); paint(); }

function buildTips() {
  tips = new Map();
  for (const c of Object.values(ctx.pack().courses)) {
    (c.walk?.length ? c.walk : c.steps).forEach((s, i) => {
      for (const m of String(s.t).matchAll(/(?:^|\.\s)([A-Z][A-Za-z'/-]*(?: [A-Za-z'/-]+){0,4}):\s/g)) {
        const label = m[1].trim();
        if (NOT_FIELDS.test(label) || label.split(" ").length > 5) continue;
        const k = key(label);
        if (!tips.has(k)) tips.set(k, []);
        tips.get(k).push({ label, slug: c.slug, n: i + 1, text: s.t });
      }
    });
  }
}

// The lists oracle.js compares the page with. Only items from these lists can come back from the page.
async function publishAllow() {
  await chrome.storage.local.set({ screenAllow: { screens: screens.map(({ id, match }) => ({ id, match })), labels: [...tips.values()].map((t) => t[0].label) } });
}

// ── Which tab is beside the panel ────────────────────────────────────────────

// Test build only (its name ends "(test build)"): automated tests open the panel as a page, so they name the Oracle tab.
const TEST_TAB = chrome.runtime.getManifest().name.endsWith("(test build)") ? Number(new URLSearchParams(location.search).get("tab")) || null : null;

async function track() {
  const [tab] = TEST_TAB ? [await chrome.tabs.get(TEST_TAB).catch(() => null)] : await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
  const was = `${tabId}|${onOracle}`;
  tabId = tab?.id ?? null;
  onOracle = enabled && !!tab?.url && tab.url.startsWith(`${ORACLE_ORIGIN}/`); // Chrome shows the address only for the allowed site
  if (`${tabId}|${onOracle}` !== was) { screen = null; focus = null; where = null; }
  if (onOracle) chrome.tabs.sendMessage(tabId, { type: "oracle-hello" }).catch(() => {});
  paint();
  if (`${tabId}|${onOracle}` !== was) { if (onOracle) again(); else paintWhere(); }
}

function onMessage(msg, sender) {
  if (!sender.tab || sender.tab.id !== tabId || !enabled || sender.id !== chrome.runtime.id) return;
  if (msg?.type === "oracle-screen" && sender.frameId === 0) {
    const s = screens.find((x) => x.id === msg.screen) ?? null;
    if (s?.id !== screen?.id) { screen = s; paint(); }
  } else if (msg?.type === "oracle-focus") {
    focus = typeof msg.label === "string" && tips.has(key(msg.label)) ? key(msg.label) : null;
    paint();
  } else if (msg?.type === "oracle-where" && where && msg.ask === where.ask) {
    // Each frame answers for itself, and again whenever its page changes: keep each frame's latest answer.
    where.frames[sender.frameId ?? 0] = {
      found: (msg.found ?? []).filter((f) => where.phrases.includes(f)),
      ringed: where.phrases.includes(msg.ringed) ? msg.ringed : null, nextHere: msg.nextHere === true,
    };
    const fr = Object.values(where.frames);
    where.found = [...new Set(fr.flatMap((f) => f.found))];
    where.ringed = fr.find((f) => f.ringed)?.ringed ?? null;
    where.nextHere = !where.ringed && fr.some((f) => f.nextHere);
    where.answered = true;
    paintWhere();
  } else if (msg?.type === "oracle-nav" && (msg.to === 1 || msg.to === -1)) {
    nav(msg.to);
  } else if (msg?.type === "oracle-paused") {
    paused = true; clearRing(); paintWhere();
  } else if (msg?.type === "oracle-moved") {
    again();
  }
  if (msg?.type === "oracle-screen" && sender.frameId === 0) again(); // a page (re)loaded: show the step on it
}

/** Called on every route change, so tips and the step card know which process is open. */
export function context(slug) {
  slugHere = slug;
  if (!/^#\/s\//.test(location.hash)) { cur = null; if (where) { clearRing(); where = null; } }
  paint();
}

// ── The strip under the header: You're on… and field tips ─────────────────────

function paint() {
  const el = document.getElementById("screen");
  if (!el || !ctx) return;
  const { esc, icon, pack } = ctx;
  if (!enabled) { el.hidden = true; el.innerHTML = ""; return; }
  el.hidden = false;
  if (!onOracle) {
    el.innerHTML = `<p class="sg-idle">${icon("screen", 14)}<span>Screen guide is on. Open Oracle in this window to see which process fits the screen.</span><a href="#/screen">Settings</a></p>`;
    return;
  }
  const courses = (screen?.slugs ?? []).map((s) => pack().courses[s]).filter(Boolean);
  const tipList = focus ? rank(tips.get(focus) ?? []) : [];
  el.innerHTML = `
    <div class="sg-on" role="status" aria-live="polite">
      <p class="sg-where">${icon("screen", 14)}${screen ? `<span>You're on <b>${esc(screen.name)}</b></span>` : `<span>You're in Oracle. No process matched this screen.</span>`}<a href="#/screen" aria-label="Screen guide settings">Settings</a></p>
      ${courses.length ? `<ul class="sg-fits">${courses.slice(0, 3).map((c) => `<li><a href="#/p/${esc(c.slug)}"${c.slug === slugHere ? ' aria-current="page"' : ""}>${esc(c.title)}</a></li>`).join("")}${courses.length > 3 ? `<li class="more">+${courses.length - 3} more</li>` : ""}</ul>` : ""}
      ${tipList.length ? `<div class="sg-tip"><p class="lbl">Field tip · ${esc(tipList[0].label)}</p>${tipList.slice(0, 2).map((t) => `<p>${esc(t.text)} <a href="#/s/${esc(t.slug)}/${t.n}">${esc(pack().courses[t.slug]?.title ?? "")}, step ${t.n}</a></p>`).join("")}</div>` : ""}
    </div>`;
}

// Only tips that fit: from the process that's open, else from the processes that fit this screen.
// With neither (an Oracle screen HCM Coach doesn't know), any process's tip for that field. Same wording shows once.
function rank(list) {
  const mine = list.filter((t) => t.slug === slugHere);
  const near = new Set(screen?.slugs ?? []);
  const pick = mine.length ? mine : slugHere || near.size ? list.filter((t) => near.has(t.slug)) : list;
  const seen = new Set();
  return pick.filter((t) => { const k = key(t.text); if (seen.has(k)) return false; seen.add(k); return true; });
}

// ── Step by step on the Oracle screen ─────────────────────────────────────────

const LEAD = new Set(["the", "a", "an", "then", "if", "when", "use", "pick", "enter", "open", "check", "track", "after", "before", "for", "each", "this",
  "it", "make", "select", "click", "choose", "go", "type", "find", "review", "see", "do", "don't", "your", "you", "we", "on", "in", "at", "from", "with",
  "and", "or", "to", "of", "by", "as", "is", "are", "be", "not", "only", "all", "any", "one", "two", "first", "next", "new", "under", "oracle", "hr", "pcb",
  "hris", "fum", "vanderbilt", "set", "keep", "leave", "change", "add", "search", "list", "note"]);
const JOIN = new Set(["of", "for", "to", "by", "an", "a", "and", "the", "in", "on", "as", "-"]);

/** Oracle names the step mentions: runs of Capitalized Words ("Termination Reason", "Show More", "Continue"), longest first in reading order. */
export function phrases(step) {
  const out = [];
  for (const part of `${step.t}. ${step.d ?? ""}`.split(/[.;:,>()|"“”?!]+|\s-\s/)) {
    const w = part.trim().split(/\s+/).filter(Boolean);
    for (let i = 0; i < w.length; i++) {
      if (!/^[A-Z+]/.test(w[i])) continue;
      let j = i;
      while (j + 1 < w.length && (/^[A-Z0-9+]/.test(w[j + 1]) || (JOIN.has(w[j + 1].toLowerCase()) && j + 2 < w.length && /^[A-Z]/.test(w[j + 2])))) j++;
      for (let a = i; a <= j; a++) for (let b = j; b >= a; b--) {
        if (!/^[A-Z+]/.test(w[a]) || !/^[A-Z0-9]/.test(w[b]) || b - a > 5) continue;
        const p = w.slice(a, b + 1).join(" ").replace(/'s$/, "");
        if (a === b && (LEAD.has(p.toLowerCase()) || p.length < 3)) continue;
        if (!out.includes(p)) out.push(p);
      }
      i = j;
    }
  }
  // A lone word that only starts a longer name ("Termination" of "Termination Action") is a fragment: it would match
  // the end of other labels ("Assignment Status Post Termination"). Keep the longer name.
  return out.filter((p) => p.includes(" ") || !out.some((q) => q.startsWith(`${p} `))).slice(0, 80);
}

// Step by step on the Oracle screen: while a step is open, the gold ring and a step card follow it on Oracle,
// with no extra click. The card's Back / Next move the side panel. × on the card pauses it until "Show on Oracle".
let paused = false;
let cur = null; // { step, n, opts }

export function whereBlock() {
  if (!enabled) return "";
  return `<div class="sg-show" id="sgshow"><p class="sg-out" id="sgout" role="status" aria-live="polite"></p></div>`;
}

/** opts: { slug, total, next (the next step, or null), hasGate, gate (true on Before you submit), checks: [lines] } */
export function wireWhere(step, n, opts = {}) {
  cur = { step, n, opts };
  if (!document.getElementById("sgout")) return;
  if (paused) { paintWhere(); return; }
  ask();
}

function cardFor({ step, n, opts }) {
  const cut = (t, m) => (t.length > m ? `${t.slice(0, m - 1).replace(/\s+\S*$/, "")}…` : t);
  if (opts.gate) {
    return {
      label: "HCM Coach · Before you submit", title: "Check these before you press Submit",
      text: cut((opts.checks ?? []).slice(0, 10).map((l) => `• ${l}`).join("\n"), 1200), warn: "", n: 0, total: 0, back: true, nextLabel: "All checked",
    };
  }
  const submits = /\bSubmit\b/.test(`${step.t} ${step.d ?? ""}`);
  return {
    label: `HCM Coach · Step ${n}`, title: step.t, text: cut(step.d && step.d !== step.t ? step.d : "", 320),
    warn: submits && opts.hasGate ? "Don't press Submit yet: go through “Before you submit” in HCM Coach first." : wrongScreen(),
    n, total: opts.total ?? 0, back: n > 1, nextLabel: n === opts.total ? (opts.hasGate ? "Before you submit" : "Finish") : "Next step",
  };
}

// A recognized Oracle screen that isn't part of this process: say so on the card.
function wrongScreen() {
  if (!screen || !slugHere || screen.slugs.includes(slugHere)) return "";
  return `Oracle is on ${screen.name}, which isn't part of this process. Check the screenshot in HCM Coach.`;
}

let asks = 0, resend;
function ask(ring) {
  if (!cur) return;
  const out = document.getElementById("sgout");
  if (!out) return;
  if (!onOracle) { where = null; paintWhere(); return; }
  const list = cur.opts.gate ? ["Submit"] : phrases(cur.step);
  const next = cur.opts.next ? { n: cur.n + 1, phrases: phrases(cur.opts.next) } : null;
  where = { ask: ++asks, phrases: list, frames: {}, found: [], ringed: null, nextHere: false, answered: false, n: cur.n };
  chrome.tabs.sendMessage(tabId, { type: "oracle-where", ask: where.ask, phrases: list, ring: ring ?? null, next, card: cardFor(cur) }).catch(() => {});
  const mine = where.ask;
  setTimeout(() => { if (where?.ask === mine && !where.answered) { where.answered = true; paintWhere(); } }, 1500);
  paintWhere();
}
// Oracle went to a new page (or reloaded): show the step there too.
function again() { clearTimeout(resend); resend = setTimeout(() => { if (cur && !paused && document.getElementById("sgout")) ask(); }, 350); }

function paintWhere() {
  const out = document.getElementById("sgout");
  if (!out || !cur) return;
  const { esc, icon } = ctx;
  const resume = `<button type="button" class="btn ghost block" id="sgbtn">${icon("target")}Show this step on the Oracle screen</button>`;
  if (!onOracle) { out.innerHTML = `<span class="sg-note">${icon("screen", 14)}Open Oracle in this window and HCM Coach shows each step on the screen.</span>`; return; }
  if (paused) { out.innerHTML = resume; wire(); return; }
  const pause = `<button type="button" class="link" id="sgpause">Pause</button>`;
  if (where?.ringed) {
    out.innerHTML = `<span class="sg-note ok">${icon("check", 14)}On Oracle: the gold ring marks “<b>${esc(where.ringed)}</b>”. ${pause}</span>`;
  } else if (where?.nextHere && cur.opts.next) {
    out.innerHTML = `<span class="sg-note">${icon("next", 14)}Oracle looks like it's on step ${cur.n + 1}. <a href="#/s/${esc(cur.opts.slug)}/${cur.n + 1}">Go to step ${cur.n + 1}</a> · ${pause}</span>`;
  } else if (where?.answered) {
    const ws = wrongScreen();
    out.innerHTML = `<span class="sg-note">${icon("screen", 14)}${ws ? esc(ws) : cur.opts.gate ? "The step card is on the Oracle screen." : phrases(cur.step).length ? "Not on this Oracle screen yet. The step card is on Oracle; the ring appears when the page in the screenshot opens." : "The step card is on the Oracle screen. This step has nothing to point at."} ${pause}</span>`;
  } else {
    out.innerHTML = `<span class="sg-note">${icon("screen", 14)}Showing this step on the Oracle screen…</span>`;
  }
  wire();
}
function wire() {
  document.getElementById("sgbtn")?.addEventListener("click", () => { paused = false; ask(); });
  document.getElementById("sgpause")?.addEventListener("click", () => { paused = true; clearRing(); paintWhere(); });
}

// The step card's own buttons (Back / Next) move the side panel; × pauses.
function nav(to) {
  if (!cur) return;
  const m = /^#\/s\/([a-z0-9-]+)\/(\d+)/.exec(location.hash);
  if (!m) return;
  const n = Number(m[2]) + (to > 0 ? 1 : -1);
  if (n >= 1) location.hash = `#/s/${m[1]}/${n}`;
}

export function clearRing() {
  if (onOracle && tabId !== null) chrome.tabs.sendMessage(tabId, { type: "oracle-clear" }).catch(() => {});
}

// ── Settings page: #/screen ──────────────────────────────────────────────────

export async function renderPage($main) {
  const { esc, icon } = ctx;
  const host = ORACLE_ORIGIN.replace(/^https:\/\//, "");
  $main.innerHTML = `
    <div class="page sgpage">
      <a class="link back" href="#/">${icon("back")}Home</a>
      <h1 class="display small">Screen <em>guide</em>.</h1>
      <p>HCM Coach can follow along on the Oracle screen in this window: it shows which process fits the screen, gives a tip when you click into a field HCM Academy covers, and in Go step by step it shows each step right on Oracle.</p>
      <label class="sg-switch"><input type="checkbox" id="sgtoggle" ${enabled ? "checked" : ""} /><span><b>Guide me on the Oracle screen</b><span class="muted small">Off by default. Turn it off any time.</span></span></label>
      <p class="err" id="sgerr" role="alert"></p>
      <section class="box"><h2 class="boxh">${icon("check")}What it does</h2><ul>
        <li>Works only on <b>${esc(host)}</b>. Chrome asks you to allow that one site when you turn it on.</li>
        <li>Compares the page title, field labels and button names with HCM Coach's own list of Oracle names, on this computer.</li>
        <li>In Go step by step, puts a step card on Oracle and a gold ring around the button or field for that step. When Oracle moves to the next page, the card offers the next step. × on the card pauses it.</li>
      </ul></section>
      <section class="box"><h2 class="boxh">${icon("lock")}What it never does</h2><ul>
        <li>Never reads what is in a field: names, IDs, pay or any other value you see or type.</li>
        <li>Never takes screenshots, never saves or sends anything from the Oracle page, and never clicks, types or moves on for you.</li>
        <li>Never sees your Oracle sign-in. Chrome keeps it, as before.</li>
      </ul></section>
      <p class="muted small">You can also remove the site at chrome://extensions › HCM Coach 2.0 › Details › Site access.</p>
    </div>`;
  const t = document.getElementById("sgtoggle"), err = document.getElementById("sgerr");
  t.addEventListener("change", async () => {
    err.textContent = "";
    if (t.checked) {
      const ok = await chrome.permissions.request({ origins: ORACLE }).catch(() => false); // Chrome shows its own prompt
      if (!ok) { t.checked = false; err.textContent = "Chrome didn't allow the Oracle site, so the screen guide stays off."; return; }
      await chrome.storage.local.set({ screenGuide: true });
    } else {
      clearRing();
      await chrome.storage.local.set({ screenGuide: false });
      await chrome.permissions.remove({ origins: ORACLE }).catch(() => {}); // gives the site back
    }
    await chrome.runtime.sendMessage({ type: "screen-guide-sync" }).catch(() => {});
    enabled = await isOn();
    t.checked = enabled;
    track();
  });
}

/** One line for the home page: where to turn it on, or that it's on. */
export function homeCard() {
  const { icon } = ctx;
  return `<a class="sgcard" href="#/screen">${icon("screen", 20)}<span><b>Screen guide${enabled ? " is on" : ""}</b><span>${enabled ? "HCM Coach follows along on the Oracle screen" : "Let HCM Coach follow along on the Oracle screen"}</span></span>${icon("next")}</a>`;
}

export const isEnabled = () => enabled;
