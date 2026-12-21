// The executive dashboard's own frame: Vanderbilt and HCM Coach, not the Oracle practice screens.
import Link from "next/link";
import type { ReactNode } from "react";

const gold = "#CFAE70";
export function DashFrame({ children, active }: { children: ReactNode; active: "engagement" | "ratings" | "academy" }) {
  const tab = (href: string, label: string, on: boolean) => (
    <Link href={href} aria-current={on ? "page" : undefined} style={{ color: on ? "#fff" : "rgba(255,255,255,.7)", textDecoration: "none", fontSize: 14, fontWeight: on ? 700 : 500, padding: "18px 2px", borderBottom: `3px solid ${on ? gold : "transparent"}` }}>{label}</Link>
  );
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "#1C1C1C", color: "rgba(255,255,255,.92)", fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif" }}>
      <header style={{ background: "#000", borderBottom: `1px solid rgba(207,174,112,.35)` }}>
        <div style={{ maxWidth: 1128, margin: "0 auto", padding: "0 24px", display: "flex", alignItems: "center", gap: 24, flexWrap: "wrap" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/vu-lockup-white.png" alt="Vanderbilt University" width={115} height={30} style={{ display: "block", height: 30, width: 115, maxWidth: "none", margin: "15px 0" }} />
          <span style={{ borderLeft: "1px solid rgba(255,255,255,.25)", paddingLeft: 16, color: gold, fontWeight: 700, letterSpacing: 1.5, fontSize: 13 }}>HCM COACH · EXECUTIVE DASHBOARD</span>
          <nav aria-label="Dashboards" style={{ marginLeft: "auto", display: "flex", gap: 24 }}>
            {tab("/engagement", "Engagement", active === "engagement")}
            {tab("/ratings", "Ratings", active === "ratings")}
            {tab("/academy", "HCM Academy", active === "academy")}
          </nav>
        </div>
      </header>
      <div style={{ flex: 1 }}>{children}</div>
      <footer style={{ borderTop: "1px solid rgba(255,255,255,.12)", color: "rgba(255,255,255,.55)", fontSize: 12, padding: "16px 24px", textAlign: "center" }}>
        {active === "academy" ? "HCM Academy results are read from the file you open, in this browser only. Nothing is uploaded or saved." : "HCM Coach usage, sent by every installed copy. Anonymous unless someone chose to give their name. Nothing from Oracle is ever collected."}
      </footer>
    </div>
  );
}
