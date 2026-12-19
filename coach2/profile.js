// "Count my progress for my team": an optional name, role and department, asked once on first launch.
// With them, HCM Coach adds a row to Vanderbilt's "HCM Coach activity" SharePoint list (through a Power Automate flow)
// when you finish a process, get stuck on a step, take the quiz or rate the steps. Skip, and HCM Coach works the same.
import { getProfile, setProfile } from "./usage.js";

export const ROLES = ["HR partner", "Department or business unit administrator", "Hiring manager", "Line manager",
  "Central HR (HRIS, PCB, Compensation, Payroll)", "Other"];
const clean = (s, m) => String(s ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, m);

export async function renderProfile($main, { esc, icon, first, done }) {
  const p = (await getProfile()) ?? {};
  $main.innerHTML = `
    <div class="page profile">
      ${first ? "" : `<a class="link back" href="#/screen">${icon("back")}Settings</a>`}
      <p class="eyebrow">${first ? "Welcome to HCM Coach" : "Your name for team reports"}</p>
      <h1 class="display small">${first ? "Count your progress for your team?" : "Name, role and department"}</h1>
      <p class="std">Optional. If you add them, HCM Coach records when you finish a process, where you get stuck,
        your quiz scores and your star ratings, with your name, in Vanderbilt's <b>HCM Coach activity</b> list
        (SharePoint), so the HCM team can see who is doing what and help where it's needed.</p>
      <form id="pf" class="pf" novalidate>
        <label>Name<input id="pfname" autocomplete="name" maxlength="80" value="${esc(p.name ?? "")}" required /></label>
        <label>Role<select id="pfrole"><option value="">Choose your role</option>${ROLES.map((r) => `<option${p.role === r ? " selected" : ""}>${esc(r)}</option>`).join("")}</select></label>
        <label>Department<input id="pfdept" autocomplete="organization" maxlength="80" value="${esc(p.dept ?? "")}" placeholder="e.g. Vanderbilt Libraries" /></label>
        <p class="err" id="pferr" role="alert"></p>
        <div class="pfacts">
          <button type="submit" class="btn primary">${icon("check")}${first ? "Count my progress" : "Save"}</button>
          ${first ? `<button type="button" class="btn ghost" id="pfskip">Skip</button>` : p.name ? `<button type="button" class="btn ghost" id="pfremove">Remove my name</button>` : ""}
        </div>
      </form>
      <section class="box"><h2 class="boxh">What's never recorded</h2><ul>
        <li>Anything from Oracle: no employee names, IDs, pay or anything you type there.</li>
        <li>Your email, or what you type into search or Ask.</li>
      </ul></section>
      <p class="muted small">${first ? "Skip and HCM Coach works exactly the same. " : ""}You can change or remove this any time in Settings.</p>
    </div>`;
  const err = $main.querySelector("#pferr");
  $main.querySelector("#pf").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = clean($main.querySelector("#pfname").value, 80), role = clean($main.querySelector("#pfrole").value, 60), dept = clean($main.querySelector("#pfdept").value, 80);
    if (!name || !role || !dept) { err.textContent = "Add your name, role and department, or choose Skip."; return; }
    await setProfile({ name, role, dept, at: new Date().toISOString() });
    done();
  });
  $main.querySelector("#pfskip")?.addEventListener("click", async () => { await setProfile({ skipped: true, at: new Date().toISOString() }); done(); });
  $main.querySelector("#pfremove")?.addEventListener("click", async () => { await setProfile({ skipped: true, at: new Date().toISOString() }); done(); });
  $main.querySelector("#pfname").focus();
}
