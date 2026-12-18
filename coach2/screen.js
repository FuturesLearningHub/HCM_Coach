// HCM Coach 2.0 screen guide, side panel half. The page half is oracle.js.
//
// Off until the person turns on "Guide me on the Oracle screen" (Chrome then asks to allow the one Oracle site).
// When on: shows "You're on…" for the Oracle screen in this window, a tip when the person clicks into a field
// HCM Academy has a step for, and a gold ring for "Show me where" in step-by-step mode.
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
    for (const f of msg.found ?? []) if (where.phrases.includes(f) && !where.found.includes(f)) where.found.push(f);
    if (msg.ringed && where.phrases.includes(msg.ringed)) where.ringed = msg.ringed;
    where.answered = true;
    paintWhere();
  }
}

/** Called on every route change, so tips and "Show me where" know which process is open. */
export function context(slug) {
  slugHere = slug;
  if (where) { clearRing(); where = null; }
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

// ── Show me where (step by step) ──────────────────────────────────────────────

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
  return out.slice(0, 80);
}

export function whereBlock() {
  if (!enabled) return "";
  return `<div class="sg-show" id="sgshow"><button type="button" class="btn ghost block" id="sgbtn">${ctx.icon("target")}Show me where on the Oracle screen</button><p class="sg-out" id="sgout" role="status" aria-live="polite"></p></div>`;
}

export function wireWhere(step, n) {
  const btn = document.getElementById("sgbtn");
  if (!btn) return;
  btn.addEventListener("click", () => ask(step, n));
}

let asks = 0;
function ask(step, n, ring) {
  const out = document.getElementById("sgout");
  if (!onOracle) { out.innerHTML = `Open Oracle in this window first, on the page in the screenshot. Then try again.`; return; }
  const list = phrases(step);
  if (!list.length) { out.textContent = "This step doesn't name a button or field to point to."; return; }
  where = { ask: ++asks, phrases: list, found: ring ? where?.found ?? [] : [], ringed: null, answered: false, label: `Step ${n}`, n, step };
  out.textContent = "Looking on the Oracle screen…";
  chrome.tabs.sendMessage(tabId, { type: "oracle-where", ask: where.ask, phrases: list, ring, label: `HCM Coach · Step ${n}` }).catch(() => {});
  const mine = where.ask;
  setTimeout(() => { if (where?.ask === mine && !where.answered) { where.answered = true; paintWhere(); } }, 1200);
}

function paintWhere() {
  const out = document.getElementById("sgout");
  if (!out || !where) return;
  const { esc } = ctx;
  if (where.ringed) {
    const others = where.found.filter((f) => f !== where.ringed);
    out.innerHTML = `${ctx.icon("check", 14)} The gold ring marks “<b>${esc(where.ringed)}</b>” on the Oracle screen.${others.length ? ` <button type="button" class="link" id="sgnext">Not it? Show “${esc(others[0])}”</button>` : ""} <button type="button" class="link" id="sgclear">Hide the ring</button>`;
    document.getElementById("sgnext")?.addEventListener("click", () => ask(where.step, where.n, others[0]));
    document.getElementById("sgclear").addEventListener("click", () => { clearRing(); out.textContent = ""; });
  } else if (where.answered) {
    out.innerHTML = `Couldn't find it on this Oracle screen. Check that you're on the page in the screenshot, then try again.`;
  }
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
      <p>HCM Coach can follow along on the Oracle screen in this window: it shows which process fits the screen, gives a tip when you click into a field HCM Academy covers, and in step by step it can ring the button or field to use.</p>
      <label class="sg-switch"><input type="checkbox" id="sgtoggle" ${enabled ? "checked" : ""} /><span><b>Guide me on the Oracle screen</b><span class="muted small">Off by default. Turn it off any time.</span></span></label>
      <p class="err" id="sgerr" role="alert"></p>
      <section class="box"><h2 class="boxh">${icon("check")}What it does</h2><ul>
        <li>Works only on <b>${esc(host)}</b>. Chrome asks you to allow that one site when you turn it on.</li>
        <li>Compares the page title, field labels and button names with HCM Coach's own list of Oracle names, on this computer.</li>
        <li>Draws a gold ring only when you click Show me where. Clicking the ringed item or pressing Esc removes it.</li>
      </ul></section>
      <section class="box"><h2 class="boxh">${icon("lock")}What it never does</h2><ul>
        <li>Never reads what is in a field: names, IDs, pay or any other value you see or type.</li>
        <li>Never takes screenshots, never saves or sends anything from the Oracle page, and never clicks or types for you.</li>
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
