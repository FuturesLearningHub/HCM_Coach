// Reads HCM Academy pages into HCM Coach's content pack.
// Plain string parsing, no DOM, so the same code runs in the build (Node) and in the side panel.
// The pages are generated from one template (HCM_Academy tools/build_courses.py), so the class names below are stable.

export const ACADEMY = "https://hcmacademy-two.vercel.app/";

// HCM Academy topics HCM Coach leaves out. HCM Foundations is replaced in HCM Coach by HCM Updates
// (a message board, FAQs and things to remember), so its courses are not shown and Ask does not use them.
export const HIDDEN_TOPICS = ["foundations"];

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", middot: "·", rarr: "→", larr: "←", mdash: "—", ndash: "–", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };
export const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) =>
    e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e.toLowerCase()] ?? m);

/** Visible text of an HTML fragment: tags dropped, screen-reader-only spans dropped, spaces tidied. */
export const text = (html = "") =>
  decode(html.replace(/<span class="(sr|sr-l)">[\s\S]*?<\/span>/g, "").replace(/<br\s*\/?>/g, " ").replace(/<[^>]+>/g, ""))
    .replace(/\s+/g, " ").trim();

/** Inner HTML of the first element matching `open` (a regex source for the opening tag), balanced on `tag`. */
function block(html, openRe, tag, from = 0) {
  const re = new RegExp(openRe, "g");
  re.lastIndex = from;
  const m = re.exec(html);
  if (!m) return null;
  const tagRe = new RegExp(`<(/?)${tag}\\b[^>]*>`, "g");
  tagRe.lastIndex = m.index + m[0].length;
  let depth = 1, t;
  while ((t = tagRe.exec(html))) {
    depth += t[1] ? -1 : 1;
    if (depth === 0) return { inner: html.slice(m.index + m[0].length, t.index), start: m.index, end: tagRe.lastIndex, open: m[0] };
  }
  return null;
}
function blocks(html, openRe, tag) {
  const out = [];
  let from = 0, b;
  while ((b = block(html, openRe, tag, from))) { out.push(b); from = b.end; }
  return out;
}
const items = (html = "") => blocks(html, "<li\\b[^>]*>", "li").map((b) => b.inner);
const abs = (href, base) => { try { return new URL(decode(href), base).href; } catch { return ""; } };

/** The landing page: topics, their modules, and each module's courses in order. */
export function parseLanding(html) {
  const topics = [];
  for (const card of blocks(html, '<section class="card[^"]*" id="[^"]+" data-short="[^"]*"[^>]*>', "section")) {
    const id = /id="([^"]+)"/.exec(card.open)[1];
    const short = text(/data-short="([^"]*)"/.exec(card.open)[1]);
    const title = text(/<h3>([\s\S]*?)<\/h3>/.exec(card.inner)?.[1]);
    const blurb = text((/<p>([\s\S]*?)<a class="seclink"/.exec(card.inner) ?? /<p>([\s\S]*?)<\/p>/.exec(card.inner))?.[1]);
    const modules = [];
    for (const sect of blocks(card.inner, '<div class="sect">', "div")) {
      const courses = [];
      for (const m of sect.inner.matchAll(/<li data-course="([a-z0-9-]+)"[^>]*>([\s\S]*?)<\/li>/g)) {
        courses.push({
          slug: m[1],
          title: text(/<span class="tt">([\s\S]*?)<\/span>/.exec(m[2])?.[1]),
          use: text(/<span class="ds">([\s\S]*?)<\/span>/.exec(m[2])?.[1]),
          time: text(/<span class="tm">([\s\S]*?)<\/span><span class="fm">/.exec(m[2])?.[1]),
        });
      }
      if (!courses.length) continue;
      const head = /<h4 class="subhead">([\s\S]*?)<\/h4>/.exec(sect.inner);
      modules.push({ title: head ? text(head[1]) : "", courses });
    }
    if (modules.length) topics.push({ id, short, title, blurb, modules });
  }
  return topics;
}

