// Makes downloads/HCM-Coach-install-video-<version>.mp4: a short narrated video of how to install HCM Coach.
//
// It loads the built extension (coach/dist, from npm run build:coach) in Chromium, takes screenshots of
// Chrome's Extensions page and of HCM Coach, animates the install steps (the same steps as the install
// job aid), and renders them frame by frame. The voice is macOS `say`; ffmpeg joins frames and voice.
// Needs: macOS, Playwright's Chromium (npx playwright install chromium) and ffmpeg (brew install ffmpeg).
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "coach", "dist");
const VERSION = JSON.parse(readFileSync(join(dist, "manifest.json"), "utf8")).version;
const FOLDER = `hcm-coach-${VERSION}`;
const work = join(root, "coach", ".stage", "video");
const OUT = join(root, "downloads", `HCM-Coach-install-video-${VERSION}.mp4`);
const FPS = 24, W = 1920, H = 1080, VOICE = process.env.VOICE || "Samantha";
const VOICE_DIR = join(root, "coach", "video-voice");
const CLIPS = existsSync(join(VOICE_DIR, "voice.json")) ? JSON.parse(readFileSync(join(VOICE_DIR, "voice.json"), "utf8")).clips : {};

rmSync(work, { recursive: true, force: true });
mkdirSync(join(work, "frames"), { recursive: true });
cpSync(join(dist, "assets"), join(work, "assets"), { recursive: true });
cpSync(join(dist, "icons", "128.png"), join(work, "assets", "v.png"));

// ── 1. Screenshots ───────────────────────────────────────────────────────────
const ctx = await chromium.launchPersistentContext("", {
  channel: "chromium", headless: true, deviceScaleFactor: 2, colorScheme: "light",
  args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
});
const boxes = {};
try {
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  const id = new URL(sw.url()).host;
  const page = await ctx.newPage();
  const settle = () => page.waitForTimeout(1200);
  const vw = 1000, vh = 570;
  const box = async (loc, pad = 6) => {
    const b = await loc.boundingBox();
    b.x = Math.max(b.x, pad + 2); b.width = Math.min(b.width, vw - b.x - pad - 2);
    return { l: (b.x - pad) / vw * 100, t: (b.y - pad) / vh * 100, w: (b.width + 2 * pad) / vw * 100, h: (b.height + 2 * pad) / vh * 100 };
  };
  await page.setViewportSize({ width: vw, height: vh });
  await page.goto("chrome://extensions");
  const card = page.locator("extensions-item").first();
  await card.waitFor();
  await card.evaluate((el) => { el.style.visibility = "hidden"; });
  await settle();
  await page.screenshot({ path: join(work, "ext-off.png") });
  boxes.dev = await box(page.locator("#devMode"));
  await page.locator("#devMode").click();
  await settle();
  await page.screenshot({ path: join(work, "ext-on.png") });
  boxes.dev = await box(page.locator("#devMode"));
  const lbl = page.locator("#devModeLabel");
  if (await lbl.count()) { const a = await lbl.boundingBox(), t = await page.locator("#devMode").boundingBox(); const x = Math.min(a.x, t.x), y = Math.min(a.y, t.y);
    boxes.dev = await box({ boundingBox: async () => ({ x, y, width: Math.max(a.x + a.width, t.x + t.width) - x, height: Math.max(a.y + a.height, t.y + t.height) - y }) }); }
  boxes.load = await box(page.locator("#loadUnpacked"));
  await card.evaluate((el) => { el.style.visibility = "visible"; });
  await settle();
  await page.screenshot({ path: join(work, "ext-card.png") });
  boxes.card = await box(card, 4);

  await page.setViewportSize({ width: 400, height: 800 });
  await page.goto(`chrome-extension://${id}/sidepanel.html#/`);
  await page.locator(".tile").first().waitFor();
  await page.evaluate(() => chrome.storage.local.set({ recent: [] }));
  await page.reload(); await page.locator(".news").waitFor(); await page.locator("#q").blur();
  await page.waitForTimeout(3000); // the live HCM Updates message
  await page.screenshot({ path: join(work, "home.png") });
  await page.goto(`chrome-extension://${id}/sidepanel.html#/updates`);
  await page.locator(".board").waitFor(); await settle();
  await page.screenshot({ path: join(work, "updates.png") });
} finally {
  await ctx.close();
}

