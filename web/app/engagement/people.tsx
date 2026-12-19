"use client";
// People (named): who is doing what, from a CSV export of the "HCM Coach activity" SharePoint list that the
// Power Automate flow fills (see coach2/docs/power-automate-flow.md). Like Manager Foundations' completion report,
// the file is read in this browser only and never uploaded. Only people who chose to give their name are in it.
import { useMemo, useState } from "react";
import { C, card, td, th, title } from "./ui";

type Row = { name: string; role: string; dept: string; event: string; process: string; processName: string; step: number | null; stepText: string; minutes: number | null; score: number | null; total: number | null; stars: number | null; when: string };
type Person = { key: string; name: string; role: string; dept: string; rows: Row[]; finished: Map<string, string>; stuck: Row[]; quiz: Row[]; stars: number[]; last: string };

// Column names in the export, and what else they may be called.
const COLS: Record<keyof Row, string[]> = {
  name: ["title", "name", "full name"], role: ["role"], dept: ["department", "dept"], event: ["event"],
  process: ["process", "process id"], processName: ["process name", "processname"], step: ["step"], stepText: ["step text", "steptext"],
  minutes: ["minutes"], score: ["score"], total: ["total", "out of"], stars: ["stars", "rating"], when: ["when", "created", "date"],
};
function csv(text: string): string[][] {
  const out: string[][] = []; let row: string[] = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; continue; }
    if (c === '"') q = true; else if (c === ",") { row.push(f); f = ""; } else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); out.push(row); row = []; f = ""; } else f += c;
  }
  if (f || row.length) { row.push(f); out.push(row); }
  return out.filter((r) => r.some((x) => x.trim()));
}
const norm = (s: string) => s.replace(/^﻿/, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const n = (s: string) => { const v = Number(String(s).trim()); return s.trim() && Number.isFinite(v) ? v : null; };
function parse(text: string): { rows: Row[]; missing: string[] } {
  const t = csv(text); if (!t.length) return { rows: [], missing: ["everything"] };
  const head = t[0].map(norm);
  const at: Partial<Record<keyof Row, number>> = {};
  (Object.keys(COLS) as (keyof Row)[]).forEach((k) => { const i = head.findIndex((h) => COLS[k].includes(h)); if (i >= 0) at[k] = i; });
  const missing = (["name", "event", "process"] as const).filter((k) => at[k] === undefined);
  const g = (r: string[], k: keyof Row) => (at[k] === undefined ? "" : (r[at[k]!] ?? "").trim());
  return { missing, rows: t.slice(1).map((r) => ({
    name: g(r, "name"), role: g(r, "role") || "No role given", dept: g(r, "dept") || "No department given", event: g(r, "event").toLowerCase(),
    process: g(r, "process"), processName: g(r, "processName"), step: n(g(r, "step")), stepText: g(r, "stepText"),
    minutes: n(g(r, "minutes")), score: n(g(r, "score")), total: n(g(r, "total")), stars: n(g(r, "stars")), when: g(r, "when"),
  })).filter((r) => r.name) };
}
const pname = (r: Row) => r.processName || title(r.process);
const day = (s: string) => { const d = new Date(s); return isNaN(+d) ? s : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); };

