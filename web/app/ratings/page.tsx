"use client";
// HCM Coach ratings dashboard (admin only). Reads the anonymous star ratings through /api/ratings with the
// PROGRESS_ADMIN_CODE. Ratings carry no names: only the process, the stars, the date and the HCM Coach version.
import { useEffect, useMemo, useState } from "react";

type Rating = { process: string; stars: number; date: string; version: string };
const C = { bg: "#1C1C1C", card: "rgba(255,255,255,.05)", line: "rgba(255,255,255,.14)", gold: "#CFAE70", muted: "rgba(255,255,255,.68)", text: "rgba(255,255,255,.92)", low: "#E07A6A" };
const title = (slug: string) => slug.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()).replace(/\b(rif|fmla|tmla|ukg|bi|ferdc|hcm)\b/gi, (w) => w.toUpperCase());
const avg = (r: Rating[]) => (r.length ? r.reduce((s, x) => s + x.stars, 0) / r.length : 0);
const RANGES = [{ label: "Last 7 days", days: 7 }, { label: "Last 30 days", days: 30 }, { label: "Last 90 days", days: 90 }, { label: "All time", days: 0 }];

function Stars({ value }: { value: number }) {
  return <span aria-label={`${value.toFixed(1)} of 5`} style={{ letterSpacing: 1 }}>
    {[1, 2, 3, 4, 5].map((i) => <span key={i} style={{ color: value >= i - 0.25 ? C.gold : "rgba(255,255,255,.2)" }}>★</span>)}
  </span>;
}
function Spread({ list }: { list: Rating[] }) {
  const n = list.length || 1;
  return <div style={{ display: "flex", height: 10, width: 160, borderRadius: 5, overflow: "hidden", background: "rgba(255,255,255,.08)" }} aria-hidden>
    {[5, 4, 3, 2, 1].map((s) => { const k = list.filter((r) => r.stars === s).length; return k ? <span key={s} title={`${s}★: ${k}`} style={{ width: `${(k / n) * 100}%`, background: s >= 4 ? C.gold : s === 3 ? "#8a8a8a" : C.low, opacity: s === 5 || s === 1 ? 1 : 0.75 }} /> : null; })}
  </div>;
}