// ── 2. Voice ─────────────────────────────────────────────────────────────────
// The voice is Bella (ElevenLabs), saved in coach/video-voice/<scene>.mp3 with the words it speaks in
// coach/video-voice/voice.json. A scene whose words changed since falls back to macOS `say` until its
// clip is made again. Each scene: what the voice says, the text on screen,
// the picture, and the cursor's clicks (seconds from the start of the scene).
const ring = (b, at, n = "") => `<div class="ring" data-at="${at}" style="left:${b.l}%;top:${b.t}%;width:${b.w}%;height:${b.h}%">${n ? `<span>${n}</span>` : ""}</div>`;
const browser = (inner, { url = "", typeAt = null, toolbar = "" } = {}) => `
  <div class="browser"><div class="chrome"><i></i><i></i><i></i>
    <div class="url">${typeAt === null ? url : `<span data-type="${typeAt}">${url}</span><b class="caret" data-at="${typeAt}"></b>`}</div>
    <div class="tools">${toolbar}</div></div><div class="viewport">${inner}</div></div>`;
const shot = (img, extra = "", at = null) => `<div class="shot"${at === null ? "" : ` data-at="${at}" data-fade=".25" data-dy="0"`}><img src="${img}">${extra}</div>`;
const folderIcon = `<svg viewBox="0 0 48 40"><path d="M2 6a4 4 0 0 1 4-4h12l5 5h19a4 4 0 0 1 4 4v23a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4z" fill="#CFAE70"/></svg>`;
const zipIcon = `<svg viewBox="0 0 40 48"><path d="M4 2h22l10 10v32a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" fill="#e8e8ea" stroke="#b8b8bd" stroke-width="2"/><path d="M17 6h4v4h-4zm0 6h4v4h-4zm0 6h4v4h-4z" fill="#8a8a90"/></svg>`;
const puzzle = `<svg class="puz" viewBox="0 0 24 24"><path d="M10 3a2 2 0 0 1 4 0v2h4a1 1 0 0 1 1 1v4h-2a2 2 0 0 0 0 4h2v4a1 1 0 0 1-1 1h-4v-2a2 2 0 0 0-4 0v2H6a1 1 0 0 1-1-1v-4h2a2 2 0 0 0 0-4H5V6a1 1 0 0 1 1-1h4z" fill="none" stroke="#5f6368" stroke-width="1.8"/></svg>`;
const pin = (cls = "", attr = "") => `<svg class="pin ${cls}" ${attr} viewBox="0 0 24 24"><path d="M15 3l6 6-3 1-4 4 1 5-2 2-4-5-5 5-1-1 5-5-5-4 2-2 5 1 4-4z" fill="currentColor"/></svg>`;
const skeleton = `<div class="page"><div class="sk w60"></div><div class="sk w90"></div><div class="sk w80"></div><div class="sk w40"></div><div class="sk box"></div><div class="sk w70"></div><div class="sk w85"></div></div>`;

