// HCM Coach anonymous usage counts, for the engagement dashboard (/engagement).
// The extension sends small batches of events. Each event is checked against the allowlist below and anything else is
// dropped: no names, emails, install or person ids, search words or Oracle page text can be stored. A run id ("r")
// is random for one pass through one process, so a drop-off step can be found; it is never reused. Nothing about the
// request itself (address, browser) is kept. Batches are private files in Vercel Blob; reading needs PROGRESS_ADMIN_CODE.
import { get, list, put } from "@vercel/blob";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, x-progress-admin",
  "Cache-Control": "no-store",
};
const reply = (status: number, body: unknown) => Response.json(body, { status, headers: cors });
export function OPTIONS() { return new Response(null, { status: 204, headers: cors }); }

const adminCode = () => (process.env.PROGRESS_ADMIN_CODE || "").trim();
const storeReady = () => !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID || (!process.env.VERCEL && process.env.PROGRESS_LOCAL_DIR));
const admin = (request: Request) => { const c = adminCode(); return !!c && (request.headers.get("x-progress-admin") ?? "").trim() === c; };

// ── The allowlist ────────────────────────────────────────────────────────────
// Each kind of event, and the only fields it may carry. Anything else is dropped.
const FIELDS: Record<string, string[]> = {
  open: [], search0: [], screen0: [], guide: [],
  start: ["p", "r", "n", "via"], step: ["p", "r", "n", "s"], finish: ["p", "r", "v"],
  left: ["p", "r", "n", "s"], nothere: ["p", "r", "n", "s"], notit: ["p", "r", "n", "s"],
  contact: ["p", "n", "team"], quiz: ["p", "r", "v", "k", "q"], quiz0: ["p", "r"], notsure: ["p"], screen: ["sc"],
};
const TYPES = new Set(Object.keys(FIELDS));
// Contact buttons only ever name these (from HCM Academy), or an @vanderbilt.edu address it gives.
const TEAM = /^(Compensation|Payroll|HRIS \(Employee Records\)|PEBC|the International Tax Office|internal Talent Acquisition|your recruiter|the line manager|your BU-E approver|your EC|[\w.+-]+@vanderbilt\.edu)$/;
export type Ev = { t: string; p?: string; n?: number; r?: string; s?: string; team?: string; q?: string[]; v?: number; k?: number; sc?: string; via?: string; day: string; ver: string };
const SLUG = /^[a-z0-9][a-z0-9-]{1,79}$/;
const text = (x: unknown, max: number) => typeof x === "string" ? x.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
const int = (x: unknown, lo: number, hi: number) => (typeof x === "number" && Number.isInteger(x) && x >= lo && x <= hi ? x : undefined);
function clean(e: unknown, day: string, ver: string): Ev | null {
  if (!e || typeof e !== "object") return null;
  const o = e as Record<string, unknown>;
  if (typeof o.t !== "string" || !TYPES.has(o.t)) return null;
  const ok = new Set(FIELDS[o.t]);
  const out: Ev = { t: o.t, day, ver };
  if (ok.has("p") && typeof o.p === "string" && SLUG.test(o.p)) out.p = o.p;
  const n = int(o.n, 1, 300); if (ok.has("n") && n !== undefined) out.n = n;
  if (ok.has("r") && typeof o.r === "string" && /^[a-f0-9]{32}$/.test(o.r)) out.r = o.r;
  const s = text(o.s, 100); if (ok.has("s") && s) out.s = s;
  const team = text(o.team, 40); if (ok.has("team") && TEAM.test(team)) out.team = team;
  if (ok.has("q") && Array.isArray(o.q)) { const q = o.q.slice(0, 5).map((x) => text(x, 140)).filter(Boolean); if (q.length) out.q = q; }
  const v = int(o.v, 0, 600); if (ok.has("v") && v !== undefined) out.v = v;
  const k = int(o.k, 0, 20); if (ok.has("k") && k !== undefined) out.k = k;
  if (ok.has("sc") && typeof o.sc === "string" && SLUG.test(o.sc)) out.sc = o.sc;
  if (ok.has("via") && (o.via === "oracle" || o.via === "panel")) out.via = o.via;
  return out;
}

