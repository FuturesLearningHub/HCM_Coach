"use client";
// HCM Coach engagement dashboard (admin only). Anonymous counts from /api/events, with the PROGRESS_ADMIN_CODE.
// The People tab reads an export of the named SharePoint list in this browser only: the file is never uploaded.
import { useEffect, useMemo, useState } from "react";
import { People } from "./people";
import { C, card, td, th, title } from "./ui";

type Data = {
  days: number; since: string;
  totals: { opens: number; starts: number; finishes: number; ratings: number; avgStars: number | null; guide: number; search0: number; screen0: number };
  byDay: { day: string; opens: number; starts: number; finishes: number; ratings: number }[];
  processes: { p: string; starts: number; fromOracle: number; finishes: number; medianMinutes: number | null; quizTaken: number; quizSkipped: number; quizPct: number | null; ratings: number; avgStars: number | null }[];
  steps: { p: string; n: number; s: string; left: number; nothere: number; notit: number; dropped: number; contact: number; total: number }[];
  missed: { p: string; q: string; n: number }[];
  teams: { k: string; n: number }[]; screens: { k: string; n: number }[]; notsure: { k: string; n: number }[]; versions: { k: string; n: number }[];
};
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");
const num: React.CSSProperties = { ...td, textAlign: "right", fontVariantNumeric: "tabular-nums" };