/** One course page: video, steps with screenshots, the checks before submitting, watch-outs and documentation. */
export function parseCourse(html, url) {
  const main = block(html, "<main\\b[^>]*>", "main");
  if (!main || !/data-slug=/.test(main.open)) return null;
  const body = main.inner;
  const slug = /data-slug="([^"]+)"/.exec(main.open)[1];
  const part = (id) => block(body, `<section class="part[^"]*" id="${id}"[^>]*>`, "section")?.inner ?? "";
  const intro = part("intro"), walk = part("steps"), jobaid = part("jobaid"), check = part("check"), record = part("record");

  // HCM Academy's own section labels and headings (the first section, the pre-assessment gate, is not shown).
  const sections = ["intro", "steps", "check", "jobaid", "record"].map((id) => {
    const sec = part(id);
    const h2 = /<h2[^>]*>([\s\S]*?)<\/h2>/.exec(sec)?.[1] ?? "";
    return { id, num: text(/<p class="mono num">([\s\S]*?)<\/p>/.exec(sec)?.[1]), title: text(h2), em: text(/<em>([\s\S]*?)<\/em>/.exec(h2)?.[1]) };
  }).filter((x) => x.title);
  const lead = (sec) => text(/<\/h2>\s*<p>([\s\S]*?)<\/p>/.exec(sec)?.[1]);

  const title = text(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1]).replace(/\.$/, "");
  const crumb = text(/<p class="mono crumb">([\s\S]*?)<\/p>/.exec(html)?.[1]);
  const rec = /<p class="rec">([\s\S]*?)<\/p>/.exec(html)?.[1] ?? "";
  const owner = text(/Owner:\s*<b>([\s\S]*?)<\/b>/.exec(rec)?.[1]);
  const updated = text(/<span>Updated ([^<]+)<\/span>/.exec(rec)?.[1]);
  const notes = [...body.matchAll(/<p class="draft"><b>([\s\S]*?)<\/b>([\s\S]*?)<\/p>/g)].map((m) => ({ label: text(m[1]), text: text(m[2]) }));

  let video = null;
  const vf = /<figure class="video">([\s\S]*?)<\/figure>/.exec(intro);
  if (vf) {
    const src = /<iframe[^>]+src="([^"]+)"/.exec(vf[1])?.[1];
    const mp4 = /<video[^>]*>[\s\S]*?<source[^>]+src="([^"]+)"|<video[^>]+src="([^"]+)"/.exec(vf[1]);
    const vtitle = text(/title="Video: ([^"]*)"/.exec(vf[1])?.[1]) || title;
    if (src) video = { kind: "embed", src: abs(src, url), title: vtitle };
    else if (mp4) video = { kind: "file", src: abs(mp4[1] || mp4[2], url), title: vtitle };
  }
  const about = [...intro.replace(/<figure[\s\S]*?<\/figure>/g, "").matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => text(m[1])).filter(Boolean);
  const use = text(/<p class="use"><b>[^<]*<\/b>([\s\S]*?)<\/p>/.exec(intro)?.[1]);

  // Walkthrough steps (always there) and the detailed job aid's steps (with screenshots, when the course has them).
  const walkSteps = items(block(walk, '<ol class="steps">', "ol")?.inner).map((li) => ({
    t: text(/<strong>([\s\S]*?)<\/strong>/.exec(li)?.[1]),
    d: text(/<span class="sd">([\s\S]*?)<\/span>/.exec(li)?.[1]),
  }));
  const detail = block(jobaid, '<article class="jobaid ja-detail"[^>]*>', "article")?.inner ?? "";
  const detailSteps = blocks(detail, '<li class="dstep">', "li").map((b) => {
    const img = /<img[^>]+src="([^"]+)"[^>]*>/.exec(b.inner);
    return {
      t: text(/<h3>(?:<span class="dn">[^<]*<\/span>)?([\s\S]*?)<\/h3>/.exec(b.inner)?.[1]),
      d: [...b.inner.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => text(m[1])).filter(Boolean).join(" "),
      img: img ? abs(img[1], url) : "",
      alt: img ? text(/alt="([^"]*)"/.exec(img[0])?.[1]) : "",
    };
  });
  const steps = detailSteps.length ? detailSteps : walkSteps;
  const handy = {
    lead: lead(jobaid),
    title: text(/<h2>([\s\S]*?)<\/h2>/.exec(detail)?.[1]),
    note: text(/<p class="ja-use">([\s\S]*?)<\/p>/.exec(detail)?.[1]),
  };

  // Check your understanding: each question, its options, the right answer, and the feedback.
  const quiz = {
    lead: lead(check),
    questions: blocks(check, "<fieldset\\b[^>]*>", "fieldset").map((f) => ({
      q: text(/<legend>(?:<span class="qn">[^<]*<\/span>)?([\s\S]*?)<\/legend>/.exec(f.inner)?.[1]),
      options: [...f.inner.matchAll(/<label>\s*<input[^>]*\/?>([\s\S]*?)<\/label>/g)].map((m) => text(m[1])),
      answer: Number(/data-a="(\d+)"/.exec(f.open)?.[1] ?? -1),
      why: text(/data-why="([^"]*)"/.exec(f.open)?.[1]),
      hint: text(/data-hint="([^"]*)"/.exec(f.open)?.[1]),
    })).filter((x) => x.q && x.options.length && x.answer >= 0),
  };

  // Owner and changes.
  const dd = (label) => /<dt>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g;
  const recl = {};
  for (const m of record.matchAll(dd())) {
    const main = text(m[2].replace(/<span>[\s\S]*?<\/span>/g, "")), note = text(/<span>([\s\S]*?)<\/span>/.exec(m[2])?.[1]);
    recl[text(m[1]).toLowerCase()] = { text: main, note };
  }
  const changes = items(/<ul class="chg">([\s\S]*?)<\/ul>/.exec(record)?.[1]).map((li) => ({
    date: text(/<b>([\s\S]*?)<\/b>/.exec(li)?.[1]), text: text(li.replace(/<b>[\s\S]*?<\/b>/, "")),
  }));
  const courseRecord = { owner: recl.owner ?? null, version: recl.version ?? null, review: recl.review ?? null, changes };

  const before = block(walk, '<div class="before"[^>]*>', "div")?.inner ?? "";
  const checks = blocks(before, '<div>', "div").map((b) => ({
    label: text(/<h4>([\s\S]*?)<\/h4>/.exec(b.inner)?.[1]),
    lines: [
      ...[...b.inner.matchAll(/<p(?: class="tbc")?>([\s\S]*?)<\/p>/g)].map((m) => text(m[1])),
      ...items(b.inner).map(text),
    ].filter(Boolean),
  })).filter((c) => c.label && c.lines.length);
  const beforeLead = text(/<p class="blede">([\s\S]*?)<\/p>/.exec(before)?.[1]);
  const walkLead = lead(walk);
  const watch = items(/<div class="watch">([\s\S]*?)<\/div>/.exec(walk)?.[1]).map(text);
  const docs = [...(/<div class="docs">([\s\S]*?)<\/div>/.exec(walk)?.[1] ?? "").matchAll(/<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)]
    .map((m) => ({ label: text(m[2]), href: abs(m[1], url) }));

  // Reference tables (Who owns what, What to attach, final pay by state...). A page can show the same table twice
  // (walkthrough and job aid), so keep one per caption.
  const tables = [];
  for (const t of blocks(body, '<table class="ref[^"]*"[^>]*>', "table")) {
    const caption = text(/<caption>([\s\S]*?)<\/caption>/.exec(t.inner)?.[1]);
    if (tables.some((x) => x.caption === caption)) continue;
    const where = t.start < body.indexOf('id="check"') || body.indexOf('id="check"') < 0 ? "steps" : "jobaid";
    const head = [...(/<thead>([\s\S]*?)<\/thead>/.exec(t.inner)?.[1] ?? "").matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((m) => text(m[1]));
    const rows = [...(/<tbody>([\s\S]*?)<\/tbody>/.exec(t.inner)?.[1] ?? t.inner).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
      .map((r) => [...r[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/g)].map((m) => text(m[1])))
      .filter((r) => r.some(Boolean));
    if (rows.length) tables.push({ caption, head, rows, where });
  }

  return { slug, title, crumb, owner, updated, notes, video, about, use, steps, screenshots: detailSteps.length > 0, checks, watch, docs, tables, url,
    sections, walk: walkSteps, walkLead, beforeLead, quiz, handy, record: courseRecord };
}

/** Fetches the live site and builds the pack. `get(url)` returns the page's text, or null when it is missing. */
export async function buildPack(get, base = ACADEMY, concurrency = 6) {
  const landing = await get(base);
  if (!landing) throw new Error("HCM Academy is not reachable.");
  const topics = parseLanding(landing).filter((t) => !HIDDEN_TOPICS.includes(t.id));
  const slugs = [...new Set(topics.flatMap((t) => t.modules.flatMap((m) => m.courses.map((c) => c.slug))))];
  if (slugs.length < 10) throw new Error("HCM Academy's course list did not read correctly.");
  const courses = {};
  let i = 0;
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (i < slugs.length) {
      const slug = slugs[i++];
      const url = new URL(`courses/${slug}/`, base).href;
      const html = await get(url);
      const c = html && parseCourse(html, url);
      if (c && c.steps.length) {
        // The landing page's name is the plain process name; the course heading is kept as its subtitle.
        const listed = topics.flatMap((t) => t.modules.flatMap((m) => m.courses)).find((x) => x.slug === slug);
        c.headline = c.title;
        if (listed?.title) c.title = listed.title;
        if (!c.use && listed?.use) c.use = listed.use;
        courses[slug] = c;
      }
    }
  }));
  // Keep only courses that have a page, and drop modules and topics left empty.
  for (const t of topics) {
    for (const m of t.modules) m.courses = m.courses.filter((c) => courses[c.slug]);
    t.modules = t.modules.filter((m) => m.courses.length);
  }
  return { version: 1, source: base, fetched: new Date().toISOString(), topics: topics.filter((t) => t.modules.length), courses };
}