const SCENES = [
  { id: "intro", say: "Here's how to install HCM Coach. It takes about five minutes. You need Google Chrome on your work computer, and the HCM Coach zip file.",
    html: `<div class="center"><img class="lockup" src="assets/vu-lockup-white.png" data-at="0.2">
      <p class="eyebrow" data-at="0.5">HCM Academy · How to</p>
      <h1 data-at="0.8">Install <em>HCM Coach</em></h1>
      <p class="lead" data-at="1.6">About 5 minutes. You need Google Chrome and <b>${FOLDER}.zip</b>.</p>
      <img class="appicon" src="assets/v.png" data-at="2.2"></div>` },
  { id: "unzip", step: 1, title: "Unzip the file", body: `Keep the <b>${FOLDER}</b> folder somewhere it will stay, such as Documents.`, note: "Chrome runs HCM Coach from this folder. Don't move or delete it.",
    say: "Step one. Unzip the file. You'll get the HCM Coach folder. Move it somewhere it will stay, like Documents. Chrome runs HCM Coach from this folder, so keep it.",
    visual: `<div class="files">
      <div class="file" data-at="0.4">${zipIcon}<span>${FOLDER}.zip</span></div>
      <div class="arrow" data-at="1.3">→</div>
      <div class="file big" data-at="1.6">${folderIcon}<span>${FOLDER}</span></div>
      <div class="docs" data-at="5.2"><span class="lbl">Documents</span><div class="file in">${folderIcon}<span>${FOLDER}</span></div></div></div>` },
  { id: "ext", step: 2, title: "Open Chrome's Extensions page", body: `In the address bar, type <b>chrome://extensions</b> and press Enter.`,
    say: "Step two. In Chrome's address bar, type chrome, colon, slash, slash, extensions. And press Enter.",
    visual: browser(`${skeleton}${shot("ext-off.png", "", 4.3)}`, { url: "chrome://extensions", typeAt: 1.4, toolbar: puzzle }),
    cursor: [{ at: 1.1, sel: ".url" }] },
  { id: "dev", step: 3, title: "Turn on Developer mode, then click Load unpacked", body: "Developer mode is in the top-right corner. Then <b>Load unpacked</b> appears on the left.",
    say: "Step three. Turn on Developer mode, in the top-right corner. Then click Load unpacked.",
    visual: browser(`${shot("ext-off.png")}${shot("ext-on.png", ring(boxes.dev, 2.6, 1) + ring(boxes.load, 5.0, 2) + `<i class="t-dev" style="left:${boxes.dev.l + boxes.dev.w / 2}%;top:${boxes.dev.t + boxes.dev.h / 2}%"></i><i class="t-load" style="left:${boxes.load.l + boxes.load.w / 2}%;top:${boxes.load.t + boxes.load.h / 2}%"></i>`, 2.45)}`, { url: "chrome://extensions", toolbar: puzzle }),
    cursor: [{ at: 2.3, sel: ".t-dev", click: true }, { at: 4.8, sel: ".t-load", click: true }] },
  { id: "folder", step: 4, title: `Choose the <span style="white-space:nowrap">${FOLDER}</span> folder`, body: "Pick the <b>folder</b>, not the zip, then click <b>Select</b>. The HCM Coach card appears, switched on.",
    say: "Step four. Choose the HCM Coach folder you unzipped. The folder, not the zip. Then click Select. The HCM Coach card appears, switched on.",
    visual: `<div class="dialog" data-at="0.2" data-out="6.6"><div class="dtitle">Select the extension directory</div>
        <div class="dbody"><div class="side"><p>Favorites</p><div>Desktop</div><div class="on">Documents</div><div>Downloads</div></div>
        <div class="list"><div class="row r-folder">${folderIcon}<span>${FOLDER}</span></div><div class="row sel" data-at="2.9" data-fade=".15" data-dy="0">${folderIcon}<span>${FOLDER}</span></div>
          <div class="row dim">${zipIcon}<span>${FOLDER}.zip</span><em data-at="3.6">Not the zip</em></div></div></div>
        <div class="dfoot"><span class="btn">Cancel</span><span class="btn primary b-select">Select</span></div></div>
      <div class="after" data-at="6.6" data-dy="0">${browser(shot("ext-card.png", ring(boxes.card, 7.4, 3)), { url: "chrome://extensions", toolbar: puzzle })}</div>`,
    cursor: [{ at: 2.8, sel: ".r-folder", click: true }, { at: 5.6, sel: ".b-select", click: true }] },
  { id: "pin", step: 5, title: "Pin HCM Coach to your toolbar", body: "Click the <b>puzzle piece</b> next to the address bar, then the <b>pin</b> next to HCM Coach.",
    say: "Step five. Click the puzzle piece next to the address bar. Then click the pin next to HCM Coach. The gold V icon stays on your toolbar.",
    visual: `<div class="zoomtool">${browser(skeleton, { url: "oracle cloud hcm", toolbar: `<span class="vwrap" data-at="5.0" data-dy="0"><img class="vtool" src="assets/v.png"><span class="ring round" data-at="5.3" style="left:-9px;top:-9px;width:52px;height:52px"></span></span>${puzzle}<i class="t-puz"></i>` })}
      <div class="menu" data-at="2.2" data-dy="-8"><p>Extensions</p><div class="mrow"><img src="assets/v.png"><span>HCM Coach</span>${pin("grey")}${pin("gold", 'data-at="4.45" data-fade=".15" data-dy="0"')}<i class="t-pin"></i></div></div>
</div>`,
    cursor: [{ at: 1.9, sel: ".t-puz", click: true }, { at: 4.4, sel: ".t-pin", click: true }] },
  { id: "open", step: "✓", title: "Click the gold V to open it", body: "HCM Coach opens in the side panel, next to whatever you're working on. There's nothing to set up.",
    say: "Now click the gold V icon. HCM Coach opens in a side panel, next to whatever you're working on. There's nothing else to set up.",
    visual: browser(`${skeleton}<div class="panel" data-at="2.0" data-dx="440" data-dy="0" data-fade=".6"><img src="home.png"></div>`, { url: "oracle cloud hcm", toolbar: `<img class="vtool on t-v" src="assets/v.png">${puzzle}` }),
    cursor: [{ at: 1.5, sel: ".t-v", click: true }] },
  { id: "use", title: "Ready when you need it", body: `<ul class="uses"><li data-at="0.6">Search for any process</li><li data-at="2.4">Read <b>HCM Updates</b> for news, tips and FAQs</li><li data-at="4.6">Ask a question</li><li data-at="6.2">New processes and updates arrive on their own</li></ul>`,
    say: "Search for a process, check HCM Updates for the latest news, or ask a question. New processes and updates arrive on their own.",
    visual: `<div class="phones"><div class="phone" data-at="0.3"><img src="home.png"></div><div class="phone" data-at="2.4"><img src="updates.png"></div></div>` },
  { id: "outro", say: "That's it. You're ready to use HCM Coach.",
    html: `<div class="center"><img class="appicon big" src="assets/v.png" data-at="0.1"><h1 data-at="0.4">You're <em>ready</em>.</h1>
      <p class="lead" data-at="1.0">Full steps and troubleshooting: the <b>Install HCM Coach</b> job aid.</p>
      <img class="lockup" src="assets/vu-lockup-white.png" data-at="1.4"></div>` },
];

