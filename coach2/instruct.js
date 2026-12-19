// Turns an HCM Academy step into plain instructions: what to click or choose, what to make sure of, why, and who
// to contact. Built only from the step's own words; nothing is invented. A field and its value ("Reason: Voluntary
// Separation") becomes "choose Voluntary Separation in Reason"; on Oracle the card says whether that's a drop-down,
// a box to type in or a button, from the control it finds.
//
// act kinds: { v: "choose" | "enter", field, value, any } · { v: "click", items: [..] } · { v: "review", field }
//            { v: "do", text }   (a step sentence that already starts with a verb)

const sentences = (t) => String(t ?? "").replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+(?=[A-Z"“])/).map((s) => s.trim()).filter(Boolean);
const strip = (s) => s.replace(/[.!?]+$/, "").trim();
const VERB = /^(click|select|choose|pick|enter|type|add|attach|search|open|go to|track|check|review|confirm|get|email|send|ask|contact|leave|change|set|use|find|save|submit|return|fill|turn on|tick|mark|request|create|update|upload|look|read|keep|make|start|close|remove|end|record|call|tell|give|copy|approve|paste|do|agree|pick|hire|offer|move|enter|explain|write|download|drag|follow|search|review)\b/i;
const SURE = /^(make sure|always|never|don't|do not)\b|\b(must|never|always|only when|only if|not)\b/i;
const WHY = /\b(because|so that|so it|so they|so the|so you|otherwise|which means|that way|decides|drives|controls|keeps|removes|stops|fills in|is how|is what|is used|matters)\b/i;
const COMMON_BUTTONS = /^(continue|submit|save|save and close|next|done|ok|create|add|search|show more|cancel|back)$/i;
// "Our Workforce, Show More, Terminate Employment" or "Our Workforce > Hiring > Job Requisitions, then Create"
const PATH = /^((?:[A-Z][\w'&/-]*)(?: [\w'&/-]+){0,4})((?:,| >)\s+(?:then\s+)?(?:[A-Z][\w'&/-]*)(?: [\w'&/-]+){0,4})+$/;

const TITLE = (l) => l.split(" ").every((w) => /^[A-Z0-9(]/.test(w) || /^(and|or|of|to|for|the|a|by|on|in)$/.test(w));
function act(s) {
  const t = strip(s);
  if (/^continue$/i.test(t)) return { v: "click", items: ["Continue"] };
  if (/^then (continue|submit|save|save and close|next)$/i.test(t) || /^select (continue|submit|next)$/i.test(t))
    return { v: "click", items: [t.replace(/^(then|select)\s+/i, "")] };
  const fv = /^([A-Z][A-Za-z'/ -]{1,40}?):\s+(.+)$/.exec(t);
  // Not a field when the "label" is an instruction ("Check the position first: …") or the value is a phrase with commas.
  if (fv && (TITLE(fv[1]) || !VERB.test(fv[1])) && !/,| is /.test(fv[1]) && !/^(it|they|this|that|here|for example)\b/i.test(fv[1]) && !(/,| then /.test(fv[2]) && !/^(pick|select|choose|the|a|an)\s/i.test(fv[2]) && !fv[2].split(/,\s*/).every((x) => /^[A-Z]/.test(x)))) {
    const field = fv[1].trim(); let value = fv[2].trim().replace(/^(pick|select|choose|enter)\s+/i, "");
    if (/^review only/i.test(value)) return { v: "review", field };
    if (VERB.test(value) && /^[a-z]/.test(value)) return { v: "do", text: `In “${field}”, ${value}` };
    if (/^(only|blank|none|not)\b/i.test(value)) return { v: "do", text: t };
    if (/\b(is|are|starts?|means|depends|optional)\b/.test(`${field} ${value}`) && /^[a-z]/.test(value)) return { v: "do", text: t, info: true };
    const list = value.split(/,\s*(?:or\s+|and\s+)?/);
    if (list.length >= 3 && list.every((x) => /^[A-Z]/.test(x))) return { v: "fill", field, items: list.map((x) => x.replace(/^and\s+/, "")) };
    const typed = /^[a-z]/.test(value) || /\b(date|day|title|name|number|hours|amount|comments?|openings)\b/i.test(field) || /^\d/.test(value);
    return { v: typed ? "enter" : "choose", field, value: value.replace(/^[a-z]/, (c) => (typed ? c : c.toUpperCase())), any: / or /.test(value) && !typed, options: value.split(/,\s*(?:or\s+)?| or /) };
  }
  if (fv) return { v: "do", text: t };
  if (PATH.test(t) && !VERB.test(t) && !/^(here|for example|then)\b/i.test(t)) return { v: "click", items: t.split(/\s*(?:,|>)\s*(?:then\s+)?/).map((x) => x.replace(/^then\s+/i, "")).filter(Boolean) };
  return { v: "do", text: t, info: !VERB.test(t.replace(/^then\s+/i, "")) };
}

// Who to contact, from the step's words. Emails only when HCM Academy itself gives them (`known`).
const TEAMS = [
  [/\bvu\.compensation@|\bCompensation\b/, "Compensation", "vu.compensation@vanderbilt.edu"],
  [/\bpayroll@|\bPayroll\b/, "Payroll", "payroll@vanderbilt.edu"],
  [/\bHRIS\b/, "HRIS (Employee Records)", "HRIS-VU@vanderbilt.edu"],
  [/\bPEBC\b/, "PEBC", "PEBC@vanderbilt.edu"],
  [/\bInternational Tax Office\b|\bito@/, "the International Tax Office", "ito@vanderbilt.edu"],
  [/\binternal TA\b|\bTalent Acquisition\b/, "internal Talent Acquisition", null],
  [/\brecruiter\b/i, "your recruiter", null],
  [/\bline manager\b/, "the line manager", null],
  [/\bBU-E approver\b/, "your BU-E approver", null],
  [/\byour EC\b/, "your EC", null],
];
const TALK = /\b(email|e-mail|contact|ask|call|send (?:it |them )?to|reach out|questions?|get (?:the |a |an )?[\w -]{2,40} from)\b/i;
export function contactFor(step, known = "") {
  const t = String(step.t ?? "");
  if (!TALK.test(t)) return null;
  const all = `${t} ${step.d ?? ""}`;
  const direct = /[\w.+-]+@vanderbilt\.edu/i.exec(t) ?? /[\w.+-]+@vanderbilt\.edu/i.exec(all);
  for (const [re, name, email] of TEAMS) {
    if (!re.test(t)) continue;
    const e = email && known.toLowerCase().includes(email.toLowerCase()) ? email : null;
    return { name, email: e };
  }
  return direct ? { name: direct[0], email: direct[0].replace(/\.$/, "") } : null;
}

export function instruct(step, known = "") {
  const acts = [], sure = [];
  for (const s of sentences(step.t)) {
    const a = act(s);
    if (a.v === "do" && a.info && SURE.test(s)) { sure.push(strip(s).replace(/^make sure\s+/i, "")); continue; }
    acts.push(a);
  }
  // From the longer text: "Make sure" lines and one reason, unless the step already says them.
  const seen = (s) => acts.some((a) => a.text && a.text.toLowerCase() === strip(s).toLowerCase()) || sure.some((x) => x.toLowerCase() === strip(s).toLowerCase());
  for (const s of sentences(step.d)) if (sure.length < 2 && /^(make sure|always|never|don't|do not)\b/i.test(s) && !seen(s)) sure.push(strip(s).replace(/^make sure\s+/i, ""));
  const head = (s) => strip(s).toLowerCase().split(" ").slice(0, 3).join(" ");
  const tHeads = new Set(sentences(step.t).map(head));
  const why = sentences(step.d).find((s) => WHY.test(s) && !seen(s) && !tHeads.has(head(s)) && !/^(make sure|select|enter|on the|open)\b/i.test(s)) ?? "";
  return { acts, sure, why: why ? strip(why) : "", contact: contactFor(step, known) };
}

// Plain-text wording for one act. `kind` is the Oracle control, when the card has found it.
export function say(a, kind) {
  const q = (x) => `“${x}”`;
  if (a.v === "click") {
    if (a.items.length === 1) return `Click ${q(a.items[0])}${COMMON_BUTTONS.test(a.items[0]) ? " at the top or bottom of the page" : ""}.`;
    return `Click ${a.items.map(q).join(", then ")}.`;
  }
  if (a.v === "review") return `${a.field}: review only. Nothing to change.`;
  if (a.v === "fill") return `In ${a.field}, fill in ${a.items.map(q).join(", ")}.`;
  if (a.v === "enter") {
    if (kind === "list") return `Open the ${q(a.field)} drop-down and choose ${q(a.value)}.`;
    return kind === "date" ? `In the ${q(a.field)} date box, enter ${a.value}.` : `In ${q(a.field)}, type ${a.value}.`;
  }
  if (a.v === "choose") {
    const which = a.any ? `${a.options.map(q).join(" or ")}, whichever fits` : q(a.value);
    if (kind === "radio") return `Under ${q(a.field)}, select ${which}.`;
    if (kind === "check") return `Tick ${q(a.field)}${/^yes$/i.test(a.value) ? "" : `: ${which}`}.`;
    if (kind === "text") return `In ${q(a.field)}, type ${which} and pick it from the list.`;
    if (kind === "button") return `Click ${q(a.field)}, then choose ${which}.`;
    return `${kind === "list" ? "Open" : "In"} the ${q(a.field)} ${kind === "list" ? "drop-down" : "list"}${kind === "list" ? " and" : ","} choose ${which}.`;
  }
  return `${a.text}.`;
}

// A new Outlook email (Vanderbilt's Microsoft 365, in a browser tab) to a team HCM Academy gives an address for.
export const outlookTo = (to, subject) =>
  `https://outlook.office.com/mail/deeplink/compose?to=${encodeURIComponent(to)}&subject=${encodeURIComponent(subject)}`;

// The panel's step: numbered instructions, then Make sure, Why and Contact.
export function stepHtml(r, esc, subject) {
  const items = r.acts.filter((a) => !a.info), notes = r.acts.filter((a) => a.info);
  const b = (t) => esc(t).replace(/“([^”]+)”/g, "<b>$1</b>");
  return `<ol class="do">${items.map((a) => `<li>${b(say(a))}</li>`).join("")}</ol>
    ${notes.length ? `<p class="dnote">${notes.map((a) => esc(say(a))).join(" ")}</p>` : ""}
    ${r.sure.map((x) => `<p class="dsure"><b>Make sure:</b> ${esc(x)}.</p>`).join("")}
    ${r.why ? `<p class="dwhy"><b>Why:</b> ${esc(r.why)}.</p>` : ""}
    ${r.contact ? `<p class="dcontact"><b>Contact:</b> ${esc(r.contact.name)}${r.contact.email ? ` · <a class="btn small" href="${esc(outlookTo(r.contact.email, subject))}" target="_blank" rel="noopener">Email ${esc(r.contact.email)}</a>` : ""}</p>` : ""}`;
}
