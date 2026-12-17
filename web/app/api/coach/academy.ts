// The HCM Academy processes HCM Coach shows, for its Ask chat. The server reads them from the live
// HCM Academy site with the extension's own reader, keeps them for a few hours, and falls back to the copy
// bundled at build time. Answers come only from these processes, picked for each question below.
import { buildPack, type Course, type Pack } from "../../../../coach/lib/parse.js";
import bundled from "../../../../coach/content.json";

const KEEP_MS = 3 * 60 * 60_000;
let cached: { pack: Pack; at: number } | null = null;
let loading: Promise<Pack> | null = null;

export async function academy(): Promise<Pack> {
  if (cached && Date.now() - cached.at < KEEP_MS) return cached.pack;
  loading ??= (async () => {
    try {
      const get = async (url: string) => {
        const res = await fetch(url, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`HCM Academy ${res.status}`);
        return res.text();
      };
      const pack = await buildPack(get);
      if (Object.keys(pack.courses).length < 10) throw new Error("too few processes");
      cached = { pack, at: Date.now() };
    } catch (error) {
      console.error(`[coach] HCM Academy read failed, using the bundled copy: ${error instanceof Error ? error.message : error}`);
      cached = { pack: cached?.pack ?? (bundled as unknown as Pack), at: Date.now() - KEEP_MS + 10 * 60_000 }; // try again in 10 minutes
    } finally { loading = null; }
    return cached!.pack;
  })();
  return loading;
}

/** One process as plain text for the AI, under a heading it cites exactly. */
export function courseText(c: Course): string {
  return [
    `=== ${c.title} ===`,
    c.crumb && `Area: ${c.crumb}`,
    c.use && `Use when: ${c.use}`,
    ...c.about,
    "Steps:",
    ...c.steps.map((s, i) => `${i + 1}. ${s.t}${s.d && s.d !== s.t ? ` ${s.d}` : ""}`),
    ...c.checks.map((k) => `${k.label}: ${k.lines.join(" ")}`),
    c.watch.length ? `Watch-outs: ${c.watch.join(" ")}` : "",
    ...(c.tables ?? []).map((t) => `Table "${t.caption}":\n` + t.rows.map((r) => r.map((v, i) => (t.head[i] ? `${t.head[i]}: ${v}` : v)).join("; ")).join("\n")),
    c.owner && `Owner: ${c.owner}`,
  ].filter(Boolean).join("\n");
}

const STOP = new Set("a an and are as at be by can do does for from has have how i if in is it its me my of on or should so that the their them then there this to was what when where which who why will with you your".split(" "));
const stem = (w: string) => (w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
const terms = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);

/** The processes most likely to hold the answer: simple word scoring, title and "use when" weighted up. */
export function pick(pack: Pack, question: string, current: string | undefined, max = 5): Course[] {
  const q = [...new Set(terms(question))];
  const courses = Object.values(pack.courses);
  const df = new Map<string, number>();
  const docs = courses.map((c) => {
    const head = terms(`${c.title} ${c.title} ${c.title} ${c.use} ${c.use} ${c.crumb}`);
    const body = terms(courseText(c));
    const counts = new Map<string, number>();
    for (const w of [...head, ...body]) counts.set(w, (counts.get(w) ?? 0) + 1);
    for (const w of new Set(counts.keys())) df.set(w, (df.get(w) ?? 0) + 1);
    return { c, counts, len: head.length + body.length };
  });
  const n = courses.length;
  const scored = docs.map(({ c, counts, len }) => {
    let s = 0;
    for (const w of q) {
      const tf = counts.get(w) ?? [...counts.keys()].filter((k) => k.startsWith(w) && w.length >= 4).reduce((a, k) => a + counts.get(k)! * 0.6, 0);
      if (!tf) continue;
      const idf = Math.log(1 + (n - (df.get(w) ?? 0) + 0.5) / ((df.get(w) ?? 0) + 0.5));
      s += idf * (tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * len / 400));
    }
    return { c, s };
  }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.c);
  const here = current ? pack.courses[current] : undefined;
  return [...new Set([...(here ? [here] : []), ...scored])].slice(0, max);
}