// ── Storage (Vercel Blob; a local folder for tests) ──────────────────────────
const LOCAL = !process.env.VERCEL && process.env.PROGRESS_LOCAL_DIR ? process.env.PROGRESS_LOCAL_DIR : "";
const fs = () => import("node:fs/promises");
const local = (p: string) => `${LOCAL}/${p.replace(/\//g, "_")}`;
const unlocal = (f: string) => f.replace(/^events_(\d{4}-\d{2}-\d{2})_/, "events/$1/").replace(/^ratings_/, "ratings/");
async function paths(prefix: string): Promise<string[]> {
  if (LOCAL) return (await (await fs()).readdir(LOCAL)).map(unlocal).filter((f) => f.startsWith(prefix));
  const out: string[] = []; let cursor: string | undefined;
  do { const page = await list({ prefix, cursor, limit: 1000 }); out.push(...page.blobs.map((b) => b.pathname)); cursor = page.hasMore ? page.cursor : undefined; } while (cursor && out.length < 50000);
  return out;
}
async function read(path: string): Promise<Ev[]> {
  try {
    if (LOCAL) return JSON.parse(await (await fs()).readFile(local(path), "utf8"));
    const r = await get(path, { access: "private", useCache: false });
    return r && r.statusCode === 200 && r.stream ? JSON.parse(await new Response(r.stream).text()) : [];
  } catch { return []; }
}

/** A batch of events from the extension. */
export async function POST(request: Request) {
  if (!storeReady()) return reply(503, { error: "Usage counts are not set up on the server yet." });
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return reply(400, { error: "Bad request." }); }
  const ver = typeof b.version === "string" && /^[0-9][0-9.]{0,15}$/.test(b.version) ? b.version : "0";
  const day = new Date().toISOString().slice(0, 10);
  const events = (Array.isArray(b.events) ? b.events.slice(0, 50) : []).map((e) => clean(e, day, ver)).filter((e): e is Ev => !!e);
  if (!events.length) return reply(400, { error: "Bad request." });
  const path = `events/${day}/${crypto.randomUUID().replace(/-/g, "")}.json`;
  const body = JSON.stringify(events);
  if (LOCAL) await (await fs()).writeFile(local(path), body);
  else await put(path, body, { access: "private", addRandomSuffix: false, contentType: "application/json" });
  return reply(200, { ok: true, kept: events.length });
}

// ── The dashboard's numbers (admin only) ─────────────────────────────────────
type Count = Record<string, number>;
const bump = (m: Count, k: string, by = 1) => { m[k] = (m[k] ?? 0) + by; };
const median = (a: number[]) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };

export async function GET(request: Request) {
  if (!adminCode() || !storeReady()) return reply(503, { error: "The engagement dashboard is not set up on the server yet." });
  if (!admin(request)) return reply(401, { error: "That admin code is not right." });
  const days = Math.min(365, Math.max(1, Number(new URL(request.url).searchParams.get("days")) || 90));
  const since = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10);

  const files = (await paths("events/")).filter((p) => (p.slice(7, 17) >= since));
  const evs: Ev[] = [];
  for (let i = 0; i < files.length; i += 24) (await Promise.all(files.slice(i, i + 24).map(read))).forEach((b) => evs.push(...b));
  const ratings = (await paths("ratings/")).map((p) => /^ratings\/[a-z0-9]+__([a-z0-9-]+)__([1-5])__(\d{4}-\d{2}-\d{2})__([0-9.]+)$/.exec(p))
    .filter((m): m is RegExpExecArray => !!m && m[3] >= since).map((m) => ({ p: m[1], stars: Number(m[2]), day: m[3] }));

  const byDay: Record<string, { opens: number; starts: number; finishes: number; ratings: number }> = {};
  const dayRow = (d: string) => (byDay[d] ??= { opens: 0, starts: 0, finishes: 0, ratings: 0 });
  type Proc = { starts: number; fromOracle: number; finishes: number; minutes: number[]; quizTaken: number; quizSkipped: number; quizRight: number; quizTotal: number; stars: number[] };
  const procs: Record<string, Proc> = {};
  const proc = (p: string) => (procs[p] ??= { starts: 0, fromOracle: 0, finishes: 0, minutes: [], quizTaken: 0, quizSkipped: 0, quizRight: 0, quizTotal: 0, stars: [] });
  type StepRow = { p: string; n: number; s: string; left: number; nothere: number; notit: number; dropped: number; contact: number };
  const steps: Record<string, StepRow> = {};
  const step = (e: Ev) => { const k = `${e.p}|${e.n}`; return (steps[k] ??= { p: e.p!, n: e.n!, s: "", left: 0, nothere: 0, notit: 0, dropped: 0, contact: 0 }); };
  const runs: Record<string, { p: string; max: number; s: string; done: boolean }> = {};
  const teams: Count = {}, versions: Count = {}, screens: Count = {}, notsure: Count = {}, missed: Record<string, { p: string; q: string; n: number }> = {};
  let search0 = 0, screen0 = 0, guide = 0;

  for (const e of evs) {
    if (e.t === "open") { dayRow(e.day).opens++; bump(versions, e.ver); continue; }
    if (e.t === "search0") { search0++; continue; }
    if (e.t === "screen0") { screen0++; continue; }
    if (e.t === "guide") { guide++; continue; }
    if (e.t === "screen" && e.sc) { bump(screens, e.sc); continue; }
    if (e.t === "notsure" && e.p) { bump(notsure, e.p); continue; }
    if (!e.p) continue;
    const P = proc(e.p);
    if (e.t === "start") { P.starts++; if (e.via === "oracle") P.fromOracle++; dayRow(e.day).starts++; if (e.r) runs[e.r] ??= { p: e.p, max: e.n ?? 1, s: "", done: false }; }
    else if (e.t === "step" && e.r && e.n) { const R = (runs[e.r] ??= { p: e.p, max: 0, s: "", done: false }); if (e.n >= R.max) { R.max = e.n; R.s = e.s ?? R.s; } }
    else if (e.t === "finish") { P.finishes++; dayRow(e.day).finishes++; if (e.v !== undefined) P.minutes.push(e.v); if (e.r && runs[e.r]) runs[e.r].done = true; else if (e.r) runs[e.r] = { p: e.p, max: 0, s: "", done: true }; }
    else if ((e.t === "left" || e.t === "nothere" || e.t === "notit") && e.n) { const S = step(e); S[e.t]++; if (e.s) S.s = e.s; }
    else if (e.t === "contact") { bump(teams, e.team || "Other"); if (e.n) step(e).contact++; }
    else if (e.t === "quiz") { P.quizTaken++; P.quizRight += e.v ?? 0; P.quizTotal += e.k ?? 0; for (const q of e.q ?? []) { const k = `${e.p}|${q}`; (missed[k] ??= { p: e.p, q, n: 0 }).n++; } }
    else if (e.t === "quiz0") P.quizSkipped++;
  }
  // Where runs stopped: the furthest step of each run that didn't finish (runs still under way today are left out).
  const today = new Date().toISOString().slice(0, 10);
  const lastDay: Record<string, string> = {};
  for (const e of evs) if (e.r) lastDay[e.r] = e.day > (lastDay[e.r] ?? "") ? e.day : lastDay[e.r];
  for (const [r, R] of Object.entries(runs)) if (!R.done && R.max && lastDay[r] < today) { const S = step({ t: "step", p: R.p, n: R.max, day: "", ver: "" }); S.dropped++; if (R.s && !S.s) S.s = R.s; }
  for (const r of ratings) { proc(r.p).stars.push(r.stars); dayRow(r.day).ratings++; }

  const sortObj = (m: Count) => Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ k, n }));
  return reply(200, {
    generated: new Date().toISOString(), days, since,
    totals: {
      opens: Object.values(byDay).reduce((a, d) => a + d.opens, 0),
      starts: Object.values(procs).reduce((a, p) => a + p.starts, 0),
      finishes: Object.values(procs).reduce((a, p) => a + p.finishes, 0),
      ratings: ratings.length, avgStars: ratings.length ? ratings.reduce((a, r) => a + r.stars, 0) / ratings.length : null,
      guide, search0, screen0,
    },
    byDay: Object.entries(byDay).sort(([a], [b]) => a.localeCompare(b)).map(([day, d]) => ({ day, ...d })),
    processes: Object.entries(procs).map(([p, P]) => ({
      p, starts: P.starts, fromOracle: P.fromOracle, finishes: P.finishes, medianMinutes: median(P.minutes),
      quizTaken: P.quizTaken, quizSkipped: P.quizSkipped, quizPct: P.quizTotal ? Math.round((P.quizRight / P.quizTotal) * 100) : null,
      ratings: P.stars.length, avgStars: P.stars.length ? P.stars.reduce((a, b) => a + b, 0) / P.stars.length : null,
    })).sort((a, b) => b.starts - a.starts),
    steps: Object.values(steps).map((S) => ({ ...S, total: S.left + S.nothere + S.notit + S.dropped })).sort((a, b) => b.total - a.total).slice(0, 40),
    missed: Object.values(missed).sort((a, b) => b.n - a.n).slice(0, 20),
    teams: sortObj(teams), screens: sortObj(screens), notsure: sortObj(notsure), versions: sortObj(versions),
  });
}
