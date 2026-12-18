// HCM Coach's own wayfinding, kept apart from the HCM Academy content so it is easy to review and edit.
// Every slug here is an HCM Academy course. A slug that is not in the current content is simply skipped,
// so a renamed or retired course never shows a broken link.

/**
 * Search words people use that are not the words in the course titles.
 * terms: lowercase words or phrases (matched as whole words). slugs: best first.
 * say: optional note shown above the results, for Oracle and Vanderbilt names that differ.
 */
export const ALIASES = [
  { terms: ["my client groups", "client groups"], slugs: [], say: "Vanderbilt calls Oracle's My Client Groups “Our Workforce”.", expand: "our workforce" },
  { terms: ["new hire", "onboard", "onboarding", "bring on"], slugs: ["hire-staff", "student-hiring-process", "hire-faculty"] },
  { terms: ["reclass", "reclassify", "reclassification", "retitle", "job code change"], slugs: ["update-position", "compensation-memo"] },
  { terms: ["new position", "pcn", "position number"], slugs: ["create-position", "create-position-faculty", "compensation-memo"] },
  { terms: ["job posting", "posting", "post a job", "opening", "vacancy"], slugs: ["create-requisition"] },
  { terms: ["resign", "resigns", "resignation", "quit", "quits", "two weeks notice"], slugs: ["voluntary-termination", "offboarding-requirements"] },
  { terms: ["fire", "fired", "firing", "let go", "job abandonment", "no call no show"], slugs: ["involuntary-termination"] },
  { terms: ["layoff", "laid off", "rif", "eliminate position", "position eliminated"], slugs: ["reduction-in-force"] },
  { terms: ["retire", "retires", "retirement", "retiring"], slugs: ["ferdc", "emeritus", "voluntary-termination"] },
  { terms: ["raise", "pay increase", "pay raise", "salary increase", "pay change"], slugs: ["change-salary", "promotions-transfers"] },
  { terms: ["bonus", "stipend", "one time payment", "lump sum", "allowance", "relocation", "signing bonus"], slugs: ["additional-compensation", "early-faculty-hire"] },
  { terms: ["not paid", "didn t get paid", "missed pay", "missed payment", "missed paycheck", "short paid", "manual check"], slugs: ["off-cycle-payment", "hcm-role-in-payroll"] },
  { terms: ["timecard", "time card", "timesheet", "time sheet", "hours worked", "overtime", "kronos"], slugs: ["ukg-time-cards"] },
  { terms: ["pto", "vacation", "sick", "time off"], slugs: ["exempt-time-off", "ukg-time-cards", "absence-records"] },
  { terms: ["loa", "leave of absence", "medical leave", "fmla", "tmla", "maternity", "paternity", "parental leave"], slugs: ["fmla-tmla-transactions", "leave-status-updates", "leave-workflows"] },
  { terms: ["leave status", "on leave", "going on leave", "return from leave", "returning from leave", "back from leave", "return to work"], slugs: ["leave-status-updates", "non-exempt-leave"] },
  { terms: ["std", "short term disability", "disability", "paid parental leave", "ppl", "absence", "absences"], slugs: ["absence-records", "fmla-tmla-transactions"] },
  { terms: ["hourly", "non exempt", "nonexempt"], slugs: ["non-exempt-leave", "ukg-time-cards"] },
  { terms: ["fte", "part time", "full time", "schedule", "scheduled hours"], slugs: ["change-working-hours"] },
  { terms: ["supervisor", "new manager", "manager change", "change manager", "reports to"], slugs: ["direct-reports"] },
  { terms: ["promote", "promotion", "transfer", "lateral", "new job"], slugs: ["promotions-transfers", "change-assignment"] },
  { terms: ["funding", "chartfield", "chart string", "cost center", "account", "grant", "split funding"], slugs: ["enter-edit-costing", "costing-fundamentals"] },
  { terms: ["attachment", "attach", "upload", "paperwork", "offer letter"], slugs: ["what-to-attach", "add-document-record"] },
  { terms: ["contractor", "volunteer", "visitor", "guest", "affiliate", "non employee", "no pay"], slugs: ["hire-non-worker", "hire-interns"] },
  { terms: ["intern", "internship"], slugs: ["hire-interns"] },
  { terms: ["student worker", "work study", "student job", "student employee"], slugs: ["student-workers", "student-hiring-process", "add-assignment"] },
  { terms: ["second job", "another job", "two jobs", "multiple jobs"], slugs: ["add-assignment", "end-assignment-vs-terminate"] },
  { terms: ["reimburse", "reimbursement", "expense"], slugs: ["student-expense-only"] },
  { terms: ["rehire", "returning", "former employee", "came back"], slugs: ["rehire-eligibility"] },
  { terms: ["background check", "clear to start", "cleared"], slugs: ["background-checks", "convert-pending-worker"] },
  { terms: ["pending worker", "pending hire"], slugs: ["convert-pending-worker"] },
  { terms: ["search firm", "recruiter", "headhunter"], slugs: ["executive-search"] },
  { terms: ["report", "reports", "query", "spreadsheet", "export", "excel", "list of employees"], slugs: ["bi-intro-playbook", "reporting-201", "reporting-301"] },
  { terms: ["job family", "job level", "job title", "job architecture"], slugs: ["job-architecture", "job-architecture-oracle"] },
];