export default function Ratings() {
  const [code, setCode] = useState("");
  const [saved, setSaved] = useState("");
  const [data, setData] = useState<Rating[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [range, setRange] = useState(30);
  useEffect(() => { try { const c = sessionStorage.getItem("hcm-progress-admin"); if (c) setSaved(c); } catch {} }, []);
  useEffect(() => { if (saved) void load(saved); }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps

  async function load(c: string) {
    setBusy(true); setError("");
    const res = await fetch("/api/ratings", { headers: { "x-progress-admin": c }, cache: "no-store" }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res || !res.ok) { setError(body.error ?? "Could not load ratings."); setData(null); try { sessionStorage.removeItem("hcm-progress-admin"); } catch {} return; }
    try { sessionStorage.setItem("hcm-progress-admin", c); } catch {}
    setSaved(c); setData(body.ratings);
  }

  const shown = useMemo(() => {
    if (!data) return [];
    if (!range) return data;
    const since = new Date(Date.now() - range * 864e5).toISOString().slice(0, 10);
    return data.filter((r) => r.date >= since);
  }, [data, range]);
  const byProcess = useMemo(() => {
    const m = new Map<string, Rating[]>();
    for (const r of shown) m.set(r.process, [...(m.get(r.process) ?? []), r]);
    return [...m.entries()].map(([p, list]) => ({ p, list, avg: avg(list), low: list.filter((r) => r.stars <= 2).length, last: list.map((r) => r.date).sort().at(-1) ?? "" }))
      .sort((a, b) => a.avg - b.avg || b.list.length - a.list.length);
  }, [shown]);
  const weeks = useMemo(() => {
    const m = new Map<string, Rating[]>();
    for (const r of shown) { const d = new Date(r.date + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); const k = d.toISOString().slice(0, 10); m.set(k, [...(m.get(k) ?? []), r]); }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-12);
  }, [shown]);
  const maxWeek = Math.max(1, ...weeks.map(([, l]) => l.length));

  const page: React.CSSProperties = { minHeight: "100vh", background: C.bg, color: C.text, fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif", padding: "32px 24px" };
  const card: React.CSSProperties = { background: C.card, border: `1px solid ${C.line}`, borderRadius: 10, padding: 16 };

  if (!data) return (
    <main style={page}>
      <div style={{ maxWidth: 420, margin: "10vh auto" }}>
        <p style={{ color: C.gold, fontSize: 12, letterSpacing: 2, fontWeight: 700 }}>HCM COACH</p>
        <h1 style={{ fontSize: 26, margin: "4px 0 8px" }}>Ratings</h1>
        <p style={{ color: C.muted, fontSize: 14 }}>Anonymous star ratings from the end of each process. Enter the admin code.</p>
        <form onSubmit={(e) => { e.preventDefault(); void load(code.trim()); }} style={{ display: "flex", gap: 8, marginTop: 16 }}>
          <input type="password" value={code} onChange={(e) => setCode(e.target.value)} aria-label="Admin code" placeholder="Admin code"
            style={{ flex: 1, padding: "10px 12px", borderRadius: 8, border: `1px solid ${C.line}`, background: "#111", color: C.text }} />
          <button disabled={busy || !code.trim()} style={{ padding: "10px 16px", borderRadius: 8, border: 0, background: C.gold, color: "#1C1C1C", fontWeight: 700, cursor: "pointer" }}>{busy ? "Loading…" : "Open"}</button>
        </form>
        {error && <p role="alert" style={{ color: C.low, marginTop: 12 }}>{error}</p>}
      </div>
    </main>
  );

  return (
    <main style={page}>
      <div style={{ maxWidth: 980, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "end", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div>
            <p style={{ color: C.gold, fontSize: 12, letterSpacing: 2, fontWeight: 700 }}>HCM COACH</p>
            <h1 style={{ fontSize: 28, margin: "4px 0 0" }}>Ratings</h1>
            <p style={{ color: C.muted, fontSize: 13, margin: "4px 0 0" }}>Anonymous: the process, the stars, the day and the HCM Coach version. No names.</p>
          </div>
          <div role="group" aria-label="Time range" style={{ display: "flex", gap: 6 }}>
            {RANGES.map((r) => <button key={r.days} onClick={() => setRange(r.days)} aria-pressed={range === r.days}
              style={{ padding: "6px 12px", borderRadius: 999, border: `1px solid ${range === r.days ? C.gold : C.line}`, background: range === r.days ? "rgba(207,174,112,.15)" : "transparent", color: C.text, cursor: "pointer", fontSize: 13 }}>{r.label}</button>)}
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, margin: "20px 0" }}>
          <div style={card}><div style={{ color: C.muted, fontSize: 13 }}>Ratings</div><div style={{ fontSize: 30, fontWeight: 700 }}>{shown.length}</div></div>
          <div style={card}><div style={{ color: C.muted, fontSize: 13 }}>Average</div><div style={{ fontSize: 30, fontWeight: 700 }}>{shown.length ? avg(shown).toFixed(1) : "–"} <span style={{ fontSize: 18 }}><Stars value={avg(shown)} /></span></div></div>
          <div style={card}><div style={{ color: C.muted, fontSize: 13 }}>Processes rated</div><div style={{ fontSize: 30, fontWeight: 700 }}>{byProcess.length}</div></div>
          <div style={card}><div style={{ color: C.muted, fontSize: 13 }}>1 or 2 stars</div><div style={{ fontSize: 30, fontWeight: 700, color: shown.some((r) => r.stars <= 2) ? C.low : C.text }}>{shown.filter((r) => r.stars <= 2).length}</div></div>
        </div>

        {weeks.length > 1 && <section style={{ ...card, marginBottom: 20 }} aria-label="Ratings per week">
          <h2 style={{ fontSize: 15, margin: "0 0 12px" }}>Ratings per week</h2>
          <div style={{ display: "flex", alignItems: "end", gap: 8, height: 120 }}>
            {weeks.map(([w, l]) => <div key={w} style={{ flex: 1, textAlign: "center", fontSize: 11, color: C.muted }} title={`Week of ${w}: ${l.length} ratings, average ${avg(l).toFixed(1)}`}>
              <div style={{ height: `${(l.length / maxWeek) * 90}px`, background: C.gold, borderRadius: "4px 4px 0 0", minHeight: 3 }} />
              <div style={{ marginTop: 4 }}>{new Date(w + "T12:00:00Z").toLocaleDateString(undefined, { month: "short", day: "numeric" })}</div>
            </div>)}
          </div>
        </section>}

        <section style={card} aria-label="By process">
          <h2 style={{ fontSize: 15, margin: "0 0 4px" }}>By process</h2>
          <p style={{ color: C.muted, fontSize: 13, margin: "0 0 12px" }}>Lowest average first: the processes whose steps most need a look.</p>
          {!byProcess.length ? <p style={{ color: C.muted }}>No ratings in this range yet.</p> :
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead><tr style={{ color: C.muted, textAlign: "left" }}>
                <th style={{ padding: "6px 8px", fontWeight: 500 }}>Process</th><th style={{ padding: "6px 8px", fontWeight: 500 }}>Average</th>
                <th style={{ padding: "6px 8px", fontWeight: 500 }}>Spread</th><th style={{ padding: "6px 8px", fontWeight: 500, textAlign: "right" }}>Ratings</th>
                <th style={{ padding: "6px 8px", fontWeight: 500, textAlign: "right" }}>1–2★</th><th style={{ padding: "6px 8px", fontWeight: 500 }}>Last</th>
              </tr></thead>
              <tbody>{byProcess.map((r) => <tr key={r.p} style={{ borderTop: `1px solid ${C.line}` }}>
                <td style={{ padding: "8px" }}>{title(r.p)}</td>
                <td style={{ padding: "8px", whiteSpace: "nowrap" }}>{r.avg.toFixed(1)} <Stars value={r.avg} /></td>
                <td style={{ padding: "8px" }}><Spread list={r.list} /></td>
                <td style={{ padding: "8px", textAlign: "right" }}>{r.list.length}</td>
                <td style={{ padding: "8px", textAlign: "right", color: r.low ? C.low : C.muted }}>{r.low}</td>
                <td style={{ padding: "8px", color: C.muted }}>{r.last}</td>
              </tr>)}</tbody>
            </table>}
        </section>
        <p style={{ color: C.muted, fontSize: 12, marginTop: 16 }}>Low ratings come with an option to email what got in the way, so check the inbox for those too.</p>
      </div>
    </main>
  );
}
