// HCM Coach 2.0 screen guide, side panel half. The page half is oracle.js.
//
// Off until the person turns on "Guide me on the Oracle screen" (Chrome then asks to allow the one Oracle site).
// When on: shows "You're on…" for the Oracle screen in this window, a tip when the person clicks into a field
// HCM Academy has a step for, and in step by step a gold ring and step card that follow each step on Oracle.
// What's on the screen stays on this computer, with one exception: when a step isn't on the Oracle screen, the
// screen's outline (titles and control names, never field values) goes to Vanderbilt's Amplify AI, through HCM
// Coach's server, to ask what to click next. Nothing is stored. The answer is used only if it names a control
// that is really on the screen.

import { instruct, say, outlookTo, contactFor } from "./instruct.js";
import { track as count, run, isOff, setOff, getProfile } from "./usage.js";
const R = () => (run.cur && run.cur.slug === cur?.opts.slug ? run.cur.r : undefined);
let lastScreenTracked;
const ORACLE = chrome.runtime.getManifest().optional_host_permissions ?? [];
const ORACLE_ORIGIN = ORACLE[0]?.replace(/\/\*$/, "") ?? "";
const SCREENS_URL = "https://hcm-coach.vercel.app/coach-screens.json"; // live Oracle screen names
const GUIDE_API = "https://hcm-coach.vercel.app/api/coach"; // Amplify: what to click next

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
    const sid = s?.id ?? "unknown";
    if (sid !== lastScreenTracked) { lastScreenTracked = sid; count(s ? { t: "screen", sc: s.id } : { t: "screen0" }); }
  } else if (msg?.type === "oracle-focus") {
    focus = typeof msg.label === "string" && tips.has(key(msg.label)) ? key(msg.label) : null;
    paint();
  } else if (msg?.type === "oracle-where" && where && msg.ask === where.ask) {
    // Each frame answers for itself, and again whenever its page changes: keep each frame's latest answer.
    where.frames[sender.frameId ?? 0] = {
      found: (msg.found ?? []).filter((f) => where.phrases.includes(f)),
      ringed: where.phrases.includes(msg.ringed) || (msg.viaHome === true && where.home.includes(msg.ringed)) || (msg.viaAi === true && where.ai?.target === msg.ringed) ? msg.ringed : null,
      viaHome: msg.viaHome === true, viaAi: msg.viaAi === true, weak: msg.weak === true, nextHere: msg.nextHere === true,
    };
    const fr = Object.values(where.frames);
    where.found = [...new Set(fr.flatMap((f) => f.found))];
    const r = fr.find((f) => f.ringed && !f.viaHome && !f.viaAi && !f.weak) ?? fr.find((f) => f.ringed && f.viaAi) ?? fr.find((f) => f.ringed);
    where.ringed = r?.ringed ?? null; where.viaHome = !!r?.viaHome; where.viaAi = !!r?.viaAi; where.weak = !!r?.weak;
    where.nextHere = !where.ringed && fr.some((f) => f.nextHere);
    where.answered = true;
    paintWhere();
    if (!where.ringed && !where.nextHere) locate();
    // Not sure where the step is on this screen: ask Amplify, once the page has settled.
    if ((!where.ringed || where.weak || where.viaHome) && !where.viaAi && !where.nextHere) { clearTimeout(aiWait); aiWait = setTimeout(aiGuide, 900); }
  } else if (msg?.type === "oracle-outline" && outlined && msg.ask === outlined.ask) {
    outlined.parts.push({ top: msg.top === true, title: String(msg.title ?? ""), heads: Array.isArray(msg.heads) ? msg.heads.map(String) : [],
      items: (Array.isArray(msg.items) ? msg.items : []).filter((x) => x && typeof x.t === "string").map((x) => ({ k: String(x.k), t: x.t })) });
  } else if (msg?.type === "oracle-which" && which && msg.ask === which.ask && Array.isArray(msg.scores)) {
    msg.scores.forEach((v, i) => { if (typeof v === "number") which.scores[i] = Math.max(which.scores[i] ?? 0, v); });
  } else if (msg?.type === "oracle-nav" && (msg.to === 1 || msg.to === -1)) {
    nav(msg.to);
  } else if (msg?.type === "oracle-nav" && msg.to === "step" && Number.isInteger(msg.n) && cur?.lost?.n === msg.n) {
    location.hash = `#/s/${cur.opts.slug}/${msg.n}`; // only the step the panel itself offered
  } else if (msg?.type === "oracle-paused") {
    paused = true; clearRing(); paintWhere();
  } else if (msg?.type === "oracle-notit" && cur) {
    count({ t: "notit", p: cur.opts.slug, r: R(), n: cur.n, s: cur.step.t });
  } else if (msg?.type === "oracle-contact" && cur) {
    count({ t: "contact", p: cur.opts.slug, n: cur.n, team: contactFor(cur.step)?.name });
  } else if (msg?.type === "oracle-quiz" && cur?.opts.done) {
    const qs = cur.opts.quiz ?? [];
    if (msg.taken !== true) count({ t: "quiz0", p: cur.opts.slug, r: R() });
    else count({ t: "quiz", p: cur.opts.slug, r: R(), v: Number(msg.right) || 0, k: qs.length,
      q: (Array.isArray(msg.missed) ? msg.missed : []).filter((i) => Number.isInteger(i) && qs[i]).map((i) => qs[i].q) });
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
      ${courses.length ? `<p class="sg-pick">Pick what you're doing. HCM Coach shows you where to click.</p><ul class="sg-fits">${courses.slice(0, 8).map((c) => `<li><a href="#/go/${esc(c.slug)}"${c.slug === slugHere ? ' aria-current="page"' : ""}>${esc(c.title)}</a></li>`).join("")}</ul>` : ""}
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
  if (cur?.opts.slug !== opts.slug) aiTried = [];
  cur = { step, n, opts, lost: null, located: false };
  if (!document.getElementById("sgout")) return;
  if (paused) { paintWhere(); return; }
  ask();
}