export function People() {
  const [rows, setRows] = useState<Row[] | null>(null), [note, setNote] = useState("");
  const [dept, setDept] = useState(""), [role, setRole] = useState(""), [q, setQ] = useState(""), [open, setOpen] = useState<string | null>(null);

  async function load(f: File | undefined) {
    if (!f) return;
    const { rows: r, missing } = parse(await f.text());
    setNote(missing.length ? `This file has no ${missing.join(", ")} column. Export the “HCM Coach activity” list as CSV.` : `${r.length} records from ${f.name}. Read here only, not uploaded.`);
    setRows(missing.length ? null : r);
  }
  const people = useMemo(() => {
    const m = new Map<string, Person>();
    for (const r of rows ?? []) {
      const key = `${r.name.toLowerCase()}|${r.dept.toLowerCase()}`;
      const p: Person = m.get(key) ?? { key, name: r.name, role: r.role, dept: r.dept, rows: [], finished: new Map(), stuck: [], quiz: [], stars: [], last: "" };
      p.rows.push(r); p.role = r.role || p.role;
      if (r.when > p.last) p.last = r.when;
      if (r.event === "finished") p.finished.set(pname(r), r.when > (p.finished.get(pname(r)) ?? "") ? r.when : p.finished.get(pname(r))!);
      else if (r.event === "stuck") p.stuck.push(r);
      else if (r.event === "quiz") p.quiz.push(r);
      else if (r.event === "rating" && r.stars) p.stars.push(r.stars);
      m.set(key, p);
    }
    return [...m.values()];
  }, [rows]);
  const depts = [...new Set(people.map((p) => p.dept))].sort(), roles = [...new Set(people.map((p) => p.role))].sort();
  const shown = people.filter((p) => (!dept || p.dept === dept) && (!role || p.role === role) && (!q || p.name.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => a.dept.localeCompare(b.dept) || a.name.localeCompare(b.name));
  const byDept = useMemo(() => {
    const m = new Map<string, Person[]>(); for (const p of shown) m.set(p.dept, [...(m.get(p.dept) ?? []), p]);
    return [...m.entries()];
  }, [shown]);
  const quizPct = (p: Person) => { const t = p.quiz.reduce((a, r) => a + (r.total ?? 0), 0); return t ? Math.round((p.quiz.reduce((a, r) => a + (r.score ?? 0), 0) / t) * 100) : null; };
  const sel: React.CSSProperties = { padding: "7px 10px", borderRadius: 8, border: `1px solid ${C.line}`, background: "#111", color: C.text, fontSize: 13 };

  if (!rows) return (
    <section style={{ ...card, maxWidth: 680 }}>
      <h2 style={{ fontSize: 16, margin: "0 0 6px" }}>Who is doing what</h2>
      <p style={{ color: C.muted, fontSize: 14, margin: "0 0 12px" }}>
        Only people who chose to give their name, role and department on first launch are here. Their records go to the
        <b> HCM Coach activity</b> list in SharePoint. Open the list, choose <b>Export › Export to CSV</b>, then pick the file below.
        It is read in this browser only and never uploaded.
      </p>
      <label style={{ display: "inline-block", padding: "10px 16px", borderRadius: 8, background: C.gold, color: "#1C1C1C", fontWeight: 700, cursor: "pointer" }}>
        Choose the CSV export<input type="file" accept=".csv,text/csv" onChange={(e) => load(e.target.files?.[0])} style={{ display: "none" }} />
      </label>
      {note && <p role="status" style={{ color: C.low, fontSize: 13, marginTop: 10 }}>{note}</p>}
    </section>
  );

  return (
    <div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a person" aria-label="Find a person" style={{ ...sel, minWidth: 180 }} />
        <select value={dept} onChange={(e) => setDept(e.target.value)} aria-label="Department" style={sel}><option value="">All departments</option>{depts.map((d) => <option key={d}>{d}</option>)}</select>
        <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Role" style={sel}><option value="">All roles</option>{roles.map((r) => <option key={r}>{r}</option>)}</select>
        <button onClick={() => { setRows(null); setNote(""); }} style={{ ...sel, cursor: "pointer" }}>Choose another file</button>
        <span style={{ color: C.muted, fontSize: 12 }}>{note}</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginBottom: 16 }}>
        {[["People", shown.length], ["Departments", new Set(shown.map((p) => p.dept)).size], ["Processes finished", shown.reduce((a, p) => a + p.finished.size, 0)], ["Times stuck", shown.reduce((a, p) => a + p.stuck.length, 0)]].map(([l, v]) =>
          <div key={l} style={card}><div style={{ color: C.muted, fontSize: 13 }}>{l}</div><div style={{ fontSize: 28, fontWeight: 700 }}>{v}</div></div>)}
      </div>
      {byDept.map(([d, ps]) => <section key={d} style={{ ...card, marginBottom: 16 }}>
        <h2 style={{ fontSize: 16, margin: "0 0 10px" }}>{d} <span style={{ color: C.muted, fontWeight: 400, fontSize: 13 }}>· {ps.length} {ps.length === 1 ? "person" : "people"}</span></h2>
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
          <thead><tr><th style={th}>Name</th><th style={th}>Role</th><th style={{ ...th, textAlign: "right" }}>Finished</th><th style={{ ...th, textAlign: "right" }}>Stuck</th><th style={{ ...th, textAlign: "right" }}>Quiz</th><th style={{ ...th, textAlign: "right" }}>Avg rating</th><th style={th}>Last active</th></tr></thead>
          <tbody>{ps.map((p) => { const qp = quizPct(p); const isOpen = open === p.key; return [
            <tr key={p.key} onClick={() => setOpen(isOpen ? null : p.key)} style={{ cursor: "pointer" }}>
              <td style={td}><button aria-expanded={isOpen} style={{ all: "unset", cursor: "pointer", fontWeight: 600 }}>{isOpen ? "▾" : "▸"} {p.name}</button></td>
              <td style={td}>{p.role}</td>
              <td style={{ ...td, textAlign: "right" }}>{p.finished.size}</td>
              <td style={{ ...td, textAlign: "right", color: p.stuck.length ? C.low : C.muted }}>{p.stuck.length || "–"}</td>
              <td style={{ ...td, textAlign: "right", color: qp !== null && qp < 70 ? C.low : C.text }}>{qp === null ? "–" : `${qp}%`}</td>
              <td style={{ ...td, textAlign: "right" }}>{p.stars.length ? (p.stars.reduce((a, b) => a + b, 0) / p.stars.length).toFixed(1) : "–"}</td>
              <td style={{ ...td, color: C.muted }}>{p.last ? day(p.last) : "–"}</td>
            </tr>,
            isOpen && <tr key={p.key + "-d"}><td colSpan={7} style={{ ...td, background: "rgba(255,255,255,.03)" }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16, fontSize: 13 }}>
                <div><b>Finished</b>{p.finished.size ? <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{[...p.finished].map(([k, w]) => <li key={k}>{k} <span style={{ color: C.muted }}>· {day(w)}</span></li>)}</ul> : <p style={{ color: C.muted }}>None yet.</p>}</div>
                <div><b>Where they got stuck</b>{p.stuck.length ? <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{p.stuck.map((r, i) => <li key={i}>{pname(r)}, step {r.step}{r.stepText && <span style={{ color: C.muted }}>: {r.stepText}</span>}</li>)}</ul> : <p style={{ color: C.muted }}>Nowhere.</p>}</div>
                <div><b>Quiz scores</b>{p.quiz.length ? <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{p.quiz.map((r, i) => <li key={i}>{pname(r)}: {r.score} of {r.total}</li>)}</ul> : <p style={{ color: C.muted }}>None taken.</p>}</div>
              </div>
            </td></tr>,
          ]; })}</tbody>
        </table></div>
      </section>)}
    </div>
  );
}
