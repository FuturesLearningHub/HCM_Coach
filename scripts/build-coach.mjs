// Builds the HCM Coach extension into coach/dist and zips it to downloads/hcm-coach-<version>.zip.
// Run: npm run build:coach   (npm run coach:content first to refresh the bundled HCM Academy copy)
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "coach");
const dist = join(src, "dist");
const manifest = JSON.parse(readFileSync(join(src, "manifest.json"), "utf8"));
const content = JSON.parse(readFileSync(join(src, "content.json"), "utf8"));

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, "lib"), { recursive: true });
mkdirSync(join(dist, "assets"), { recursive: true });
for (const f of ["manifest.json", "background.js", "sidepanel.html", "sidepanel.css", "sidepanel.js", "content.json", "SECURITY.md", "INSTALL.txt"]) cpSync(join(src, f), join(dist, f));
cpSync(join(src, "lib", "parse.js"), join(dist, "lib", "parse.js"));
cpSync(join(root, "web", "public", "coach-updates.json"), join(dist, "updates.json")); // HCM Updates, until the live copy loads
cpSync(join(root, "web", "public", "coach-guide.json"), join(dist, "guide.json")); // search words and questions, until the live copy loads
cpSync(join(root, "extension", "assets", "icons"), join(dist, "icons"), { recursive: true });
for (const f of ["vu-lockup-white.png", "libre-caslon-display-latin-400-normal.woff2", "libre-caslon-text-latin-400-italic.woff2",
  "inter-latin-400-normal.woff2", "inter-latin-600-normal.woff2", "antonio-latin-700-normal.woff2"]) cpSync(join(root, "extension", "assets", f), join(dist, "assets", f));

// Checks: every file the manifest and page name exists, and the code talks only to the addresses we expect.
const must = [manifest.background.service_worker, manifest.side_panel.default_path, ...Object.values(manifest.icons)];
for (const f of must) statSync(join(dist, f));
const allowed = ["https://hcmacademy-two.vercel.app", "https://hcm-coach.vercel.app", "https://outlook.office.com", "https://player.vimeo.com", "https://docs.oracle.com"];
const code = ["sidepanel.js", "lib/parse.js", "background.js"].map((f) => readFileSync(join(dist, f), "utf8")).join("\n");
const urls = [...new Set(code.match(/https:\/\/[a-z0-9.-]+/gi) ?? [])];
const unexpected = urls.filter((u) => !allowed.includes(u));
if (unexpected.length) { console.error(`✘ unexpected addresses in the code: ${unexpected.join(", ")}`); process.exit(1); }
const n = Object.keys(content.courses).length;
if (n < 10) { console.error(`✘ content.json has only ${n} processes`); process.exit(1); }

// Zip as one versioned folder, hcm-coach-<version>/, which is what people choose in Load unpacked.
const out = join(root, "downloads", `hcm-coach-${manifest.version}.zip`);
const stage = join(root, "coach", ".stage");
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage);
const folder = `hcm-coach-${manifest.version}`;
cpSync(dist, join(stage, folder), { recursive: true });
rmSync(out, { force: true });
execFileSync("zip", ["-rqX", out, folder, "-x", "*.DS_Store"], { cwd: stage });
rmSync(stage, { recursive: true, force: true });

const size = (p) => readdirSync(p, { withFileTypes: true }).reduce((s, d) => s + (d.isDirectory() ? size(join(p, d.name)) : statSync(join(p, d.name)).size), 0);
console.log(`✔ HCM Coach ${manifest.version} built → coach/dist (${(size(dist) / 1024).toFixed(0)} KB)`);
console.log(`  ${n} processes from HCM Academy (copy of ${content.fetched.slice(0, 10)}); talks to: ${urls.join(", ")}`);
console.log(`  zip → downloads/hcm-coach-${manifest.version}.zip`);