function Stars({ v }: { v: number | null }) {
  if (v === null) return <span style={{ color: C.muted }}>–</span>;
  return <span style={{ whiteSpace: "nowrap" }}>{v.toFixed(1)} <span aria-hidden>{[1, 2, 3, 4, 5].map((i) => <span key={i} style={{ color: v >= i - 0.25 ? C.gold : "rgba(255,255,255,.2)" }}>★</span>)}</span></span>;
}
function Kpi({ label, value, sub, warn }: { label: string; value: string | number; sub?: string; warn?: boolean }) {
  return <div style={card}><div style={{ color: C.muted, fontSize: 13 }}>{label}</div><div style={{ fontSize: 28, fontWeight: 700, color: warn ? C.low : C.text }}>{value}</div>{sub && <div style={{ color: C.muted, fontSize: 12 }}>{sub}</div>}</div>;
}
function Section({ title: t, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return <section style={{ ...card, marginBottom: 16 }}><h2 style={{ fontSize: 16, margin: "0 0 4px" }}>{t}</h2>{note && <p style={{ color: C.muted, fontSize: 13, margin: "0 0 12px" }}>{note}</p>}{children}</section>;
}
function Bars({ rows }: { rows: { k: string; n: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  if (!rows.length) return <p style={{ color: C.muted, fontSize: 13 }}>None yet.</p>;
  return <div style={{ display: "grid", gap: 6 }}>{rows.slice(0, 10).map((r) => <div key={r.k} style={{ display: "grid", gridTemplateColumns: "minmax(120px, 40%) 1fr 40px", gap: 8, alignItems: "center", fontSize: 13 }}>
    <span>{r.k}</span><span style={{ height: 8, borderRadius: 4, background: "rgba(255,255,255,.08)" }}><span style={{ display: "block", height: 8, borderRadius: 4, width: `${(r.n / max) * 100}%`, background: C.gold }} /></span><span style={{ textAlign: "right" }}>{r.n}</span>
  </div>)}</div>;
}
function Daily({ rows }: { rows: Data["byDay"] }) {
  if (rows.length < 2) return <p style={{ color: C.muted, fontSize: 13 }}>Needs at least two days of use.</p>;
  const max = Math.max(1, ...rows.map((r) => Math.max(r.opens, r.starts)));
  const W = 900, H = 160, x = (i: number) => 30 + (i / (rows.length - 1)) * (W - 40), y = (v: number) => H - 20 - (v / max) * (H - 40);
  const line = (k: "opens" | "starts" | "finishes") => rows.map((r, i) => `${i ? "L" : "M"}${x(i)},${y(r[k])}`).join(" ");
  const S = [{ k: "opens" as const, c: "rgba(255,255,255,.55)", l: "Opened (computers)" }, { k: "starts" as const, c: C.gold, l: "Processes started" }, { k: "finishes" as const, c: C.ok, l: "Finished" }];
  return <div>
    <div style={{ display: "flex", gap: 16, fontSize: 12, color: C.muted, marginBottom: 6 }}>{S.map((s) => <span key={s.k}><span style={{ display: "inline-block", width: 10, height: 3, background: s.c, marginRight: 6, verticalAlign: "middle" }} />{s.l}</span>)}</div>
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto" }} role="img" aria-label="Use per day">
      <line x1={30} x2={W - 10} y1={H - 20} y2={H - 20} stroke={C.line} />
      {S.map((s) => <path key={s.k} d={line(s.k)} fill="none" stroke={s.c} strokeWidth={2} />)}
      {rows.map((r, i) => (i === 0 || i === rows.length - 1 || i % Math.ceil(rows.length / 8) === 0) && <text key={r.day} x={x(i)} y={H - 4} fontSize={11} fill={C.muted} textAnchor="middle">{r.day.slice(5)}</text>)}
    </svg>
  </div>;
}

// The headlines, in plain sentences, for someone with a minute.
function Glance({ data }: { data: Data }) {
  const t = data.totals, lines: { k: string; text: React.ReactNode; warn?: boolean }[] = [];
  const perDay = data.byDay.length ? Math.round((t.opens / data.byDay.length) * 10) / 10 : 0;
  const half = Math.floor(data.byDay.length / 2), a = data.byDay.slice(0, half), b = data.byDay.slice(half);
  const sum = (r: Data["byDay"]) => r.reduce((s, x) => s + x.starts, 0);
  const trend = half >= 3 && sum(a) ? Math.round(((sum(b) - sum(a)) / sum(a)) * 100) : null;
  lines.push({ k: "use", text: <>On average <b>{perDay}</b> {perDay === 1 ? "computer" : "computers"} a day opened HCM Coach, and people started <b>{t.starts}</b> {t.starts === 1 ? "process" : "processes"}{trend !== null && <> ({trend >= 0 ? "up" : "down"} <b>{Math.abs(trend)}%</b> on the first half of this period)</>}.</> });
  if (t.starts) lines.push({ k: "done", text: <><b>{pct(t.finishes, t.starts)}</b> of processes started were finished ({t.finishes} of {t.starts}).</>, warn: t.finishes / t.starts < 0.5 });
  const worst = [...data.steps].sort((x, y) => y.total - x.total)[0];
  if (worst && worst.total) lines.push({ k: "step", warn: true, text: <>Biggest sticking point: <b>{title(worst.p)}, step {worst.n}</b>. {worst.total} {worst.total === 1 ? "time" : "times"} people stopped, left Oracle or couldn&apos;t find it there.</> });
  const rated = data.processes.filter((p) => p.avgStars !== null && p.ratings >= 1).sort((x, y) => (x.avgStars! - y.avgStars!));
  if (t.avgStars !== null) lines.push({ k: "stars", text: <>Average rating <b>{t.avgStars.toFixed(1)} of 5</b> from {t.ratings} {t.ratings === 1 ? "rating" : "ratings"}{rated[0] && rated[0].avgStars! < 4 && <>; lowest is <b>{title(rated[0].p)}</b> at {rated[0].avgStars!.toFixed(1)}</>}.</>, warn: t.avgStars < 3.5 });
  const quiz = data.processes.filter((p) => p.quizPct !== null);
  if (quiz.length) { const q = Math.round(quiz.reduce((s, p) => s + p.quizPct! * p.quizTaken, 0) / Math.max(1, quiz.reduce((s, p) => s + p.quizTaken, 0))); lines.push({ k: "quiz", text: <>People answered <b>{q}%</b> of end-of-process questions right.</>, warn: q < 70 }); }
  if (t.search0) lines.push({ k: "search", warn: true, text: <><b>{t.search0}</b> {t.search0 === 1 ? "search" : "searches"} found nothing: HCM Academy may be missing something people look for.</> });
  return <Section title="At a glance">
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10, fontSize: 15, lineHeight: 1.45 }}>
      {lines.map((l) => <li key={l.k} style={{ display: "flex", gap: 10 }}><span aria-hidden style={{ flex: "none", width: 8, height: 8, marginTop: 8, borderRadius: 4, background: l.warn ? C.low : C.gold }} /><span>{l.text}</span></li>)}
    </ul>
  </Section>;
}

export default function Engagement() {
  const [code, setCode] = useState(""), [saved, setSaved] = useState("");
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [days, setDays] = useState(30), [tab, setTab] = useState<"use" | "people">("use");
  useEffect(() => { try { const c = sessionStorage.getItem("hcm-progress-admin"); if (c) setSaved(c); } catch {} }, []);
  useEffect(() => { if (saved) void load(saved, days); }, [saved, days]); // eslint-disable-line react-hooks/exhaustive-deps

  async function load(c: string, d: number) {
    setBusy(true); setError("");
    const res = await fetch(`/api/events?days=${d}`, { headers: { "x-progress-admin": c }, cache: "no-store" }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res || !res.ok) { setError(body.error ?? "Could not load the dashboard."); setData(null); try { sessionStorage.removeItem("hcm-progress-admin"); } catch {} return; }
    try { sessionStorage.setItem("hcm-progress-admin", c); } catch {}
    setSaved(c); setData(body);
  }
  const procs = useMemo(() => data?.processes ?? [], [data]);

  const page: React.CSSProperties = { background: C.bg, color: C.text, fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif", padding: "28px 24px" };
  const pill = (on: boolean): React.CSSProperties => ({ padding: "6px 12px", borderRadius: 999, border: `1px solid ${on ? C.gold : C.line}`, background: on ? "rgba(207,174,112,.15)" : "transparent", color: C.text, cursor: "pointer", fontSize: 13 });

  if (!data) return (
    <main style={page}><div style={{ maxWidth: 420, margin: "10vh auto" }}>
      
      <h1 style={{ fontSize: 26, margin: "4px 0 8px" }}>Engagement</h1>
      <p style={{ color: C.muted, fontSize: 14 }}>How HCM Coach is used: processes started and finished, where steps fail, quiz results and ratings. Enter the admin code.</p>
      <form onSubmit={(e) => { e.preventDefault(); void load(code.trim(), days); }} style={{ display: "flex", gap: 8, marginTop: 16 }}>
        <input type="password" value={code} onChange={(e) => setCode(e.target.value)} aria-label="Admin code" placeholder="Admin code" style={{ flex: 1, padding: "10px 12px", borderRadius: 8, border: `1px solid ${C.line}`, background: "#111", color: C.text }} />
        <button disabled={busy || !code.trim()} style={{ padding: "10px 16px", borderRadius: 8, border: 0, background: C.gold, color: "#1C1C1C", fontWeight: 700, cursor: "pointer" }}>{busy ? "Loading…" : "Open"}</button>
      </form>
      {error && <p role="alert" style={{ color: C.low, marginTop: 12 }}>{error}</p>}
    </div></main>
  );

  const t = data.totals;
  return (
    <main style={page}><div style={{ maxWidth: 1080, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "end", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 16 }}>
        <div>
          
          <h1 style={{ fontSize: 28, margin: "4px 0 0" }}>Engagement</h1>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} role="group" aria-label="View">
          <button style={pill(tab === "use")} aria-pressed={tab === "use"} onClick={() => setTab("use")}>Use (anonymous)</button>
          <button style={pill(tab === "people")} aria-pressed={tab === "people"} onClick={() => setTab("people")}>People (named)</button>
        </div>
      </div>

      {tab === "people" ? <People /> : <>
        <div style={{ display: "flex", gap: 6, marginBottom: 16, flexWrap: "wrap", alignItems: "center" }} role="group" aria-label="Time range">
          {[7, 30, 90, 365].map((d) => <button key={d} style={pill(days === d)} aria-pressed={days === d} onClick={() => setDays(d)}>{d === 365 ? "Last year" : `Last ${d} days`}</button>)}
          <span style={{ color: C.muted, fontSize: 12, marginLeft: 8 }}>{busy ? "Loading…" : `Since ${data.since}. No names: counts by process and step.`}</span>
        </div>

        <Glance data={data} />

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginBottom: 16 }}>
          <Kpi label="Computers using it, a day" value={data.byDay.length ? Math.round(t.opens / data.byDay.length * 10) / 10 : 0} sub={`${t.opens} opens in all`} />
          <Kpi label="Processes started" value={t.starts} />
          <Kpi label="Finished" value={t.finishes} sub={`${pct(t.finishes, t.starts)} of starts`} />
          <Kpi label="Average rating" value={t.avgStars === null ? "–" : t.avgStars.toFixed(1)} sub={`${t.ratings} ratings`} />
          <Kpi label="Screen guide turned on" value={t.guide} />
          <Kpi label="Searches with no match" value={t.search0} warn={t.search0 > 0} />
        </div>

        <Section title="Use per day"><Daily rows={data.byDay} /></Section>

        <Section title="By process" note="Most started first. From Oracle: started with Show me in Oracle or a chip at the top of the panel.">
          {!procs.length ? <p style={{ color: C.muted }}>No processes started in this range yet.</p> :
            <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead><tr><th style={th}>Process</th><th style={{ ...th, textAlign: "right" }}>Started</th><th style={{ ...th, textAlign: "right" }}>From Oracle</th><th style={{ ...th, textAlign: "right" }}>Finished</th><th style={{ ...th, textAlign: "right" }}>Typical time</th><th style={{ ...th, textAlign: "right" }}>Quiz taken</th><th style={{ ...th, textAlign: "right" }}>Quiz score</th><th style={th}>Rating</th></tr></thead>
              <tbody>{procs.map((r) => <tr key={r.p}>
                <td style={td}>{title(r.p)}</td><td style={num}>{r.starts}</td><td style={num}>{pct(r.fromOracle, r.starts)}</td>
                <td style={num}>{r.finishes} <span style={{ color: C.muted }}>({pct(r.finishes, r.starts)})</span></td>
                <td style={num}>{r.medianMinutes === null ? "–" : `${r.medianMinutes} min`}</td>
                <td style={num}>{r.quizTaken}{r.quizSkipped ? <span style={{ color: C.muted }}> / {r.quizTaken + r.quizSkipped}</span> : ""}</td>
                <td style={{ ...num, color: r.quizPct !== null && r.quizPct < 70 ? C.low : C.text }}>{r.quizPct === null ? "–" : `${r.quizPct}%`}</td>
                <td style={td}><Stars v={r.avgStars} /> {r.ratings ? <span style={{ color: C.muted, fontSize: 12 }}>({r.ratings})</span> : null}</td>
              </tr>)}</tbody>
            </table></div>}
        </Section>

        <Section title="Where steps fail" note="The steps to fix first. Stopped here: the furthest step of a run that wasn't finished. Left Oracle: went to another page mid-step. Guide couldn't find: the screen fit the step but its words weren't on it (Oracle may have changed). Wrong ring: someone pressed Not it?">
          {!data.steps.length ? <p style={{ color: C.muted }}>No problems recorded in this range.</p> :
            <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead><tr><th style={th}>Process · step</th><th style={{ ...th, textAlign: "right" }}>Stopped here</th><th style={{ ...th, textAlign: "right" }}>Left Oracle</th><th style={{ ...th, textAlign: "right" }}>Guide couldn&apos;t find</th><th style={{ ...th, textAlign: "right" }}>Wrong ring</th><th style={{ ...th, textAlign: "right" }}>Contacted</th></tr></thead>
              <tbody>{data.steps.map((r) => <tr key={`${r.p}|${r.n}`}>
                <td style={td}><b>{title(r.p)}</b> · step {r.n}{r.s && <div style={{ color: C.muted, fontSize: 12 }}>{r.s}</div>}</td>
                {(["dropped", "left", "nothere", "notit", "contact"] as const).map((k) => <td key={k} style={{ ...num, color: r[k] ? (k === "contact" ? C.text : C.low) : C.muted }}>{r[k] || "–"}</td>)}
              </tr>)}</tbody>
            </table></div>}
        </Section>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16 }}>
          <Section title="Quiz questions missed most" note="Each points to a step people don't remember.">
            {!data.missed.length ? <p style={{ color: C.muted, fontSize: 13 }}>None yet.</p> :
              <ol style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 8, fontSize: 13 }}>{data.missed.map((m) => <li key={m.p + m.q}><b>{m.q}</b> <span style={{ color: C.muted }}>· {title(m.p)} · missed {m.n}×</span></li>)}</ol>}
          </Section>
          <Section title="Who people needed to contact" note="Contact buttons pressed on a step."><Bars rows={data.teams} /></Section>
          <Section title="Oracle screens HCM Coach was open on" note={`From HCM Coach's own list of screens. Not on the list: ${t.screen0}. Those may need guidance added.`}><Bars rows={data.screens.map((r) => ({ k: title(r.k), n: r.n }))} /></Section>
          <Section title="“Not sure which process?” led to"><Bars rows={data.notsure.map((r) => ({ k: title(r.k), n: r.n }))} /></Section>
          <Section title="Versions in use" note="Opens per version. Old versions mean someone hasn't reloaded."><Bars rows={data.versions} /></Section>
        </div>
      </>}
    </div></main>
  );
}
