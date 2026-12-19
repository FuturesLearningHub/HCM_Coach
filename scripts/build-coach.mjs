// Builds an HCM Coach extension and zips it to downloads/hcm-coach-<version>.zip.
// Run: npm run build:coach    → 1.0 from coach/
//      npm run build:coach2   → 2.0 (screen guide pilot) from coach2/; it shares coach/content.json and coach/lib
//      HCM_TEST=1 npm run build:coach2 → coach2/dist-test with the Oracle site granted at install, for automated tests only
// (npm run coach:content first to refresh the bundled HCM Academy copy)
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const srcName = process.argv[2] || "coach";
const src = join(root, srcName);
const shared = join(root, "coach"); // the HCM Academy copy and its reader are the same for every version
const TEST = process.env.HCM_TEST === "1";
const dist = join(src, TEST ? "dist-test" : "dist");
const manifest = JSON.parse(readFileSync(join(src, "manifest.json"), "utf8"));
const content = JSON.parse(readFileSync(join(shared, "content.json"), "utf8"));

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, "lib"), { recursive: true });
mkdirSync(join(dist, "assets"), { recursive: true });
const extras = ["oracle.js", "screen.js", "instruct.js", "usage.js", "profile.js"].filter((f) => { try { statSync(join(src, f)); return true; } catch { return false; } });
for (const f of ["manifest.json", "background.js", "sidepanel.html", "sidepanel.css", "sidepanel.js", "SECURITY.md", "INSTALL.txt", ...extras]) cpSync(join(src, f), join(dist, f));
cpSync(join(shared, "content.json"), join(dist, "content.json"));
cpSync(join(shared, "lib", "parse.js"), join(dist, "lib", "parse.js"));
{ // Stamp the build time, so the panel footer and chrome://extensions both show which build is running
  const m = JSON.parse(readFileSync(join(dist, "manifest.json"), "utf8"));
  const when = new Date().toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  m.version_name = `${m.version} (${when})`;
  writeFileSync(join(dist, "manifest.json"), JSON.stringify(m, null, 2));
}
if (extras.includes("screen.js")) cpSync(join(root, "web", "public", "coach-screens.json"), join(dist, "screens.json")); // Oracle screen names, until the live copy loads
if (TEST) { // automated tests can't click Chrome's permission prompt, so the test build has the Oracle site granted at install
  const m = JSON.parse(readFileSync(join(dist, "manifest.json"), "utf8"));
  m.host_permissions = m.optional_host_permissions; m.name += " (test build)";
  writeFileSync(join(dist, "manifest.json"), JSON.stringify(m, null, 2));
  // …and an open shadow root, so the tests can press the step card's buttons. The zip keeps it closed.
  if (extras.includes("oracle.js")) {
    const o = readFileSync(join(dist, "oracle.js"), "utf8");
    if (!o.includes('attachShadow({ mode: "closed" })')) throw new Error("oracle.js: shadow root not found for the test build");
    writeFileSync(join(dist, "oracle.js"), o.replace('attachShadow({ mode: "closed" })', 'attachShadow({ mode: "open" })'));
  }
}
cpSync(join(root, "web", "public", "coach-updates.json"), join(dist, "updates.json")); // HCM Updates, until the live copy loads
cpSync(join(root, "web", "public", "coach-guide.json"), join(dist, "guide.json")); // search words and questions, until the live copy loads
cpSync(join(root, "extension", "assets", "icons"), join(dist, "icons"), { recursive: true });
for (const f of ["vu-lockup-white.png", "amplify.png", "libre-caslon-display-latin-400-normal.woff2", "libre-caslon-text-latin-400-italic.woff2",
  "inter-latin-400-normal.woff2", "inter-latin-600-normal.woff2", "antonio-latin-700-normal.woff2"]) cpSync(join(root, "extension", "assets", f), join(dist, "assets", f));

// Checks: every file the manifest and page name exists, and the code talks only to the addresses we expect.
const must = [manifest.background.service_worker, manifest.side_panel.default_path, ...Object.values(manifest.icons)];
for (const f of must) statSync(join(dist, f));
const allowed = ["https://hcmacademy-two.vercel.app", "https://hcm-coach.vercel.app", "https://outlook.office.com", "https://player.vimeo.com", "https://docs.oracle.com", ...(manifest.optional_host_permissions ?? []).map((p) => p.replace(/\/\*$/, ""))];
const code = ["sidepanel.js", "lib/parse.js", "background.js", ...extras].map((f) => readFileSync(join(dist, f), "utf8")).join("\n");
const urls = [...new Set(code.match(/https:\/\/[a-z0-9.-]+/gi) ?? [])];
const unexpected = urls.filter((u) => !allowed.includes(u));
if (unexpected.length) { console.error(`✘ unexpected addresses in the code: ${unexpected.join(", ")}`); process.exit(1); }
const n = Object.keys(content.courses).length;
if (n < 10) { console.error(`✘ content.json has only ${n} processes`); process.exit(1); }

if (TEST) { console.log(`✔ HCM Coach ${manifest.version} test build → ${srcName}/dist-test (not zipped)`); process.exit(0); }

// Zip as one versioned folder, hcm-coach-<version>/, which is what people choose in Load unpacked.
const out = join(root, "downloads", `hcm-coach-${manifest.version}.zip`);
const stage = join(src, ".stage");
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage);
const folder = `hcm-coach-${manifest.version}`;
cpSync(dist, join(stage, folder), { recursive: true });
rmSync(out, { force: true });
execFileSync("zip", ["-rqX", out, folder, "-x", "*.DS_Store"], { cwd: stage });
rmSync(stage, { recursive: true, force: true });

const size = (p) => readdirSync(p, { withFileTypes: true }).reduce((s, d) => s + (d.isDirectory() ? size(join(p, d.name)) : statSync(join(p, d.name)).size), 0);
console.log(`✔ HCM Coach ${manifest.version} built → ${srcName}/dist (${(size(dist) / 1024).toFixed(0)} KB)`);
console.log(`  ${n} processes from HCM Academy (copy of ${content.fetched.slice(0, 10)}); talks to: ${urls.join(", ")}`);
console.log(`  zip → downloads/hcm-coach-${manifest.version}.zip`);
