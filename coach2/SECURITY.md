# HCM Coach 2.0 (pilot): what it can and cannot do

For VUIT and other reviewers. HCM Coach 2.0 is HCM Coach 1.0 plus an optional **screen guide** for Oracle.
With the screen guide off, which is the default, 2.0 behaves exactly like 1.0: it cannot see or change any web page.

## The screen guide in one paragraph
When a person turns on **Guide me on the Oracle screen**, Chrome asks them to allow one site,
`ecsr.fa.us2.oraclecloud.com`. HCM Coach then runs one small script, `oracle.js` (about 320 lines, a third of it the step card's look), on that site only.
The script compares the page's title, field labels and button names with HCM Coach's own lists, on the computer.
It sends HCM Coach's side panel only items from those lists: which known screen this is, which known field was
clicked into, and which of the step's own words are on the screen. When the step isn't on the screen, it also sends
the screen's **outline** (the tab title and the names of the buttons, links, tabs, menu items and field labels
showing), which the side panel passes to **Vanderbilt Amplify** to ask what to click next (below). It never reads
what is in a field, never sends table rows, list choices or headings, never takes a screenshot, never saves anything
from the page, and never clicks, types or submits. The only changes it
makes to the page are HCM Coach's own step card and gold ring, while the person is in Go step by step.

## What it does with the screen guide on
| Feature | What the script looks at, on the computer | What leaves the page (to the side panel only) |
|---|---|---|
| **You're on…** | The page title and the main heading | The id of a matching screen from HCM Coach's list (`coach-screens.json`), or nothing |
| **Field tips** | The label of the field the person clicks into | That label, only if it is on HCM Coach's list (field names in the HCM Academy steps), or nothing |
| **Step by step on Oracle** | Names of buttons, links, tabs and field labels | Which of the step's own words were found, and yes/no for whether the next step's words are there. The step card (text from HCM Academy) and ring are drawn on the page |
| **Card buttons** | Nothing | "Back", "Next" or "Paused" when the person presses × / Back / Next on HCM Coach's own card. They only move the side panel, never Oracle |
| **Page changed** | The address, title and heading, compared with the last time | Only "moved", so the step is shown again on the new page. Never which page |
| **Which step fits / You've left** | Names of buttons, links, tabs and field labels, against every step's own words | A score (a number) per step. The side panel picks the step or says "You've left" |
| **What to click next (Amplify)** | Only when the step's words aren't on the screen, or the screen is one HCM Coach knows belongs to another process: the tab title and the names of the visible buttons, links, tabs, menu items and field labels. Skipped: anything inside a field, table, grid, list or drop-down (where people's records and values are), headings (Oracle greets people by name), and any name with an email or a number of 4+ digits | The outline, once per Oracle page per step. The side panel sends it with the process id and step number to `hcm-coach.vercel.app/api/coach`, which adds the step's words from its own copy of HCM Academy and asks Amplify for one control to click. **Passes through Vercel in memory; never stored or logged.** The answer is used only if it names a control that is on the screen, word for word; otherwise nothing is ringed |
| **Numbered rings and drop-down choices** | The fields and buttons the step names, and, when Oracle opens a drop-down, the text of its choices | Nothing. Rings are drawn on the page; the choice the step names (e.g. "Yes") is found and ringed on the page |
| **Instructions on the card** | The kind of control a step's field is (drop-down, date box, radio, checkbox, text box) and Oracle's own label for it (e.g. "Termination Action") | Nothing. The wording is chosen and drawn on the card, inside the page |

Values are never read. The script doesn't look at what is in a field at all. A button's own caption is the only
value it reads. Names, person numbers, pay and dates on the page can appear in a title or heading, but they are only
compared with HCM Coach's lists and are never sent, stored or logged. The test below checks this.

## Permissions
| Permission | Why |
|---|---|
| `sidePanel` | To open in Chrome's side panel |
| `storage` | To keep, on this computer only: the last copy of the processes, recently opened and pinned processes, the step you're on, your star ratings, your name/role/department if you gave them, the screen guide switch and HCM Coach's lists of Oracle names |
| `scripting` | To start `oracle.js` on the Oracle site when the screen guide is turned on, and to stop it when it is turned off |
| Optional: `https://ecsr.fa.us2.oraclecloud.com/*` | Asked for only when the person turns on the screen guide. Given back when they turn it off. Not used for anything else |

No `cookies`, `tabs`, `webRequest`, `history`, `<all_urls>` or `activeTab`. HCM Coach never sees the Oracle sign-in.
Chrome keeps it, as before. Chrome shows HCM Coach the address of an open tab only when that tab is on the Oracle site.

## Network: 1.0's addresses, plus anonymous ratings and usage counts, and optional named team reports
| Address | What for | What is sent |
|---|---|---|
| `hcmacademy-two.vercel.app` | Reads the HCM Academy pages and screenshots | Nothing but the page requests |
| `player.vimeo.com` | Plays the process videos | The video request |
| `hcm-coach.vercel.app` | HCM Updates, search words, Oracle screen names (`coach-screens.json`), Ask, and the screen guide's "what to click next" (the screen outline above, process id and step number, sent to Amplify; never stored or logged) | Page requests; for Ask, the question typed, the open process's name, and the last few chat messages. Ask runs on Vanderbilt Amplify; the question passes through hcm-coach.vercel.app on the way, which does not store or log it. No access code: 2.0 is given only to HCMs, and the server accepts Ask only from the extension itself (anything else still needs the code) |
| `hcm-coach.vercel.app/api/ratings` | The 1 to 5 star rating at the end of a process | Four things: the process id (e.g. `voluntary-termination`), the stars, the HCM Coach version, and a random id made for that one rating screen (so changing your mind replaces it). No name, email, learner id or Oracle data. The server keeps them as private file names in Vercel Blob; it keeps nothing about the request. Only the admin code can read them, on the ratings dashboard (`/ratings`) |

| `hcm-coach.vercel.app/api/events` | Anonymous usage counts for the engagement dashboard (`/engagement`, admin code). On by default; **Settings › Send anonymous usage counts** turns it off | Small batches of events: the kind (opened today, started, reached step N, finished, left the process, guide couldn't find the step, Not it?, Contact pressed, quiz score, a search found nothing, Not sure led to, screen guide turned on, Oracle screen id from HCM Coach's list), the process id, the step number, HCM Academy's own step or question text, the minutes taken, the version, and a random id for one run through one process. The server keeps only the fields allowed for each kind of event and drops everything else. No name, email, install or person id, search words or Oracle page text |
| Vanderbilt's Power Automate flow (address in `coach-config.json`, used only if it is a `*.logic.azure.com`, `*.powerplatform.com` or `*.powerautomate.com` address) | **Only for people who chose to give their name, role and department** (optional, asked once on first launch; Settings › Team reports to change or remove). Adds a row to the "HCM Coach activity" SharePoint list | Name, role, department, and the event: finished a process (minutes), stuck on a step (step number and HCM Academy's step text), quiz score, or star rating; the time and version. Nothing from Oracle, no email. See `docs/power-automate-flow.md` |