const LEAD = 0.5, TAIL = 0.9;
let start = 0;
const voices = [];
for (const [i, s] of SCENES.entries()) {
  let aiff = join(VOICE_DIR, `${s.id}.mp3`);
  s.k = 1; // the clicks and highlights are timed to the macOS voice; stretch them to the clip's pace
  if (CLIPS[s.id] === s.say && existsSync(aiff)) {
    voices.push("Bella");
    const ref = join(work, `ref${i}.aiff`);
    execFileSync("say", ["-v", VOICE, "-r", "178", "-o", ref, s.say.replace(/\bHCM\b/g, "H C M")]);
    const base = Number(/estimated duration: ([\d.]+)/.exec(execFileSync("afinfo", [ref], { encoding: "utf8" }))[1]);
    const len = Number(/estimated duration: ([\d.]+)/.exec(execFileSync("afinfo", [aiff], { encoding: "utf8" }))[1]);
    s.k = Math.max(1, +(len / base).toFixed(3));
  }
  else {
    aiff = join(work, `v${i}.aiff`);
    execFileSync("say", ["-v", VOICE, "-r", "178", "-o", aiff, s.say.replace(/\bHCM\b/g, "H C M")]);
    voices.push(`${VOICE} (no current Bella clip for "${s.id}")`);
  }
  s.file = aiff;
  const info = execFileSync("afinfo", [aiff], { encoding: "utf8" });
  s.voice = Number(/estimated duration: ([\d.]+)/.exec(info)[1]);
  s.dur = +(Math.max(LEAD + s.voice + TAIL, s.min || 0)).toFixed(2);
  s.start = +start.toFixed(2);
  start += s.dur;
}
const TOTAL = start;

