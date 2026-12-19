// Shared look for the engagement dashboard.
import type { CSSProperties } from "react";
export const C = { bg: "#1C1C1C", card: "rgba(255,255,255,.05)", line: "rgba(255,255,255,.14)", gold: "#CFAE70", muted: "rgba(255,255,255,.68)", text: "rgba(255,255,255,.92)", low: "#E07A6A", ok: "#7BC47F" };
export const title = (slug: string) => slug.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()).replace(/\b(rif|fmla|tmla|ukg|bi|ferdc|hcm|pebc)\b/gi, (w) => w.toUpperCase());
export const card: CSSProperties = { background: C.card, border: `1px solid ${C.line}`, borderRadius: 10, padding: 16 };
export const th: CSSProperties = { padding: "6px 8px", fontWeight: 500, color: C.muted, textAlign: "left", whiteSpace: "nowrap" };
export const td: CSSProperties = { padding: "8px", borderTop: `1px solid ${C.line}`, verticalAlign: "top" };
