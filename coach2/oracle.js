// HCM Coach 2.0 screen guide: the only code that runs on an Oracle page.
//
// It runs only on the Oracle site named in manifest.json, only after the person turns on "Guide me on the Oracle
// screen" and Chrome grants that one site. It never reads what is typed into a field, never takes a screenshot,
// and never changes the page except to draw (and remove) the gold "Show me where" ring.
//
// What leaves this file, by message to HCM Coach's own side panel and nowhere else:
//   - oracle-screen: the id of a screen from HCM Coach's own list (screens.json), or null
//   - oracle-focus:  a field label from HCM Coach's own list (the labels in the HCM Academy steps), or null
//   - oracle-where:  which of the side panel's own phrases (from the HCM Academy step) are on this screen,
//                    and whether the next step's phrases are (so the card can offer to move on)
//   - oracle-moved:  that Oracle went to another page (nothing about which page)
//   - oracle-which:  for each step of a process, how many of its own words are on this screen (numbers only)
//   - oracle-nav / oracle-paused: the person pressed Back, Next or × on HCM Coach's own step card
//   - oracle-notit / oracle-contact: the person pressed "Not it?" or a Contact link on the card (nothing else)
//   - oracle-quiz:   skipped, or the score and which question numbers were missed (numbers only)
//   - oracle-outline: only when a step isn't on the screen (or HCM Coach can't tell where it is): the tab title
//                    and the names of the buttons, links, tabs, menu items and field labels showing. Never what
//                    is typed or shown in a field, never table rows or list choices (where people's records are), never
//                    anything with an email or a long number. The side panel sends it to Vanderbilt's Amplify AI, through
//                    HCM Coach's server, to ask what to click next. Nothing is stored.
// Otherwise the page's own text is compared with those lists here and is never sent.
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
  // Also notes, here only, when Oracle moves to another page (address, title or heading changes). Only "moved" is sent.
  let lastPlace;
  function report(force = false) {
    if (!TOP) return;
    const id = screenId();
    if (force || id !== lastScreen) { lastScreen = id; send({ type: "oracle-screen", screen: id }); }
    const place = `${location.pathname}${location.search}|${document.title}|${document.querySelector("h1")?.textContent ?? ""}`;
    if (lastPlace !== undefined && place !== lastPlace) send({ type: "oracle-moved" });
    lastPlace = place;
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
          // A field label can be longer than the step's word ("Action" → "Termination Action"); a tab or button can be
          // shorter ("Job Requisitions" → the "Requisitions" tab). Both count, below an exact match.
          if (!exact && !(isField && n.endsWith(` ${w}`)) && !(!isField && n.length >= 8 && w.endsWith(` ${n}`))) return;
          const had = hits.get(i);
          if (!had || (exact && !had.exact)) hits.set(i, { el: el.tagName === "LABEL" ? (el.control ?? el) : el, exact, name: n });
        });
      }
    }
    const used = new Set(); // each control once, under the step's first phrase for it
    return [...hits.entries()].sort((a, b) => a[0] - b[0]).filter(([, h]) => !used.has(h.el) && used.add(h.el)).map(([i, h]) => ({ phrase: phrases[i], el: h.el, name: h.name }));
  }

  // ── Guided steps: the ring follows the step, with a step card on the page ───
  // The side panel sends the step to show: its number, its words (from HCM Academy, not from this page) and the
  // phrases to look for, plus the next step's phrases. This frame rings the first phrase it finds and shows the card.
  // While Oracle is still loading, it keeps looking. If the current step isn't here but the next one is, the card
  // offers to move on. Buttons on the card only ask the side panel to change step: they never touch Oracle.
  let active = null; // { ask, phrases, ring, card, next, hits, pick, paused, done, ai }

  // ── What's on this screen, for "what do I click next?" ───────────────────────
  // Labels only: records live in tables, grids and lists, and values in fields, so none of those are read.
  const SKIP_IN = 'table, [role="grid"], [role="treegrid"], [role="listbox"], [role="row"], [role="option"], [role="combobox"], input:not([type="button"]):not([type="submit"]), textarea, hcm-coach-overlay';
  function outline() {
    const items = [], seen = new Set();
    for (const el of document.querySelectorAll(NAMED)) {
      if (items.length >= 150) break;
      if ((el.parentElement && el.parentElement.closest(SKIP_IN)) || (el.matches(SKIP_IN) && !(el instanceof HTMLInputElement)) || !visible(el)) continue;
      const isField = el.hasAttribute("label-hint") || el.tagName === "LABEL";
      const raw = isField ? (el.getAttribute("label-hint") || labelText(el))
        : (el.getAttribute("aria-label") || el.getAttribute("title") || (el instanceof HTMLInputElement ? el.value : el.textContent));
      const t = norm(raw).replace(/^\*\s*/, "").replace(/\s*\*$/, "");
      if (!t || t.length > 60 || /\d{4,}|@/.test(t)) continue;
      const role = el.getAttribute("role") ?? "";
      const k = isField ? "field" : role === "tab" ? "tab" : /menuitem|treeitem/.test(role) ? "menu" : el.tagName === "A" || role === "link" ? "link" : "button";
      const id = `${k}|${t.toLowerCase()}`;
      if (seen.has(id)) continue;
      seen.add(id); items.push({ k, t });
    }
    // Headings aren't sent: Oracle puts people's names in them ("Good afternoon, …", a person's page). The tab title
    // names the task ("Terminate Employment"); a title with a long number or an email in it is left out.
    const title = TOP ? norm(document.title).slice(0, 120) : "";
    return { title: /\d{4,}|@/.test(title) ? "" : title, heads: [], items };
  }
  const clean = (a) => (Array.isArray(a) ? a.filter((p) => typeof p === "string").slice(0, 80) : []);

  // Buttons on almost every Oracle page. Finding only these doesn't mean the step's page is open.
  const COMMON = new Set(["continue", "submit", "cancel", "next", "back", "save", "save and close", "done", "ok", "close", "edit", "add", "search", "show more"]);
  const specific = (list) => list.filter((h) => !COMMON.has(key(h.phrase)) && !COMMON.has(h.name));
  function apply(quiet) {
    if (!active || active.paused) return;
    let hits = find(active.phrases);
    // Oracle has moved on when this step's own fields are gone and the next step's are here.
    const nextHere = !!active.next && !specific(hits).length && specific(find(active.next.phrases)).length > 0;
    if (nextHere) hits = [];
    let pick = typeof active.ring === "string" ? hits.find((h) => h.phrase === active.ring) : null;
    // A path step ("Our Workforce, Show More, Terminate Employment") rings the furthest part that's showing.
    pick = pick ?? (active.path ? specific(hits).at(-1) : specific(hits)[0]) ?? hits[0] ?? null;
    // Only everyday buttons (Continue, Submit) found: that alone doesn't mean this is the step's page.
    const weak = !!pick && !specific(hits).length;
    // Amplify's suggestion, checked against this screen: used when the step's own words aren't here.
    let viaAi = false;
    if ((!pick || weak) && !nextHere && active.ai?.target) { const h = find([active.ai.target]).find((x) => x.name === key(active.ai.target)); if (h) { pick = h; viaAi = true; } }
    // None of it showing: start from Oracle's Home.
    let viaHome = false;
    if (!pick && !nextHere && active.home.length) { pick = find(active.home)[0] ?? null; viaHome = !!pick; }
    const key2 = `${pick?.phrase ?? ""}|${nextHere}|${hits.map((h) => h.phrase).join("|")}`;
    const changed = key2 !== active.sig || (pick && pick.el !== active.pick?.el);
    active.sig = key2; active.hits = hits; active.pick = pick;
    if (pick) ui.ring(pick.el, active.card, pick.phrase); else ui.noRing();
    // The card lives in the top frame only, so there is never more than one.
    if (TOP) ui.card(active.card, { found: pick?.phrase ?? null, viaHome, viaAi, ai: viaAi ? active.ai.say : "", nextHere, others: viaHome || viaAi ? [] : hits.filter((h) => h !== pick).map((h) => h.phrase) }, pick?.el ?? null);
    if (!quiet || changed) send({ type: "oracle-where", ask: active.ask, found: hits.map((h) => h.phrase), ringed: pick?.phrase ?? null, viaHome, viaAi, weak: weak && !viaAi, nextHere });
  }

  let retry;
  new MutationObserver(() => {
    if (!active || active.paused) return;
    if (active.pick?.el?.isConnected && retry === undefined) return;
    clearTimeout(retry); retry = setTimeout(() => { retry = undefined; apply(true); }, 400);
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "hidden", "aria-hidden"] });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "oracle-hello") { report(true); return; }
    if (msg?.type === "oracle-clear") { active = null; ui.noRing(); ui.hideCard(); return; }
    if (msg?.type === "oracle-outline") { send({ type: "oracle-outline", ask: msg.ask, top: TOP, ...outline() }); return; }
    // Amplify's answer for this step: the name of one control on this screen, and what to say about it.
    if (msg?.type === "oracle-ai" && active && msg.ask === active.ask) {
      active.ai = typeof msg.target === "string" && msg.target ? { target: msg.target.slice(0, 60), say: String(msg.say ?? "").slice(0, 200) } : null;
      active.sig = ""; apply(false); return;
    }
    // Which step fits this screen: for each step's words, how many are here. Only the counts go back.
    if (msg?.type === "oracle-which" && Array.isArray(msg.steps)) {
      const scores = msg.steps.slice(0, 80).map((ph) => specific(find(clean(ph))).length);
      send({ type: "oracle-which", ask: msg.ask, scores });
      return;
    }
    if (msg?.type === "oracle-where" && Array.isArray(msg.phrases)) {
      const c = msg.card && typeof msg.card === "object" ? msg.card : {};
      active = {
        ask: msg.ask, phrases: clean(msg.phrases), ring: typeof msg.ring === "string" ? msg.ring : null,
        path: msg.path === true, home: clean(msg.home),
        next: msg.next && Array.isArray(msg.next.phrases) ? { phrases: clean(msg.next.phrases), n: Number(msg.next.n) || 0 } : null,
        card: {
          label: String(c.label ?? "HCM Coach"), title: String(c.title ?? ""), text: String(c.text ?? ""), warn: String(c.warn ?? ""),
          n: Number(c.n) || 0, total: Number(c.total) || 0, back: !!c.back, nextLabel: String(c.nextLabel ?? "Next step"),
          lost: c.lost && Number(c.lost.n) >= 0 && c.lost.text ? { n: Number(c.lost.n) || 0, text: String(c.lost.text) } : null,
          done: c.done === true, open: c.open === true, wrong: c.wrong === true,
          do: c.do && typeof c.do === "object" ? {
            acts: (Array.isArray(c.do.acts) ? c.do.acts : []).slice(0, 6).map((a) => ({ text: String(a?.text ?? ""), info: !!a?.info, field: String(a?.field ?? ""),
              click: String(a?.click ?? ""), choices: Array.isArray(a?.choices) ? a.choices.slice(0, 6).map(String) : [],
              alt: a?.alt && typeof a.alt === "object" ? Object.fromEntries(Object.entries(a.alt).map(([k, v]) => [k, String(v)])) : {} })),
            sure: (Array.isArray(c.do.sure) ? c.do.sure : []).slice(0, 2).map(String), why: String(c.do.why ?? ""),
            contact: c.do.contact && /^https:\/\/outlook\.office\.com\//.test(String(c.do.contact.href ?? "")) || (c.do.contact && !c.do.contact.href)
              ? { name: String(c.do.contact.name ?? ""), email: String(c.do.contact.email ?? ""), href: String(c.do.contact.href ?? "") } : null,
          } : null,
          quiz: Array.isArray(c.quiz) ? c.quiz.slice(0, 5).filter((q) => q && typeof q.q === "string" && Array.isArray(q.options) && Number.isInteger(q.a))
            .map((q) => ({ q: q.q, options: q.options.slice(0, 4).map(String), a: q.a })) : [],
        },
      };
      apply(false);
    }
  });

  const nav = (to) => send({ type: "oracle-nav", to });

  // The ring and the card, in a closed shadow root so the page's styles and scripts can't touch them.
  const ui = (() => {
    let host, root, box, opt, card, target, tick, anchor, cardOpen = false, moved = false;
    let marks = []; // numbered rings: { el, n, box, done }
    let choices = []; // drop-down choices the step names, ringed when Oracle opens the list
    const CSS = `:host{all:initial}
*{box-sizing:border-box}
.ring{position:fixed;z-index:2147483646;pointer-events:none;border-radius:10px;border:2px solid #946E24;opacity:0;
 box-shadow:0 0 0 4px #CFAE70,0 0 0 9999px rgba(28,28,28,.28);transition:top .18s,left .18s,width .18s,height .18s,opacity .18s;animation:p 1.4s ease-in-out 3}
.ring.on{opacity:1}
.card{position:fixed;z-index:2147483647;width:330px;max-width:calc(100vw - 16px);background:#1C1C1C;color:#fff;border:1px solid rgba(207,174,112,.7);border-radius:12px;
 padding:12px 14px 12px;font:400 13.5px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.35);display:none}
.card.on{display:block}
.hd{display:flex;align-items:center;gap:8px;cursor:move;user-select:none}
.lbl{flex:1;color:#CFAE70;font:700 10.5px/1.2 system-ui,sans-serif;letter-spacing:.1em;text-transform:uppercase}
.x{all:unset;cursor:pointer;color:rgba(255,255,255,.7);font:600 16px/1 system-ui;padding:2px 4px;border-radius:4px}
.x:hover,.x:focus-visible{color:#fff;outline:2px solid #CFAE70}
.bar{height:4px;border-radius:2px;background:rgba(255,255,255,.14);margin:8px 0 9px;overflow:hidden}.bar i{display:block;height:100%;background:#CFAE70}
.t{font-weight:650;font-size:15px;line-height:1.35;color:#fff;margin:0 0 6px}
.d{color:rgba(255,255,255,.85);margin:0 0 6px;max-height:9.5em;overflow:auto;white-space:pre-line}
.st{margin:8px 0 0;padding:7px 9px;border-radius:7px;font-size:12.5px;background:rgba(207,174,112,.12);color:#F2E3C4}
.st.miss{background:rgba(255,255,255,.07);color:rgba(255,255,255,.8)}
.warn{margin:8px 0 0;padding:7px 9px;border-radius:7px;font-size:12.5px;background:rgba(236,183,72,.18);color:#FFE2A6;border-left:3px solid #ECB748}
.row{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
.b{all:unset;cursor:pointer;flex:1;text-align:center;padding:7px 10px;border-radius:8px;font:600 13px/1.2 system-ui,sans-serif;border:1px solid rgba(255,255,255,.25);color:#fff}
.b:hover,.b:focus-visible{border-color:#CFAE70;outline:none}
.b.p{background:#CFAE70;border-color:#CFAE70;color:#1C1C1C}.b.p:hover,.b.p:focus-visible{background:#DBBE86}
.b.go{background:rgba(207,174,112,.18);border-color:#CFAE70;color:#F2E3C4}
.lnk{all:unset;cursor:pointer;color:#CFAE70;text-decoration:underline;font-size:12.5px}
.more{display:inline-block;margin:0 0 4px}
ol.do{margin:2px 0 8px;padding-left:20px;display:flex;flex-direction:column;gap:6px}ol.do li{font-size:14.5px;line-height:1.4;color:#fff;font-weight:500}ol.do b{color:#CFAE70;font-weight:700}
.dn{font-size:12.5px;color:#cfcfcf;margin:0 0 6px}.sure{font-size:13px;margin:0 0 6px;padding:6px 8px;border-left:3px solid #7BC47F;background:rgba(123,196,127,.12);border-radius:4px;color:#eee}
.why{font-size:12.5px;color:#d6d6d6;margin:0 0 6px}.why b,.sure b{color:#fff}
.opts{display:flex;flex-direction:column;gap:6px;margin:8px 0 0}.opts .b{text-align:left;flex:none;font-weight:500}
.b.ok{border-color:#7BC47F;background:rgba(123,196,127,.16)}.b.no{border-color:#E07A6A;background:rgba(224,122,106,.16)}.b:disabled{cursor:default}
.mk{position:fixed;z-index:2147483645;pointer-events:none;border-radius:8px;border:2px solid #CFAE70;transition:top .18s,left .18s,width .18s,height .18s}
.mk b{position:absolute;top:-12px;left:-12px;width:21px;height:21px;border-radius:50%;background:#CFAE70;color:#1C1C1C;font:700 12px/21px system-ui,sans-serif;text-align:center;box-shadow:0 1px 4px rgba(0,0,0,.35)}
.mk.done{border-color:#7BC47F;border-style:dashed}.mk.done b{background:#7BC47F}
.opt{position:fixed;z-index:2147483647;pointer-events:none;border-radius:6px;border:3px solid #CFAE70;box-shadow:0 0 0 3px rgba(207,174,112,.45);display:none;animation:p 1.2s ease-in-out infinite}
.opt.on{display:block}
.ai{display:block;margin-top:4px;font-size:11px;color:#CFAE70;letter-spacing:.02em}
@keyframes p{0%,100%{transform:scale(1)}50%{transform:scale(1.035)}}
@media (prefers-reduced-motion:reduce){.ring{transition:none;animation:none}}`;
    function mount() {
      if (host?.isConnected) return;
      host = document.createElement("hcm-coach-overlay");
      root = host.attachShadow({ mode: "closed" });
      const st = document.createElement("style"); st.textContent = CSS;
      box = document.createElement("div"); box.className = "ring";
      card = document.createElement("div"); card.className = "card"; card.setAttribute("role", "dialog"); card.setAttribute("aria-label", "HCM Coach step");
      opt = document.createElement("div"); opt.className = "opt";
      root.append(st, box, opt, card);
      marks = [];
      document.documentElement.append(host);
      drag();
    }
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const btn = (cls, text, fn) => { const b = el("button", `b ${cls}`, text); b.type = "button"; b.addEventListener("click", (e) => { e.stopPropagation(); fn(); }); return b; };

    const put = (b, r, pad) => Object.assign(b.style, { top: `${r.top - pad}px`, left: `${r.left - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
    function placeMarks() {
      for (const m of marks) {
        const ok = m.el.isConnected && visible(m.el);
        m.box.style.display = ok ? "block" : "none";
        if (ok) put(m.box, m.el.getBoundingClientRect(), 3);
      }
      // The choice the step names, inside the drop-down Oracle has open (read here, never sent).
      let hit = null;
      if (choices.length) {
        const want = choices.map(key);
        for (const o of document.querySelectorAll('[role="option"], li.oj-listbox-result, oj-option, .oj-listbox-result-label')) {
          if (o.closest("hcm-coach-overlay") || !visible(o)) continue;
          const t = key(o.textContent);
          if (t && t.length <= 80 && want.some((w) => t === w || t.startsWith(`${w} `))) { hit = o; break; }
        }
      }
      if (opt) { if (hit) { put(opt, hit.getBoundingClientRect(), 3); opt.classList.add("on"); } else opt.classList.remove("on"); }
    }
    function setMarks(list, want) {
      mount();
      choices = want;
      const keep = new Map(marks.map((m) => [m.el, m]));
      for (const m of marks) if (!list.some((x) => x.el === m.el)) m.box.remove();
      marks = list.map(({ el: e, n }) => {
        const had = keep.get(e);
        if (had && list.some((x) => x.el === e)) { had.n = n; had.box.querySelector("b").textContent = String(n); return had; }
        const b = document.createElement("div"); b.className = "mk"; const badge = document.createElement("b"); badge.textContent = String(n); b.append(badge);
        root.append(b);
        return { el: e, n, box: b, done: false };
      });
      placeMarks();
    }
    function clearMarks() { for (const m of marks) m.box.remove(); marks = []; choices = []; opt?.classList.remove("on"); }
    function placeRing() {
      placeMarks();
      if (!target?.isConnected) { box?.classList.remove("on"); return; }
      const r = target.getBoundingClientRect(), pad = 5;
      Object.assign(box.style, { top: `${r.top - pad}px`, left: `${r.left - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
      placeCard();
    }
    // Next to the ring when there's room (right, then below, then above); docked bottom right otherwise.
    function placeCard() {
      if (!cardOpen || moved) return;
      const w = card.offsetWidth || 330, h = card.offsetHeight || 180, m = 12;
      let top = innerHeight - h - 16, left = innerWidth - w - 16;
      if (anchor?.isConnected) {
        const r = anchor.getBoundingClientRect();
        if (r.right + m + w < innerWidth - 8) { left = r.right + m; top = Math.min(Math.max(8, r.top - 10), innerHeight - h - 8); }
        else if (r.bottom + m + h < innerHeight - 8) { top = r.bottom + m; left = Math.min(Math.max(8, r.left), innerWidth - w - 8); }
        else if (r.top - m - h > 8) { top = r.top - m - h; left = Math.min(Math.max(8, r.left), innerWidth - w - 8); }
      }
      Object.assign(card.style, { top: `${Math.max(8, top)}px`, left: `${Math.max(8, left)}px` });
    }
    function drag() { // the person can move the card out of the way by its header
      let sx, sy, ox, oy;
      card.addEventListener("pointerdown", (e) => {
        if (!e.target.closest?.(".hd") || e.target.closest?.(".x")) return;
        const r = card.getBoundingClientRect(); sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top;
        card.setPointerCapture(e.pointerId);
      });
      card.addEventListener("pointermove", (e) => {
        if (sx === undefined) return;
        moved = true;
        Object.assign(card.style, { left: `${Math.min(Math.max(0, ox + e.clientX - sx), innerWidth - 60)}px`, top: `${Math.min(Math.max(0, oy + e.clientY - sy), innerHeight - 40)}px` });
      });
      card.addEventListener("pointerup", () => { sx = undefined; });
    }
    function startTick() {
      clearInterval(tick); tick = setInterval(placeRing, 200);
      addEventListener("scroll", placeRing, { capture: true, passive: true });
      addEventListener("resize", placeRing, { passive: true });
    }
    function ring(elm, c, phrase) {
      mount();
      const isNew = elm !== target;
      target = elm; anchor = elm;
      if (isNew) { elm.scrollIntoView({ block: "center", behavior: "smooth" }); moved = false; }
      placeRing(); box.classList.add("on"); startTick();
    }
    function noRing() {
      target = null; box?.classList.remove("on");
      if (!active) clearMarks();
      if (!cardOpen) { clearInterval(tick); tick = undefined; removeEventListener("scroll", placeRing, { capture: true }); }
    }
    // The card: the step's short instruction first; its detail behind "More". Drawn again only when what it says
    // changes, so "More" and quiz answers stay put while Oracle redraws its own page.
    let sig = "", more = false, quiz = null; // quiz: { ask, i, right, picked, open }
    function cardView(c, st, elm) {
      mount(); anchor = elm;
      const now = JSON.stringify([active?.ask, c, st, more, quiz]);
      if (now === sig && cardOpen) { placeCard(); return; }
      if (active?.ask !== quiz?.ask) quiz = c.quiz?.length ? { ask: active?.ask, i: -1, right: 0, picked: null } : null;
      sig = now;
      const kids = [];
      const hd = el("div", "hd");
      const label = c.done ? (quiz && quiz.i >= 0 && quiz.i < c.quiz.length ? `HCM Coach · Question ${quiz.i + 1} of ${c.quiz.length}` : "HCM Coach · Done")
        : c.n && c.total ? `HCM Coach · Step ${c.n} of ${c.total}` : c.label;
      hd.append(el("span", "lbl", label));
      const x = el("button", "x", "×"); x.type = "button"; x.title = "Close"; x.setAttribute("aria-label", "Close");
      x.addEventListener("click", (e) => { e.stopPropagation(); c.done ? finish() : pause(); });
      hd.append(x); kids.push(hd);
      if (c.done) { kids.push(...doneView(c)); return draw(kids); }
      if (c.n && c.total) { const bar = el("div", "bar"), i = el("i"); i.style.width = `${Math.round(c.n / c.total * 100)}%`; bar.append(i); kids.push(bar); }
      if (c.do && (c.do.acts.length || c.do.sure.length)) {
        // Numbered instructions, worded for the control Oracle shows: a drop-down, a date box, a radio, a checkbox.
        const ol = el("ol", "do"), notes = [], numbered = [], want = [];
        for (const a of c.do.acts) {
          if (a.info) { notes.push(a.text); continue; }
          const f = a.field && !c.wrong ? find([a.field])[0]?.el : null, k = kindOf(f);
          // Each field or button the step names gets a numbered ring that matches this list.
          const where = f ?? (a.click ? find([a.click])[0]?.el : null);
          if (where && !numbered.some((x) => x.el === where)) numbered.push({ el: where, n: ol.childElementCount + 1 });
          want.push(...a.choices);
          // Oracle's own label when it's longer ("Action" → "Termination Action"); shown on this card only.
          const real = f ? (f.getAttribute?.("label-hint") || f.getAttribute?.("aria-label") || "").trim() : "";
          let line = (k && a.alt[k]) || a.text;
          if (real && real.length <= 60 && real.toLowerCase().endsWith(a.field.toLowerCase())) line = line.replace(`“${a.field}”`, `“${real}”`);
          ol.append(bold(el("li", "", line)));
        }
        if (ol.childElementCount) kids.push(ol);
        setMarks(c.wrong ? [] : numbered.length > 1 || (numbered.length === 1 && numbered[0].el !== elm) ? numbered : [], want);
        if (notes.length) kids.push(el("p", "dn", notes.join(" ")));
        for (const x of c.do.sure) { const p = el("p", "sure"); p.append(el("b", "", "Make sure: "), `${x}.`); kids.push(p); }
        if (c.do.why) { const p = el("p", "why"); p.append(el("b", "", "Why: "), `${c.do.why}.`); kids.push(p); }
        if (c.do.contact) {
          const p = el("p", "why"); p.append(el("b", "", "Contact: "), c.do.contact.name);
          if (c.do.contact.href) { const a = el("a", "lnk", ` Email ${c.do.contact.email}`); a.href = c.do.contact.href; a.target = "_blank"; a.rel = "noopener"; a.addEventListener("click", () => send({ type: "oracle-contact" })); p.append(" ·", a); }
          kids.push(p);
        }
      } else if (c.title) kids.push(el("p", "t", c.title));
      if (c.text && c.text !== c.title && c.open) kids.push(el("p", "d", c.text));
      else if (c.text && c.text !== c.title) {
        if (more) kids.push(el("p", "d", c.text));
        const m = el("button", "lnk more", more ? "Less" : "More"); m.type = "button";
        m.addEventListener("click", (e) => { e.stopPropagation(); more = !more; sig = ""; apply(true); });
        kids.push(m);
      }
      if (c.warn) kids.push(el("p", "warn", c.warn));
      const lost = c.lost && !st.found;
      if (lost) {
        kids.push(el("p", c.lost.n ? "warn" : "st miss", c.lost.text));
      } else if (st.viaAi) {
        const p = bold(el("p", "st", st.ai || `Click the ringed “${st.found}”.`));
        p.append(el("span", "ai", "Suggested by Vanderbilt Amplify AI from this screen"));
        kids.push(p);
      } else if (st.viaHome) {
        kids.push(el("p", "st", `Start from Home: click the ringed “${st.found}”.`));
      } else if (st.found) {
        const p = el("p", "st", `Click the ringed “${st.found}”.`);
        if (st.others.length) { p.append(" "); const o = el("button", "lnk", `Not it? Show “${st.others[0]}”`); o.type = "button"; o.addEventListener("click", (e) => { e.stopPropagation(); if (active) { active.ring = st.others[0]; apply(false); send({ type: "oracle-notit" }); } }); p.append(o); }
        kids.push(p);
      } else if (st.nextHere && active?.next) {
        kids.push(el("p", "st", `This looks like step ${active.next.n}. Done with this one?`));
      } else if (active?.phrases.length) {
        kids.push(el("p", "st miss", "Not on this screen yet."));
      }
      const row = el("div", "row");
      if (c.back) row.append(btn("", "‹ Back", () => nav(-1)));
      if (lost && c.lost.n) row.append(btn("p", `Go to step ${c.lost.n} ›`, () => send({ type: "oracle-nav", to: "step", n: c.lost.n })));
      else if (st.nextHere && active?.next) row.append(btn("p", `Go to step ${active.next.n} ›`, () => nav(+1)));
      else row.append(btn("p", `${c.nextLabel} ›`, () => nav(+1)));
      kids.push(row);
      draw(kids);
    }
    // What kind of control Oracle shows for a field: decides "Open the drop-down" vs "type" vs "select".
    function kindOf(x) {
      if (!x) return "";
      const inner = x.matches?.("input,select,textarea,button,[role]") ? x : x.querySelector?.("input,select,textarea,[role=combobox],[role=radio],[role=checkbox],[role=switch],button") ?? x;
      const tag = (inner.tagName || "").toLowerCase(), role = inner.getAttribute?.("role") ?? "", type = (inner.getAttribute?.("type") ?? "").toLowerCase();
      const host = (x.tagName || "").toLowerCase();
      if (/date/.test(host) || type === "date" || /date/.test(inner.getAttribute?.("aria-describedby") ?? "") && tag === "input") return "date";
      if (tag === "select" || role === "listbox" || /select|combobox|lov/.test(host)) return /combobox|lov/.test(host) && !inner.readOnly ? "text" : "list";
      if (role === "combobox") return inner.readOnly || inner.getAttribute("aria-readonly") === "true" ? "list" : "text";
      if (type === "radio" || role === "radio" || role === "radiogroup" || /radio/.test(host)) return "radio";
      if (type === "checkbox" || role === "checkbox" || role === "switch" || /checkbox|switch/.test(host)) return "check";
      if (tag === "button" || role === "button") return "button";
      if (tag === "input" || tag === "textarea") return "text";
      return "";
    }
    // “Quoted” Oracle names in bold, built as text nodes (never HTML).
    function bold(li) {
      const t = li.textContent; li.textContent = "";
      t.split(/(“[^”]+”)/).forEach((part) => { if (/^“.+”$/.test(part)) li.append(el("b", "", part.slice(1, -1))); else if (part) li.append(part); });
      return li;
    }
    function draw(kids) {
      card.replaceChildren(...kids);
      card.classList.add("on"); cardOpen = true;
      placeCard(); startTick();
    }
    // Finished: offer a few questions to make it stick. Answers are checked here on the card; nothing is kept or sent.
    function doneView(c) {
      const out = [], q = quiz, list = c.quiz ?? [];
      const redraw = () => { sig = ""; apply(true); };
      if (!q || q.i < 0) {
        out.push(el("p", "t", "That's every step."), el("p", "d", c.text));
        if (list.length) {
          out.push(el("p", "st", `Want to make this stick? ${list.length} quick questions.`));
          const row = el("div", "row");
          row.append(btn("", "No thanks", () => { send({ type: "oracle-quiz", taken: false }); finish(); }), btn("p", "Yes, quiz me ›", () => { q.i = 0; q.missed = []; redraw(); }));
          out.push(row);
        }
        return out;
      }
      if (q.i >= list.length) {
        out.push(el("p", "t", `You got ${q.right} of ${list.length}.`),
          el("p", "d", q.right === list.length ? "Every one. You know this process." : "Look back at the steps you missed in HCM Coach before you do it next time."));
        const row = el("div", "row"); row.append(btn("p", "Done", () => finish())); out.push(row);
        return out;
      }
      const item = list[q.i];
      out.push(el("p", "t", item.q));
      const opts = el("div", "opts");
      item.options.forEach((o, k) => {
        const b = btn(q.picked === null ? "" : k === item.a ? "ok" : k === q.picked ? "no" : "", o, () => {
          if (q.picked !== null) return;
          q.picked = k; if (k === item.a) q.right++; else q.missed.push(q.i); redraw();
        });
        if (q.picked !== null) b.disabled = true;
        opts.append(b);
      });
      out.push(opts);
      if (q.picked !== null) {
        out.push(el("p", q.picked === item.a ? "st" : "st miss", q.picked === item.a ? "Right." : `Not quite: “${item.options[item.a]}”.`));
        const row = el("div", "row");
        row.append(btn("p", q.i + 1 < list.length ? "Next question ›" : "See how you did ›", () => {
          q.i++; q.picked = null;
          // Only the score and which questions (by number) were missed: never anything from Oracle.
          if (q.i >= list.length) send({ type: "oracle-quiz", taken: true, right: q.right, total: list.length, missed: q.missed });
          redraw();
        }));
        out.push(row);
      }
      return out;
    }
    function hideCard() { cardOpen = false; card?.classList.remove("on"); }
    function finish() { // the process is done: put the card away, without pausing the guide for the next one
      active = null; target = null; box?.classList.remove("on"); hideCard(); clearMarks();
      clearInterval(tick); tick = undefined;
    }
    function pause() {
      if (active) active.paused = true;
      target = null; box?.classList.remove("on"); hideCard(); clearMarks();
      clearInterval(tick); tick = undefined;
      send({ type: "oracle-paused" });
    }
    // Clicking the ringed control, or Esc, puts the ring away; the card stays, so Next is one click away.
    // (Esc is left to Oracle otherwise: people use it to close Oracle's own popups.)
    const ringOff = () => { target = null; box?.classList.remove("on"); };
    addEventListener("click", (e) => {
      if (!(e.target instanceof Node)) return;
      if (target && target.contains(e.target)) ringOff();
      for (const m of marks) if (m.el.contains(e.target)) { m.done = true; m.box.classList.add("done"); }
    }, true);
    addEventListener("keydown", (e) => { if (e.key === "Escape" && target) ringOff(); }, true);
    return { ring, noRing, card: cardView, hideCard };
  })();

  report(true);
})();