/**
 * "What happened?": a short set of questions that ends at the right process.
 * A choice has either next (another question) or go (processes, best first).
 */
export const START = {
  q: "What's happening?",
  choices: [
    { label: "Someone new is joining", next: {
      q: "Who is joining?",
      choices: [
        { label: "A staff member", go: ["hire-staff", "create-position", "create-requisition"] },
        { label: "A faculty member", go: ["create-position-faculty", "hire-faculty", "early-faculty-hire"] },
        { label: "A student", go: ["student-hiring-process", "student-workers", "add-assignment"] },
        { label: "An intern", go: ["hire-interns"] },
        { label: "Someone who used to work here", go: ["rehire-eligibility", "hire-staff"] },
        { label: "Someone who needs Oracle access but won't be paid", go: ["hire-non-worker"] },
      ] } },
    { label: "A position needs to be created or changed", next: {
      q: "What about the position?",
      choices: [
        { label: "I need a new position", go: ["create-position", "compensation-memo", "create-position-faculty"] },
        { label: "Its name, job code, category or location changes", go: ["update-position", "compensation-memo"] },
        { label: "An approved position needs to be filled", go: ["create-requisition", "executive-search"] },
      ] } },
    { label: "Something changes for an employee", next: {
      q: "What changes?",
      choices: [
        { label: "Their salary or pay rate", go: ["change-salary"] },
        { label: "Their hours or FTE", go: ["change-working-hours"] },
        { label: "Their manager", go: ["direct-reports"] },
        { label: "Their job: a promotion or transfer", go: ["promotions-transfers"] },
        { label: "Several things at once", go: ["change-assignment"] },
        { label: "A student or faculty term starts or ends", go: ["student-faculty-changes"] },
        { label: "A student takes on another job", go: ["add-assignment"] },
      ] } },
    { label: "Someone is leaving", next: {
      q: "How are they leaving?",
      choices: [
        { label: "They resigned", go: ["voluntary-termination", "offboarding-requirements"] },
        { label: "They're being let go", go: ["involuntary-termination", "offboarding-requirements"] },
        { label: "Their position is eliminated", go: ["reduction-in-force"] },
        { label: "They're leaving one job, not Vanderbilt", go: ["end-assignment-vs-terminate"] },
        { label: "A faculty member is retiring", go: ["ferdc", "emeritus"] },
      ] } },
    { label: "Pay or time", next: {
      q: "What do you need?",
      choices: [
        { label: "Pay something extra: a bonus, stipend or one-time amount", go: ["additional-compensation", "early-faculty-hire"] },
        { label: "Someone wasn't paid what they should have been", go: ["off-cycle-payment", "hcm-role-in-payroll"] },
        { label: "Time cards for hourly employees", go: ["ukg-time-cards"] },
        { label: "Time off for an exempt employee", go: ["exempt-time-off"] },
        { label: "Reimburse a student's expense", go: ["student-expense-only"] },
      ] } },
    { label: "A leave of absence", next: {
      q: "What about the leave?",
      choices: [
        { label: "Someone is starting or returning from an approved leave", go: ["leave-status-updates", "absence-records"] },
        { label: "Record an FMLA or TMLA leave", go: ["fmla-tmla-transactions"] },
        { label: "The leave mixes PTO, disability, parental leave or FMLA", go: ["absence-records"] },
        { label: "An hourly (non-exempt) employee is going on leave", go: ["non-exempt-leave", "leave-status-updates"] },
        { label: "Who approves a leave, or where it's stuck", go: ["leave-workflows"] },
      ] } },
    { label: "Costing, documents or reports", next: {
      q: "Which one?",
      choices: [
        { label: "Who pays for a person: costing or funding", go: ["enter-edit-costing", "costing-fundamentals"] },
        { label: "File a signed document", go: ["add-document-record"] },
        { label: "What to attach to a transaction", go: ["what-to-attach"] },
        { label: "Run a report", go: ["bi-intro-playbook", "reporting-201"] },
      ] } },
  ],
};