The screen guide sends nothing over the network. Nothing from an Oracle page ever reaches any of these addresses.
Like any website, Vercel sees the network address of a request when it arrives; HCM Coach's server does not store it.
Contact buttons on a step open a new Outlook email in a browser tab, to an address HCM Academy gives; nothing is sent until the person sends it.

## How to check it (about 10 minutes)
1. **manifest.json**: three permissions; the Oracle site is under `optional_host_permissions`; no `content_scripts`.
2. **Off by default**: install it, open Oracle. chrome://extensions › HCM Coach 2.0 › Details › Site access shows no
   site. Nothing runs on Oracle.
3. **Turn it on**: Home › Screen guide › Guide me on the Oracle screen. Chrome's own prompt names the one site.
4. **Read `oracle.js`**: every message it sends is listed at the top of the file, and every one carries only an item
   from HCM Coach's own lists, a yes/no, or the name of a button on HCM Coach's own card. The card and ring sit in a
   closed shadow root, so Oracle's own scripts and styles can't read or change them.
5. **Watch the traffic**: on an Oracle page, DevTools › Network, then use the screen guide. HCM Coach adds no requests to the page.
   Right-click the side panel › Inspect › Network: only the addresses in the table above.
6. **Turn it off**: the switch gives the site back to Chrome and stops the script. Site access shows no site again.

## Tested
An automated test puts a mock Oracle page, with a fictional name, person number, SSN, salary, dates and comments, at the
real Oracle address, including a four-page Terminate Employment flow that draws slowly and changes page without a new
address, like Oracle's Redwood pages. It turns the screen guide on and uses every feature: You're on, field tips, the
step card and ring on each page, the card's Back / Next / ×, Oracle moving to the next page, a reload, and Before you
submit. It records every message the page script sends. None of the fictional details appear in any message. It then
turns the guide off and checks that nothing runs or is sent.

## Known limits (pilot)
- The screen names and field labels are a starter list from the HCM Academy steps. They need checking against
  Vanderbilt's Oracle screens. The screen names update from `coach-screens.json` without a reinstall.
- Oracle's quarterly updates can rename buttons or fields. The screen guide then finds less. It never does anything
  else differently.
- The ring can only point at what a step names the way Oracle does ("Recommended for Rehire", "Continue"). For a step
  like "Open the position", the card shows the step without a ring.
- Telling that Oracle has moved to the next step is a suggestion ("This screen looks like step 6"); the person decides.
- On older Oracle pages built from frames, the card stays in the main page and the ring is drawn in the frame.
- Loaded unpacked, the extension is unsigned and anyone who can edit the folder can change it. For more than a pilot,
  install it through the Chrome Web Store (private to Vanderbilt) or Google Admin.

## How to remove it
chrome://extensions › HCM Coach 2.0 › Remove. This deletes the extension and everything it stored.