// ── 3. Frames ────────────────────────────────────────────────────────────────
const steps = SCENES.filter((s) => typeof s.step === "number").length;
const sceneHtml = (s) => s.html ? `<section class="scene full" id="${s.id}">${s.html}</section>` : `
  <section class="scene" id="${s.id}">
    <div class="left">
      <p class="eyebrow" data-at="0.1">HCM Coach · Install</p>
      ${s.step ? `<p class="pill" data-at="0.2">${typeof s.step === "number" ? `Step ${s.step} of ${steps}` : "Done"}</p>` : ""}
      <h2 data-at="0.35">${s.title}</h2>
      <div class="body" data-at="0.6">${s.body}</div>
      ${s.note ? `<p class="note" data-at="3.4">${s.note}</p>` : ""}
      ${s.step ? `<div class="dots">${Array.from({ length: steps }, (_, k) => `<i class="${typeof s.step !== "number" || k < s.step ? "done" : ""}${k + 1 === s.step ? " now" : ""}"></i>`).join("")}</div>` : ""}
    </div>
    <div class="right"><div class="kb">${s.visual}</div></div>
  </section>`;

writeFileSync(join(work, "video.html"), `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Caslon Display;src:url(assets/libre-caslon-display-latin-400-normal.woff2)}
@font-face{font-family:Caslon;font-style:italic;src:url(assets/libre-caslon-text-latin-400-italic.woff2)}
@font-face{font-family:Inter;font-weight:400;src:url(assets/inter-latin-400-normal.woff2)}
@font-face{font-family:Inter;font-weight:600;src:url(assets/inter-latin-600-normal.woff2)}
@font-face{font-family:Antonio;font-weight:700;src:url(assets/antonio-latin-700-normal.woff2)}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:#141414;color:rgba(255,255,255,.93);font:400 30px/1.45 Inter,sans-serif}
body{background:radial-gradient(1200px 700px at 78% 40%,#2a2620 0,#161616 60%,#121212 100%)}
b{font-weight:600;color:#fff}
.scene{position:absolute;inset:0;display:flex;align-items:center;gap:56px;padding:0 80px 0 110px}
.left{width:580px;flex:none;display:flex;flex-direction:column;gap:26px}
.right{flex:1;height:820px;display:flex;align-items:center;justify-content:center;position:relative}
.kb{width:100%;height:100%;display:flex;align-items:center;justify-content:center;position:relative}
.eyebrow{font:700 22px/1 Antonio,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#CFAE70}
.pill{align-self:flex-start;font:700 24px/1 Antonio,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#141414;background:#CFAE70;border-radius:999px;padding:12px 22px}
h1,h2{font-family:"Caslon Display",Georgia,serif;font-weight:400;color:#fff;letter-spacing:-.01em}
h2{font-size:68px;line-height:1.08}
h1{font-size:120px;line-height:1.05}
em{font-family:Caslon,Georgia,serif;font-style:italic;color:#CFAE70}
.body{font-size:32px;color:rgba(255,255,255,.85)}
.note{font-size:25px;color:rgba(255,255,255,.75);border-left:4px solid #CFAE70;padding:6px 0 6px 20px}
.dots{display:flex;gap:12px;margin-top:18px}.dots i{width:54px;height:7px;border-radius:4px;background:rgba(255,255,255,.16)}
.dots i.done{background:rgba(207,174,112,.55)}.dots i.now{background:#CFAE70}
.full .center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:34px;text-align:center}
.lockup{height:74px}.lead{font-size:38px;color:rgba(255,255,255,.85);max-width:1300px}
.appicon{width:128px;height:128px;border-radius:28px}.appicon.big{width:170px;height:170px}
.browser{width:1060px;border-radius:16px;overflow:hidden;background:#fff;box-shadow:0 40px 100px rgba(0,0,0,.55),0 0 0 1px rgba(255,255,255,.08)}
.chrome{height:72px;background:#dfe3e8;display:flex;align-items:center;gap:10px;padding:0 20px}
.chrome>i{width:15px;height:15px;border-radius:50%;background:#bdc1c6;flex:none}
.url{flex:1;margin-left:18px;height:44px;border-radius:22px;background:#fff;color:#202124;font:400 24px/44px Inter,sans-serif;padding:0 24px;white-space:nowrap;overflow:hidden}
.caret{display:inline-block;width:2px;height:26px;background:#1a73e8;vertical-align:-5px;margin-left:2px}
.tools{display:flex;align-items:center;gap:14px;min-width:60px;justify-content:flex-end;position:relative}
.puz{width:34px;height:34px}.vwrap{position:relative;display:flex}.vtool{width:34px;height:34px;border-radius:7px}
.t-puz{position:absolute;right:0;top:0;width:34px;height:34px}
.viewport{position:relative;height:600px;background:#fff;overflow:hidden}
.shot{position:absolute;inset:0}.shot img{width:100%;display:block}
.ring{position:absolute;border:5px solid #CFAE70;border-radius:14px;box-shadow:0 0 0 6px rgba(207,174,112,.25)}
.ring.round{border-radius:50%}
.ring span{position:absolute;left:-22px;bottom:-22px;width:42px;height:42px;border-radius:50%;background:#CFAE70;color:#141414;font:700 24px/42px Antonio,sans-serif;text-align:center}
.shot i,.mrow i{position:absolute;width:2px;height:2px}
.page{padding:48px 56px;display:flex;flex-direction:column;gap:22px}
.sk{height:22px;border-radius:11px;background:#eceef1}.sk.box{height:150px;border-radius:14px}
.w40{width:40%}.w60{width:60%}.w70{width:70%}.w80{width:80%}.w85{width:85%}.w90{width:90%}
.files{display:flex;align-items:center;gap:44px;position:relative;height:100%;width:100%;justify-content:center}
.file{display:flex;flex-direction:column;align-items:center;gap:14px;font-size:26px;color:#fff}
.file svg{width:130px;height:130px}.file.big svg{width:190px;height:190px}
.arrow{font-size:80px;color:#CFAE70}
.docs{position:absolute;bottom:20px;right:60px;width:440px;border:2px solid rgba(255,255,255,.18);border-radius:18px;padding:22px 26px;background:rgba(255,255,255,.05)}
.docs .lbl{font:700 20px Antonio,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#CFAE70}
.docs .file{flex-direction:row;margin-top:12px;font-size:24px}.docs .file svg{width:60px;height:60px}
.dialog{position:absolute;width:940px;border-radius:16px;overflow:hidden;background:#f4f4f6;color:#1d1d1f;box-shadow:0 40px 100px rgba(0,0,0,.6);font-size:24px}
.dtitle{background:#e6e6ea;padding:18px 28px;font-weight:600;text-align:center}
.dbody{display:flex;height:380px}.side{width:250px;background:#ebebef;padding:22px 26px;display:flex;flex-direction:column;gap:12px;color:#444}
.side p{font-size:18px;color:#888;font-weight:600}.side .on{background:#d5d5db;border-radius:8px;margin:0 -12px;padding:2px 12px;color:#111}
.list{flex:1;padding:18px;display:flex;flex-direction:column;gap:6px;position:relative}
.row{display:flex;align-items:center;gap:16px;padding:10px 16px;border-radius:10px;height:64px}.row svg{width:44px;height:44px}
.row.sel{position:absolute;left:18px;right:18px;top:18px;background:#1a73e8;color:#fff}
.row.dim{opacity:.55}.row em{margin-left:auto;font:600 20px Inter,sans-serif;color:#c5221f;font-style:normal}
.dfoot{display:flex;justify-content:flex-end;gap:16px;padding:18px 26px;background:#ececf0}
.btn{padding:8px 28px;border-radius:9px;background:#fff;border:1px solid #c8c8cc}.btn.primary{background:#1a73e8;color:#fff;border-color:#1a73e8}
.after{position:absolute}
.zoomtool{position:relative}
.menu{position:absolute;right:30px;top:84px;width:470px;background:#fff;color:#202124;border-radius:14px;box-shadow:0 16px 50px rgba(0,0,0,.35);padding:18px 22px;font-size:24px}
.menu p{font-weight:600;margin-bottom:12px}
.mrow{display:flex;align-items:center;gap:16px;position:relative}.mrow img{width:40px;height:40px;border-radius:8px}.mrow span{flex:1}
.pin{width:32px;height:32px}.pin.grey{color:#9aa0a6}.pin.gold{color:#CFAE70;position:absolute;right:0}
.t-pin{right:15px;top:20px}
.panel{position:absolute;right:0;top:0;bottom:0;width:400px;border-left:1px solid #ddd;box-shadow:-10px 0 30px rgba(0,0,0,.15);overflow:hidden;background:#1c1c1c}
.panel img{width:100%;display:block}
.phones{display:flex;gap:56px}.phone{width:400px;border-radius:22px;overflow:hidden;box-shadow:0 40px 90px rgba(0,0,0,.6),0 0 0 1px rgba(255,255,255,.1)}
.phone img{width:100%;display:block}
.uses{list-style:none;display:flex;flex-direction:column;gap:20px}.uses li{padding-left:42px;position:relative}
.uses li:before{content:"";position:absolute;left:0;top:14px;width:18px;height:18px;border-radius:50%;background:#CFAE70}
#cursor{position:absolute;width:44px;height:44px;z-index:9;pointer-events:none;filter:drop-shadow(0 3px 5px rgba(0,0,0,.45))}
#ripple{position:absolute;z-index:8;border-radius:50%;border:4px solid #CFAE70;pointer-events:none}
</style></head><body>
${SCENES.map(sceneHtml).join("\n")}
<svg id="cursor" viewBox="0 0 24 24"><path d="M5 2l14 11h-7l4 8-3 1.5-4-8L5 19z" fill="#fff" stroke="#111" stroke-width="1.3" stroke-linejoin="round"/></svg><div id="ripple"></div>
<script>
const SC = ${JSON.stringify(SCENES.map((s) => ({ id: s.id, start: s.start, dur: s.dur, k: s.k, cursor: s.cursor || [] })))};
const clamp = (x) => Math.max(0, Math.min(1, x)), ease = (x) => 1 - Math.pow(1 - clamp(x), 3), io = (x) => { x = clamp(x); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const cur = document.getElementById("cursor"), rip = document.getElementById("ripple");
for (const s of SC) { s.el = document.getElementById(s.id); s.items = [...s.el.querySelectorAll("[data-at]")]; s.types = [...s.el.querySelectorAll("[data-type]")].map((e) => [e, e.textContent]); }
function center(el, sel) { const r = el.querySelector(sel).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }
window.render = (t) => {
  cur.style.opacity = 0; rip.style.opacity = 0;
  for (const s of SC) {
    const st = t - s.start;
    if (st < 0 || st >= s.dur) { s.el.style.display = "none"; continue; }
    const lt = st / s.k; // cue time, at the pace the cues were set for
    s.el.style.display = "";
    s.el.style.opacity = Math.min(ease(st / .45), ease((s.dur - st) / .35));
    const kb = s.el.querySelector(".kb"); if (kb) kb.style.transform = "scale(" + (1 + .025 * st / s.dur) + ")";
    for (const e of s.items) {
      const a = +e.dataset.at, f = +(e.dataset.fade || .5), p = ease((lt - a) / f), o = e.dataset.out ? 1 - ease((lt - +e.dataset.out) / .35) : 1;
      e.style.opacity = e.classList.contains("caret") ? (lt >= a && Math.floor(lt * 2) % 2 === 0 ? 1 : 0) : p * o;
      const dy = (1 - p) * (e.dataset.dy === undefined ? 22 : +e.dataset.dy), dx = (1 - p) * (+e.dataset.dx || 0);
      if (e.classList.contains("ring")) e.style.transform = "scale(" + (1 + .06 * Math.sin(Math.max(0, lt - a) * 5) * Math.exp(-Math.max(0, lt - a))) + ")";
      else e.style.transform = "translate(" + dx + "px," + dy + "px)";
    }
    for (const [e, full] of s.types) { const a = +e.dataset.type; e.textContent = full.slice(0, Math.max(0, Math.floor((lt - a) * 14))); }
    if (s.cursor.length && lt > .3) {
      let [x, y] = [1500, 960]; let from = [x, y], fromT = .3;
      for (const c of s.cursor) {
        const to = center(s.el, c.sel), mv = .75;
        if (lt < c.at - mv) { [x, y] = from; break; }
        if (lt < c.at) { const p = io((lt - (c.at - mv)) / mv); x = from[0] + (to[0] - from[0]) * p; y = from[1] + (to[1] - from[1]) * p; break; }
        [x, y] = to; from = to;
        if (c.click && lt >= c.at && lt < c.at + .55) { const p = (lt - c.at) / .55, r = 14 + 46 * p; rip.style.cssText = "left:" + (x - r) + "px;top:" + (y - r) + "px;width:" + 2 * r + "px;height:" + 2 * r + "px;opacity:" + (1 - p); }
      }
      cur.style.opacity = Math.min(ease((lt - .3) / .3), ease((s.dur - st) / .3)); cur.style.left = (x - 10) + "px"; cur.style.top = (y - 4) + "px";
    }
  }
};
</script></body></html>`);