// The step as instructions for the card. Each act carries its wording for every kind of Oracle control, so the card
// can say "Open the Reason drop-down" or "Under Reason, select" from the control it finds, without sending anything back.
const KINDS = ["list", "radio", "check", "text", "date", "button"];
let knownTxt = "", knownOf = null;
function stepCard(step, subject) {
  const pack = ctx.pack();
  if (knownOf !== pack) { knownOf = pack; knownTxt = JSON.stringify(pack ?? ""); }
  const r = instruct(step, knownTxt);
  return {
    acts: r.acts.slice(0, 6).map((a) => ({ text: say(a), info: !!a.info, field: a.field && (a.v === "choose" || a.v === "enter") ? a.field : "",
      click: a.v === "click" && a.items.length === 1 ? a.items[0] : "",
      choices: a.v === "choose" ? (a.any ? a.options : [a.value]) : a.v === "enter" ? [a.value] : [],
      alt: a.field && (a.v === "choose" || a.v === "enter") ? Object.fromEntries(KINDS.map((k) => [k, say(a, k)])) : {} })),
    sure: r.sure.slice(0, 2), why: r.why,
    contact: r.contact ? { name: r.contact.name, email: r.contact.email ?? "", href: r.contact.email ? outlookTo(r.contact.email, subject) : "" } : null,
  };
}
function cardFor({ step, n, opts }) {
  if (opts.done) return { label: "HCM Coach · Done", done: true, text: "Submit it in Oracle, then track it in Created by Me.", quiz: opts.quiz ?? [], n: 0, total: 0 };
  const cut = (t, m) => (t.length > m ? `${t.slice(0, m - 1).replace(/\s+\S*$/, "")}…` : t);
  if (opts.gate) {
    return {
      label: "HCM Coach · Before you submit", title: "Check these before you press Submit", open: true,
      text: cut((opts.checks ?? []).slice(0, 10).map((l) => `• ${l}`).join("\n"), 1200), warn: "", n: 0, total: 0, back: true, nextLabel: "All checked",
    };
  }
  const submits = /\bSubmit\b/.test(`${step.t} ${step.d ?? ""}`);
  return {
    label: `HCM Coach · Step ${n}`, title: step.t, text: cut(step.d && step.d !== step.t ? step.d : "", 320),
    do: stepCard(step, `Question: ${ctx.pack()?.courses?.[opts.slug]?.title ?? "HCM"}, step ${n}`),
    warn: submits && opts.hasGate ? "Don't press Submit yet: go through “Before you submit” in HCM Coach first." : wrongScreen(),
    n, total: opts.total ?? 0, back: n > 1, nextLabel: n === opts.total ? (opts.hasGate ? "Before you submit" : "Finish") : "Next step",
    lost: cur?.lost ?? null,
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
  const path = !cur.opts.gate && !cur.opts.done && isPath(cur.step);
  // A screen HCM Coach knows that isn't part of this process: its fields only look like the step's ("Action" vs
  // "Termination Action"), so nothing on it is matched. The way out comes from the menu path, or from Amplify.
  const off = !cur.opts.done && !!wrongScreen();
  const list = cur.opts.done || off ? [] : cur.opts.gate ? ["Submit"] : path ? phrases({ t: cur.step.t }) : phrases(cur.step);
  const next = cur.opts.next && !off ? { n: cur.n + 1, phrases: phrases(cur.opts.next) } : null;
  where = { ask: ++asks, phrases: list, frames: {}, found: [], ringed: null, nextHere: false, answered: false, n: cur.n };
  where.home = path ? HOME : [];
  chrome.tabs.sendMessage(tabId, { type: "oracle-where", ask: where.ask, phrases: list, ring: ring ?? null, next, path, home: where.home, card: { ...cardFor(cur), wrong: off } }).catch(() => {});
  const mine = where.ask;
  setTimeout(() => { if (where?.ask === mine && !where.answered) { where.answered = true; paintWhere(); } }, 1500);
  paintWhere();
}
// Oracle went to a new page (or reloaded): show the step there too.
function again() { page++; if (cur) { cur.lost = null; cur.located = false; } clearTimeout(resend); resend = setTimeout(() => { if (cur && !paused && document.getElementById("sgout")) ask(); }, 350); }

// ── What to click next, from Amplify ─────────────────────────────────────────
// One question per Oracle page per step. The outline of the screen goes with the process and step number; the server
// adds the step's words from its own copy of HCM Academy. The answer names one control: each frame rings it only if
// that exact control is on its screen.
let page = 0, aiWait, outlined = null, aiTried = [], aiLast = null; // aiLast: { key, target, say }
async function aiGuide() {
  const mine = where;
  if (!cur || !mine || !mine.answered || mine.aiAsked || paused || cur.opts.gate || cur.opts.done || !onOracle) return;
  if ((mine.ringed && !mine.weak && !mine.viaHome) || mine.nextHere) return;
  mine.aiAsked = true;
  const pageKey = `${page}|${cur.opts.slug}|${cur.n}`;
  if (aiLast?.key === pageKey) { // already asked on this page (the step card was redrawn): use that answer again
    if (aiLast.target) { mine.ai = { target: aiLast.target, say: aiLast.say }; chrome.tabs.sendMessage(tabId, { type: "oracle-ai", ask: mine.ask, target: aiLast.target, say: aiLast.say }).catch(() => {}); }
    return;
  }
  mine.ai = "asking"; paintWhere();
  outlined = { ask: mine.ask, parts: [] };
  chrome.tabs.sendMessage(tabId, { type: "oracle-outline", ask: mine.ask }).catch(() => {});
  await new Promise((r) => setTimeout(r, 400));
  if (where !== mine) return;
  const parts = outlined.parts.sort((a, b) => Number(b.top) - Number(a.top)), seen = new Set(), items = [];
  for (const x of parts.flatMap((p) => p.items)) { const id = `${x.k}|${x.t.toLowerCase()}`; if (!seen.has(id) && items.length < 180) { seen.add(id); items.push(x); } }
  const top = parts.find((p) => p.top);
  let res = null;
  if (items.length) {
    res = await fetch(GUIDE_API, {
      method: "POST", headers: { "content-type": "application/json", "x-hcm-coach-guide": "1" },
      body: JSON.stringify({ action: "guide", slug: cur.opts.slug, n: cur.n, tried: aiTried.slice(-4),
        outline: { title: top?.title ?? "", heads: [...new Set(parts.flatMap((p) => p.heads))].slice(0, 6), items } }),
    }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  }
  if (where !== mine) return;
  const target = typeof res?.target === "string" ? res.target : "", said = typeof res?.say === "string" ? res.say : "";
  aiLast = { key: pageKey, target, say: said };
  if (target) {
    aiTried.push(said);
    mine.ai = { target, say: said };
    chrome.tabs.sendMessage(tabId, { type: "oracle-ai", ask: mine.ask, target, say: said }).catch(() => {});
  } else mine.ai = "none";
  paintWhere();
}

function paintWhere() {
  const out = document.getElementById("sgout");
  if (!out || !cur) return;
  const { esc, icon } = ctx;
  const resume = `<button type="button" class="btn ghost block" id="sgbtn">${icon("target")}Show this step on the Oracle screen</button>`;
  if (!onOracle) { out.innerHTML = `<span class="sg-note">${icon("screen", 14)}Open Oracle in this window and HCM Coach shows each step on the screen.</span>`; return; }
  if (paused) { out.innerHTML = resume; wire(); return; }
  const pause = `<button type="button" class="link" id="sgpause">Pause</button>`;
  const began = started && started.slug === cur.opts.slug && started.n === cur.n && cur.n > 1
    ? `<span class="sg-began">Started at step ${cur.n}: ${started.fits ? "it fits the Oracle screen you're on" : "it shows how to get there"}. <a href="#/s/${esc(cur.opts.slug)}/1">Start at step 1</a></span>` : "";
  if (cur.opts.done) {
    out.innerHTML = `<span class="sg-note ok">${icon("check", 14)}${cur.opts.quiz?.length ? `The card on Oracle offers ${cur.opts.quiz.length} quick questions to make this stick.` : "Done. The card on Oracle says so too."}</span>`;
  } else if (where?.ai === "asking" && !where.ringed) {
    out.innerHTML = `${began}<span class="sg-note">${icon("screen", 14)}Asking Vanderbilt Amplify what to click on this Oracle screen… ${pause}</span>`;
  } else if (where?.ringed && where.viaAi) {
    out.innerHTML = `${began}<span class="sg-note ok">${icon("check", 14)}${esc(where.ai?.say || `Click “${where.ringed}”.`).replace(/“([^”]+)”/g, "“<b>$1</b>”")} The gold ring marks it on Oracle. <span class="sg-ai">Suggested by Amplify AI</span> ${pause}</span>`;
  } else if (cur.lost && !where?.ringed) {
    out.innerHTML = `${began}<span class="sg-note">${icon("screen", 14)}${esc(cur.lost.text)}${cur.lost.n ? ` <a href="#/s/${esc(cur.opts.slug)}/${cur.lost.n}">Go to step ${cur.lost.n}</a>` : ""} · ${pause}</span>`;
  } else if (where?.ringed && where.viaHome) {
    out.innerHTML = `${began}<span class="sg-note ok">${icon("check", 14)}Start from Oracle's Home page: the gold ring marks “<b>${esc(where.ringed)}</b>”. ${pause}</span>`;
  } else if (where?.ringed) {
    out.innerHTML = `${began}<span class="sg-note ok">${icon("check", 14)}On Oracle: the gold ring marks “<b>${esc(where.ringed)}</b>”. ${pause}</span>`;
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

// ── Left the process? ────────────────────────────────────────────────────────
// The step's own words aren't on the Oracle screen. Ask which step of this process fits the screen instead:
// another step → offer it; none (Oracle Home, another area) → offer the step that shows how to get back.
async function locate() {
  if (!cur || cur.located || cur.opts.gate || !cur.opts.walk?.length || !phrases(cur.step).length) return;
  cur.located = true;
  const mine = cur, walk = mine.opts.walk;
  which = { ask: ++whichAsk, scores: [] };
  chrome.tabs.sendMessage(tabId, { type: "oracle-which", ask: which.ask, steps: walk.map((s) => phrases(s)) }).catch(() => {});
  await new Promise((r) => setTimeout(r, 700));
  if (cur !== mine) return;
  let best = 0, n = 0;
  which.scores.forEach((v, i) => { if (v > best) { best = v; n = i + 1; } });
  const off = wrongScreen();
  if (off) n = 0; // a known screen from another process: no step of this one is here
  const title = ctx.pack().courses[mine.opts.slug]?.title ?? "this process";
  const back = walk.findIndex(isPath) + 1;
  // The screen fits this step, but the step's words aren't on it: the guide couldn't point at anything.
  if (n === mine.n) count({ t: "nothere", p: mine.opts.slug, r: R(), n: mine.n, s: mine.step.t });
  if (n === mine.n || n === mine.n + 1) return; // still in the step, or the next one (offered already)
  if (off && !back) { mine.lost = { n: 0, text: off.replace(" Check the screenshot in HCM Coach.", "") }; ask(); return; }
  if (!n && !back) { // a process with nothing to do in Oracle (Job architecture): read and move on
    mine.lost = { n: 0, text: "Nothing to click in Oracle for this step. Read it, then Next step." };
    ask(); return;
  }
  count({ t: "left", p: mine.opts.slug, r: R(), n: mine.n, s: mine.step.t });
  mine.lost = n && isPath(walk[n - 1])
    ? { n, text: `You've left the page for step ${mine.n} of ${title}. Step ${n} shows how to get back.` }
    : n ? { n, text: `This Oracle screen is step ${n} of ${title}, not step ${mine.n}.` }
    : { n: back, text: `You've left ${title} in Oracle. Step ${back} shows how to get back.` };
  ask(); // show it on the card too
}

// ── Make it stick: 3 to 5 questions when a process is done ───────────────────
// Built from the process's own steps: "Field: value" steps ask what goes in the field, and the order of the steps
// asks what comes next. Wrong answers come from the same process. Checked on the card; nothing is kept or sent.
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const short = (t, m = 80) => { t = String(t).replace(/\.$/, ""); return t.length > m ? `${t.slice(0, m - 1).replace(/\s+\S*$/, "")}…` : t; };
function choice(q, right, wrong) {
  const opts = shuffle([right, ...shuffle(wrong).slice(0, 2)]);
  return { q, options: opts, a: opts.indexOf(right) };
}
export function quizFor(walk) {
  const SKIP = /^(check|ask|get|do|make|use|read|see|if|when|before|after|then)\b|optional/i;
  const pairs = [];
  for (const s of walk) for (const m of String(s.t).matchAll(/(?:^|\.\s)([A-Z][A-Za-z'/ -]{2,40}?):\s+([^.]{2,60})\./g)) {
    const label = m[1].trim(), value = m[2].trim().replace(/^(pick|select|choose|enter)\s+/i, "").replace(/^[a-z]/, (c) => c.toUpperCase());
    if (!SKIP.test(label) && label.split(" ").length <= 5 && !pairs.some((p) => p.label === label)) pairs.push({ label, value });
  }
  const out = [];
  for (const p of shuffle(pairs)) {
    const wrong = [...new Set(pairs.filter((o) => o !== p && o.value !== p.value).map((o) => o.value))];
    if (wrong.length >= 2) out.push(choice(`What goes in ${p.label}?`, p.value, wrong));
    if (out.length === 3) break;
  }
  const steps = walk.map((s) => short(s.t));
  for (const i of shuffle([...steps.keys()].slice(0, -1))) {
    if (out.length >= 5) break;
    const wrong = steps.filter((_, k) => k !== i && k !== i + 1);
    if (wrong.length >= 2) out.push(choice(`After “${short(walk[i].t, 60)}”, what's next?`, steps[i + 1], wrong));
  }
  return out.length >= 3 ? out.slice(0, 5) : [];
}

// ── Start where you are ──────────────────────────────────────────────────────
// Picking a process while on Oracle starts step by step at the step that fits the screen. If none fits, at the
// step that says how to get there ("Our Workforce, Show More, Terminate Employment"); from there the ring shows
// the furthest part of that path on screen, or Oracle's Home if none is.
const HOME = ["Home", "Navigator"];
/** A step that is a path of Oracle names: "Our Workforce, Show More, Terminate Employment." */
export const isPath = (s) => /^(?:[A-Z][\w'&/-]*(?: [\w'&/-]+){0,4}(?:,| >)\s+){1,}(?:then\s+)?[A-Z]/.test(String(s?.t ?? ""));
let which = null, whichAsk = 0, started = null;
export async function startStep(walk, slug) {
  const navAt = walk.findIndex(isPath) + 1;
  let n = navAt || 1, fits = false;
  if (isLive()) {
    which = { ask: ++whichAsk, scores: [] };
    chrome.tabs.sendMessage(tabId, { type: "oracle-which", ask: which.ask, steps: walk.map((s) => phrases(s)) }).catch(() => {});
    await new Promise((r) => setTimeout(r, 700));
    let best = 0;
    which.scores.forEach((v, i) => { if (v > best) { best = v; n = i + 1; fits = true; } });
  }
  started = { slug, n, fits };
  paused = false;
  return n;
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
      <p>Lets HCM Coach follow along on the Oracle screen and point to each step.</p>
      <label class="sg-switch"><input type="checkbox" id="sgtoggle" ${enabled ? "checked" : ""} /><span><b>Guide me on the Oracle screen</b><span class="muted small">Off by default. Turn it off any time.</span></span></label>
      <p class="err" id="sgerr" role="alert"></p>
      <details class="box fold"><summary class="boxh">What it does</summary><ul>
        <li>Works only on <b>${esc(host)}</b>. Chrome asks you to allow that one site when you turn it on.</li>
        <li>Compares the page title, field labels and button names with HCM Coach's own list of Oracle names, on this computer.</li>
        <li>In Go step by step, puts a step card on Oracle and a gold ring around the button or field for that step. When Oracle moves to the next page, the card offers the next step. × on the card pauses it.</li>
        <li>You can also remove the site at chrome://extensions › HCM Coach 2.0 › Details › Site access.</li>
      </ul></details>
      <details class="box fold"><summary class="boxh">What it never does</summary><ul>
        <li>Never reads what is in a field: names, IDs, pay or any other value you see or type.</li>
        <li>Never takes screenshots, never saves or sends anything from the Oracle page, and never clicks, types or moves on for you.</li>
        <li>Never sees your Oracle sign-in. Chrome keeps it, as before.</li>
      </ul></details>
      <h2 class="eyebrow" style="margin-top:22px">Team reports</h2>
      <p class="std" id="pfline">…</p>
      <h2 class="eyebrow" style="margin-top:22px">Usage counts</h2>
      <label class="sg-switch"><input type="checkbox" id="usetoggle" ${isOff() ? "" : "checked"} /><span><b>Send anonymous usage counts</b><span class="muted small">Helps the HCM Coach team see which steps work and which need fixing.</span></span></label>
      <details class="box fold"><summary class="boxh">What's counted</summary><ul>
        <li>Which process you start and finish, how far you get, how long it takes, and your star rating.</li>
        <li>When the guide can't find a step, or you leave a process in Oracle; quiz scores and the questions missed.</li>
        <li>Which Contact buttons you use, searches that found nothing (not the words), and that HCM Coach was opened today.</li>
        <li>Never your name, email or any ID for you or this computer, what you type, or anything from an Oracle page.</li>
      </ul></details>
      <p class="muted small" id="kbtip" hidden></p>
    </div>`;
  chrome.commands?.getAll?.().then((all) => {
    const k = all.find((c) => c.name === "open-coach")?.shortcut, el = document.getElementById("kbtip");
    if (k && el) { el.innerHTML = `Tip: press <kbd>${esc(k)}</kbd> to open HCM Coach from any page.`; el.hidden = false; }
  }).catch(() => {});
  document.getElementById("usetoggle").addEventListener("change", (e) => setOff(!e.target.checked));
  getProfile().then((p) => {
    const el = document.getElementById("pfline"); if (!el) return;
    el.innerHTML = p?.name
      ? `Your progress counts for your team as <b>${esc(p.name)}</b> · ${esc(p.role)} · ${esc(p.dept)}. <a class="link" href="#/profile">Change or remove</a>`
      : `Your progress isn't recorded with your name. <a class="link" href="#/profile">Add your name, role and department</a>`;
  });
  const t = document.getElementById("sgtoggle"), err = document.getElementById("sgerr");
  t.addEventListener("change", async () => {
    err.textContent = "";
    if (t.checked) {
      const ok = await chrome.permissions.request({ origins: ORACLE }).catch(() => false); // Chrome shows its own prompt
      if (!ok) { t.checked = false; err.textContent = "Chrome didn't allow the Oracle site, so the screen guide stays off."; return; }
      await chrome.storage.local.set({ screenGuide: true });
      count({ t: "guide" });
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
  return `<a class="qrow sgcard" href="#/screen">${icon("screen", 20)}<span>Screen guide: ${enabled ? "on" : "off"}</span>${icon("next")}</a>`;
}

export const isEnabled = () => enabled;
/** On and looking at Oracle in this window: picking a process then starts it on the Oracle screen. */
export const isLive = () => enabled && onOracle;
