"use client";
// Print, Export to Excel and Share act on what is on screen, filters applied.
// HCM Academy results: the daily Oracle report (HCM Academy Results, CSV or Excel) that Power Automate saves to
// OneDrive › HCM Academy › Oracle reports. The file is read in this browser only and never uploaded.
// One row per learner per course; columns are found by name, in any order.
import { useMemo, useState } from "react";
import { C, card, td, th } from "../engagement/ui";

type Rec = { name: string; pn: string; id: string; bu: string; dept: string; mgr: string; course: string; kind: "pre" | "post" | "course"; enr: Date | null; score: number | null; result: string; done: boolean; gone: boolean };
type Cell = string | number | Date | null | undefined;

const COLS: Record<string, string[]> = {
  name: ["learner name", "learner", "name", "full name", "person name", "display name"], pn: ["person number", "employee number", "person id"],
  bu: ["business unit", "business unit name"], dept: ["department", "department name"], mgr: ["line manager", "manager", "manager name", "line manager name"],
  course: ["learning item title", "learning item", "course title", "course", "title"], status: ["enrollment status", "status", "assignment status"],
  enr: ["enrollment date", "enrolled on", "enrolled date", "assignment date"], comp: ["completion date", "completed on", "completed date"],
  score: ["score"], result: ["result"], final: ["final %", "final percent", "final score", "final percentage", "final"],
};
const norm = (s: Cell) => String(s ?? "").replace(/^\uFEFF/, "").toLowerCase().replace(/\s+/g, " ").trim();
const DAY = 864e5;
const today = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); })();
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);
const fp = (v: number | null) => (v === null ? "–" : `${v}%`);
const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const pl = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const fmtD = (d: Date | null) => (d ? d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "–");

function csv(text: string): string[][] {
  const head = text.slice(0, Math.max(0, text.indexOf("\n")) || text.length);
  const d = [",", ";", "\t"].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const out: string[][] = []; let row: string[] = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; continue; }
    if (c === '"') q = true; else if (c === d) { row.push(f); f = ""; } else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); out.push(row); row = []; f = ""; } else f += c;
  }
  if (f || row.length) { row.push(f); out.push(row); }
  return out.filter((r) => r.some((x) => String(x).trim()));
}
function date(v: Cell): Date | null {
  if (v instanceof Date) return isNaN(+v) ? null : new Date(v.getFullYear(), v.getMonth(), v.getDate());
  const s = String(v ?? "").trim(); if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if (m) { let y = +m[3]; if (y < 100) y += 2000; return new Date(y, +m[1] - 1, +m[2]); }
  const t = Date.parse(s); if (isNaN(t)) return null; const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
function num(v: Cell): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? (v > 0 && v <= 1 ? v * 100 : v) : null;
  const n = parseFloat(String(v ?? "").replace(/[%,\s]/g, "")); return isNaN(n) ? null : n;
}
const kindOf = (t: string): Rec["kind"] => (/post[-\s]?(assess|test)/i.test(t) ? "post" : /pre[-\s]?(assess|test)/i.test(t) ? "pre" : "course");
const passed = (r: Rec) => (r.result && /pass|fail/i.test(r.result) ? /pass/i.test(r.result) && !/not|fail/i.test(r.result) : r.score !== null && r.score >= 80);
const tookPost = (r: Rec) => r.kind === "post" && !r.gone && (r.done || r.score !== null);