const browserR = await chromium.launch({ channel: "chromium", headless: true });
try {
  const page = await browserR.newPage({ viewport: { width: W, height: H } });
  await page.goto(pathToFileURL(join(work, "video.html")).href);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  const n = Math.ceil(TOTAL * FPS);
  for (let f = 0; f < n; f++) {
    await page.evaluate((t) => window.render(t), f / FPS);
    await page.screenshot({ path: join(work, "frames", `${String(f).padStart(5, "0")}.jpg`), type: "jpeg", quality: 92 });
  }
} finally {
  await browserR.close();
}

// ── 4. Voice track and MP4 ───────────────────────────────────────────────────
const inputs = SCENES.flatMap((s) => ["-i", s.file]);
const filter = SCENES.map((s, i) => `[${i}:a]aformat=sample_rates=44100:channel_layouts=mono,adelay=${LEAD * 1000}:all=1,apad=whole_dur=${s.dur}[a${i}]`).join(";")
  + ";" + SCENES.map((_, i) => `[a${i}]`).join("") + `concat=n=${SCENES.length}:v=0:a=1,loudnorm=I=-16:TP=-1.5[out]`;
execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", filter, "-map", "[out]", "-ar", "44100", join(work, "voice.wav")]);
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", join(work, "frames", "%05d.jpg"), "-i", join(work, "voice.wav"),
  "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "-shortest", OUT]);
console.log(`  voice: ${[...new Set(voices)].join(", ")}`);
console.log(`✔ Install HCM Coach ${VERSION} video (${TOTAL.toFixed(1)}s) → ${OUT.replace(root + "/", "")}`);
