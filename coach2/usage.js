// Anonymous usage counts for the HCM Coach engagement dashboard.
// What's sent: the kind of event, the process id, a step number, HCM Academy's own short step or question text, a
// team name from HCM Academy, a few numbers, the HCM Coach version, and a random id for one run through a process
// (made fresh each time a process starts, never kept or reused). Never a name, email, install or person id, what
// was typed into search, or anything from an Oracle page. People can turn it off in Settings.

const URL_ = "https://hcm-coach.vercel.app/api/events";
const KEY = "usageOff";
let off = false, queue = [], timer;
const stuckSeen = new Set(); // one "stuck" per step per run
const ready = chrome.storage.local.get(KEY).then((r) => { off = r[KEY] === true; });
chrome.storage.onChanged?.addListener((ch, area) => { if (area === "local" && KEY in ch) { off = ch[KEY].newValue === true; if (off) queue = []; } });

export const isOff = () => off;
export async function setOff(v) { off = !!v; if (off) queue = []; await chrome.storage.local.set({ [KEY]: off }); }

const short = (t, m = 100) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, m);
export const rid = () => crypto.randomUUID().replace(/-/g, "");
/** The process run under way in this panel: { r, slug, at, max, done }. Shared by the panel and the screen guide. */
export const run = { cur: null };

/** Count one event. `e`: { t, p?, n?, r?, s?, team?, q?, v?, k? } (see the server's allowlist). */
export async function track(e) {
  await ready;
  // The same moments, with a name, for people who gave one (separate from the anonymous switch below).
  if (e.t === "finish") named({ event: "finished", process: e.p, minutes: Math.round(e.v ?? 0) });
  else if ((e.t === "left" || e.t === "nothere") && !stuckSeen.has(`${e.r}|${e.n}`)) { stuckSeen.add(`${e.r}|${e.n}`); named({ event: "stuck", process: e.p, step: e.n, stepText: e.s }); }
  else if (e.t === "quiz") named({ event: "quiz", process: e.p, score: e.v, total: e.k });
  if (off) return;
  const out = { t: e.t };
  if (e.p) out.p = String(e.p);
  if (Number.isInteger(e.n)) out.n = e.n;
  if (e.r) out.r = String(e.r);
  if (e.s) out.s = short(e.s);          // HCM Academy's step text, so the dashboard can name the step
  if (e.team) out.team = short(e.team, 40);
  if (e.q) out.q = (Array.isArray(e.q) ? e.q : [e.q]).slice(0, 5).map((x) => short(x, 140)); // quiz questions missed
  if (Number.isFinite(e.v)) out.v = Math.round(e.v);
  if (Number.isFinite(e.k)) out.k = Math.round(e.k);
  if (e.sc) out.sc = String(e.sc);     // a screen id from HCM Coach's own list of Oracle screens
  if (e.via) out.via = e.via === "oracle" ? "oracle" : "panel";
  queue.push(out);
  clearTimeout(timer);
  if (queue.length >= 25 || e.t === "finish") flush(); else timer = setTimeout(flush, 15000);
}

export function flush() {
  clearTimeout(timer);
  if (off || !queue.length) return;
  const events = queue.splice(0, 50);
  fetch(URL_, { method: "POST", keepalive: true, headers: { "content-type": "application/json" },
    body: JSON.stringify({ version: chrome.runtime.getManifest().version, events }) }).catch(() => {});
}
addEventListener("pagehide", flush);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });

/** One "opened today" per day per computer, so the dashboard can estimate daily users without any id. */
export async function openedToday() {
  const today = new Date().toISOString().slice(0, 10);
  const { usageDay } = await chrome.storage.local.get("usageDay");
  if (usageDay === today) return;
  await chrome.storage.local.set({ usageDay: today });
  track({ t: "open" });
}

// ── Named records (only for people who chose to give their name, role and department) ──────────────────────
// Sent to Vanderbilt's own Power Automate flow, which adds a row to the "HCM Coach activity" SharePoint list.
// The flow's address comes from coach-config.json, and is used only if it is a Power Automate address.
const CONFIG_URL = "https://hcm-coach.vercel.app/coach-config.json";
const FLOW_HOST = /^https:\/\/([a-z0-9-]+\.)*(logic\.azure\.com|powerplatform\.com|powerautomate\.com)(:443)?\//i;
let flowUrl = null, titleOf = (p) => p;
export const setTitles = (fn) => { titleOf = fn; };
async function flow() {
  if (flowUrl !== null) return flowUrl;
  const { coachConfig } = await chrome.storage.local.get("coachConfig");
  const ok = (u) => (typeof u === "string" && FLOW_HOST.test(u) ? u : "");
  const cached = ok(coachConfig?.activityFlow);
  // The live config, once per panel opening; the first time ever, wait for it so the first record isn't lost.
  const live = fetch(CONFIG_URL, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((c) => {
    if (!c) return cached;
    chrome.storage.local.set({ coachConfig: { activityFlow: String(c.activityFlow ?? "") } });
    return ok(c.activityFlow);
  }).catch(() => cached);
  flowUrl = cached || (await live);
  live.then((u) => { flowUrl = u; });
  return flowUrl;
}
export async function getProfile() { return (await chrome.storage.local.get("profile")).profile ?? null; }
export async function setProfile(p) { await chrome.storage.local.set({ profile: p }); }

/** One named record: { event: finished|stuck|quiz|rating, process, step?, stepText?, minutes?, score?, total?, stars? } */
export async function named(rec) {
  const p = await getProfile();
  if (!p?.name) return;
  const url = await flow();
  if (!url) return; // the flow isn't set up yet
  const body = {
    event: rec.event, name: p.name, role: p.role ?? "", department: p.dept ?? "",
    process: rec.process ?? "", processName: rec.process ? titleOf(rec.process) : "",
    step: rec.step ?? null, stepText: short(rec.stepText ?? "", 200), minutes: rec.minutes ?? null,
    score: rec.score ?? null, total: rec.total ?? null, stars: rec.stars ?? null,
    when: new Date().toISOString(), version: chrome.runtime.getManifest().version,
  };
  // Plain text, like Manager Foundations, so the browser sends it without a preflight; the flow parses it.
  fetch(url, { method: "POST", keepalive: true, headers: { "content-type": "text/plain" }, body: JSON.stringify(body) }).catch(() => {});
}