function toRecs(aoa: Cell[][]): { recs: Rec[]; hasEnr: boolean } {
  let hi = -1, map: Record<string, number> = {};
  for (let i = 0; i < Math.min(aoa.length, 20); i++) {
    const h = aoa[i].map(norm), m: Record<string, number> = {};
    for (const k in COLS) { const j = h.findIndex((x) => COLS[k].includes(x)); if (j >= 0) m[k] = j; }
    if ("course" in m && ("name" in m || "pn" in m)) { hi = i; map = m; break; }
  }
  if (hi < 0) throw new Error("This file isn't the HCM Academy Results report: it needs a course title column and a Learner or Person Number column.");
  const g = (r: Cell[], k: string): Cell => (k in map ? r[map[k]] : "");
  const t = (r: Cell[], k: string) => { const v = g(r, k); return v instanceof Date ? fmtD(v) : String(v ?? "").trim(); };
  const recs = aoa.slice(hi + 1).map((r) => {
    const course = t(r, "course"), name = t(r, "name"), pn = t(r, "pn"), status = t(r, "status"), result = t(r, "result");
    const said = `${status} ${result}`, no = /\bnot\b|in ?progress|incomplete/i.test(said);
    return {
      name: name || pn, pn, id: pn || name, bu: t(r, "bu"), dept: t(r, "dept"), mgr: t(r, "mgr"), course, kind: kindOf(course),
      enr: date(g(r, "enr")), score: num(g(r, "final")) ?? num(g(r, "score")), result,
      done: !no && (/complet|pass|fail/i.test(said) || !!date(g(r, "comp"))),
      gone: /withdr|cancel|drop|inactive|expired|rejected/i.test(status),
    };
  }).filter((r) => r.course && r.id);
  return { recs, hasEnr: "enr" in map };
}

declare global { interface Window { XLSX?: { read: (d: ArrayBuffer, o: object) => { SheetNames: string[]; Sheets: Record<string, unknown> }; utils: { sheet_to_json: (s: unknown, o: object) => Cell[][]; aoa_to_sheet: (a: (string | number)[][]) => unknown; book_new: () => unknown; book_append_sheet: (wb: unknown, ws: unknown, name: string) => void }; write: (wb: unknown, o: object) => ArrayBuffer } } }
let xlsxLoad: Promise<void> | null = null;
// SheetJS ships with the site (no CDN), loaded only when an Excel file is opened or exported.
const needXLSX = () => xlsxLoad ?? (xlsxLoad = import("xlsx").then((m) => { window.XLSX = ((m as { default?: unknown }).default ?? m) as Window["XLSX"]; }).catch(() => { xlsxLoad = null; throw new Error("Couldn't load the Excel reader. Try the CSV version of the report."); }));

function Kpi({ label, value, sub, warn }: { label: string; value: string | number; sub?: string; warn?: boolean }) {
  return <div style={card}><div style={{ color: C.muted, fontSize: 13 }}>{label}</div><div style={{ fontSize: 28, fontWeight: 700, color: warn ? C.low : C.text }}>{value}</div>{sub && <div style={{ color: C.muted, fontSize: 12 }}>{sub}</div>}</div>;
}
function Section({ title, note, right, children }: { title: string; note?: string; right?: React.ReactNode; children: React.ReactNode }) {
  return <section style={{ ...card, marginBottom: 16 }}>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "space-between", alignItems: "flex-start" }}><div><h2 style={{ fontSize: 16, margin: "0 0 4px" }}>{title}</h2>{note && <p style={{ color: C.muted, fontSize: 13, margin: "0 0 12px" }}>{note}</p>}</div>{right}</div>
    {children}
  </section>;
}
function Bar({ p, low }: { p: number | null; low?: boolean }) {
  return <span style={{ display: "block", height: 8, borderRadius: 4, background: "rgba(255,255,255,.08)", minWidth: 60 }}><span style={{ display: "block", height: 8, borderRadius: 4, width: `${p ?? 0}%`, background: low ? C.low : C.gold }} /></span>;
}
const sel: React.CSSProperties = { padding: "8px 10px", borderRadius: 8, border: `1px solid ${C.line}`, background: "#111", color: C.text, fontSize: 14 };
const btn: React.CSSProperties = { padding: "8px 14px", borderRadius: 8, border: `1px solid ${C.line}`, background: "transparent", color: C.text, fontWeight: 600, cursor: "pointer", fontSize: 14 };
const num_: React.CSSProperties = { ...td, textAlign: "right", fontVariantNumeric: "tabular-nums" };

