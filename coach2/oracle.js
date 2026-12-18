// HCM Coach 2.0 screen guide: the only code that runs on an Oracle page.
//
// It runs only on the Oracle site named in manifest.json, only after the person turns on "Guide me on the Oracle
// screen" and Chrome grants that one site. It never reads what is typed into a field, never takes a screenshot,
// and never changes the page except to draw (and remove) the gold "Show me where" ring.
//
// What leaves this file, by message to HCM Coach's own side panel and nowhere else:
//   - oracle-screen: the id of a screen from HCM Coach's own list (screens.json), or null
//   - oracle-focus:  a field label from HCM Coach's own list (the labels in the HCM Academy steps), or null
//   - oracle-where:  which of the side panel's own phrases (from the HCM Academy step) are on this screen
// The page's own text (titles, labels, button names) is compared with those lists here and is never sent.
(() => {
  if (window.__hcmCoachScreenGuide) return; // already running in this frame
  window.__hcmCoachScreenGuide = true;
  const TOP = window === window.top;

  let allow = { screens: [], labels: [] };
  let labelSet = new Set();
  let lastScreen;
  let lastFocus;

  const norm = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
  // "* Termination Reason:" and "Termination Reason Required" both become "termination reason".
  const key = (s) => norm(s).replace(/^\*\s*/, "").replace(/\s*\*$/, "").replace(/\s*\(?required\)?$/i, "").replace(/[:：]\s*$/, "").toLowerCase();

  const send = (msg) => { try { chrome.runtime.sendMessage(msg).catch(() => {}); } catch { /* the extension was reloaded */ } };

  function load(v) {
    allow = v && Array.isArray(v.screens) && Array.isArray(v.labels) ? v : { screens: [], labels: [] };
    labelSet = new Set(allow.labels.map(key));
    lastScreen = undefined; report();
  }
  chrome.storage.local.get("screenAllow").then(({ screenAllow }) => load(screenAllow));
  chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && c.screenAllow) load(c.screenAllow.newValue); });

  // ── You're on… ──────────────────────────────────────────────────────────────
  // Compares the page title and main headings with the screen names HCM Coach knows. Sends only the matching id.
  function screenId() {
    const heads = [document.title, ...[...document.querySelectorAll('h1, [role="heading"][aria-level="1"]')].slice(0, 4).map((h) => h.textContent)]
      .map((t) => ` ${key(t)} `);
    for (const s of allow.screens) {
      if (!s || typeof s.id !== "string" || !Array.isArray(s.match)) continue;
      if (s.match.some((m) => heads.some((h) => h.includes(` ${key(m)} `)))) return s.id;
    }
    return null;
  }
  function report(force = false) {
    if (!TOP) return;
    const id = screenId();
    if (force || id !== lastScreen) { lastScreen = id; send({ type: "oracle-screen", screen: id }); }
  }

  let timer;
  const soon = () => { clearTimeout(timer); timer = setTimeout(() => report(), 700); };
  new MutationObserver(soon).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  addEventListener("visibilitychange", () => { if (!document.hidden) report(true); });

  // ── Field tips ──────────────────────────────────────────────────────────────
  // When the person clicks into a field, find that field's label. Only a label on HCM Coach's list is sent.
  const FIELD = 'input, select, textarea, [role="combobox"], [role="textbox"], [role="listbox"], [contenteditable="true"]';
  function labelOf(el) {
    const host = el.closest("[label-hint], [label]");
    const by = el.getAttribute("aria-labelledby");
    const tries = [
      el.getAttribute("aria-label"),
      by && by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" "),
      el.labels?.[0] && labelText(el.labels[0]),
      el.closest("label") && labelText(el.closest("label")),
      host?.getAttribute("label-hint"),
      host?.getAttribute("label"),
    ];
    return tries.map(key).find((t) => t && labelSet.has(t)) ?? null;
  }
  function labelText(label) {
    const c = label.cloneNode(true);
    c.querySelectorAll("input, select, textarea, button").forEach((n) => n.remove());
    return c.textContent;
  }
  addEventListener("focusin", (e) => {
    const el = e.target instanceof Element ? e.target.closest(FIELD) : null;
    const label = el ? labelOf(el) : null;
    if (label !== lastFocus) { lastFocus = label; send({ type: "oracle-focus", label }); }
  }, true);

  // ── Show me where ───────────────────────────────────────────────────────────
  // The side panel sends phrases from the HCM Academy step ("Continue", "Termination Reason"). Each one is
  // looked for here among buttons, links, tabs and field labels; the first one found gets the gold ring.
  const NAMED = 'button, a[href], summary, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="option"], [role="treeitem"], '
    + 'input[type="button"], input[type="submit"], oj-button, oj-c-button, oj-c-menu-button, oj-menu-button, [label-hint], label';
  function visible(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none" && cs.opacity !== "0";
  }
  function names(el) {
    // A field component (label-hint) is known by its label only: its text can include the value shown in it.
    if (el.hasAttribute("label-hint")) return [el.getAttribute("label-hint")].map(key).filter(Boolean);
    const out = [el.getAttribute("aria-label"), el.getAttribute("label"), el.getAttribute("title")];
    if (el instanceof HTMLInputElement) out.push(el.value); // a button's caption: only button and submit inputs are selected
    else { const t = el.tagName === "LABEL" ? labelText(el) : el.textContent; if (norm(t).length <= 60) out.push(t); }
    return out.map(key).filter(Boolean);
  }
  // A phrase matches a name exactly, or the end of a field label ("Action" → "Termination Action"). Exact wins.
  function find(phrases) {
    const wanted = phrases.map(key);
    const hits = new Map(); // phrase index → { el, exact }
    for (const el of document.querySelectorAll(NAMED)) {
      if (el.closest("hcm-coach-overlay") || !visible(el)) continue;
      const isField = el.hasAttribute("label-hint") || el.tagName === "LABEL";
      for (const n of names(el)) {
        wanted.forEach((w, i) => {
          const exact = n === w;
          if (!exact && !(isField && n.endsWith(` ${w}`))) return;
          const had = hits.get(i);
          if (!had || (exact && !had.exact)) hits.set(i, { el: el.tagName === "LABEL" ? (el.control ?? el) : el, exact });
        });
      }
    }
    const used = new Set(); // each control once, under the step's first phrase for it
    return [...hits.entries()].sort((a, b) => a[0] - b[0]).filter(([, h]) => !used.has(h.el) && used.add(h.el)).map(([i, h]) => ({ phrase: phrases[i], el: h.el }));
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "oracle-hello") { report(true); return; }
    if (msg?.type === "oracle-clear") { ring.hide(); return; }
    if (msg?.type === "oracle-where" && Array.isArray(msg.phrases)) {
      const phrases = msg.phrases.filter((p) => typeof p === "string").slice(0, 80);
      const hits = find(phrases);
      const pick = typeof msg.ring === "string" ? hits.find((h) => h.phrase === msg.ring) : hits[0];
      if (pick) ring.show(pick.el, String(msg.label ?? "HCM Coach"), pick.phrase); else ring.hide();
      send({ type: "oracle-where", ask: msg.ask, found: hits.map((h) => h.phrase), ringed: pick?.phrase ?? null });
    }
  });

  // The gold ring, in a closed shadow root so the page's styles and scripts can't touch it.
  const ring = (() => {
    let host, box, tip, target, tick;
    const CSS = `:host{all:initial}
.ring{position:fixed;z-index:2147483646;pointer-events:none;border-radius:10px;border:2px solid #946E24;opacity:0;
 box-shadow:0 0 0 4px #CFAE70,0 0 0 9999px rgba(28,28,28,.35);transition:top .18s,left .18s,width .18s,height .18s,opacity .18s;animation:p 1.4s ease-in-out 3}
.ring.on,.tip.on{opacity:1}
.tip{position:fixed;z-index:2147483647;pointer-events:none;opacity:0;max-width:260px;background:#1C1C1C;color:#fff;border:1px solid rgba(207,174,112,.6);
 border-radius:8px;padding:7px 11px 8px;font:500 13px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.28)}
.tip b{display:block;color:#CFAE70;font:700 10px/1.2 system-ui,sans-serif;letter-spacing:.1em;text-transform:uppercase;margin-bottom:2px}
@keyframes p{0%,100%{transform:scale(1)}50%{transform:scale(1.035)}}
@media (prefers-reduced-motion:reduce){.ring{transition:none;animation:none}}`;
    function mount() {
      if (host?.isConnected) return;
      host = document.createElement("hcm-coach-overlay");
      const root = host.attachShadow({ mode: "closed" });
      const st = document.createElement("style"); st.textContent = CSS;
      box = document.createElement("div"); box.className = "ring";
      tip = document.createElement("div"); tip.className = "tip"; tip.setAttribute("aria-hidden", "true");
      root.append(st, box, tip);
      document.documentElement.append(host);
    }
    function place() {
      if (!target?.isConnected) { hide(); return; }
      const r = target.getBoundingClientRect(), pad = 5;
      Object.assign(box.style, { top: `${r.top - pad}px`, left: `${r.left - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
      const h = tip.offsetHeight || 44, w = tip.offsetWidth || 200;
      const top = r.bottom + pad + 10 + h < innerHeight ? r.bottom + pad + 10 : Math.max(8, r.top - pad - 10 - h);
      Object.assign(tip.style, { top: `${top}px`, left: `${Math.min(Math.max(8, r.left - pad), Math.max(8, innerWidth - w - 8))}px` });
    }
    function show(el, label, text) {
      mount(); target = el;
      tip.replaceChildren(Object.assign(document.createElement("b"), { textContent: label }), document.createTextNode(text));
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      place(); box.classList.add("on"); tip.classList.add("on");
      clearInterval(tick); tick = setInterval(place, 200);
      addEventListener("scroll", place, { capture: true, passive: true });
    }
    function hide() {
      target = null; clearInterval(tick); tick = undefined;
      if (host) { box.classList.remove("on"); tip.classList.remove("on"); }
      removeEventListener("scroll", place, { capture: true });
    }
    // Clicking the ringed control, or pressing Escape, puts the ring away.
    addEventListener("click", (e) => { if (target && e.target instanceof Node && target.contains(e.target)) hide(); }, true);
    addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); }, true);
    return { show, hide };
  })();

  report(true);
})();
