// Reads the live HCM Academy site into jobaid/content.json, the pack the job aid ships with
// (it is shown on first open and whenever the site cannot be reached). Run: npm run jobaid:content
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildPack, ACADEMY } from "../jobaid/lib/parse.js";

const base = process.env.HCM_ACADEMY_URL || ACADEMY;
const out = fileURLToPath(new URL("../jobaid/content.json", import.meta.url));

const get = async (url) => {
  const res = await fetch(url, { redirect: "follow" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  return res.text();
};

const pack = await buildPack(get, base);
const courses = Object.values(pack.courses);
const listed = pack.topics.flatMap((t) => t.modules.flatMap((m) => m.courses));
const problems = [];
for (const c of courses) {
  if (!c.title) problems.push(`${c.slug}: no title`);
  for (const [i, s] of c.steps.entries()) if (!s.t) problems.push(`${c.slug}: step ${i + 1} has no text`);
}
writeFileSync(out, JSON.stringify(pack));
console.log(`✔ jobaid/content.json from ${base}`);
console.log(`  ${pack.topics.length} topics, ${listed.length} processes`);
console.log(`  ${courses.filter((c) => c.video).length} with a video, ${courses.filter((c) => c.screenshots).length} with screenshots, ${courses.reduce((n, c) => n + c.steps.filter((s) => s.img).length, 0)} screenshots`);
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