export default function Academy() {
  const [recs, setRecs] = useState<Rec[]>([]), [hasEnr, setHasEnr] = useState(false);
  const [src, setSrc] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [drag, setDrag] = useState(false);
  const [bu, setBu] = useState(""), [dept, setDept] = useState(""), [mgr, setMgr] = useState(""), [q, setQ] = useState("");
  const [by, setBy] = useState<"dept" | "bu" | "mgr">("dept"), [sort, setSort] = useState("low"), [days, setDays] = useState(14);
  const [allC, setAllC] = useState(false), [allS, setAllS] = useState(false), [copied, setCopied] = useState("");
  const [note, setNote] = useState("");

  async function open(f?: File) {
    if (!f) return; setErr(""); setBusy(true);
    try {
      let aoa: Cell[][];
      if (/\.xlsx?$/i.test(f.name)) { await needXLSX(); const wb = window.XLSX!.read(await f.arrayBuffer(), { type: "array", cellDates: true }); aoa = window.XLSX!.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: "" }); }
      else aoa = csv(await f.text());
      const r = toRecs(aoa); if (!r.recs.length) throw new Error("The file has the right headings but no learner rows.");
      setRecs(r.recs); setHasEnr(r.hasEnr); setSrc(`${f.name} · ${r.recs.length} rows · saved ${fmtD(new Date(f.lastModified))}`); setBu(""); setDept(""); setMgr(""); setAllC(false); setAllS(false);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }

  const v = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const R = recs.filter((r) => (!bu || r.bu === bu) && (!dept || r.dept === dept) && (!mgr || r.mgr === mgr) && (!ql || r.name.toLowerCase().includes(ql) || r.pn.toLowerCase().includes(ql)));
    const act = R.filter((r) => !r.gone), done = act.filter((r) => r.done).length;
    const people = new Set(R.map((r) => r.id)), order = new Map<string, number>();
    for (const r of recs) if (!order.has(r.course)) order.set(r.course, order.size);
    const pp = new Map<string, { pre: number | null; post: number | null; took: boolean; pass: boolean }>();
    for (const r of R) {
      let p = pp.get(r.id); if (!p) pp.set(r.id, (p = { pre: null, post: null, took: false, pass: false }));
      if (r.gone) continue;
      if (r.kind === "pre" && r.score !== null) p.pre = Math.max(p.pre ?? -1, r.score);
      if (r.kind === "post") { if (r.score !== null) p.post = Math.max(p.post ?? -1, r.score); if (tookPost(r)) { p.took = true; if (passed(r)) p.pass = true; } }
    }
    const P = [...pp.values()], took = P.filter((p) => p.took).length, pass = P.filter((p) => p.pass).length;
    const pairs = P.filter((p) => p.pre !== null && p.post !== null), gain = pairs.length ? Math.round(avg(pairs.map((p) => p.post! - p.pre!))!) : null;
    const stall = act.filter((r) => !r.done).map((r) => ({ ...r, days: r.enr ? Math.round((+today - +r.enr) / DAY) : null })).filter((r) => r.days === null || r.days >= days);
    const sm = new Map<string, { name: string; pn: string; dept: string; mgr: string; first: string; ord: number; open: number; days: number | null }>();
    for (const r of stall) {
      let g = sm.get(r.id); if (!g) sm.set(r.id, (g = { name: r.name, pn: r.pn, dept: r.dept, mgr: r.mgr, first: r.course, ord: 1e9, open: 0, days: r.days }));
      g.open++; if (r.days !== null && (g.days === null || r.days > g.days)) g.days = r.days;
      const o = order.get(r.course) ?? 1e9; if (o < g.ord) { g.ord = o; g.first = r.course; }
    }
    const stalled = [...sm.values()].sort((a, b) => (b.days ?? -1) - (a.days ?? -1) || b.open - a.open || a.name.localeCompare(b.name));
    const cnt = new Map<string, number>(); for (const r of act) cnt.set(r.id, (cnt.get(r.id) ?? 0) + 1);
    const cm = new Map<string, { name: string; kind: Rec["kind"]; n: number; d: number; sc: number[]; took: number; pass: number; ord: number; p: number }>();
    for (const r of act) {
      let c = cm.get(r.course); if (!c) cm.set(r.course, (c = { name: r.course, kind: r.kind, n: 0, d: 0, sc: [], took: 0, pass: 0, ord: order.get(r.course) ?? 0, p: 0 }));
      c.n++; if (r.done) c.d++; if (r.score !== null) c.sc.push(r.score); if (tookPost(r)) { c.took++; if (passed(r)) c.pass++; }
    }
    const courses = [...cm.values()]; for (const c of courses) c.p = c.n ? c.d / c.n : 0;
    courses.sort(sort === "low" ? (a, b) => a.p - b.p || b.n - a.n : sort === "high" ? (a, b) => b.p - a.p || b.n - a.n : sort === "n" ? (a, b) => b.n - a.n || a.ord - b.ord : (a, b) => a.ord - b.ord);
    const gm = new Map<string, { k: string; ids: Set<string>; n: number; d: number }>();
    for (const r of R) { const k = r[by] || "(not set)"; let g = gm.get(k); if (!g) gm.set(k, (g = { k, ids: new Set(), n: 0, d: 0 })); g.ids.add(r.id); if (!r.gone) { g.n++; if (r.done) g.d++; } }
    const stallIds = new Set(stalled.map((s) => s.pn || s.name));
    const groups = [...gm.values()].map((g) => { let t = 0, ps = 0, st = 0; for (const id of g.ids) { const p = pp.get(id); if (p?.took) { t++; if (p.pass) ps++; } if (stallIds.has(id)) st++; } return { ...g, p: pct(g.d, g.n), t, ps, st }; })
      .sort((a, b) => (a.p ?? 101) - (b.p ?? 101) || b.ids.size - a.ids.size);
    const preS = P.filter((p) => p.pre !== null).map((p) => p.pre!), postS = P.filter((p) => p.post !== null).map((p) => p.post!);
    return { R, act, done, people, took, pass, pairs, gain, stalled, cnt, courses, groups, preS, postS };
  }, [recs, bu, dept, mgr, q, by, sort, days]);

  const opts = (k: "bu" | "dept" | "mgr") => [...new Set(recs.map((r) => r[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const loader = (
    <label htmlFor="acad-file" style={{ ...card, display: "flex", flexDirection: "column", alignItems: "center", gap: 10, padding: 28, textAlign: "center", cursor: "pointer", borderStyle: "dashed", borderColor: drag ? C.gold : C.line }}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); void open(e.dataTransfer.files[0]); }}>
      <span style={{ padding: "10px 18px", borderRadius: 8, background: C.gold, color: "#1C1C1C", fontWeight: 700 }}>{busy ? "Reading…" : recs.length ? "Open another day's file" : "Open the HCM Academy Results file"}</span>
      <span style={{ color: C.muted, fontSize: 13 }}>Or drop it here. Today's file is in OneDrive › HCM Academy › Oracle reports. It's read in this browser only: nothing is uploaded or saved.</span>
      {src && <span style={{ color: C.gold, fontSize: 13 }}>{src}</span>}
      {err && <span role="alert" style={{ color: C.low, fontSize: 13, fontWeight: 600 }}>{err}</span>}
      <input id="acad-file" type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ""; }} />
    </label>
  );

  if (!recs.length) return (
    <main style={{ maxWidth: 640, margin: "56px auto", padding: "0 24px" }}>
      <h1 style={{ fontSize: 24, margin: "0 0 6px" }}>HCM Academy</h1>
      <p style={{ color: C.muted, fontSize: 14, margin: "0 0 20px" }}>Completion and pass rates for HCM Fundamentals, by course and team, pre vs post assessment scores, and who's stalled. Open the day's results file from Oracle.</p>
      {loader}
      <p style={{ color: C.muted, fontSize: 13, marginTop: 16 }}><a href="https://vanderbilt365-my.sharepoint.com/personal/matthew_estes_vanderbilt_edu/Documents/HCM%20Academy/Oracle%20reports" target="_blank" rel="noreferrer" style={{ color: C.gold }}>Open the Oracle reports folder in OneDrive</a></p>
    </main>
  );

  const { act, done, people, took, pass, pairs, gain, stalled, cnt, courses, groups, preS, postS } = v;
  const cp = pct(done, act.length), lowN = courses.filter((c) => c.p < 0.5).length, shownC = allC ? courses : courses.slice(0, 12), shownS = allS ? stalled : stalled.slice(0, 25);
  const n80 = postS.filter((x) => x >= 80).length, r0 = (x: number | null) => (x === null ? "–" : `${Math.round(x)}%`);
  const B: [number, number, string][] = [[90, 1e9, "90–100%"], [80, 90, "80–89%"], [70, 80, "70–79%"], [60, 70, "60–69%"], [-1e9, 60, "Under 60%"]];
  const dist = B.map(([lo, hi, l]) => ({ l, ok: lo >= 80, a: preS.filter((x) => x >= lo && x < hi).length, b: postS.filter((x) => x >= lo && x < hi).length })), mx = Math.max(1, ...dist.flatMap((d) => [d.a, d.b]));
  async function copy() {
    const t = [["Learner", "Person number", "Department", "Line manager", "Next course to finish", "Unfinished courses", "Days since enrolling"], ...stalled.map((s) => [s.name, s.pn, s.dept, s.mgr, s.first, s.open, s.days ?? ""])].map((a) => a.map((x) => String(x).replace(/[\t\n]/g, " ")).join("\t")).join("\n");
    try { await navigator.clipboard.writeText(t); setCopied("Copied: paste into Excel"); } catch { setCopied("Couldn't copy"); }
    setTimeout(() => setCopied(""), 2500);
  }

  // Export: one Excel workbook of what's on screen (with the filters applied). Share: the same file plus a short summary.
  const scope = [bu && `Business unit: ${bu}`, dept && `Department: ${dept}`, mgr && `Manager: ${mgr}`, q.trim() && `Search: ${q.trim()}`].filter(Boolean).join(" · ") || "Everyone";
  const stamp = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
  const fileName = `HCM Academy summary ${stamp}.xlsx`;
  const summary = [
    `HCM Academy results (${src.split(" · ")[0]}), ${scope}`,
    `${fp(cp)} of enrollments complete (${done} of ${act.length}) across ${pl(people.size, "learner", "learners")}.`,
    took ? `${fp(pct(pass, took))} passed the post-assessment (${pass} of ${took} who took it; 80% to pass).` : "No post-assessment results yet.",
    gain !== null ? `Average score gain pre to post: ${gain >= 0 ? "+" : ""}${gain} points (${pl(pairs.length, "learner", "learners")}).` : "",
    `${pl(stalled.length, "learner has", "learners have")} unfinished courses.`,
    lowN ? `Lowest completion: ${courses.slice().sort((a, b) => a.p - b.p).slice(0, 3).map((c) => `${c.name} (${Math.round(c.p * 100)}%)`).join(", ")}.` : "",
  ].filter(Boolean).join("\n");
  async function workbook(): Promise<Blob> {
    await needXLSX(); const X = window.XLSX!;
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([["HCM Academy summary"], ["Source", src], ["Showing", scope], ["Exported", new Date().toLocaleString()], [], ...summary.split("\n").map((l) => [l])]), "Summary");
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([["Course", "Enrolled", "Complete", "% complete", "Post-assessment pass rate", "Average score"], ...courses.map((c) => [c.name, c.n, c.d, Math.round(c.p * 100), c.took ? pct(c.pass, c.took) ?? "" : "", c.sc.length ? Math.round(avg(c.sc)!) : ""])]), "Courses");
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([[by === "dept" ? "Department" : by === "bu" ? "Business unit" : "Manager", "Learners", "Enrollments", "Complete", "% complete", "Took post", "Passed post", "Stalled"], ...groups.map((g) => [g.k, g.ids.size, g.n, g.d, g.p ?? "", g.t, g.ps, g.st])]), "Teams");
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([["Learner", "Person number", "Department", "Manager", "Next course to finish", "Unfinished courses", "Days since enrolling"], ...stalled.map((s) => [s.name, s.pn, s.dept, s.mgr, s.first, s.open, s.days ?? ""])]), "Stalled");
    return new Blob([X.write(wb, { bookType: "xlsx", type: "array" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }
  function download(b: Blob) { const u = URL.createObjectURL(b), a = document.createElement("a"); a.href = u; a.download = fileName; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000); }
  async function exportFile() { setNote(""); try { download(await workbook()); setNote(`Saved ${fileName} to your Downloads.`); } catch (e) { setNote(e instanceof Error ? e.message : String(e)); } }
  async function share() {
    setNote("");
    try {
      const file = new File([await workbook()], fileName, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const data = { title: "HCM Academy summary", text: summary, files: [file] };
      if (navigator.canShare?.(data)) { await navigator.share(data); setNote("Shared."); return; }
      download(await workbook());
      try { await navigator.clipboard.writeText(summary); } catch {}
      window.location.href = `mailto:?subject=${encodeURIComponent(`HCM Academy summary ${stamp}`)}&body=${encodeURIComponent(`${summary}\n\n(Attach ${fileName} from your Downloads.)`)}`;
      setNote(`Opened an email with the summary. Attach ${fileName} from your Downloads; the summary is also copied.`);
    } catch (e) { if (!(e instanceof DOMException && e.name === "AbortError")) setNote(e instanceof Error ? e.message : String(e)); }
  }

  return (
    <main style={{ maxWidth: 1128, margin: "0 auto", padding: "24px" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start", justifyContent: "space-between", marginBottom: 16 }}>
        <div style={{ flex: "1 1 360px" }}>
          <h1 style={{ fontSize: 24, margin: "0 0 6px" }}>HCM Academy</h1>
          <p style={{ fontSize: 18, margin: 0 }}><b style={{ color: C.gold }}>{fp(cp)}</b> of enrollments are complete{took ? <>, and <b style={{ color: C.gold }}>{fp(pct(pass, took))}</b> of post-assessment takers passed</> : null}.</p>
        </div>
        <div className="no-print" style={{ flex: "0 1 420px" }}>{loader}</div>
      </div>
      <style>{`@media print{@page{margin:12mm}.no-print,header nav{display:none!important}html,body,main{background:#1C1C1C!important}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}section{break-inside:avoid}main select,main button{display:none!important}footer{display:none}}`}</style>
      <div className="no-print" style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 16 }}>
        <button style={btn} onClick={() => window.print()}>Print</button>
        <button style={btn} onClick={() => void exportFile()}>Export to Excel</button>
        <button style={{ ...btn, background: C.gold, color: "#1C1C1C", borderColor: C.gold }} onClick={() => void share()}>Share</button>
        <span style={{ color: C.muted, fontSize: 13 }}>{note || `Showing: ${scope}. The export includes learner names, so share it only with people approved to see results.`}</span>
      </div>

      <div className="no-print" style={{ ...card, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, alignItems: "end", marginBottom: 16 }}>
        {(["bu", "dept", "mgr"] as const).map((k) => opts(k).length ? <label key={k} style={{ display: "grid", gap: 4, fontSize: 12, color: C.muted }}>{k === "bu" ? "Business unit" : k === "dept" ? "Department" : "Manager"}
          <select style={{ ...sel, width: "100%" }} value={k === "bu" ? bu : k === "dept" ? dept : mgr} onChange={(e) => (k === "bu" ? setBu : k === "dept" ? setDept : setMgr)(e.target.value)}><option value="">All</option>{opts(k).map((o) => <option key={o}>{o}</option>)}</select></label> : null)}
        <label style={{ display: "grid", gap: 4, fontSize: 12, color: C.muted }}>Find a learner<input style={{ ...sel, width: "100%", minWidth: 0 }} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or person number" /></label>
        <button style={btn} onClick={() => { setBu(""); setDept(""); setMgr(""); setQ(""); }}>Clear filters</button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginBottom: 16 }}>
        <Kpi label="Learners" value={people.size} sub={`${act.length} active enrollments`} />
        <Kpi label="Enrollments complete" value={fp(cp)} sub={`${done} of ${act.length}`} />
        <Kpi label="Passed the post-assessment" value={fp(pct(pass, took))} sub={took ? `${pass} of ${took} who took it · 80% to pass` : "No post-assessment results yet"} />
        <Kpi label="Average score gain" value={gain === null ? "–" : `${gain >= 0 ? "+" : ""}${gain}`} sub={pairs.length ? `points, pre to post, ${pl(pairs.length, "learner", "learners")}` : "Needs pre and post scores"} />
        <Kpi label="Learners stalled" value={stalled.length} warn={stalled.length > 0} sub={hasEnr && days ? `a course unfinished ${days}+ days after enrolling` : "with a course not finished"} />
      </div>

      <Section title="Completion by course" note={`${pl(courses.length, "course", "courses")}. ${lowN ? `${lowN} under 50% complete, in red.` : "Every course is at least half complete."}`}
        right={<select style={sel} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort courses"><option value="low">Lowest completion first</option><option value="high">Highest completion first</option><option value="ord">Order in the report</option><option value="n">Most enrolled</option></select>}>
        <div style={{ display: "grid", gap: 8 }}>{shownC.map((c) => {
          const p = Math.round(c.p * 100), extra = c.kind === "post" && c.took ? ` · ${pct(c.pass, c.took)}% passed` : c.kind === "pre" && c.sc.length ? ` · average score ${Math.round(avg(c.sc)!)}%` : "";
          return <div key={c.name} style={{ display: "grid", gridTemplateColumns: "minmax(140px, 40%) 1fr 48px", gap: 10, alignItems: "center", fontSize: 13 }}>
            <span><span style={{ display: "block", fontWeight: 600, color: C.text }}>{c.name}</span><span style={{ color: C.muted, fontSize: 12 }}>{c.d} of {c.n} complete{extra}</span></span>
            <Bar p={p} low={c.p < 0.5} /><span style={{ textAlign: "right", fontWeight: 700 }}>{p}%</span>
          </div>;
        })}</div>
        {courses.length > 12 && <button style={{ ...btn, marginTop: 12 }} onClick={() => setAllC(!allC)}>{allC ? "Show fewer" : `Show all ${courses.length} courses`}</button>}
      </Section>

      <Section title={`Engagement by ${by === "dept" ? "department" : by === "bu" ? "business unit" : "manager"}`} note="Lowest completion first. Post pass rate counts learners who took the post-assessment."
        right={<select style={sel} value={by} onChange={(e) => setBy(e.target.value as typeof by)} aria-label="Group by"><option value="dept">Department</option>{opts("bu").length ? <option value="bu">Business unit</option> : null}{opts("mgr").length ? <option value="mgr">Manager</option> : null}</select>}>
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
          <thead><tr><th style={th}>Group</th><th style={{ ...th, textAlign: "right" }}>Learners</th><th style={th}>Enrollments complete</th><th style={{ ...th, textAlign: "right" }}>Post pass rate</th><th style={{ ...th, textAlign: "right" }}>Stalled</th></tr></thead>
          <tbody>{groups.map((g) => <tr key={g.k}><td style={td}>{g.k}</td><td style={num_}>{g.ids.size}</td>
            <td style={td}><span style={{ display: "grid", gridTemplateColumns: "1fr 44px", gap: 8, alignItems: "center" }}><Bar p={g.p} low={g.p !== null && g.p < 50} /><b style={{ textAlign: "right" }}>{fp(g.p)}</b></span></td>
            <td style={num_}>{g.t ? <>{fp(pct(g.ps, g.t))} <span style={{ color: C.muted, fontSize: 12 }}>{g.ps} of {g.t}</span></> : "–"}</td>
            <td style={{ ...num_, color: g.st ? C.low : C.text, fontWeight: g.st ? 700 : 400 }}>{g.st}</td></tr>)}</tbody>
        </table></div>
      </Section>

      <Section title="Pre vs post assessment" note={!preS.length && !postS.length ? 'No pre- or post-assessment scores yet. The dashboard looks for course titles containing "pre-assessment" and "post-assessment".' : pairs.length ? `${pl(pairs.length, "learner has", "learners have")} both scores. On average they moved from ${r0(avg(pairs.map((p) => p.pre!)))} to ${r0(avg(pairs.map((p) => p.post!)))}.` : "No learner has both a pre and a post score yet."}>
        {(preS.length > 0 || postS.length > 0) && <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginBottom: 16 }}>
            <Kpi label="Average pre" value={r0(avg(preS))} sub={pl(preS.length, "learner", "learners")} />
            <Kpi label="Average post" value={r0(avg(postS))} sub={pl(postS.length, "learner", "learners")} />
            <Kpi label="80% or higher on the post" value={fp(pct(n80, postS.length))} sub={postS.length ? `${n80} of ${postS.length}` : "No post scores yet"} />
          </div>
          <div style={{ display: "grid", gap: 10, maxWidth: 760 }}>{dist.map((d) => <div key={d.l} style={{ display: "grid", gridTemplateColumns: "90px 1fr", gap: 12, alignItems: "center", fontSize: 13 }}>
            <span><b>{d.l}</b>{d.ok && <span style={{ display: "block", color: C.gold, fontSize: 11 }}>Passing</span>}</span>
            <span style={{ display: "grid", gap: 4 }}>{([["Pre", d.a, "rgba(255,255,255,.3)"], ["Post", d.b, C.gold]] as const).map(([l, n, c]) => <span key={l} style={{ display: "flex", alignItems: "center", gap: 8, color: C.muted }}><span style={{ width: 32 }}>{l}</span><span style={{ height: 8, borderRadius: 4, background: c, width: `calc(${n / mx} * (100% - 80px))`, minWidth: 2 }} />{n}</span>)}</span>
          </div>)}</div>
        </>}
      </Section>

      <Section title="Who's stalled" note={stalled.length ? `${pl(stalled.length, "learner has", "learners have")} unfinished courses${hasEnr && days ? `, enrolled ${days} or more days ago` : ""}. One row per learner${hasEnr ? ", longest wait first" : ""}.${hasEnr ? "" : " Add Enrollment Date to the Oracle report to see how long each has waited."}` : "Nobody is stalled at this setting."}
        right={<span style={{ display: "flex", gap: 8 }}>{hasEnr && <select style={sel} value={days} onChange={(e) => setDays(+e.target.value)} aria-label="Enrolled at least"><option value={7}>7+ days</option><option value={14}>14+ days</option><option value={30}>30+ days</option><option value={0}>Any time</option></select>}{stalled.length > 0 && <button style={btn} onClick={() => void copy()}>{copied || "Copy list"}</button>}</span>}>
        {stalled.length > 0 && <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
          <thead><tr><th style={th}>Learner</th><th style={th}>Department</th><th style={th}>Manager</th><th style={th}>Next course to finish</th><th style={{ ...th, textAlign: "right" }}>Unfinished</th>{hasEnr && <th style={{ ...th, textAlign: "right" }}>Days</th>}</tr></thead>
          <tbody>{shownS.map((s) => <tr key={s.pn || s.name}><td style={td}>{s.name}{s.pn && s.pn !== s.name && <span style={{ color: C.muted, fontSize: 12 }}> {s.pn}</span>}</td><td style={td}>{s.dept || "–"}</td><td style={td}>{s.mgr || "–"}</td><td style={td}>{s.first}</td>
            <td style={num_}>{s.open} of {cnt.get(s.pn || s.name) ?? s.open}</td>{hasEnr && <td style={{ ...num_, color: (s.days ?? 0) >= 30 ? C.low : C.text }}>{s.days ?? "–"}</td>}</tr>)}</tbody>
        </table></div>}
        {stalled.length > 25 && <button style={{ ...btn, marginTop: 12 }} onClick={() => setAllS(!allS)}>{allS ? "Show fewer" : `Show all ${stalled.length} learners`}</button>}
      </Section>
    </main>
  );
}
