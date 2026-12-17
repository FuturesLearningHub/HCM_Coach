// Builds the "Install HCM Coach" job aid for the current version, as HTML and PDF in downloads/:
//   HCM-Coach-install-job-aid-<version>.html / .pdf
// It loads the built extension (coach/dist, from npm run build:coach) in Chromium, takes the screenshots,
// and fills in coach/install-guide.html. The look (fonts and styles) is coach/install-guide-head.html.
// Run: npm run build:coach && npm run guide:install
import { chromium } from "playwright";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "coach", "dist");
if (!existsSync(join(dist, "manifest.json"))) { console.error("✘ Build the extension first: npm run build:coach"); process.exit(1); }
const manifest = JSON.parse(readFileSync(join(dist, "manifest.json"), "utf8"));
const VERSION = manifest.version;
const DATE = new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
const STYLE_FROM = join(root, "coach", "install-guide-head.html"); // fonts and styles, from the 0.5.0 job aid
const OUT = join(root, "downloads", `HCM-Coach-install-job-aid-${VERSION}`);

const dataUrl = (buf, type) => `data:${type};base64,${buf.toString("base64")}`;
const img = {
  lockup: dataUrl(readFileSync(join(dist, "assets", "vu-lockup-white.png")), "image/png"),
  icon: dataUrl(readFileSync(join(dist, "icons", "48.png")), "image/png"),
};

const ctx = await chromium.launchPersistentContext("", {
  channel: "chromium", headless: true, viewport: { width: 380, height: 700 }, deviceScaleFactor: 2,
  args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
});
try {
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  const id = new URL(sw.url()).host;
  const page = await ctx.newPage();
  const panel = (hash = "") => `chrome-extension://${id}/sidepanel.html${hash}`;
  const shot = async (name) => { img[name] = dataUrl(await page.screenshot({ type: "jpeg", quality: 82 }), "image/jpeg"); };
  const settle = () => page.waitForTimeout(1200);

  // Chrome's Extensions page, with Developer mode on and the HCM Coach card, and the three marks.
  await page.setViewportSize({ width: 1000, height: 520 });
  await page.goto("chrome://extensions");
  await page.locator("#devMode").click();
  await page.locator("extensions-item").first().waitFor();
  await settle();
  const vw = 1000, vh = 520;
  const pct = async (loc, pad = 6) => {
    const b = await loc.boundingBox();
    return `left:${((b.x - pad) / vw * 100).toFixed(1)}%;top:${((b.y - pad) / vh * 100).toFixed(1)}%;width:${((b.width + 2 * pad) / vw * 100).toFixed(1)}%;height:${((b.height + 2 * pad) / vh * 100).toFixed(1)}%`;
  };
  const marks = [await pct(page.locator("#devMode")), await pct(page.locator("#loadUnpacked")), await pct(page.locator("extensions-item").first(), 4)]
    .map((s, i) => `<div class="mark" style="${s}"><span>${i + 1}</span></div>`).join("\n      ");
  await shot("extensions");

  // The side panel.
  await page.setViewportSize({ width: 380, height: 700 });
  await page.goto(panel("#/"));
  await page.locator(".tile").first().waitFor();
  await page.evaluate(() => chrome.storage.local.set({ recent: [] }));
  await page.reload(); await page.locator(".tile").first().waitFor(); await page.locator("#q").blur(); await settle();
  await shot("home");

  await page.goto(panel("#/p/update-position"));
  await page.locator(".walk li .shot").first().waitFor(); await page.waitForTimeout(2500);
  await shot("process");

  await page.locator("#fb").scrollIntoViewIfNeeded();
  await page.locator('[data-fb="no"]').click();
  await page.locator(".issue").waitFor();
  await page.evaluate(() => document.getElementById("fb").scrollIntoView({ block: "center" })); await settle();
  await shot("feedback");

  await page.evaluate(() => chrome.storage.local.set({ askCode: "example" })); // shows the Ask screen; nothing is sent
  await page.goto(panel("#/ask"));
  await page.locator("#askq").waitFor(); await page.locator("#askq").blur(); await settle();
  await shot("ask");

  // Fill in the template and write the HTML.
  const old = readFileSync(STYLE_FROM, "utf8");
  const head = old.replace(/<title>[^<]*<\/title>/, `<title>Install HCM Coach ${VERSION} · Job aid</title>`)
    .replace("</style>", ".shots .box ul{padding-left:16px}.shots .box li{margin:3px 0}.two,.box,table tr{break-inside:avoid}\n</style>");
  const body = readFileSync(join(root, "coach", "install-guide.html"), "utf8").replace(/^<!--[\s\S]*?-->\s*/, "")
    .replaceAll("{{VERSION}}", VERSION).replaceAll("{{DATE}}", DATE)
    .replaceAll("{{ZIP}}", `hcm-coach-${VERSION}.zip`).replaceAll("{{FOLDER}}", `hcm-coach-${VERSION}`)
    .replace("{{marks}}", marks)
    .replace(/\{\{img:(\w+)\}\}/g, (m, k) => { if (!img[k]) throw new Error(`no image ${k}`); return img[k]; });
  writeFileSync(`${OUT}.html`, `${head}<body>${body}</body></html>\n`);

  // PDF, as printed from Chrome.
  const doc = await ctx.newPage();
  await doc.goto(pathToFileURL(`${OUT}.html`).href);
  await doc.evaluate(() => document.fonts.ready);
  await doc.pdf({ path: `${OUT}.pdf`, format: "Letter", printBackground: true, preferCSSPageSize: true });
  console.log(`✔ Install HCM Coach ${VERSION} job aid → downloads/HCM-Coach-install-job-aid-${VERSION}.html and .pdf`);
} finally {
  await ctx.close();
}
