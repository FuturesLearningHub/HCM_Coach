// HCM Coach star ratings. At the end of a process, the extension sends one anonymous rating: which process, how many
// stars (1 to 5), the HCM Coach version, and a random id made fresh for that one rating screen, so changing your
// mind on the same screen replaces the rating instead of adding a second one. No name, email, learner id, Oracle
// data or free text. Nothing about the request (address, browser) is kept: everything is in the file's name.
// Files are private, in the Vercel Blob store the progress dashboard uses. Reading needs PROGRESS_ADMIN_CODE.
import { del, list, put } from "@vercel/blob";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

// ratings/<id>__<process>__<stars>__<yyyy-mm-dd>__<version>
const PREFIX = "ratings/";
const ID = /^[a-z0-9]{16,40}$/, SLUG = /^[a-z0-9][a-z0-9-]{1,79}$/, VER = /^[0-9][0-9.]{0,15}$/;
type Rating = { process: string; stars: number; date: string; version: string };
const parse = (path: string): Rating | null => {
  const m = /^ratings\/[a-z0-9]+__([a-z0-9-]+)__([1-5])__(\d{4}-\d{2}-\d{2})__([0-9.]+)$/.exec(path);
  return m ? { process: m[1], stars: Number(m[2]), date: m[3], version: m[4] } : null;
};

// Tests only: PROGRESS_LOCAL_DIR keeps files in a local folder instead of Vercel Blob. Ignored on Vercel.
const LOCAL = !process.env.VERCEL && process.env.PROGRESS_LOCAL_DIR ? process.env.PROGRESS_LOCAL_DIR : "";
const fs = () => import("node:fs/promises");
const local = (p: string) => `${LOCAL}/${p.replace(/\//g, "_")}`;
async function paths(prefix: string): Promise<string[]> {
  if (LOCAL) {
    const want = prefix.replace(/\//g, "_");
    return (await (await fs()).readdir(LOCAL)).filter((f) => f.startsWith(want)).map((f) => f.replace(/^ratings_/, "ratings/"));
  }
  const out: string[] = []; let cursor: string | undefined;
  do { const page = await list({ prefix, cursor, limit: 1000 }); out.push(...page.blobs.map((b) => b.pathname)); cursor = page.hasMore ? page.cursor : undefined; } while (cursor && out.length < 20000);
  return out;
}
const write = async (p: string) => LOCAL ? (await fs()).writeFile(local(p), "1") : void (await put(p, "1", { access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "text/plain" }));
const remove = async (p: string) => LOCAL ? (await fs()).rm(local(p), { force: true }) : del(p);

/** One anonymous rating from the extension. */
export async function POST(request: Request) {
  if (!storeReady()) return reply(503, { error: "Ratings are not set up on the server yet." });
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return reply(400, { error: "Bad request." }); }
  const id = String(b.id ?? ""), proc = String(b.process ?? ""), stars = Number(b.stars), version = String(b.version ?? "0");
  if (!ID.test(id) || !SLUG.test(proc) || !Number.isInteger(stars) || stars < 1 || stars > 5 || !VER.test(version)) return reply(400, { error: "Bad request." });
  const date = new Date().toISOString().slice(0, 10);
  for (const old of await paths(`${PREFIX}${id}__`)) await remove(old).catch(() => {}); // a changed mind replaces it
  await write(`${PREFIX}${id}__${proc}__${stars}__${date}__${version}`);
  return reply(200, { ok: true });
}

/** Every rating, for the dashboard (admin only). */
export async function GET(request: Request) {
  if (!adminCode() || !storeReady()) return reply(503, { error: "The ratings dashboard is not set up on the server yet." });
  if (!admin(request)) return reply(401, { error: "That admin code is not right." });
  const ratings = (await paths(PREFIX)).map(parse).filter((r): r is Rating => !!r);
  return reply(200, { generated: new Date().toISOString(), ratings });
}
